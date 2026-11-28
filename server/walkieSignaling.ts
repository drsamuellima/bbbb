import crypto from 'node:crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type http from 'node:http';
import { getAvatarColor } from '../shared/gameCatalog.ts';
import { kvGet, kvSet } from './db.ts';
import {
  getFriendIdsForUser,
  getFriendshipMetrics,
  getProfileById,
  mountShortDistanceRoutes,
  recordFriendInteraction,
} from './shortDistanceApi.ts';
import type {
  AvailabilityStatus,
  ClientSignalingWsMessage,
  ServerSignalingWsMessage,
  VoiceClipPayload,
  WalkieUserPresence,
} from '../shared/walkieTypes.ts';

interface LiveUserState {
  uid: string;
  code: string;
  displayName: string;
  avatarColor: string;
  status: AvailabilityStatus;
  isTalking: boolean;
  talkingToUid: string | null;
  lastSeen: number;
}

const MAX_AUDIO_DATA_URL_BYTES = 2 * 1024 * 1024;
const liveProfiles = new Map<string, LiveUserState>();
const codeToUid = new Map<string, string>();
const activeSockets = new Map<string, Set<WebSocket>>();
const voiceInteractThrottle = new Map<string, number>();

function sanitizeText(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.trim().replace(/[\r\n\t]+/g, ' ').slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

function sanitizeStatus(input: unknown): AvailabilityStatus {
  if (input === 'dnd' || input === 'offline') return input;
  return 'available';
}

function isValidAudioDataUrl(input: unknown): input is string {
  if (typeof input !== 'string') return false;
  if (input.length > MAX_AUDIO_DATA_URL_BYTES) return false;
  return /^data:audio\/[a-zA-Z0-9.+-]+(;codecs=[^;]+)?;base64,[A-Za-z0-9+/=]+$/.test(input);
}

function sendMsg(ws: WebSocket, msg: ServerSignalingWsMessage | Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function sendToUser(uid: string, msg: ServerSignalingWsMessage | Record<string, unknown>): void {
  const sockets = activeSockets.get(uid);
  if (!sockets) return;
  for (const sock of sockets) {
    sendMsg(sock, msg);
  }
}

function toPresence(uid: string, viewerUid?: string): WalkieUserPresence | null {
  const live = liveProfiles.get(uid);
  const dbProfile = getProfileById(uid);
  const isOnline = (activeSockets.get(uid)?.size ?? 0) > 0;

  if (!live && !dbProfile) return null;

  const metrics = viewerUid ? getFriendshipMetrics(viewerUid, uid) : undefined;

  return {
    uid,
    code: live?.code ?? dbProfile?.walkieCode ?? uid.slice(0, 6).toUpperCase(),
    displayName: live?.displayName ?? dbProfile?.displayName ?? 'Friend',
    avatarColor: live?.avatarColor ?? dbProfile?.accentColor ?? getAvatarColor(dbProfile?.avatar ?? 'cartographer'),
    online: isOnline,
    status: isOnline ? (live?.status ?? 'available') : 'offline',
    isTalking: isOnline ? Boolean(live?.isTalking) : false,
    talkingToUid: isOnline ? (live?.talkingToUid ?? null) : null,
    lastSeen: live?.lastSeen ?? Date.now(),
    friendshipStrength: metrics?.friendshipStrength,
    interactionCount: metrics?.interactionCount,
  };
}

function getUnifiedFriendUids(uid: string): string[] {
  const dbFriends = getFriendIdsForUser(uid);
  const walkieExtra = kvGet<string[]>(`wb:walkie_friends:${uid}`, []);
  return Array.from(new Set([...dbFriends, ...walkieExtra])).filter((id) => id !== uid);
}

function getFriendsPresence(uid: string): WalkieUserPresence[] {
  const list: WalkieUserPresence[] = [];
  for (const fid of getUnifiedFriendUids(uid)) {
    const p = toPresence(fid, uid);
    if (p) list.push(p);
  }
  return list.sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName));
}

function notifyFriendsOf(uid: string): void {
  for (const fid of getUnifiedFriendUids(uid)) {
    sendToUser(fid, {
      type: 'friends_sync',
      friends: getFriendsPresence(fid),
    });
  }
}

