import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { ensureCuratedWordBankSeeded } from './server/db.ts';
import { createExpressApp } from './server/app.ts';
import { pushCoupleRoom, pushWordBattleRoom } from './server/remoteStore.ts';
import { syncCouplePointsDelta } from './server/socialEngine.ts';
import { CURATED_CATEGORIES } from './server/wordBank.ts';
import {
  answerMcq,
  askYesNoQuestion,
  endMatchEarly,
  getProfileByToken,
  getPublicRoomState,
  passTurn,
  requestMcq,
  revealNextHint,
  setPlayerConnection,
  startMatch,
  startNextRound,
  submitGuess,
  sweepExpiredTurns,
  triggerRematch,
  withRoomLock,
} from './server/gameEngine.ts';
import {
  endCoupleMatch,
  getPublicCoupleRoomState,
  handleCoupleGameAction,
  nextCoupleRound,
  rematchCoupleGame,
  sendCoupleReaction,
  setCouplePlayerConnection,
  startCoupleMatch,
  switchCoupleGame,
  updateCoupleConfig,
  withCoupleLock,
} from './server/coupleEngine.ts';
import type { ClientWsMessage, PublicRoomState, ServerWsMessage } from './shared/types.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === 'production';

const totalCuratedWords = ensureCuratedWordBankSeeded();
console.log(`[WORD BATTLE] Curated word bank ready (${totalCuratedWords} entries across ${CURATED_CATEGORIES.length} categories).`);

interface SocketMeta {
  ws: WebSocket;
  roomCode: string | null;
  roomType: 'word_battle' | 'couple_game' | null;
  userId: string | null;
}

const roomSubscribers = new Map<string, Set<SocketMeta>>();
const coupleSubscribers = new Map<string, Set<SocketMeta>>();

