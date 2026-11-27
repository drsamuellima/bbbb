import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoupleGameId, CoupleRoomConfig, PublicCoupleRoomState } from '../../shared/coupleGames';
import type {
  ClientWsMessage,
  PlayerProfile,
  PublicRoomState,
  RoomSettings,
  ServerWsMessage,
} from '../../shared/types';
import { soundEngine } from '../utils/sound';

export interface SessionState extends PlayerProfile {
  sessionToken: string;
}

export type SocketStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export function useWordBattle() {
  const [session, setSession] = useState<SessionState | null>(null);
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [coupleRoom, setCoupleRoom] = useState<PublicCoupleRoomState | null>(null);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [toast, setToast] = useState<{ id: number; level: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  const activeRoomKindRef = useRef<'word_battle' | 'couple_game'>('word_battle');
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const sessionRef = useRef<SessionState | null>(null);
  const prevTurnPlayerIdRef = useRef<string | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    soundEngine.enabled = soundEnabled;
  }, [soundEnabled]);

  const showToast = useCallback((level: 'info' | 'success' | 'warning' | 'error', message: string) => {
    const id = Date.now();
    setToast({ id, level, message });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 4200);
  }, []);

  const authFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (sessionRef.current?.sessionToken) {
      headers.set('Authorization', `Bearer ${sessionRef.current.sessionToken}`);
    }
    return fetch(url, {
      ...init,
      headers,
      credentials: 'include',
    });
  }, []);

  // Bootstrap persistent guest session on mount
  useEffect(() => {
    let cancelled = false;
    async function initSession() {
      try {
        const res = await fetch('/api/session', {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) throw new Error('Could not initialize player session.');
        const data = (await res.json()) as SessionState;
        if (!cancelled) {
          setSession(data);
        }
      } catch (err) {
        if (!cancelled) {
          showToast('error', (err as Error).message);
        }
      }
    }
    initSession();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const closeSocket = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingIntervalRef.current) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setSocketStatus('disconnected');
  }, []);

  const connectToRoomSocket = useCallback(
    (roomCode: string, token: string, kind: 'word_battle' | 'couple_game' = 'word_battle', attempt = 0) => {
      closeSocket();
      activeRoomCodeRef.current = roomCode.toUpperCase();
      activeRoomKindRef.current = kind;
      setSocketStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setSocketStatus('connected');
        const joinMsg: ClientWsMessage =
          kind === 'couple_game'
            ? { type: 'couple_join_channel', roomCode: roomCode.toUpperCase(), token }
            : { type: 'join_room_channel', roomCode: roomCode.toUpperCase(), token };
        ws.send(JSON.stringify(joinMsg));

        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as ServerWsMessage;
          if (msg.type === 'room_state') {
            setRoom(msg.room);
            const me = msg.room.players.find((p) => p.userId === sessionRef.current?.userId);
            if (
              msg.room.status === 'active' &&
              me &&
              msg.room.currentPlayerId === me.id &&
              prevTurnPlayerIdRef.current !== me.id
            ) {
              soundEngine.playTurnAlert();
              showToast('info', 'Your turn! Reveal a hint, ask a question, or guess the word.');
            }
            prevTurnPlayerIdRef.current = msg.room.currentPlayerId;
          } else if (msg.type === 'couple_room_state') {
            setCoupleRoom(msg.room);
          } else if (msg.type === 'error') {
            soundEngine.playError();
            showToast('error', msg.message);
          } else if (msg.type === 'notification') {
            showToast(msg.level, msg.message);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (pingIntervalRef.current) {
          window.clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        if (activeRoomCodeRef.current && sessionRef.current) {
          setSocketStatus('reconnecting');
          const delay = Math.min(5000, 800 * Math.pow(1.5, attempt));
          reconnectTimerRef.current = window.setTimeout(() => {
            if (activeRoomCodeRef.current && sessionRef.current) {
              connectToRoomSocket(
                activeRoomCodeRef.current,
                sessionRef.current.sessionToken,
                activeRoomKindRef.current,
                attempt + 1
              );
            }
          }, delay);
        } else {
          setSocketStatus('disconnected');
        }
      };
    },
    [closeSocket, showToast]
  );

  useEffect(() => {
    return () => {
      activeRoomCodeRef.current = null;
      closeSocket();
    };
  }, [closeSocket]);

  const sendAction = useCallback(
    (msg: ClientWsMessage) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        showToast('warning', 'Reconnecting to game server...');
        return false;
      }
      ws.send(JSON.stringify(msg));
      return true;
    },
    [showToast]
  );

  const updateMyProfile = useCallback(
    async (updates: Partial<PlayerProfile>) => {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update profile');
      setSession((prev) => (prev ? { ...prev, ...data } : prev));
      return data as PlayerProfile;
    },
    [authFetch]
  );

  const createNewRoom = useCallback(
    async (profile: Partial<PlayerProfile>, settings: Partial<RoomSettings>) => {
      const res = await authFetch('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ profile, settings }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create room');

      const createdRoom = data.room as PublicRoomState;
      setSession((prev) =>
        prev
          ? {
              ...prev,
              displayName: profile.displayName ?? prev.displayName,
              avatar: profile.avatar ?? prev.avatar,
              locationLabel: profile.locationLabel ?? prev.locationLabel,
            }
          : prev
      );
      setCoupleRoom(null);
      setRoom(createdRoom);
      if (sessionRef.current) {
        connectToRoomSocket(createdRoom.roomCode, sessionRef.current.sessionToken, 'word_battle');
      }
      return createdRoom;
    },
    [authFetch, connectToRoomSocket]
  );

  const createCoupleGameRoom = useCallback(
    async (
      gameId: CoupleGameId,
      totalRounds: number,
      profile?: Partial<PlayerProfile>,
      config?: Partial<CoupleRoomConfig>
    ) => {
      const res = await authFetch('/api/couple-rooms', {
        method: 'POST',
        body: JSON.stringify({ gameId, totalRounds, profile, config }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create couple game room');

      const createdCouple = data.coupleRoom as PublicCoupleRoomState;
      if (profile) {
        setSession((prev) =>
          prev
            ? {
                ...prev,
                displayName: profile.displayName ?? prev.displayName,
                avatar: profile.avatar ?? prev.avatar,
                locationLabel: profile.locationLabel ?? prev.locationLabel,
              }
            : prev
        );
      }
      setRoom(null);
      setCoupleRoom(createdCouple);
      if (sessionRef.current) {
        connectToRoomSocket(createdCouple.roomCode, sessionRef.current.sessionToken, 'couple_game');
      }
      return createdCouple;
    },
    [authFetch, connectToRoomSocket]
  );

  const joinExistingRoom = useCallback(
    async (roomCode: string, profile?: Partial<PlayerProfile>) => {
      const res = await authFetch('/api/rooms/join-any', {
        method: 'POST',
        body: JSON.stringify({ roomCode: roomCode.trim().toUpperCase(), profile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not join room');

      if (profile) {
        setSession((prev) =>
          prev
            ? {
                ...prev,
                displayName: profile.displayName ?? prev.displayName,
                avatar: profile.avatar ?? prev.avatar,
                locationLabel: profile.locationLabel ?? prev.locationLabel,
              }
            : prev
        );
      }

      if (data.kind === 'couple_game') {
        const joinedCouple = data.coupleRoom as PublicCoupleRoomState;
        setRoom(null);
        setCoupleRoom(joinedCouple);
        if (sessionRef.current) {
          connectToRoomSocket(joinedCouple.roomCode, sessionRef.current.sessionToken, 'couple_game');
        }
        return { kind: 'couple_game' as const, coupleRoom: joinedCouple };
      }

      const joinedRoom = data.room as PublicRoomState;
      setCoupleRoom(null);
      setRoom(joinedRoom);
      if (sessionRef.current) {
        connectToRoomSocket(joinedRoom.roomCode, sessionRef.current.sessionToken, 'word_battle');
      }
      return { kind: 'word_battle' as const, room: joinedRoom };
    },
    [authFetch, connectToRoomSocket]
  );

  const leaveRoom = useCallback(() => {
    activeRoomCodeRef.current = null;
    prevTurnPlayerIdRef.current = null;
    closeSocket();
    setRoom(null);
    setCoupleRoom(null);
  }, [closeSocket]);

  return {
    session,
    room,
    coupleRoom,
    socketStatus,
    toast,
    soundEnabled,
    setSoundEnabled,
    showToast,
    authFetch,
    updateMyProfile,
    createNewRoom,
    createCoupleGameRoom,
    joinExistingRoom,
    leaveRoom,
    sendAction,
  };
}
