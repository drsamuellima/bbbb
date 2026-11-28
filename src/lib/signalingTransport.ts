import {
  get,
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type Database,
  type Unsubscribe,
} from 'firebase/database';
import { getFirebaseDb, isFirebaseConfigured } from './firebaseConfig';
import type {
  AvailabilityStatus,
  ClientSignalingWsMessage,
  ServerSignalingWsMessage,
  SignalPayload,
  TransportMode,
  VoiceClipPayload,
  WalkieUserPresence,
} from '../../shared/walkieTypes';

export interface LocalIdentity {
  uid: string;
  code: string;
  displayName: string;
  avatarColor: string;
}

export interface TransportCallbacks {
  onModeChange: (mode: TransportMode, connected: boolean) => void;
  onFriendsChange: (friends: WalkieUserPresence[]) => void;
  onWebRtcSignal: (fromUid: string, payload: SignalPayload) => void;
  onVoiceClip: (clip: VoiceClipPayload) => void;
  onFriendError: (message: string) => void;
  onFriendAdded: (friendName: string) => void;
  onAppEvent?: (event: { type: 'room_updated' | 'chat_updated' | 'friends_updated'; roomCode?: string }) => void;
}

export interface SignalingTransport {
  readonly mode: TransportMode;
  connect(identity: LocalIdentity, status: AvailabilityStatus): void;
  updatePresence(patch: {
    displayName: string;
    avatarColor: string;
    status: AvailabilityStatus;
    isTalking: boolean;
    talkingToUid: string | null;
  }): void;
  addFriendByCode(targetCode: string): Promise<void>;
  removeFriend(targetUid: string): Promise<void>;
  sendWebRtcSignal(toUid: string, payload: SignalPayload): Promise<void>;
  sendVoiceClip(toUid: string | 'ALL', audioDataUrl: string, durationMs: number): Promise<void>;
  disconnect(): void;
}

class FirebaseRtdbTransport implements SignalingTransport {
  readonly mode: TransportMode = 'firebase-rtdb';
  private db: Database;
  private callbacks: TransportCallbacks;
  private identity: LocalIdentity | null = null;
  private status: AvailabilityStatus = 'available';
  private friendUids = new Set<string>();
  private friendUnsubs = new Map<string, Unsubscribe>();
  private friendPresenceMap = new Map<string, WalkieUserPresence>();
  private rootUnsubs: Unsubscribe[] = [];
  private connectedAt = Date.now();

  constructor(db: Database, callbacks: TransportCallbacks) {
    this.db = db;
    this.callbacks = callbacks;
  }

  connect(identity: LocalIdentity, status: AvailabilityStatus): void {
    this.disconnect();
    this.identity = identity;
    this.status = status;
    this.connectedAt = Date.now();

    const connectedRef = ref(this.db, '.info/connected');
    const presenceRef = ref(this.db, `presence/${identity.uid}`);
    const codeRef = ref(this.db, `codes/${identity.code}`);

    const unsubConn = onValue(connectedRef, (snap) => {
      const isConnected = snap.val() === true;
      this.callbacks.onModeChange('firebase-rtdb', isConnected);
      if (!isConnected) return;

      void onDisconnect(presenceRef).update({
        online: false,
        status: 'offline',
        isTalking: false,
        talkingToUid: null,
        lastSeen: serverTimestamp(),
      });

      void set(presenceRef, {
        uid: identity.uid,
        code: identity.code,
        displayName: identity.displayName,
        avatarColor: identity.avatarColor,
        online: true,
        status: this.status,
        isTalking: false,
        talkingToUid: null,
        lastSeen: Date.now(),
      });

      void set(codeRef, {
        uid: identity.uid,
        displayName: identity.displayName,
        updatedAt: Date.now(),
      });
    });
    this.rootUnsubs.push(unsubConn);

    // Watch friend list changes
    const friendsListRef = ref(this.db, `friends/${identity.uid}`);
    const unsubFriends = onValue(friendsListRef, (snap) => {
      const val = (snap.val() as Record<string, { uid: string }> | null) ?? {};
      const nextUids = new Set(Object.keys(val));

      // Remove unsubscribed friends
      for (const existingUid of Array.from(this.friendUids)) {
        if (!nextUids.has(existingUid)) {
          this.friendUids.delete(existingUid);
          this.friendUnsubs.get(existingUid)?.();
          this.friendUnsubs.delete(existingUid);
          this.friendPresenceMap.delete(existingUid);
        }
      }

      // Subscribe to new friends' presence
      for (const fid of nextUids) {
        if (!this.friendUids.has(fid)) {
          this.friendUids.add(fid);
          const fPresRef = ref(this.db, `presence/${fid}`);
          const unsubF = onValue(fPresRef, (fSnap) => {
            const p = fSnap.val() as WalkieUserPresence | null;
            if (p) {
              this.friendPresenceMap.set(fid, p);
              this.emitFriends();
            }
          });
          this.friendUnsubs.set(fid, unsubF);
        }
      }

      this.emitFriends();
    });
    this.rootUnsubs.push(unsubFriends);

    // Watch incoming WebRTC signals
    const signalsRef = ref(this.db, `signals/${identity.uid}`);
    const unsubSignals = onChildAdded(signalsRef, (snap) => {
      const val = snap.val() as { fromUid?: string; payload?: SignalPayload; createdAt?: number } | null;
      void remove(snap.ref);
      if (!val || !val.fromUid || !val.payload) return;
      if (val.createdAt && val.createdAt < this.connectedAt - 15_000) return;
      this.callbacks.onWebRtcSignal(val.fromUid, val.payload);
    });
    this.rootUnsubs.push(unsubSignals);

    // Watch incoming instant voice clips
    const clipsRef = ref(this.db, `voiceClips/${identity.uid}`);
    const unsubClips = onChildAdded(clipsRef, (snap) => {
      const clip = snap.val() as VoiceClipPayload | null;
      void remove(snap.ref);
      if (!clip || !clip.audioDataUrl) return;
      if (clip.createdAt && clip.createdAt < this.connectedAt - 15_000) return;
      this.callbacks.onVoiceClip(clip);
    });
    this.rootUnsubs.push(unsubClips);
  }