export function createShortDistanceExpressApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Normalize request URLs if serverless rewrites stripped the '/api' prefix
  app.use((req, _res, next) => {
    if (!req.url.startsWith('/api') && !req.url.startsWith('/ws')) {
      req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'shortdistance-unified',
      connectedUsers: activeSockets.size,
      timestamp: Date.now(),
    });
  });

  mountShortDistanceRoutes(app, {
    isOnline: (uid) => (activeSockets.get(uid)?.size ?? 0) > 0,
    getRadioStatus: (uid) => {
      const online = (activeSockets.get(uid)?.size ?? 0) > 0;
      if (!online) return 'offline';
      return liveProfiles.get(uid)?.status ?? 'available';
    },
    isTalking: (uid) => {
      const online = (activeSockets.get(uid)?.size ?? 0) > 0;
      return online ? Boolean(liveProfiles.get(uid)?.isTalking) : false;
    },
    notifyRoomUpdated: (roomCode) => {
      for (const [, sockets] of activeSockets) {
        for (const s of sockets) {
          sendMsg(s, { type: 'room_updated', roomCode });
        }
      }
    },
    notifyChatUpdated: (userIds) => {
      for (const uid of userIds) {
        sendToUser(uid, { type: 'chat_updated' });
      }
    },
    notifyFriendsUpdated: (userIds) => {
      for (const uid of userIds) {
        sendToUser(uid, { type: 'friends_sync', friends: getFriendsPresence(uid) });
        sendToUser(uid, { type: 'friends_updated' });
      }
    },
  });

  // Centralized JSON error handler so unhandled server errors never output raw HTML
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unified API error handler caught:', err);
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    res.status(status).json({ error: message, code: 'SERVER_ERROR' });
  });

  return app;
}

