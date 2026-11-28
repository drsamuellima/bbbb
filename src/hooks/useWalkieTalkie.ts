import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  playIncomingSquelch,
  playPttKeyDownChirp,
  playPttRogerBeep,
} from '../lib/audioSfx';
import {
  createSignalingTransport,
  type LocalIdentity,
  type SignalingTransport,
} from '../lib/signalingTransport';
import type {
  AvailabilityStatus,
  FriendView,
  SignalPayload,
  TransportMode,
  VoiceActivityEntry,
  VoiceClipPayload,
  WalkieUserPresence,
} from '../../shared/walkieTypes';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface PeerEntry {
  pc: RTCPeerConnection;
  outboundTrack: MediaStreamTrack | null;
  remoteAudioEl: HTMLAudioElement;
  remoteSource: MediaStreamAudioSourceNode | null;
  state: RTCPeerConnectionState;
  makingOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
}

export interface ActiveSpeakerInfo {
  uid: string;
  displayName: string;
  avatarColor: string;
  mode: 'webrtc-live' | 'voice-clip';
}

export interface UseWalkieTalkieOptions {
  identity: LocalIdentity | null;
  defaultStatus?: AvailabilityStatus;
  onAppEvent?: (event: { type: 'room_updated' | 'chat_updated' | 'friends_updated'; roomCode?: string }) => void;
}

