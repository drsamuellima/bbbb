import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type http from 'node:http';
import type {
  AvailabilityStatus,
  ClientSignalingWsMessage,
  ServerSignalingWsMessage,
  VoiceClipPayload,
  WalkieUserPresence,
} from '../shared/walkieTypes.ts';

interface StoredProfile {
  uid: string;
  code: string;
  displayName: string;
  avatarColor: string;
  status: AvailabilityStatus;
  isTalking: boolean;
  talkingToUid: string | null;
  lastSeen: number;
}

interface PersistedState {
  profiles: Record<string, StoredProfile>;
  codeToUid: Record<string, string>;
  friendships: Record<string, string[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'walkie-state.json');
const MAX_AUDIO_DATA_URL_BYTES = 2 * 1024 * 1024; // 2 MB cap per clip

function loadPersistedState(): PersistedState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) as Partial<PersistedState>;
      return {
        profiles: parsed.profiles ?? {},
        codeToUid: parsed.codeToUid ?? {},
        friendships: parsed.friendships ?? {},
      };
    }
  } catch {
    // Fall back to fresh state if unreadable
  }
  return { profiles: {}, codeToUid: {}, friendships: {} };
}

const persisted = loadPersistedState();
const profiles = new Map<string, StoredProfile>(Object.entries(persisted.profiles));
const codeToUid = new Map<string, string>(Object.entries(persisted.codeToUid));
const friendships = new Map<string, Set<string>>(
  Object.entries(persisted.friendships).map(([k, arr]) => [k, new Set(arr)])
);

function saveStateSoon(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const snapshot: PersistedState = {
      profiles: Object.fromEntries(profiles),
      codeToUid: Object.fromEntries(codeToUid),
      friendships: Object.fromEntries(
        Array.from(friendships.entries()).map(([k, set]) => [k, Array.from(set)])
      ),
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

function sanitizeText(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.trim().replace(/[\r\n\t]+/g, ' ').slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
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

export function createWalkieExpressApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'chirp-walkie-talkie',
      connectedUsers: activeSockets.size,
      timestamp: Date.now(),
    });
  });

  return app;
}

const activeSockets = new Map<string, Set<WebSocket>>();

function sendMsg(ws: WebSocket, msg: ServerSignalingWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function sendToUser(uid: string, msg: ServerSignalingWsMessage): void {
  const sockets = activeSockets.get(uid);
  if (!sockets) return;
  for (const sock of sockets) {
    sendMsg(sock, msg);
  }
}

function toPresence(uid: string): WalkieUserPresence | null {
  const p = profiles.get(uid);
  if (!p) return null;
  const isOnline = (activeSockets.get(uid)?.size ?? 0) > 0;
  return {
    uid: p.uid,
    code: p.code,
    displayName: p.displayName,
    avatarColor: p.avatarColor,
    online: isOnline,
    status: isOnline ? p.status : 'offline',
    isTalking: isOnline ? p.isTalking : false,
    talkingToUid: isOnline ? p.talkingToUid : null,
    lastSeen: p.lastSeen,
  };
}

function getFriendsPresence(uid: string): WalkieUserPresence[] {
  const friendIds = friendships.get(uid);
  if (!friendIds) return [];
  const list: WalkieUserPresence[] = [];
  for (const fid of friendIds) {
    const presence = toPresence(fid);
    if (presence) list.push(presence);
  }
  return list.sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName));
}