  private emitFriends(): void {
    const list = Array.from(this.friendPresenceMap.values()).sort(
      (a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName)
    );
    this.callbacks.onFriendsChange(list);
  }

  updatePresence(patch: {
    displayName: string;
    avatarColor: string;
    status: AvailabilityStatus;
    isTalking: boolean;
    talkingToUid: string | null;
  }): void {
    if (!this.identity) return;
    this.status = patch.status;
    this.identity = {
      ...this.identity,
      displayName: patch.displayName,
      avatarColor: patch.avatarColor,
    };
    const presenceRef = ref(this.db, `presence/${this.identity.uid}`);
    void update(presenceRef, {
      displayName: patch.displayName,
      avatarColor: patch.avatarColor,
      online: true,
      status: patch.status,
      isTalking: patch.isTalking,
      talkingToUid: patch.talkingToUid,
      lastSeen: Date.now(),
    });
  }

  async addFriendByCode(targetCodeRaw: string): Promise<void> {
    if (!this.identity) return;
    const code = targetCodeRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) {
      this.callbacks.onFriendError('Enter a valid walkie code.');
      return;
    }
    if (code === this.identity.code) {
      this.callbacks.onFriendError('That is your own walkie code.');
      return;
    }
    const codeSnap = await get(ref(this.db, `codes/${code}`));
    const entry = codeSnap.val() as { uid?: string; displayName?: string } | null;
    if (!entry?.uid) {
      this.callbacks.onFriendError(`No friend found with code ${code}.`);
      return;
    }
    const targetUid = entry.uid;
    await set(ref(this.db, `friends/${this.identity.uid}/${targetUid}`), {
      uid: targetUid,
      addedAt: Date.now(),
    });
    await set(ref(this.db, `friends/${targetUid}/${this.identity.uid}`), {
      uid: this.identity.uid,
      addedAt: Date.now(),
    });
    this.callbacks.onFriendAdded(entry.displayName || code);
  }

  async removeFriend(targetUid: string): Promise<void> {
    if (!this.identity) return;
    await remove(ref(this.db, `friends/${this.identity.uid}/${targetUid}`));
    await remove(ref(this.db, `friends/${targetUid}/${this.identity.uid}`));
  }

  async sendWebRtcSignal(toUid: string, payload: SignalPayload): Promise<void> {
    if (!this.identity) return;
    const targetRef = ref(this.db, `signals/${toUid}`);
    await push(targetRef, {
      fromUid: this.identity.uid,
      payload,
      createdAt: Date.now(),
    });
  }

  async sendVoiceClip(toUid: string | 'ALL', audioDataUrl: string, durationMs: number): Promise<void> {
    if (!this.identity) return;
    const targets = toUid === 'ALL' ? Array.from(this.friendUids) : [toUid];
    await Promise.all(
      targets.map((fid) =>
        push(ref(this.db, `voiceClips/${fid}`), {
          id: `${this.identity!.uid}-${Date.now()}`,
          fromUid: this.identity!.uid,
          fromName: this.identity!.displayName,
          fromColor: this.identity!.avatarColor,
          toUid,
          audioDataUrl,
          durationMs,
          createdAt: Date.now(),
        })
      )
    );
  }

  disconnect(): void {
    if (this.identity) {
      void update(ref(this.db, `presence/${this.identity.uid}`), {
        online: false,
        status: 'offline',
        isTalking: false,
        talkingToUid: null,
        lastSeen: Date.now(),
      });
    }
    this.rootUnsubs.forEach((u) => u());
    this.rootUnsubs = [];
    this.friendUnsubs.forEach((u) => u());
    this.friendUnsubs.clear();
    this.friendUids.clear();
    this.friendPresenceMap.clear();
  }
}