export function attachWalkieSignaling(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let boundUid: string | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientSignalingWsMessage;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'ping') {
          sendMsg(ws, { type: 'pong' });
          return;
        }

        if (msg.type === 'register') {
          const uid = sanitizeText(msg.uid, 64, '');
          const code = sanitizeCode(msg.code);
          if (!uid || !code) return;

          boundUid = uid;
          if (!activeSockets.has(uid)) {
            activeSockets.set(uid, new Set());
          }
          activeSockets.get(uid)!.add(ws);

          const live: LiveUserState = {
            uid,
            code,
            displayName: sanitizeText(msg.displayName, 28, 'Friend'),
            avatarColor: sanitizeText(msg.avatarColor, 20, '#FF441F'),
            status: sanitizeStatus(msg.status),
            isTalking: false,
            talkingToUid: null,
            lastSeen: Date.now(),
          };
          liveProfiles.set(uid, live);
          codeToUid.set(code, uid);

          sendMsg(ws, {
            type: 'registered',
            uid,
            friends: getFriendsPresence(uid),
          });
          notifyFriendsOf(uid);
          return;
        }

        if (!boundUid) return;
        const me = liveProfiles.get(boundUid);
        if (!me) return;

        if (msg.type === 'presence_update') {
          const wasTalking = me.isTalking;
          me.displayName = sanitizeText(msg.displayName, 28, me.displayName);
          me.avatarColor = sanitizeText(msg.avatarColor, 20, me.avatarColor);
          me.status = sanitizeStatus(msg.status);
          me.isTalking = Boolean(msg.isTalking);
          me.talkingToUid = typeof msg.talkingToUid === 'string' ? msg.talkingToUid.slice(0, 64) : null;
          me.lastSeen = Date.now();
          liveProfiles.set(boundUid, me);

          if (!wasTalking && me.isTalking) {
            const friends = getUnifiedFriendUids(boundUid);
            const recipients = me.talkingToUid
              ? friends.filter((f) => f === me.talkingToUid)
              : friends.filter((f) => (activeSockets.get(f)?.size ?? 0) > 0);
            const now = Date.now();
            let bumped = false;
            for (const fid of recipients) {
              const pair = boundUid < fid ? `${boundUid}:${fid}` : `${fid}:${boundUid}`;
              if (now - (voiceInteractThrottle.get(pair) ?? 0) > 6000) {
                voiceInteractThrottle.set(pair, now);
                recordFriendInteraction(boundUid, fid, 'voice', 1);
                bumped = true;
              }
            }
            if (bumped) {
              sendToUser(boundUid, { type: 'friends_sync', friends: getFriendsPresence(boundUid) });
            }
          }

          notifyFriendsOf(boundUid);
          return;
        }

        if (msg.type === 'add_friend_by_code') {
          const rawCode = sanitizeCode(msg.targetCode);
          const stripped = rawCode.replace(/^WB/, '');
          if (!stripped) {
            sendMsg(ws, { type: 'friend_error', message: 'Enter a valid walkie or friend code.' });
            return;
          }

          const targetUid =
            codeToUid.get(rawCode) ??
            codeToUid.get(stripped) ??
            kvGet<string | null>(`wb:walkie_lookup:${stripped}`, null) ??
            kvGet<string | null>(`wb:code_lookup:WB-${stripped}`, null);

          if (!targetUid) {
            sendMsg(ws, {
              type: 'friend_error',
              message: `No user found with code ${rawCode}.`,
            });
            return;
          }
          if (targetUid === boundUid) {
            sendMsg(ws, { type: 'friend_error', message: 'That is your own code.' });
            return;
          }

          const aList = new Set(kvGet<string[]>(`wb:friends:${boundUid}`, []));
          const bList = new Set(kvGet<string[]>(`wb:friends:${targetUid}`, []));
          aList.add(targetUid);
          bList.add(boundUid);
          kvSet(`wb:friends:${boundUid}`, Array.from(aList));
          kvSet(`wb:friends:${targetUid}`, Array.from(bList));

          const targetPresence = toPresence(targetUid, boundUid);
          if (targetPresence) {
            sendMsg(ws, { type: 'friend_added', friend: targetPresence });
          }
          sendToUser(boundUid, { type: 'friends_sync', friends: getFriendsPresence(boundUid) });
          sendToUser(targetUid, { type: 'friends_sync', friends: getFriendsPresence(targetUid) });
          sendToUser(boundUid, { type: 'friends_updated' });
          sendToUser(targetUid, { type: 'friends_updated' });
          return;
        }

        if (msg.type === 'remove_friend') {
          const targetUid = sanitizeText(msg.targetUid, 64, '');
          if (!targetUid) return;
          kvSet(
            `wb:friends:${boundUid}`,
            kvGet<string[]>(`wb:friends:${boundUid}`, []).filter((id) => id !== targetUid)
          );
          kvSet(
            `wb:friends:${targetUid}`,
            kvGet<string[]>(`wb:friends:${targetUid}`, []).filter((id) => id !== boundUid)
          );
          sendToUser(boundUid, { type: 'friends_sync', friends: getFriendsPresence(boundUid) });
          sendToUser(targetUid, { type: 'friends_sync', friends: getFriendsPresence(targetUid) });
          sendToUser(boundUid, { type: 'friends_updated' });
          sendToUser(targetUid, { type: 'friends_updated' });
          return;
        }

        if (msg.type === 'webrtc_signal') {
          const toUid = sanitizeText(msg.toUid, 64, '');
          if (!toUid || !getUnifiedFriendUids(boundUid).includes(toUid)) return;
          sendToUser(toUid, {
            type: 'webrtc_signal',
            fromUid: boundUid,
            payload: msg.payload,
          });
          return;
        }

        if (msg.type === 'voice_clip') {
          if (!isValidAudioDataUrl(msg.audioDataUrl)) return;
          const durationMs =
            typeof msg.durationMs === 'number' && Number.isFinite(msg.durationMs)
              ? Math.max(100, Math.min(120_000, Math.round(msg.durationMs)))
              : 1000;

          const clip: VoiceClipPayload = {
            id: crypto.randomUUID(),
            fromUid: boundUid,
            fromName: me.displayName,
            fromColor: me.avatarColor,
            toUid: msg.toUid === 'ALL' ? 'ALL' : sanitizeText(msg.toUid, 64, ''),
            audioDataUrl: msg.audioDataUrl,
            durationMs,
            createdAt: Date.now(),
          };

          const myFriends = getUnifiedFriendUids(boundUid);
          if (clip.toUid === 'ALL') {
            for (const fid of myFriends) {
              if ((activeSockets.get(fid)?.size ?? 0) > 0) {
                recordFriendInteraction(boundUid, fid, 'voice', 1);
              }
              sendToUser(fid, { type: 'voice_clip', clip });
            }
            sendToUser(boundUid, { type: 'friends_sync', friends: getFriendsPresence(boundUid) });
            notifyFriendsOf(boundUid);
          } else if (myFriends.includes(clip.toUid)) {
            recordFriendInteraction(boundUid, clip.toUid, 'voice', 1);
            sendToUser(clip.toUid, { type: 'voice_clip', clip });
            sendToUser(boundUid, { type: 'friends_sync', friends: getFriendsPresence(boundUid) });
            sendToUser(clip.toUid, { type: 'friends_sync', friends: getFriendsPresence(clip.toUid) });
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (!boundUid) return;
      const set = activeSockets.get(boundUid);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          activeSockets.delete(boundUid);
          const profile = liveProfiles.get(boundUid);
          if (profile) {
            profile.isTalking = false;
            profile.talkingToUid = null;
            profile.lastSeen = Date.now();
            liveProfiles.set(boundUid, profile);
          }
        }
      }
      notifyFriendsOf(boundUid);
    });
  });

  return wss;
}