export function useWalkieTalkie({
  identity,
  defaultStatus = 'available',
  onAppEvent,
}: UseWalkieTalkieOptions) {
  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [micError, setMicError] = useState<string | null>(null);
  const [speakerUnlocked, setSpeakerUnlocked] = useState(false);

  const [status, setStatus] = useState<AvailabilityStatus>(defaultStatus);
  const [transportMode, setTransportMode] = useState<TransportMode>('websocket-relay');
  const [isConnected, setIsConnected] = useState(false);

  const [rawFriends, setRawFriends] = useState<WalkieUserPresence[]>([]);
  const [peerStates, setPeerStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [selectedTargetUid, setSelectedTargetUid] = useState<string | 'ALL'>('ALL');

  const [isTalking, setIsTalking] = useState(false);
  const [talkingSeconds, setTalkingSeconds] = useState(0);
  const [playingClipSpeaker, setPlayingClipSpeaker] = useState<ActiveSpeakerInfo | null>(null);
  const [activityLog, setActivityLog] = useState<VoiceActivityEntry[]>([]);
  const [friendFeedback, setFriendFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [waveformBars, setWaveformBars] = useState<number[]>(() => Array(28).fill(0.06));
  const [audioLevel, setAudioLevel] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteAnalyserRef = useRef<AnalyserNode | null>(null);
  const transportRef = useRef<SignalingTransport | null>(null);
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const talkStartRef = useRef<number>(0);
  const talkTimerRef = useRef<number | null>(null);
  const statusRef = useRef<AvailabilityStatus>(status);
  const isTalkingRef = useRef<boolean>(false);
  const selectedTargetRef = useRef<string | 'ALL'>('ALL');
  const identityRef = useRef<LocalIdentity | null>(identity);
  const rawFriendsRef = useRef<WalkieUserPresence[]>([]);
  const clipAudioRef = useRef<HTMLAudioElement | null>(null);
  const clipQueueRef = useRef<VoiceClipPayload[]>([]);
  const isPlayingClipRef = useRef(false);
  const onAppEventRef = useRef(onAppEvent);

  statusRef.current = status;
  isTalkingRef.current = isTalking;
  selectedTargetRef.current = selectedTargetUid;
  identityRef.current = identity;
  rawFriendsRef.current = rawFriends;
  onAppEventRef.current = onAppEvent;

  const ensureAudioContext = useCallback(async (): Promise<AudioContext | null> => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }
    if (!remoteAnalyserRef.current) {
      const analyser = audioCtxRef.current.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      remoteAnalyserRef.current = analyser;
    }
    try {
      const buf = audioCtxRef.current.createBuffer(1, 1, 22050);
      const src = audioCtxRef.current.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtxRef.current.destination);
      src.start(0);
      setSpeakerUnlocked(true);
    } catch {
      // Non-fatal
    }
    return audioCtxRef.current;
  }, []);

  const requestMicAndUnlockAudio = useCallback(async (): Promise<boolean> => {
    setMicError(null);
    await ensureAudioContext();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicPermission('unsupported');
      setMicError('This browser does not support microphone capture. You can still listen to friends.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      stream.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      micStreamRef.current = stream;

      const ctx = await ensureAudioContext();
      if (ctx) {
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.72;
        src.connect(analyser);
        localAnalyserRef.current = analyser;
      }

      const baseTrack = stream.getAudioTracks()[0];
      if (baseTrack) {
        for (const [, entry] of peersRef.current) {
          if (!entry.outboundTrack) {
            const peerTrack = baseTrack.clone();
            peerTrack.enabled = false;
            entry.outboundTrack = peerTrack;
            entry.pc.addTrack(peerTrack, stream);
          }
        }
      }

      setMicPermission('granted');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone access denied.';
      setMicPermission('denied');
      setMicError(
        msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')
          ? 'Microphone permission was blocked. Enable mic access in your browser settings to talk.'
          : `Could not access microphone: ${msg}`
      );
      return false;
    }
  }, [ensureAudioContext]);

  const unlockSpeakerOnly = useCallback(async () => {
    await ensureAudioContext();
  }, [ensureAudioContext]);

  const playNextClipInQueue = useCallback(async () => {
    if (isPlayingClipRef.current) return;
    const nextClip = clipQueueRef.current.shift();
    if (!nextClip) {
      setPlayingClipSpeaker(null);
      return;
    }

    if (statusRef.current === 'dnd') {
      isPlayingClipRef.current = false;
      void playNextClipInQueue();
      return;
    }

    isPlayingClipRef.current = true;
    setPlayingClipSpeaker({
      uid: nextClip.fromUid,
      displayName: nextClip.fromName,
      avatarColor: nextClip.fromColor,
      mode: 'voice-clip',
    });

    const ctx = await ensureAudioContext();
    playIncomingSquelch(ctx);

    const audioEl = new Audio(nextClip.audioDataUrl);
    audioEl.crossOrigin = 'anonymous';
    clipAudioRef.current = audioEl;

    if (ctx && remoteAnalyserRef.current) {
      try {
        const source = ctx.createMediaElementSource(audioEl);
        source.connect(remoteAnalyserRef.current);
        source.connect(ctx.destination);
      } catch {
        // Fallback: direct audio element output
      }
    }

    const finish = () => {
      clipAudioRef.current = null;
      isPlayingClipRef.current = false;
      setPlayingClipSpeaker(null);
      void playNextClipInQueue();
    };

    audioEl.addEventListener('ended', finish, { once: true });
    audioEl.addEventListener('error', finish, { once: true });

    try {
      await audioEl.play();
    } catch {
      setSpeakerUnlocked(false);
      finish();
    }
  }, [ensureAudioContext]);

  const replayActivityEntry = useCallback(
    async (entry: VoiceActivityEntry) => {
      if (!entry.audioDataUrl || !identityRef.current) return;
      await ensureAudioContext();
      clipQueueRef.current.unshift({
        id: entry.id,
        fromUid: entry.peerUid,
        fromName: entry.peerName,
        fromColor: entry.peerColor,
        toUid: identityRef.current.uid,
        audioDataUrl: entry.audioDataUrl,
        durationMs: entry.durationMs,
        createdAt: entry.createdAt,
      });
      void playNextClipInQueue();
    },
    [ensureAudioContext, playNextClipInQueue]
  );

  const ensurePeerConnection = useCallback((friendUid: string): PeerEntry => {
    const existing = peersRef.current.get(friendUid);
    if (existing) return existing;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    const remoteAudioEl = document.createElement('audio');
    remoteAudioEl.autoplay = true;
    remoteAudioEl.setAttribute('playsinline', 'true');
    remoteAudioEl.muted = statusRef.current === 'dnd';

    const entry: PeerEntry = {
      pc,
      outboundTrack: null,
      remoteAudioEl,
      remoteSource: null,
      state: pc.connectionState,
      makingOffer: false,
      pendingIce: [],
    };

    const micStream = micStreamRef.current;
    const baseTrack = micStream?.getAudioTracks()[0];
    if (micStream && baseTrack) {
      const peerTrack = baseTrack.clone();
      peerTrack.enabled = false;
      entry.outboundTrack = peerTrack;
      pc.addTrack(peerTrack, micStream);
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void transportRef.current?.sendWebRtcSignal(friendUid, {
          kind: 'ice',
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      entry.state = pc.connectionState;
      setPeerStates((prev) => ({ ...prev, [friendUid]: pc.connectionState }));
    };

    pc.onnegotiationneeded = async () => {
      const me = identityRef.current;
      if (!me || me.uid <= friendUid) return;
      try {
        entry.makingOffer = true;
        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          await transportRef.current?.sendWebRtcSignal(friendUid, {
            kind: 'offer',
            sdp: pc.localDescription.toJSON(),
          });
        }
      } catch {
        // Non-fatal
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.ontrack = async (event) => {
      const [remoteStream] = event.streams;
      if (!remoteStream) return;
      entry.remoteAudioEl.srcObject = remoteStream;
      entry.remoteAudioEl.muted = statusRef.current === 'dnd';

      const ctx = audioCtxRef.current;
      if (ctx && remoteAnalyserRef.current && !entry.remoteSource) {
        try {
          const src = ctx.createMediaStreamSource(remoteStream);
          src.connect(remoteAnalyserRef.current);
          entry.remoteSource = src;
        } catch {
          // Non-fatal
        }
      }

      try {
        await entry.remoteAudioEl.play();
      } catch {
        setSpeakerUnlocked(false);
      }
    };

    peersRef.current.set(friendUid, entry);
    return entry;
  }, []);

  const handleWebRtcSignal = useCallback(
    async (fromUid: string, payload: SignalPayload) => {
      const me = identityRef.current;
      if (!me) return;
      const entry = ensurePeerConnection(fromUid);
      const { pc } = entry;

      try {
        if (payload.kind === 'offer') {
          const polite = me.uid < fromUid;
          const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
          if (offerCollision && !polite) return;
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          for (const cand of entry.pendingIce.splice(0)) {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) {
            await transportRef.current?.sendWebRtcSignal(fromUid, {
              kind: 'answer',
              sdp: pc.localDescription.toJSON(),
            });
          }
        } else if (payload.kind === 'answer') {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            for (const cand of entry.pendingIce.splice(0)) {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            }
          }
        } else if (payload.kind === 'ice') {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } else {
            entry.pendingIce.push(payload.candidate);
          }
        }
      } catch {
        // Ignore transient SDP/ICE races
      }
    },
    [ensurePeerConnection]
  );

  // Connect signaling transport once identity is ready
  const connectedUid = identity?.uid ?? null;
  useEffect(() => {
    if (!connectedUid || !identityRef.current) return;

    const transport = createSignalingTransport({
      onModeChange: (mode, connected) => {
        setTransportMode(mode);
        setIsConnected(connected);
      },
      onFriendsChange: (friends) => {
        setRawFriends(friends);
      },
      onWebRtcSignal: (fromUid, payload) => {
        void handleWebRtcSignal(fromUid, payload);
      },
      onVoiceClip: (clip) => {
        const muted = statusRef.current === 'dnd';
        setActivityLog((prev) => [
          {
            id: clip.id,
            direction: 'incoming',
            peerUid: clip.fromUid,
            peerName: clip.fromName,
            peerColor: clip.fromColor,
            mode: 'voice-clip',
            durationMs: clip.durationMs,
            createdAt: clip.createdAt,
            missedBecauseDnd: muted,
            audioDataUrl: clip.audioDataUrl,
          },
          ...prev.slice(0, 19),
        ]);

        if (!muted) {
          clipQueueRef.current.push(clip);
          void playNextClipInQueue();
        }
      },
      onFriendError: (text) => {
        setFriendFeedback({ type: 'err', text });
      },
      onFriendAdded: (friendName) => {
        setFriendFeedback({ type: 'ok', text: `Connected with ${friendName}!` });
      },
      onAppEvent: (ev) => {
        onAppEventRef.current?.(ev);
      },
    });

    transportRef.current = transport;
    transport.connect(identityRef.current, statusRef.current);

    return () => {
      transport.disconnect();
      transportRef.current = null;
      for (const [, entry] of peersRef.current) {
        entry.pc.close();
        entry.remoteAudioEl.srcObject = null;
      }
      peersRef.current.clear();
    };
  }, [connectedUid, handleWebRtcSignal, playNextClipInQueue]);

  // Push profile name/color updates to transport
  useEffect(() => {
    if (!identity || !transportRef.current) return;
    transportRef.current.updatePresence({
      displayName: identity.displayName,
      avatarColor: identity.avatarColor,
      status: statusRef.current,
      isTalking: isTalkingRef.current,
      talkingToUid: selectedTargetRef.current === 'ALL' ? null : selectedTargetRef.current,
    });
  }, [identity?.displayName, identity?.avatarColor]);

  // Maintain WebRTC connections for online friends
  useEffect(() => {
    if (!identity) return;
    const onlineIds = new Set(rawFriends.filter((f) => f.online).map((f) => f.uid));

    for (const [uid, entry] of peersRef.current) {
      if (!onlineIds.has(uid)) {
        entry.pc.close();
        entry.remoteAudioEl.srcObject = null;
        peersRef.current.delete(uid);
      }
    }

    for (const friend of rawFriends) {
      if (!friend.online) continue;
      const entry = ensurePeerConnection(friend.uid);
      if (
        identity.uid > friend.uid &&
        entry.pc.signalingState === 'stable' &&
        !entry.makingOffer &&
        entry.state === 'new'
      ) {
        entry.makingOffer = true;
        void entry.pc
          .createOffer({ offerToReceiveAudio: true })
          .then((offer) => entry.pc.setLocalDescription(offer))
          .then(() => {
            if (entry.pc.localDescription) {
              return transportRef.current?.sendWebRtcSignal(friend.uid, {
                kind: 'offer',
                sdp: entry.pc.localDescription.toJSON(),
              });
            }
          })
          .catch(() => {})
          .finally(() => {
            entry.makingOffer = false;
          });
      }
    }
  }, [rawFriends, identity, ensurePeerConnection]);

  useEffect(() => {
    const isDnd = status === 'dnd';
    for (const [, entry] of peersRef.current) {
      entry.remoteAudioEl.muted = isDnd;
    }
    if (isDnd && clipAudioRef.current) {
      clipAudioRef.current.pause();
      clipAudioRef.current = null;
      isPlayingClipRef.current = false;
      setPlayingClipSpeaker(null);
    }
  }, [status]);

  const liveTalkingFriend = useMemo<ActiveSpeakerInfo | null>(() => {
    if (status === 'dnd' || !identity) return null;
    const talking = rawFriends.find(
      (f) =>
        f.online &&
        f.isTalking &&
        (f.talkingToUid === null || f.talkingToUid === identity.uid)
    );
    if (!talking) return null;
    return {
      uid: talking.uid,
      displayName: talking.displayName,
      avatarColor: talking.avatarColor,
      mode: 'webrtc-live',
    };
  }, [rawFriends, identity, status]);

  const activeSpeaker = playingClipSpeaker ?? liveTalkingFriend;

  const prevLiveSpeakerUidRef = useRef<string | null>(null);
  useEffect(() => {
    const currentUid = liveTalkingFriend?.uid ?? null;
    if (currentUid && currentUid !== prevLiveSpeakerUidRef.current && statusRef.current === 'available') {
      playIncomingSquelch(audioCtxRef.current);
      setActivityLog((prev) => [
        {
          id: `live-${currentUid}-${Date.now()}`,
          direction: 'incoming',
          peerUid: liveTalkingFriend!.uid,
          peerName: liveTalkingFriend!.displayName,
          peerColor: liveTalkingFriend!.avatarColor,
          mode: 'webrtc-live',
          durationMs: 0,
          createdAt: Date.now(),
        },
        ...prev.slice(0, 19),
      ]);
    }
    prevLiveSpeakerUidRef.current = currentUid;
  }, [liveTalkingFriend]);

  useEffect(() => {
    let rafId = 0;
    const dataArray = new Uint8Array(64);

    const tick = () => {
      const activeAnalyser = isTalkingRef.current
        ? localAnalyserRef.current
        : remoteAnalyserRef.current;

      const isActiveAudio = isTalkingRef.current || Boolean(activeSpeaker);

      if (activeAnalyser && isActiveAudio) {
        activeAnalyser.getByteFrequencyData(dataArray);
        const bars: number[] = [];
        let sum = 0;
        const barCount = 28;
        for (let i = 0; i < barCount; i++) {
          const bin = Math.min(dataArray.length - 1, Math.floor((i / barCount) * 32));
          const val = dataArray[bin] / 255;
          sum += val;
          bars.push(Math.max(0.12, Math.min(1, val * 1.35)));
        }
        setWaveformBars(bars);
        setAudioLevel(sum / barCount);
      } else {
        setWaveformBars((prev) => {
          const settled = prev.every((v) => v <= 0.065);
          if (settled) return prev;
          return prev.map((v) => Math.max(0.06, v * 0.8));
        });
        setAudioLevel((prev) => (prev < 0.01 ? 0 : prev * 0.75));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeSpeaker]);

  const toggleAvailability = useCallback(() => {
    setStatus((prev) => {
      const next: AvailabilityStatus = prev === 'available' ? 'dnd' : 'available';
      if (identityRef.current) {
        transportRef.current?.updatePresence({
          displayName: identityRef.current.displayName,
          avatarColor: identityRef.current.avatarColor,
          status: next,
          isTalking: isTalkingRef.current,
          talkingToUid: selectedTargetRef.current === 'ALL' ? null : selectedTargetRef.current,
        });
      }
      return next;
    });
  }, []);

  const startTalking = useCallback(async () => {
    if (isTalkingRef.current || !identityRef.current) return;
    const ctx = await ensureAudioContext();

    if (!micStreamRef.current) {
      const ok = await requestMicAndUnlockAudio();
      if (!ok) return;
    }

    isTalkingRef.current = true;
    setIsTalking(true);
    setTalkingSeconds(0);
    talkStartRef.current = Date.now();
    playPttKeyDownChirp(ctx);

    if (talkTimerRef.current) window.clearInterval(talkTimerRef.current);
    talkTimerRef.current = window.setInterval(() => {
      setTalkingSeconds(Math.floor((Date.now() - talkStartRef.current) / 1000));
    }, 250);

    const target = selectedTargetRef.current;
    for (const [uid, entry] of peersRef.current) {
      if (entry.outboundTrack) {
        const friend = rawFriendsRef.current.find((f) => f.uid === uid);
        const friendAccepting = friend && friend.online && friend.status !== 'dnd';
        const targeted = target === 'ALL' || target === uid;
        entry.outboundTrack.enabled = Boolean(friendAccepting && targeted);
      }
    }

    transportRef.current?.updatePresence({
      displayName: identityRef.current.displayName,
      avatarColor: identityRef.current.avatarColor,
      status: statusRef.current,
      isTalking: true,
      talkingToUid: target === 'ALL' ? null : target,
    });

    if (micStreamRef.current && typeof MediaRecorder !== 'undefined') {
      try {
        recordedChunksRef.current = [];
        const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
        const recorder = preferredMime
          ? new MediaRecorder(micStreamRef.current, { mimeType: preferredMime })
          : new MediaRecorder(micStreamRef.current);
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
        };
        recorder.start(120);
        mediaRecorderRef.current = recorder;
      } catch {
        mediaRecorderRef.current = null;
      }
    }
  }, [ensureAudioContext, requestMicAndUnlockAudio]);

  const stopTalking = useCallback(() => {
    if (!isTalkingRef.current || !identityRef.current) return;
    isTalkingRef.current = false;
    setIsTalking(false);

    if (talkTimerRef.current) {
      window.clearInterval(talkTimerRef.current);
      talkTimerRef.current = null;
    }

    playPttRogerBeep(audioCtxRef.current);

    for (const [, entry] of peersRef.current) {
      if (entry.outboundTrack) {
        entry.outboundTrack.enabled = false;
      }
    }

    const durationMs = Math.max(200, Date.now() - talkStartRef.current);
    const target = selectedTargetRef.current;

    transportRef.current?.updatePresence({
      displayName: identityRef.current.displayName,
      avatarColor: identityRef.current.avatarColor,
      status: statusRef.current,
      isTalking: false,
      talkingToUid: null,
    });

    const targetFriends = rawFriendsRef.current.filter(
      (f) => f.online && f.status !== 'dnd' && (target === 'ALL' || f.uid === target)
    );
    const peerNeedsClipFallback = targetFriends.filter((f) => {
      const p = peersRef.current.get(f.uid);
      return !p || p.state !== 'connected';
    });

    const targetLabel =
      target === 'ALL'
        ? targetFriends.length > 0
          ? `All Online (${targetFriends.length})`
          : 'Open Channel'
        : rawFriendsRef.current.find((f) => f.uid === target)?.displayName ?? 'Friend';

    const targetColor =
      target === 'ALL'
        ? '#FF441F'
        : rawFriendsRef.current.find((f) => f.uid === target)?.avatarColor ?? '#FF441F';

    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;

    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        recordedChunksRef.current = [];
        if (blob.size < 400 || durationMs < 240) return;

        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) return;

          if (peerNeedsClipFallback.length > 0) {
            if (target === 'ALL' && peerNeedsClipFallback.length === targetFriends.length) {
              void transportRef.current?.sendVoiceClip('ALL', dataUrl, durationMs);
            } else {
              for (const f of peerNeedsClipFallback) {
                void transportRef.current?.sendVoiceClip(f.uid, dataUrl, durationMs);
              }
            }
          }

          setActivityLog((prev) => [
            {
              id: `out-${Date.now()}`,
              direction: 'outgoing',
              peerUid: target,
              peerName: targetLabel,
              peerColor: targetColor,
              mode:
                peerNeedsClipFallback.length === 0 && targetFriends.length > 0
                  ? 'webrtc-live'
                  : 'voice-clip',
              durationMs,
              createdAt: Date.now(),
              audioDataUrl: dataUrl,
            },
            ...prev.slice(0, 19),
          ]);
        };
        reader.readAsDataURL(blob);
      };
      try {
        recorder.stop();
      } catch {
        // Ignore stop race
      }
    } else if (targetFriends.length > 0) {
      setActivityLog((prev) => [
        {
          id: `out-${Date.now()}`,
          direction: 'outgoing',
          peerUid: target,
          peerName: targetLabel,
          peerColor: targetColor,
          mode: 'webrtc-live',
          durationMs,
          createdAt: Date.now(),
        },
        ...prev.slice(0, 19),
      ]);
    }
  }, []);

  const addFriendByCode = useCallback(async (code: string) => {
    setFriendFeedback(null);
    await transportRef.current?.addFriendByCode(code);
  }, []);

  const removeFriend = useCallback(async (uid: string) => {
    await transportRef.current?.removeFriend(uid);
    if (selectedTargetRef.current === uid) {
      setSelectedTargetUid('ALL');
    }
  }, []);

  const friends: FriendView[] = useMemo(() => {
    return rawFriends.map((f) => ({
      uid: f.uid,
      code: f.code,
      displayName: f.displayName,
      avatarColor: f.avatarColor,
      addedAt: f.lastSeen,
      online: f.online,
      status: f.status,
      isTalking: f.isTalking,
      talkingToUid: f.talkingToUid,
      lastSeen: f.lastSeen,
      webrtcState: peerStates[f.uid] ?? 'idle',
    }));
  }, [rawFriends, peerStates]);

  const onlineAvailableFriends = useMemo(
    () => friends.filter((f) => f.online && f.status !== 'dnd'),
    [friends]
  );

  return {
    micPermission,
    micError,
    speakerUnlocked,
    requestMicAndUnlockAudio,
    unlockSpeakerOnly,
    status,
    toggleAvailability,
    transportMode,
    isConnected,
    friends,
    onlineAvailableFriends,
    selectedTargetUid,
    setSelectedTargetUid,
    isTalking,
    talkingSeconds,
    startTalking,
    stopTalking,
    activeSpeaker,
    waveformBars,
    audioLevel,
    activityLog,
    replayActivityEntry,
    addFriendByCode,
    removeFriend,
    friendFeedback,
    clearFriendFeedback: () => setFriendFeedback(null),
  };
}