class WebSocketRelayTransport implements SignalingTransport {
  readonly mode: TransportMode = 'websocket-relay';
  private callbacks: TransportCallbacks;
  private ws: WebSocket | null = null;
  private identity: LocalIdentity | null = null;
  private status: AvailabilityStatus = 'available';
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private disposed = false;

  constructor(callbacks: TransportCallbacks) {
    this.callbacks = callbacks;
  }

  connect(identity: LocalIdentity, status: AvailabilityStatus): void {
    this.disposed = false;
    this.identity = identity;
    this.status = status;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.disposed || !this.identity) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (!this.identity) return;
      this.callbacks.onModeChange('websocket-relay', true);
      this.send({
        type: 'register',
        uid: this.identity.uid,
        code: this.identity.code,
        displayName: this.identity.displayName,
        avatarColor: this.identity.avatarColor,
        status: this.status,
      });

      if (this.pingTimer) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping' });
      }, 20_000);
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerSignalingWsMessage;
        if (msg.type === 'registered' || msg.type === 'friends_sync') {
          this.callbacks.onFriendsChange(msg.friends);
        } else if (msg.type === 'friend_added') {
          this.callbacks.onFriendAdded(msg.friend.displayName);
        } else if (msg.type === 'friend_error') {
          this.callbacks.onFriendError(msg.message);
        } else if (msg.type === 'webrtc_signal') {
          this.callbacks.onWebRtcSignal(msg.fromUid, msg.payload);
        } else if (msg.type === 'voice_clip') {
          this.callbacks.onVoiceClip(msg.clip);
        }
      } catch {
        // Ignore malformed server payload
      }
    });

    ws.addEventListener('close', () => {
      this.callbacks.onModeChange('websocket-relay', false);
      if (this.pingTimer) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.disposed) {
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 1500);
      }
    });
  }

  private send(msg: ClientSignalingWsMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  updatePresence(patch: {
    displayName: string;
    avatarColor: string;
    status: AvailabilityStatus;
    isTalking: boolean;
    talkingToUid: string | null;
  }): void {
    this.status = patch.status;
    if (this.identity) {
      this.identity = {
        ...this.identity,
        displayName: patch.displayName,
        avatarColor: patch.avatarColor,
      };
    }
    this.send({
      type: 'presence_update',
      ...patch,
    });
  }

  async addFriendByCode(targetCode: string): Promise<void> {
    this.send({ type: 'add_friend_by_code', targetCode });
  }

  async removeFriend(targetUid: string): Promise<void> {
    this.send({ type: 'remove_friend', targetUid });
  }

  async sendWebRtcSignal(toUid: string, payload: SignalPayload): Promise<void> {
    this.send({ type: 'webrtc_signal', toUid, payload });
  }

  async sendVoiceClip(toUid: string | 'ALL', audioDataUrl: string, durationMs: number): Promise<void> {
    this.send({ type: 'voice_clip', toUid, audioDataUrl, durationMs });
  }

  disconnect(): void {
    this.disposed = true;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export function createSignalingTransport(callbacks: TransportCallbacks): SignalingTransport {
  if (isFirebaseConfigured()) {
    const db = getFirebaseDb();
    if (db) {
      return new FirebaseRtdbTransport(db, callbacks);
    }
  }
  return new WebSocketRelayTransport(callbacks);
}