function notifyFriendsOf(uid: string): void {
  const friendIds = friendships.get(uid);
  if (!friendIds) return;
  for (const fid of friendIds) {
    sendToUser(fid, {
      type: 'friends_sync',
      friends: getFriendsPresence(fid),
    });
  }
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

          const profile: StoredProfile = {
            uid,
            code,
            displayName: sanitizeText(msg.displayName, 28, 'Friend'),
            avatarColor: sanitizeText(msg.avatarColor, 20, '#FF441F'),
            status: sanitizeStatus(msg.status),
            isTalking: false,
            talkingToUid: null,
            lastSeen: Date.now(),
          };
          profiles.set(uid, profile);
          codeToUid.set(code, uid);
          if (!friendships.has(uid)) friendships.set(uid, new Set());
          saveStateSoon();

          sendMsg(ws, {
            type: 'registered',
            uid,
            friends: getFriendsPresence(uid),
          });
          notifyFriendsOf(uid);
          return;
        }

        if (!boundUid) return;
        const me = profiles.get(boundUid);
        if (!me) return;

        if (msg.type === 'presence_update') {
          me.displayName = sanitizeText(msg.displayName, 28, me.displayName);
          me.avatarColor = sanitizeText(msg.avatarColor, 20, me.avatarColor);
          me.status = sanitizeStatus(msg.status);
          me.isTalking = Boolean(msg.isTalking);
          me.talkingToUid = typeof msg.talkingToUid === 'string' ? msg.talkingToUid.slice(0, 64) : null;
          me.lastSeen = Date.now();
          profiles.set(boundUid, me);
          notifyFriendsOf(boundUid);
          return;
        }

        if (msg.type === 'add_friend_by_code') {
          const targetCode = sanitizeCode(msg.targetCode);
          if (!targetCode) {
            sendMsg(ws, { type: 'friend_error', message: 'Enter a valid walkie code.' });
            return;
          }
          const targetUid = codeToUid.get(targetCode);
          if (!targetUid) {
            sendMsg(ws, {
              type: 'friend_error',
              message: `No user found with code ${targetCode}. Ask your friend to open Chirp first.`,
            });
            return;
          }
          if (targetUid === boundUid) {
            sendMsg(ws, { type: 'friend_error', message: 'That is your own walkie code.' });
            return;
          }

          if (!friendships.has(boundUid)) friendships.set(boundUid, new Set());
          if (!friendships.has(targetUid)) friendships.set(targetUid, new Set());
          friendships.get(boundUid)!.add(targetUid);
          friendships.get(targetUid)!.add(boundUid);
          saveStateSoon();

          const targetPresence = toPresence(targetUid);
          if (targetPresence) {
            sendMsg(ws, { type: 'friend_added', friend: targetPresence });
          }
          sendToUser(boundUid, { type: 'friends_sync', friends: getFriendsPresence(boundUid) });
          sendToUser(targetUid, { type: 'friends_sync', friends: getFriendsPresence(targetUid) });
          return;
        }

        if (msg.type === 'remove_friend') {
          const targetUid = sanitizeText(msg.targetUid, 64, '');
          if (!targetUid) return;
          friendships.get(boundUid)?.delete(targetUid);
          friendships.get(targetUid)?.delete(boundUid);
          saveStateSoon();
          sendToUser(boundUid, { type: 'friends_sync', friends: getFriendsPresence(boundUid) });
          sendToUser(targetUid, { type: 'friends_sync', friends: getFriendsPresence(targetUid) });
          return;
        }

        if (msg.type === 'webrtc_signal') {
          const toUid = sanitizeText(msg.toUid, 64, '');
          if (!toUid || !friendships.get(boundUid)?.has(toUid)) return;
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

          const myFriends = friendships.get(boundUid);
          if (!myFriends) return;

          if (clip.toUid === 'ALL') {
            for (const fid of myFriends) {
              sendToUser(fid, { type: 'voice_clip', clip });
            }
          } else if (myFriends.has(clip.toUid)) {
            sendToUser(clip.toUid, { type: 'voice_clip', clip });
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
          const profile = profiles.get(boundUid);
          if (profile) {
            profile.isTalking = false;
            profile.talkingToUid = null;
            profile.lastSeen = Date.now();
            profiles.set(boundUid, profile);
          }
        }
      }
      notifyFriendsOf(boundUid);
    });
  });

  return wss;
}
