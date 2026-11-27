import { useEffect, useRef, useState } from 'react';
import { CalendarHeart, Check, Heart, MessageCircle, Send, UserPlus, X } from 'lucide-react';
import type { RoomChatMessage, RoomRelationshipSnapshot } from '../../shared/social';
import { getAvatarImage } from '../utils/avatars';
import { soundEngine } from '../utils/sound';
import { calculateDaysTogether } from './CoupleProfileCard';

interface InGameSocialPanelProps {
  roomCode: string;
  currentUserId: string;
  partnerCount: number;
  scoreSignature?: string;
  fetchRoomRelationship: (roomCode: string) => Promise<RoomRelationshipSnapshot | null>;
  fetchRoomChat: (roomCode: string) => Promise<RoomChatMessage[]>;
  sendRoomChat: (roomCode: string, text: string, kind?: 'text' | 'emote') => Promise<RoomChatMessage[]>;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onSendCoupleRequest: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
  onExternalEmote?: (emoji: string) => void;
}

const QUICK_EMOTES = ['❤️', '🔥', '😂', '👏'];

export function InGameSocialPanel({
  roomCode,
  currentUserId,
  partnerCount,
  scoreSignature = '',
  fetchRoomRelationship,
  fetchRoomChat,
  sendRoomChat,
  onSendFriendRequest,
  onSendCoupleRequest,
  onExternalEmote,
}: InGameSocialPanelProps) {
  const [relationship, setRelationship] = useState<RoomRelationshipSnapshot | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [sending, setSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [coupleFormOpen, setCoupleFormOpen] = useState(false);
  const [metDate, setMetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [busySocial, setBusySocial] = useState(false);
  const [floatingEmote, setFloatingEmote] = useState<{ id: string; emoji: string; name: string } | null>(
    null
  );

  const lastSeenMsgIdRef = useRef<string | null>(null);
  const lastEmoteIdRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Sync partner relationship + live Couple Pool score
  useEffect(() => {
    let active = true;
    const syncRel = async () => {
      try {
        const snap = await fetchRoomRelationship(roomCode);
        if (active && snap) setRelationship(snap);
      } catch {
        // Ignore transient sync errors
      }
    };
    void syncRel();
    const timer = window.setInterval(() => {
      void syncRel();
    }, 3500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [roomCode, partnerCount, scoreSignature, fetchRoomRelationship]);

  // Poll live Room Chat & Quick Emotes
  useEffect(() => {
    let active = true;
    const syncChat = async () => {
      try {
        const list = await fetchRoomChat(roomCode);
        if (!active) return;
        setMessages(list);

        const newest = list[list.length - 1];
        if (newest) {
          if (newest.kind === 'emote' && newest.id !== lastEmoteIdRef.current) {
            lastEmoteIdRef.current = newest.id;
            const age = Date.now() - Date.parse(newest.createdAt);
            if (age < 5500) {
              setFloatingEmote({ id: newest.id, emoji: newest.text, name: newest.senderName });
              window.setTimeout(() => {
                setFloatingEmote((curr) => (curr?.id === newest.id ? null : curr));
              }, 2600);
            }
          }

          if (!chatOpen && newest.id !== lastSeenMsgIdRef.current && newest.senderUserId !== currentUserId) {
            const lastSeenIdx = lastSeenMsgIdRef.current
              ? list.findIndex((m) => m.id === lastSeenMsgIdRef.current)
              : -1;
            const newIncoming = list
              .slice(lastSeenIdx + 1)
              .filter((m) => m.senderUserId !== currentUserId && m.kind !== 'emote').length;
            if (newIncoming > 0) setUnreadCount((c) => Math.max(c, newIncoming));
          } else if (chatOpen) {
            lastSeenMsgIdRef.current = newest.id;
            setUnreadCount(0);
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    };

    void syncChat();
    const timer = window.setInterval(() => {
      void syncChat();
    }, chatOpen ? 1600 : 3200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [roomCode, chatOpen, currentUserId, fetchRoomChat]);

  useEffect(() => {
    if (chatOpen) {
      setUnreadCount(0);
      const newest = messages[messages.length - 1];
      if (newest) lastSeenMsgIdRef.current = newest.id;
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatOpen, messages.length]);

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!chatText.trim() || sending) return;
    const text = chatText.trim();
    setChatText('');
    setSending(true);
    try {
      const updated = await sendRoomChat(roomCode, text, 'text');
      setMessages(updated);
      const newest = updated[updated.length - 1];
      if (newest) lastSeenMsgIdRef.current = newest.id;
    } finally {
      setSending(false);
    }
  }

  async function handleEmote(emoji: string) {
    soundEngine.playTap();
    onExternalEmote?.(emoji);
    try {
      const updated = await sendRoomChat(roomCode, emoji, 'emote');
      setMessages(updated);
    } catch {
      // Ignore emote failure
    }
  }

  const partner = relationship?.partner ?? null;
  const couple = relationship?.coupleProfile ?? null;
  const daysTogether = couple ? calculateDaysTogether(couple.metDate) : 0;

  return (
    <div className="space-y-2">
      {/* Floating Emote Banner */}
      {floatingEmote && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-40 -translate-x-1/2">
          <div className="animate-pop flex items-center gap-2 rounded-2xl border border-[#FF4E1A]/30 bg-white px-4 py-2 text-sm font-bold text-slate-900 shadow-lg">
            <span className="text-xl">{floatingEmote.emoji}</span>
            <span>{floatingEmote.name}</span>
          </div>
        </div>
      )}

      {/* Compact Partner Relationship + Emotes + Room Chat Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Relationship / Couple Pool Status */}
          <div className="flex min-w-0 items-center gap-2.5 text-xs">
            {couple ? (
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#FF4E1A]">
                  <Heart className="h-3.5 w-3.5 fill-current" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900">
                    {couple.coupleName}{' '}
                    <span className="font-mono font-extrabold text-[#FF4E1A] tabular-nums">
                      · Pool: {couple.combinedPoints} pts
                    </span>
                  </p>
                  <p className="truncate text-[11px] text-slate-500 tabular-nums">
                    {daysTogether} days together · Both scores auto-pool
                  </p>
                </div>
              </div>
            ) : partner ? (
              <div className="flex flex-wrap items-center gap-2">
                <img
                  src={getAvatarImage(partner.avatar)}
                  alt={partner.displayName}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 shrink-0 rounded-xl object-cover"
                />
                <span className="font-bold text-slate-800">{partner.displayName}</span>
                {relationship?.isFriend ? (
                  relationship.hasPendingCoupleReq ? (
                    <span className="font-semibold text-amber-700">Couple invite pending</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCoupleFormOpen((v) => !v)}
                      className="flex min-h-[30px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Heart className="h-3 w-3 fill-current" /> Couple Up
                    </button>
                  )
                ) : relationship?.hasOutgoingFriendReq ? (
                  <span className="flex items-center gap-1 font-semibold text-emerald-700">
                    <Check className="h-3.5 w-3.5" /> Friend Req Sent
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busySocial}
                    onClick={async () => {
                      setBusySocial(true);
                      try {
                        await onSendFriendRequest(partner.friendCode);
                        const refreshed = await fetchRoomRelationship(roomCode);
                        if (refreshed) setRelationship(refreshed);
                      } finally {
                        setBusySocial(false);
                      }
                    }}
                    className="flex min-h-[30px] items-center gap-1 rounded-xl border border-[#FF4E1A]/30 bg-[#FFF3EE] px-2.5 text-[11px] font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
                  >
                    <UserPlus className="h-3 w-3" /> Add Friend
                  </button>
                )}
              </div>
            ) : (
              <span className="font-medium text-slate-500">
                Social · Room {roomCode} Live Chat Ready
              </span>
            )}
          </div>

          {/* Right: Quick Emotes + Room Chat Toggle */}
          <div className="flex items-center gap-1.5">
            {QUICK_EMOTES.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => void handleEmote(emoji)}
                aria-label={`Send ${emoji} reaction`}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFB] text-sm transition-transform hover:scale-110 active:scale-95"
              >
                {emoji}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              className={`relative ml-1 flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                chatOpen
                  ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-800 hover:border-[#FF4E1A] hover:text-[#FF4E1A]'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Chat</span>
              {unreadCount > 0 && !chatOpen && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF4E1A] px-1 text-[10px] font-extrabold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Quick Couple-Up Inline Picker */}
        {coupleFormOpen && partner && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusySocial(true);
              try {
                await onSendCoupleRequest(partner.userId, metDate);
                setCoupleFormOpen(false);
                const refreshed = await fetchRoomRelationship(roomCode);
                if (refreshed) setRelationship(refreshed);
              } finally {
                setBusySocial(false);
              }
            }}
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs"
          >
            <label className="flex items-center gap-2 font-semibold text-slate-700">
              <CalendarHeart className="h-3.5 w-3.5 text-rose-500" />
              When did you meet?
              <input
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                value={metDate}
                onChange={(e) => setMetDate(e.target.value)}
                className="min-h-[34px] rounded-lg border border-slate-200 bg-[#FAFAFB] px-2 text-xs text-slate-900"
              />
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCoupleFormOpen(false)}
                className="min-h-[32px] rounded-lg border border-slate-200 px-2.5 text-xs text-slate-500"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busySocial}
                className="min-h-[32px] rounded-lg bg-[#FF4E1A] px-3 text-xs font-bold text-white"
              >
                {busySocial ? 'Sending...' : 'Send Couple Invite'}
              </button>
            </div>
          </form>
        )}

        {/* Expandable In-Room Live Chat Drawer */}
        {chatOpen && (
          <div className="animate-pop mt-3 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between pb-2">
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Live Match Chat · Room {roomCode}
              </p>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Close room chat"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-48 space-y-2 overflow-y-auto rounded-2xl bg-[#FAFAFB] p-3">
              {messages.filter((m) => m.kind !== 'emote').length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No messages yet — cheer on your partner live!
                </p>
              ) : (
                messages
                  .filter((m) => m.kind !== 'emote')
                  .map((m) => {
                    const isMine = m.senderUserId === currentUserId;
                    return (
                      <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs sm:text-sm ${
                            isMine
                              ? 'rounded-br-sm bg-[#FF4E1A] font-medium text-white'
                              : 'rounded-bl-sm border border-slate-200 bg-white font-medium text-slate-800'
                          }`}
                        >
                          {!isMine && (
                            <span className="mr-1.5 text-[10px] font-bold text-[#FF4E1A]">
                              {m.senderName}:
                            </span>
                          )}
                          {m.text}
                        </div>
                      </div>
                    );
                  })
              )}
              <div ref={endRef} />
            </div>

            <form onSubmit={handleSendText} className="mt-2 flex gap-2">
              <input
                type="text"
                maxLength={260}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Message inside match..."
                className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                disabled={!chatText.trim() || sending}
                aria-label="Send match message"
                className="flex min-h-[40px] min-w-[42px] items-center justify-center rounded-xl bg-[#FF4E1A] px-3 text-white hover:bg-[#E63E0D] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
