import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoupleGameId, CoupleRoomConfig, PublicCoupleRoomState } from '../../shared/coupleGames';
import type {
  DirectChatMessage,
  FriendDashboardState,
  LiveRoomListing,
  PartyJoinRequest,
  PartyLobbyState,
} from '../../shared/social';
import type {
  ClientWsMessage,
  PlayerProfile,
  PublicRoomState,
  RoomSettings,
  ServerWsMessage,
} from '../../shared/types';
import { apiUrl, readJsonOrThrow, wsUrl } from '../utils/http';
import { soundEngine } from '../utils/sound';

export interface SessionState extends PlayerProfile {
  sessionToken: string;
  friendCode?: string;
}

export type SocketStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

const SESSION_STORAGE_KEY = 'wb_session_token';

function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveStoredToken(token: string): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, token);
  } catch {
    // Ignore storage restriction errors
  }
}

export function useWordBattle() {
  const [session, setSession] = useState<SessionState | null>(null);
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [coupleRoom, setCoupleRoom] = useState<PublicCoupleRoomState | null>(null);
  const [liveRooms, setLiveRooms] = useState<LiveRoomListing[]>([]);
  const [friendState, setFriendState] = useState<FriendDashboardState | null>(null);
  const [partyLobby, setPartyLobby] = useState<PartyLobbyState | null>(null);
  const [friendsPollFast, setFriendsPollFast] = useState(false);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [toast, setToast] = useState<{
    id: number;
    level: 'info' | 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const wsRef = useRef<WebSocket | null>(null);
  const wsOpenedOnceRef = useRef(false);
  const wsConnectTimeoutRef = useRef<number | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  const activeRoomKindRef = useRef<'word_battle' | 'couple_game'>('word_battle');
  const transportModeRef = useRef<'ws' | 'polling'>('ws');
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const pollIntervalRef = useRef<number | null>(null);
  const pollInFlightRef = useRef(false);
  const sessionRef = useRef<SessionState | null>(null);
  const sessionPromiseRef = useRef<Promise<SessionState> | null>(null);
  const prevTurnPlayerIdRef = useRef<string | null>(null);
  const handledJoinReqIdsRef = useRef<Set<string>>(new Set());
  const handledLaunchedLobbyRef = useRef<Set<string>>(new Set());
  const partyLobbyCodeRef = useRef<string | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    partyLobbyCodeRef.current = partyLobby?.lobbyCode ?? null;
  }, [partyLobby?.lobbyCode]);

  useEffect(() => {
    soundEngine.enabled = soundEnabled;
  }, [soundEnabled]);

  const showToast = useCallback(
    (level: 'info' | 'success' | 'warning' | 'error', message: string) => {
      const id = Date.now();
      setToast({ id, level, message });
      window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 4200);
    },
    []
  );

  const authFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    const token = sessionRef.current?.sessionToken ?? getStoredToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return fetch(apiUrl(url), {
      ...init,
      headers,
      credentials: 'include',
    });
  }, []);

  const ensureSession = useCallback(async (): Promise<SessionState> => {
    if (sessionRef.current) return sessionRef.current;
    if (sessionPromiseRef.current) return sessionPromiseRef.current;

    const pending = (async () => {
      const savedToken = getStoredToken();
      const headers: Record<string, string> = {};
      if (savedToken) {
        headers.Authorization = `Bearer ${savedToken}`;
      }
      const res = await fetch(apiUrl('/api/session'), {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const data = await readJsonOrThrow<SessionState>(res, 'Could not initialize player session.');
      saveStoredToken(data.sessionToken);
      sessionRef.current = data;
      setSession(data);
      return data;
    })().finally(() => {
      sessionPromiseRef.current = null;
    });

    sessionPromiseRef.current = pending;
    return pending;
  }, []);

  useEffect(() => {
    let cancelled = false;
    ensureSession().catch((err) => {
      if (!cancelled) {
        showToast('error', (err as Error).message);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ensureSession, showToast]);

  const applyRoomState = useCallback(
    (nextRoom: PublicRoomState) => {
      setRoom(nextRoom);
      const me = nextRoom.players.find((p) => p.userId === sessionRef.current?.userId);
      if (
        nextRoom.status === 'active' &&
        me &&
        nextRoom.currentPlayerId === me.id &&
        prevTurnPlayerIdRef.current !== me.id
      ) {
        soundEngine.playTurnAlert();
        showToast('info', 'Your turn! Reveal a hint, ask a question, or guess the word.');
      }
      prevTurnPlayerIdRef.current = nextRoom.currentPlayerId;
    },
    [showToast]
  );

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    pollInFlightRef.current = false;
  }, []);

  const closeSocketOnly = useCallback(() => {
    if (wsConnectTimeoutRef.current) {
      window.clearTimeout(wsConnectTimeoutRef.current);
      wsConnectTimeoutRef.current = null;
    }
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingIntervalRef.current) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const closeAllTransports = useCallback(() => {
    closeSocketOnly();
    stopPolling();
    setSocketStatus('disconnected');
  }, [closeSocketOnly, stopPolling]);

  const startHttpPolling = useCallback(() => {
    const code = activeRoomCodeRef.current;
    const kind = activeRoomKindRef.current;
    if (!code) return;

    transportModeRef.current = 'polling';
    closeSocketOnly();
    stopPolling();

    const pollOnce = async () => {
      if (!activeRoomCodeRef.current || activeRoomCodeRef.current !== code) return;
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        if (kind === 'couple_game') {
          const res = await authFetch(`/api/couple-rooms/${encodeURIComponent(code)}`);
          const data = await readJsonOrThrow<{ coupleRoom: PublicCoupleRoomState }>(
            res,
            'Could not sync couple game state'
          );
          if (activeRoomCodeRef.current === code) {
            setCoupleRoom(data.coupleRoom);
            setSocketStatus('connected');
          }
        } else {
          const res = await authFetch(`/api/rooms/${encodeURIComponent(code)}`);
          const data = await readJsonOrThrow<{ room: PublicRoomState }>(
            res,
            'Could not sync room state'
          );
          if (activeRoomCodeRef.current === code) {
            applyRoomState(data.room);
            setSocketStatus('connected');
          }
        }
      } catch {
        if (activeRoomCodeRef.current === code) {
          setSocketStatus('reconnecting');
        }
      } finally {
        pollInFlightRef.current = false;
      }
    };

    void pollOnce();
    pollIntervalRef.current = window.setInterval(() => {
      void pollOnce();
    }, 1200);
  }, [applyRoomState, authFetch, closeSocketOnly, stopPolling]);

  const connectToRoomSocket = useCallback(
    (
      roomCode: string,
      token: string,
      kind: 'word_battle' | 'couple_game' = 'word_battle',
      attempt = 0
    ) => {
      closeSocketOnly();
      stopPolling();
      activeRoomCodeRef.current = roomCode.toUpperCase();
      activeRoomKindRef.current = kind;
      transportModeRef.current = 'ws';
      wsOpenedOnceRef.current = false;
      setSocketStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl('/ws'));
      } catch {
        startHttpPolling();
        return;
      }
      wsRef.current = ws;

      wsConnectTimeoutRef.current = window.setTimeout(() => {
        if (!wsOpenedOnceRef.current && activeRoomCodeRef.current === roomCode.toUpperCase()) {
          startHttpPolling();
        }
      }, 2200);

      ws.onopen = () => {
        wsOpenedOnceRef.current = true;
        if (wsConnectTimeoutRef.current) {
          window.clearTimeout(wsConnectTimeoutRef.current);
          wsConnectTimeoutRef.current = null;
        }
        stopPolling();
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
            applyRoomState(msg.room);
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
        if (wsConnectTimeoutRef.current) {
          window.clearTimeout(wsConnectTimeoutRef.current);
          wsConnectTimeoutRef.current = null;
        }
        if (pingIntervalRef.current) {
          window.clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }

        if (!activeRoomCodeRef.current || !sessionRef.current) {
          setSocketStatus('disconnected');
          return;
        }

        if (!wsOpenedOnceRef.current) {
          startHttpPolling();
          return;
        }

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
      };
    },
    [applyRoomState, closeSocketOnly, showToast, startHttpPolling, stopPolling]
  );

  useEffect(() => {
    return () => {
      activeRoomCodeRef.current = null;
      closeAllTransports();
    };
  }, [closeAllTransports]);

  const sendActionViaHttp = useCallback(
    async (code: string, kind: 'word_battle' | 'couple_game', msg: ClientWsMessage) => {
      try {
        await ensureSession();
        if (kind === 'couple_game') {
          const res = await authFetch(`/api/couple-rooms/${encodeURIComponent(code)}/action`, {
            method: 'POST',
            body: JSON.stringify(msg),
          });
          const data = await readJsonOrThrow<{ coupleRoom: PublicCoupleRoomState }>(
            res,
            'Action failed'
          );
          if (activeRoomCodeRef.current === code) {
            setCoupleRoom(data.coupleRoom);
            setSocketStatus('connected');
          }
        } else {
          const res = await authFetch(`/api/rooms/${encodeURIComponent(code)}/action`, {
            method: 'POST',
            body: JSON.stringify(msg),
          });
          const data = await readJsonOrThrow<{ room: PublicRoomState }>(res, 'Action failed');
          if (activeRoomCodeRef.current === code) {
            applyRoomState(data.room);
            setSocketStatus('connected');
          }
        }
      } catch (err) {
        soundEngine.playError();
        showToast('error', (err as Error).message);
      }
    },
    [applyRoomState, authFetch, ensureSession, showToast]
  );

  const sendAction = useCallback(
    (msg: ClientWsMessage) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
        return true;
      }

      const code = activeRoomCodeRef.current;
      if (!code) {
        showToast('warning', 'Join a game room first.');
        return false;
      }

      void sendActionViaHttp(code, activeRoomKindRef.current, msg);
      return true;
    },
    [sendActionViaHttp, showToast]
  );

  const updateMyProfile = useCallback(
    async (updates: Partial<PlayerProfile>) => {
      await ensureSession();
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const data = await readJsonOrThrow<PlayerProfile>(res, 'Could not update profile');
      setSession((prev) => (prev ? { ...prev, ...data } : prev));
      return data;
    },
    [authFetch, ensureSession]
  );

  const createNewRoom = useCallback(
    async (profile: Partial<PlayerProfile>, settings: Partial<RoomSettings>) => {
      const activeSession = await ensureSession();
      const res = await authFetch('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ profile, settings }),
      });
      const data = await readJsonOrThrow<{ room: PublicRoomState }>(res, 'Could not create room');

      const createdRoom = data.room;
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
      setPartyLobby(null);
      setCoupleRoom(null);
      applyRoomState(createdRoom);
      connectToRoomSocket(createdRoom.roomCode, activeSession.sessionToken, 'word_battle');
      return createdRoom;
    },
    [applyRoomState, authFetch, connectToRoomSocket, ensureSession]
  );

  const createCoupleGameRoom = useCallback(
    async (
      gameId: CoupleGameId,
      totalRounds: number,
      profile?: Partial<PlayerProfile>,
      config?: Partial<CoupleRoomConfig>
    ) => {
      const activeSession = await ensureSession();
      const res = await authFetch('/api/couple-rooms', {
        method: 'POST',
        body: JSON.stringify({ gameId, totalRounds, profile, config }),
      });
      const data = await readJsonOrThrow<{ coupleRoom: PublicCoupleRoomState }>(
        res,
        'Could not create couple game room'
      );

      const createdCouple = data.coupleRoom;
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
      setPartyLobby(null);
      setRoom(null);
      setCoupleRoom(createdCouple);
      connectToRoomSocket(createdCouple.roomCode, activeSession.sessionToken, 'couple_game');
      return createdCouple;
    },
    [authFetch, connectToRoomSocket, ensureSession]
  );

  const joinExistingRoom = useCallback(
    async (roomCode: string, profile?: Partial<PlayerProfile>) => {
      const activeSession = await ensureSession();
      const res = await authFetch('/api/rooms/join-any', {
        method: 'POST',
        body: JSON.stringify({ roomCode: roomCode.trim().toUpperCase(), profile }),
      });
      const data = await readJsonOrThrow<
        | { kind: 'couple_game'; coupleRoom: PublicCoupleRoomState }
        | { kind: 'word_battle'; room: PublicRoomState }
      >(res, 'Could not join room');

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

      setPartyLobby(null);
      if (data.kind === 'couple_game') {
        const joinedCouple = data.coupleRoom;
        setRoom(null);
        setCoupleRoom(joinedCouple);
        connectToRoomSocket(joinedCouple.roomCode, activeSession.sessionToken, 'couple_game');
        return { kind: 'couple_game' as const, coupleRoom: joinedCouple };
      }

      const joinedRoom = data.room;
      setCoupleRoom(null);
      applyRoomState(joinedRoom);
      connectToRoomSocket(joinedRoom.roomCode, activeSession.sessionToken, 'word_battle');
      return { kind: 'word_battle' as const, room: joinedRoom };
    },
    [applyRoomState, authFetch, connectToRoomSocket, ensureSession]
  );

  const leaveRoom = useCallback(() => {
    activeRoomCodeRef.current = null;
    prevTurnPlayerIdRef.current = null;
    closeAllTransports();
    setRoom(null);
    setCoupleRoom(null);
  }, [closeAllTransports]);

  // --- Live Rooms Directory ---

  const refreshLiveRooms = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/live-rooms'));
      if (!res.ok) return;
      const data = await readJsonOrThrow<{ rooms: LiveRoomListing[] }>(res);
      setLiveRooms(data.rooms ?? []);
    } catch {
      // Ignore transient live-room fetch errors
    }
  }, []);

  // --- Friends, Join Requests & Shared Party Lobby ---

  const openPartyLobbyByCode = useCallback(
    async (lobbyCode: string) => {
      const res = await authFetch(`/api/party-lobbies/${encodeURIComponent(lobbyCode)}`);
      const data = await readJsonOrThrow<{ lobby: PartyLobbyState }>(res, 'Could not load shared lobby');
      activeRoomCodeRef.current = null;
      prevTurnPlayerIdRef.current = null;
      closeAllTransports();
      setRoom(null);
      setCoupleRoom(null);
      setPartyLobby(data.lobby);
      return data.lobby;
    },
    [authFetch, closeAllTransports]
  );

  const refreshFriendState = useCallback(async () => {
    if (!sessionRef.current) return;
    try {
      const res = await authFetch('/api/friends/state');
      if (!res.ok) return;
      const data = await readJsonOrThrow<FriendDashboardState>(res);
      setFriendState(data);

      // If any outgoing join request was just accepted by our friend, automatically load both into the shared lobby
      for (const req of data.outgoingJoinRequests) {
        if (
          req.status === 'accepted' &&
          req.lobbyCode &&
          !handledJoinReqIdsRef.current.has(req.id)
        ) {
          handledJoinReqIdsRef.current.add(req.id);
          if (partyLobbyCodeRef.current !== req.lobbyCode) {
            soundEngine.playTurnAlert();
            showToast('success', `${req.toDisplayName} accepted! Opening shared game lobby...`);
            void openPartyLobbyByCode(req.lobbyCode);
          }
        }
      }
    } catch {
      // Ignore transient friend state polling errors
    }
  }, [authFetch, openPartyLobbyByCode, showToast]);

  const sendFriendRequest = useCallback(
    async (query: string) => {
      await ensureSession();
      const res = await authFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ query }),
      });
      const data = await readJsonOrThrow<{ status: string; targetName: string }>(
        res,
        'Could not send friend request'
      );
      showToast(
        'success',
        data.status === 'auto_accepted'
          ? `You and ${data.targetName} are now friends!`
          : `Friend request sent to ${data.targetName}.`
      );
      await refreshFriendState();
      return data;
    },
    [authFetch, ensureSession, refreshFriendState, showToast]
  );

  const respondFriendRequest = useCallback(
    async (requestId: string, accept: boolean) => {
      const res = await authFetch('/api/friends/respond', {
        method: 'POST',
        body: JSON.stringify({ requestId, accept }),
      });
      const data = await readJsonOrThrow<{ accepted: boolean; friendName: string }>(
        res,
        'Could not update friend request'
      );
      showToast(
        data.accepted ? 'success' : 'info',
        data.accepted ? `${data.friendName} added to your friends!` : `Declined ${data.friendName}.`
      );
      await refreshFriendState();
      return data;
    },
    [authFetch, refreshFriendState, showToast]
  );

  const removeFriend = useCallback(
    async (friendUserId: string) => {
      const res = await authFetch(`/api/friends/${encodeURIComponent(friendUserId)}`, {
        method: 'DELETE',
      });
      await readJsonOrThrow<{ ok: boolean }>(res, 'Could not remove friend');
      showToast('info', 'Friend removed.');
      await refreshFriendState();
    },
    [authFetch, refreshFriendState, showToast]
  );

  const fetchFriendChat = useCallback(
    async (friendUserId: string): Promise<DirectChatMessage[]> => {
      await ensureSession();
      const res = await authFetch(`/api/friends/${encodeURIComponent(friendUserId)}/chat`);
      const data = await readJsonOrThrow<{ messages: DirectChatMessage[] }>(
        res,
        'Could not load chat messages'
      );
      return data.messages ?? [];
    },
    [authFetch, ensureSession]
  );

  const sendFriendChat = useCallback(
    async (friendUserId: string, text: string): Promise<DirectChatMessage[]> => {
      await ensureSession();
      const res = await authFetch(`/api/friends/${encodeURIComponent(friendUserId)}/chat`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      const data = await readJsonOrThrow<{ messages: DirectChatMessage[] }>(
        res,
        'Could not send chat message'
      );
      return data.messages ?? [];
    },
    [authFetch, ensureSession]
  );

  const requestJoinFriend = useCallback(
    async (friendUserId: string) => {
      await ensureSession();
      const res = await authFetch('/api/friends/join-request', {
        method: 'POST',
        body: JSON.stringify({ friendUserId }),
      });
      const data = await readJsonOrThrow<{ request: PartyJoinRequest }>(
        res,
        'Could not send join request'
      );
      showToast('info', `Join request sent to ${data.request.toDisplayName}! Waiting for acceptance...`);
      await refreshFriendState();
      return data.request;
    },
    [authFetch, ensureSession, refreshFriendState, showToast]
  );

  const respondJoinRequest = useCallback(
    async (requestId: string, accept: boolean) => {
      const res = await authFetch('/api/friends/join-respond', {
        method: 'POST',
        body: JSON.stringify({ requestId, accept }),
      });
      const data = await readJsonOrThrow<{ request: PartyJoinRequest; lobby: PartyLobbyState | null }>(
        res,
        'Could not respond to join request'
      );
      handledJoinReqIdsRef.current.add(requestId);
      if (accept && data.lobby) {
        activeRoomCodeRef.current = null;
        prevTurnPlayerIdRef.current = null;
        closeAllTransports();
        setRoom(null);
        setCoupleRoom(null);
        setPartyLobby(data.lobby);
        soundEngine.playTurnAlert();
        showToast('success', `Shared lobby opened with ${data.request.fromDisplayName}!`);
      } else {
        showToast('info', `Declined join request from ${data.request.fromDisplayName}.`);
      }
      await refreshFriendState();
      return data;
    },
    [authFetch, closeAllTransports, refreshFriendState, showToast]
  );

  const updatePartyLobby = useCallback(
    async (patch: {
      selectedKind?: 'word_battle' | 'couple_game';
      selectedCoupleGameId?: CoupleGameId;
      wordBattleSettings?: Partial<RoomSettings>;
      coupleTotalRounds?: number;
      coupleConfig?: Partial<CoupleRoomConfig>;
    }) => {
      if (!partyLobbyCodeRef.current) return;
      const res = await authFetch(
        `/api/party-lobbies/${encodeURIComponent(partyLobbyCodeRef.current)}/select`,
        {
          method: 'POST',
          body: JSON.stringify(patch),
        }
      );
      const data = await readJsonOrThrow<{ lobby: PartyLobbyState }>(res, 'Could not update lobby');
      setPartyLobby(data.lobby);
    },
    [authFetch]
  );

  const launchPartyLobby = useCallback(async () => {
    if (!partyLobbyCodeRef.current) return;
    const code = partyLobbyCodeRef.current;
    const res = await authFetch(`/api/party-lobbies/${encodeURIComponent(code)}/launch`, {
      method: 'POST',
    });
    const data = await readJsonOrThrow<
      | { lobby: PartyLobbyState; kind: 'word_battle'; room: PublicRoomState }
      | { lobby: PartyLobbyState; kind: 'couple_game'; coupleRoom: PublicCoupleRoomState }
    >(res, 'Could not launch game');

    const activeSession = await ensureSession();
    handledLaunchedLobbyRef.current.add(code);
    setPartyLobby(null);

    if (data.kind === 'couple_game') {
      setRoom(null);
      setCoupleRoom(data.coupleRoom);
      connectToRoomSocket(data.coupleRoom.roomCode, activeSession.sessionToken, 'couple_game');
    } else {
      setCoupleRoom(null);
      applyRoomState(data.room);
      connectToRoomSocket(data.room.roomCode, activeSession.sessionToken, 'word_battle');
    }
  }, [applyRoomState, authFetch, connectToRoomSocket, ensureSession]);

  const leavePartyLobby = useCallback(() => {
    setPartyLobby(null);
  }, []);

  // Presence heartbeat every 4s + immediate sync on state changes
  useEffect(() => {
    if (!session) return;
    const pushPresence = () => {
      let status: 'online' | 'in_lobby' | 'playing' = 'online';
      let currentGameTitle: string | null = null;
      let currentRoomCode: string | null = null;
      let currentRoomType: 'word_battle' | 'couple_game' | 'party_lobby' | null = null;

      if (partyLobby) {
        status = 'in_lobby';
        currentGameTitle = 'Shared Party Lobby';
        currentRoomCode = partyLobby.lobbyCode;
        currentRoomType = 'party_lobby';
      } else if (coupleRoom && coupleRoom.status !== 'completed') {
        status = coupleRoom.status === 'waiting' ? 'in_lobby' : 'playing';
        currentGameTitle = coupleRoom.gameTitle;
        currentRoomCode = coupleRoom.roomCode;
        currentRoomType = 'couple_game';
      } else if (room && room.status !== 'completed') {
        status = room.status === 'waiting' ? 'in_lobby' : 'playing';
        currentGameTitle = room.settings.categoryLabel
          ? `WORD BATTLE · ${room.settings.categoryLabel}`
          : 'WORD BATTLE';
        currentRoomCode = room.roomCode;
        currentRoomType = 'word_battle';
      }

      void authFetch('/api/presence', {
        method: 'POST',
        body: JSON.stringify({ status, currentGameTitle, currentRoomCode, currentRoomType }),
      }).catch(() => undefined);
    };

    pushPresence();
    const timer = window.setInterval(pushPresence, 4000);
    return () => window.clearInterval(timer);
  }, [
    authFetch,
    coupleRoom?.gameTitle,
    coupleRoom?.roomCode,
    coupleRoom?.status,
    partyLobby?.lobbyCode,
    room?.roomCode,
    room?.settings.categoryLabel,
    room?.status,
    session,
  ]);

  // Friend state polling (fast 1.2s when waiting on a join request or friends modal open, else 4s)
  const hasPendingOutgoingJoin = Boolean(
    friendState?.outgoingJoinRequests.some((r) => r.status === 'pending')
  );

  useEffect(() => {
    if (!session) return;
    void refreshFriendState();
    const intervalMs = friendsPollFast || hasPendingOutgoingJoin ? 1200 : 4000;
    const timer = window.setInterval(() => {
      void refreshFriendState();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [friendsPollFast, hasPendingOutgoingJoin, refreshFriendState, session]);

  // Shared Party Lobby live sync (auto-enters launched match when partner launches)
  useEffect(() => {
    const code = partyLobby?.lobbyCode;
    if (!code) return;
    let active = true;

    const syncLobby = async () => {
      try {
        const res = await authFetch(`/api/party-lobbies/${encodeURIComponent(code)}`);
        if (!res.ok || !active) return;
        const data = await readJsonOrThrow<{ lobby: PartyLobbyState }>(res);
        if (!active) return;

        if (
          data.lobby.launchedRoomCode &&
          data.lobby.launchedRoomKind &&
          !handledLaunchedLobbyRef.current.has(code)
        ) {
          handledLaunchedLobbyRef.current.add(code);
          await joinExistingRoom(data.lobby.launchedRoomCode);
          return;
        }
        setPartyLobby(data.lobby);
      } catch {
        // Ignore transient poll errors
      }
    };

    const timer = window.setInterval(() => {
      void syncLobby();
    }, 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authFetch, joinExistingRoom, partyLobby?.lobbyCode]);

  return {
    session,
    room,
    coupleRoom,
    liveRooms,
    friendState,
    partyLobby,
    socketStatus,
    toast,
    soundEnabled,
    setSoundEnabled,
    setFriendsPollFast,
    showToast,
    authFetch,
    updateMyProfile,
    createNewRoom,
    createCoupleGameRoom,
    joinExistingRoom,
    leaveRoom,
    sendAction,
    refreshLiveRooms,
    refreshFriendState,
    sendFriendRequest,
    respondFriendRequest,
    removeFriend,
    fetchFriendChat,
    sendFriendChat,
    requestJoinFriend,
    respondJoinRequest,
    updatePartyLobby,
    launchPartyLobby,
    leavePartyLobby,
  };
}