function sendWs(ws: WebSocket, msg: ServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoomState(
  roomCode: string,
  roomState: PublicRoomState | null,
  previousPlayerId?: string | null
): void {
  if (!roomState) return;
  const code = roomCode.toUpperCase();
  const subs = roomSubscribers.get(code);
  if (!subs) return;

  for (const sub of subs) {
    sendWs(sub.ws, { type: 'room_state', room: roomState });
    if (
      roomState.status === 'active' &&
      roomState.currentPlayerId &&
      roomState.currentPlayerId !== previousPlayerId
    ) {
      const activePlayer = roomState.players.find((p) => p.id === roomState.currentPlayerId);
      if (activePlayer) {
        sendWs(sub.ws, {
          type: 'turn_alert',
          playerId: activePlayer.id,
          displayName: activePlayer.displayName,
        });
      }
    }
  }
}

function broadcastCoupleRoomState(roomCode: string): void {
  const code = roomCode.toUpperCase();
  const subs = coupleSubscribers.get(code);
  if (!subs) return;
  for (const sub of subs) {
    const tailored = getPublicCoupleRoomState(code, sub.userId);
    if (tailored) {
      sendWs(sub.ws, { type: 'couple_room_state', room: tailored });
    }
  }
}

const app = createExpressApp({
  onRoomUpdated: broadcastRoomState,
  onCoupleRoomUpdated: broadcastCoupleRoomState,
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function detachSubscriber(meta: SocketMeta): void {
  if (meta.roomCode && meta.roomType === 'word_battle') {
    const subs = roomSubscribers.get(meta.roomCode);
    if (subs) {
      subs.delete(meta);
      if (subs.size === 0) roomSubscribers.delete(meta.roomCode);
    }
    if (meta.userId) {
      const stillConnected =
        subs && Array.from(subs).some((s) => s.userId === meta.userId && s.ws.readyState === WebSocket.OPEN);
      if (!stillConnected) {
        const updated = setPlayerConnection(meta.roomCode, meta.userId, false);
        if (updated) broadcastRoomState(meta.roomCode, updated);
      }
    }
  } else if (meta.roomCode && meta.roomType === 'couple_game') {
    const subs = coupleSubscribers.get(meta.roomCode);
    if (subs) {
      subs.delete(meta);
      if (subs.size === 0) coupleSubscribers.delete(meta.roomCode);
    }
    if (meta.userId) {
      const stillConnected =
        subs && Array.from(subs).some((s) => s.userId === meta.userId && s.ws.readyState === WebSocket.OPEN);
      if (!stillConnected) {
        const changed = setCouplePlayerConnection(meta.roomCode, meta.userId, false);
        if (changed) broadcastCoupleRoomState(meta.roomCode);
      }
    }
  }
}

wss.on('connection', (ws) => {
  const meta: SocketMeta = { ws, roomCode: null, roomType: null, userId: null };

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as ClientWsMessage;

      if (msg.type === 'ping') {
        sendWs(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'join_room_channel') {
        const profile = getProfileByToken(msg.token);
        if (!profile) {
          sendWs(ws, { type: 'error', message: 'Invalid player session token.' });
          return;
        }
        const code = msg.roomCode.trim().toUpperCase();
        const existingRoom = getPublicRoomState(code);
        if (!existingRoom) {
          sendWs(ws, { type: 'error', message: 'Room not found.' });
          return;
        }

        if (meta.roomCode && (meta.roomCode !== code || meta.roomType !== 'word_battle')) {
          detachSubscriber(meta);
        }

        meta.roomCode = code;
        meta.roomType = 'word_battle';
        meta.userId = profile.userId;
        if (!roomSubscribers.has(code)) {
          roomSubscribers.set(code, new Set());
        }
        roomSubscribers.get(code)!.add(meta);

        const isParticipant = existingRoom.players.some((p) => p.userId === profile.userId);
        if (isParticipant) {
          const updated = setPlayerConnection(code, profile.userId, true);
          broadcastRoomState(code, updated);
        } else {
          sendWs(ws, { type: 'room_state', room: existingRoom });
        }
        return;
      }

      if (msg.type === 'couple_join_channel') {
        const profile = getProfileByToken(msg.token);
        if (!profile) {
          sendWs(ws, { type: 'error', message: 'Invalid player session token.' });
          return;
        }
        const code = msg.roomCode.trim().toUpperCase();
        const existingCouple = getPublicCoupleRoomState(code, profile.userId);
        if (!existingCouple) {
          sendWs(ws, { type: 'error', message: 'Couple game room not found.' });
          return;
        }

        if (meta.roomCode && (meta.roomCode !== code || meta.roomType !== 'couple_game')) {
          detachSubscriber(meta);
        }

        meta.roomCode = code;
        meta.roomType = 'couple_game';
        meta.userId = profile.userId;
        if (!coupleSubscribers.has(code)) {
          coupleSubscribers.set(code, new Set());
        }
        coupleSubscribers.get(code)!.add(meta);

        const isParticipant = existingCouple.players.some((p) => p.userId === profile.userId);
        if (isParticipant) {
          setCouplePlayerConnection(code, profile.userId, true);
          broadcastCoupleRoomState(code);
        } else {
          sendWs(ws, { type: 'couple_room_state', room: existingCouple });
        }
        return;
      }

      if (!meta.roomCode || !meta.userId) {
        sendWs(ws, { type: 'error', message: 'Connect to a room channel first.' });
        return;
      }

      const code = meta.roomCode;
      const userId = meta.userId;

      if (meta.roomType === 'couple_game') {
        await withCoupleLock(code, async () => {
          const beforeState = getPublicCoupleRoomState(code, userId);
          switch (msg.type) {
            case 'couple_update_config':
              updateCoupleConfig(code, userId, msg.config, msg.totalRounds);
              break;
            case 'couple_start':
              startCoupleMatch(code, userId);
              break;
            case 'couple_action':
              await handleCoupleGameAction(code, userId, msg.action);
              break;
            case 'couple_reaction':
              sendCoupleReaction(code, userId, msg.emoji);
              break;
            case 'couple_next_round':
              nextCoupleRound(code, userId);
              break;
            case 'couple_end_match':
              endCoupleMatch(code, userId);
              break;
            case 'couple_rematch':
              rematchCoupleGame(code, userId);
              break;
            case 'couple_switch_game':
              switchCoupleGame(code, userId, msg.gameId, msg.totalRounds, msg.config);
              break;
            default:
              throw new Error('Unsupported couple game action.');
          }
          const afterState = getPublicCoupleRoomState(code, userId);
          if (beforeState && afterState) {
            await syncCouplePointsDelta(
              beforeState.players,
              afterState.players,
              afterState.gameTitle,
              code
            );
          }
          broadcastCoupleRoomState(code);
          void pushCoupleRoom(code);
        });
        return;
      }

      await withRoomLock(code, async () => {
        const before = getPublicRoomState(code);
        const prevTurnPlayer = before?.currentPlayerId ?? null;
        let after = before;

        switch (msg.type) {
          case 'start_match':
            after = startMatch(code, userId);
            break;
          case 'reveal_hint':
            after = revealNextHint(code, userId);
            break;
          case 'request_mcq':
            after = requestMcq(code, userId);
            break;
          case 'answer_mcq':
            after = answerMcq(code, userId, msg.mcqId, msg.selectedIndex);
            break;
          case 'ask_yes_no':
            after = await askYesNoQuestion(code, userId, msg.question);
            break;
          case 'submit_guess':
            after = submitGuess(code, userId, msg.guess);
            break;
          case 'pass_turn':
            after = passTurn(code, userId, false);
            break;
          case 'next_round':
            after = startNextRound(code, userId);
            break;
          case 'end_match':
            after = endMatchEarly(code, userId);
            break;
          case 'rematch':
            after = triggerRematch(code, userId, false);
            break;
          case 'sudden_death_tiebreaker':
            after = triggerRematch(code, userId, true);
            break;
          default:
            throw new Error('Unsupported action.');
        }

        if (after) {
          if (before) {
            const gameTitle = after.settings.categoryLabel
              ? `WORD BATTLE · ${after.settings.categoryLabel}`
              : 'WORD BATTLE';
            await syncCouplePointsDelta(before.players, after.players, gameTitle, code);
          }
          broadcastRoomState(code, after, prevTurnPlayer);
          void pushWordBattleRoom(code);
        }
      });
    } catch (err) {
      sendWs(ws, { type: 'error', message: (err as Error).message });
    }
  });

  ws.on('close', () => {
    detachSubscriber(meta);
  });
});

// 1-second sweep for optional 30-second turn timers
setInterval(() => {
  try {
    const expiredRooms = sweepExpiredTurns();
    for (const room of expiredRooms) {
      broadcastRoomState(room.roomCode, room, null);
    }
  } catch {
    // Ignore timer sweep errors
  }
}, 1000);

// --- Vite Middleware (Dev) or Static Dist (Prod) ---

async function attachFrontend() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[WORD BATTLE] Server listening on http://0.0.0.0:${PORT}`);
  });
}

attachFrontend().catch((err) => {
  console.error('Failed to start WORD BATTLE server:', err);
  process.exit(1);
});
