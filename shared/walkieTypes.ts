export type AvailabilityStatus = 'available' | 'dnd' | 'offline';

export type TransportMode = 'firebase-rtdb' | 'websocket-relay';

export interface WalkieUserPresence {
  uid: string;
  code: string;
  displayName: string;
  avatarColor: string;
  online: boolean;
  status: AvailabilityStatus;
  isTalking: boolean;
  talkingToUid: string | null; // null when broadcasting to all friends, or specific friend uid
  lastSeen: number;
  friendshipStrength?: number; // 0..100 computed from interaction frequency
  interactionCount?: number;
}

export interface FriendRecord {
  uid: string;
  code: string;
  displayName: string;
  avatarColor: string;
  addedAt: number;
}

export interface FriendView extends FriendRecord {
  online: boolean;
  status: AvailabilityStatus;
  isTalking: boolean;
  talkingToUid: string | null;
  lastSeen: number;
  webrtcState: RTCPeerConnectionState | 'idle';
  friendshipStrength: number;
  interactionCount: number;
  spatialPan: number; // -1 (left) to +1 (right), 0 when spatial off
}

export type SignalPayload =
  | { kind: 'offer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'answer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'ice'; candidate: RTCIceCandidateInit };

export interface WebRtcSignalMessage {
  id: string;
  fromUid: string;
  toUid: string;
  type: SignalPayload['kind'];
  payload: SignalPayload;
  createdAt: number;
}

export interface VoiceClipPayload {
  id: string;
  fromUid: string;
  fromName: string;
  fromColor: string;
  toUid: string | 'ALL';
  audioDataUrl: string;
  durationMs: number;
  createdAt: number;
}

export interface VoiceActivityEntry {
  id: string;
  direction: 'incoming' | 'outgoing';
  peerUid: string;
  peerName: string;
  peerColor: string;
  mode: 'webrtc-live' | 'voice-clip';
  durationMs: number;
  createdAt: number;
  missedBecauseDnd?: boolean;
  audioDataUrl?: string;
}

export type ClientSignalingWsMessage =
  | { type: 'ping' }
  | {
      type: 'register';
      uid: string;
      code: string;
      displayName: string;
      avatarColor: string;
      status: AvailabilityStatus;
    }
  | {
      type: 'presence_update';
      displayName: string;
      avatarColor: string;
      status: AvailabilityStatus;
      isTalking: boolean;
      talkingToUid: string | null;
    }
  | { type: 'add_friend_by_code'; targetCode: string }
  | { type: 'remove_friend'; targetUid: string }
  | { type: 'webrtc_signal'; toUid: string; payload: SignalPayload }
  | {
      type: 'voice_clip';
      toUid: string | 'ALL';
      audioDataUrl: string;
      durationMs: number;
    };

export type ServerSignalingWsMessage =
  | { type: 'pong' }
  | { type: 'registered'; uid: string; friends: WalkieUserPresence[] }
  | { type: 'friends_sync'; friends: WalkieUserPresence[] }
  | { type: 'friend_added'; friend: WalkieUserPresence }
  | { type: 'friend_error'; message: string }
  | { type: 'webrtc_signal'; fromUid: string; payload: SignalPayload }
  | { type: 'voice_clip'; clip: VoiceClipPayload };
