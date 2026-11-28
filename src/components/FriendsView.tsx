import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarHeart,
  Check,
  Copy,
  Gamepad2,
  Heart,
  Link2,
  MessageCircle,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  SmilePlus,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { COUPLE_GAMES_CATALOG, type CoupleGameId } from '../../shared/coupleGames';
import type {
  DirectChatMessage,
  DirectChatThreadResponse,
  FriendDashboardState,
  FriendInfo,
  PlayerSearchResult,
} from '../../shared/social';
import type { SessionState } from '../hooks/useGameSocket';
import { getAvatarImage } from '../utils/avatars';
import { calculateDaysTogether, CoupleProfileCard } from './CoupleProfileCard';
import { GameCoverArt, type AnyGameId } from './GameCoverArt';

interface FriendsViewProps {
  session: SessionState | null;
  friendState: FriendDashboardState | null;
  initialChatFriendId?: string | null;
  onClearInitialChatFriend?: () => void;
  onSearchPlayers: (query: string) => Promise<PlayerSearchResult[]>;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onCancelFriendRequest: (requestId: string) => Promise<void>;
  onRespondFriendRequest: (requestId: string, accept: boolean) => Promise<unknown>;
  onRemoveFriend: (friendUserId: string) => Promise<void>;
  onRequestJoinFriend: (friendUserId: string) => Promise<unknown>;
  onRespondJoinRequest: (requestId: string, accept: boolean) => Promise<unknown>;
  onFetchChat: (friendUserId: string) => Promise<DirectChatThreadResponse>;
  onSendChat: (
    friendUserId: string,
    payload:
      | string
      | {
          text?: string;
          kind?: 'text' | 'game_invite' | 'nudge' | 'milestone';
          gameInvite?: {
            kind: 'word_battle' | 'couple_game';
            coupleGameId?: CoupleGameId;
            totalRounds?: number;
            categoryLabel?: string;
            difficulty?: string;
          };
        }
  ) => Promise<DirectChatMessage[]>;
  onReactChat: (friendUserId: string, messageId: string, emoji: string) => Promise<DirectChatMessage[]>;
  onPingTyping: (friendUserId: string) => Promise<void>;
  onRespondChatGameInvite: (friendUserId: string, inviteId: string, accept: boolean) => Promise<unknown>;
  onSendCoupleRequest: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
  onRespondCoupleRequest: (requestId: string, accept: boolean) => Promise<unknown>;
  onUpdateCoupleDetails: (patch: { metDate?: string; coupleName?: string }) => Promise<unknown>;
  onUnlinkCouple: () => Promise<void>;
}

const CHAT_REACTION_SET = ['❤️', '🔥', '😂', '🥹', '👏'];
const QUICK_NUDGES = [
  'Miss you ❤️',
  'Up for a quick duel? 🎮',
  'Rematch right now! 🔥',
  'Thinking of you ✨',
];
const WB_CATEGORIES = ['Random', 'Geography', 'Food', 'Countries', 'Movies', 'Science', 'Animals'];

export function FriendsView({
  session,
  friendState,
  initialChatFriendId = null,
  onClearInitialChatFriend,
  onSearchPlayers,
  onSendFriendRequest,
  onCancelFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onRequestJoinFriend,
  onRespondJoinRequest,
  onFetchChat,
  onSendChat,
  onReactChat,
  onPingTyping,
  onRespondChatGameInvite,
  onSendCoupleRequest,
  onRespondCoupleRequest,
  onUpdateCoupleDetails,
  onUnlinkCouple,
}: FriendsViewProps) {
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [activeChatFriendId, setActiveChatFriendId] = useState<string | null>(initialChatFriendId);
  const [messages, setMessages] = useState<DirectChatMessage[]>([]);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerLastSeenAt, setPartnerLastSeenAt] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  // "+" Action Menu inside Direct Chat
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [plusTab, setPlusTab] = useState<'game' | 'nudge'>('game');
  const [inviteKind, setInviteKind] = useState<'couple_game' | 'word_battle'>('couple_game');
  const [inviteCoupleGameId, setInviteCoupleGameId] = useState<CoupleGameId>('would_you_rather');
  const [inviteRounds, setInviteRounds] = useState<number>(6);
  const [inviteWbCategory, setInviteWbCategory] = useState('Random');

  // Couple-Up Modal for any friend
  const [coupleModalFriend, setCoupleModalFriend] = useState<FriendInfo | null>(null);
  const [modalMetDate, setModalMetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [modalCoupleName, setModalCoupleName] = useState('');
  const [sendingCouple, setSendingCouple] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastTypingPingRef = useRef(0);

  const myCode = friendState?.myFriendCode ?? session?.friendCode ?? '';
  const friendShareUrl = myCode ? `${window.location.origin}/?addFriend=${myCode}` : '';
  const friends = friendState?.friends ?? [];
  const incomingFriendRequests = friendState?.incomingFriendRequests ?? [];
  const outgoingFriendRequests = friendState?.outgoingFriendRequests ?? [];
  const incomingJoinRequests = (friendState?.incomingJoinRequests ?? []).filter(
    (r) => r.status === 'pending'
  );
  const pendingOutgoingByTarget = new Set(
    (friendState?.outgoingJoinRequests ?? [])
      .filter((r) => r.status === 'pending')
      .map((r) => r.toUserId)
  );
  const coupleProfile = friendState?.coupleProfile ?? null;

  const activeChatFriend: FriendInfo | null =
    friends.find((f) => f.userId === activeChatFriendId) ?? null;

  useEffect(() => {
    if (initialChatFriendId) {
      setActiveChatFriendId(initialChatFriendId);
      onClearInitialChatFriend?.();
    }
  }, [initialChatFriendId, onClearInitialChatFriend]);

  // Debounced live directory search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await onSearchPlayers(trimmed);
        if (active) setSearchResults(res);
      } catch {
        if (active) setSearchResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 240);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, onSearchPlayers]);

  // Poll 1-on-1 chat + typing indicator every 1.4s when open
  useEffect(() => {
    if (!activeChatFriendId) {
      setMessages([]);
      setPartnerTyping(false);
      setPartnerLastSeenAt(null);
      setPlusMenuOpen(false);
      return;
    }
    let active = true;
    setLoadingChat(true);

    const load = async () => {
      try {
        const thread = await onFetchChat(activeChatFriendId);
        if (active) {
          setMessages(thread.messages);
          setPartnerTyping(thread.partnerTyping);
          setPartnerLastSeenAt(thread.partnerLastSeenAt);
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        if (active) setLoadingChat(false);
      }
    };

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 1400);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeChatFriendId, onFetchChat]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, partnerTyping]);

  async function handleCopyCode() {
    if (!myCode) return;
    try {
      await navigator.clipboard.writeText(myCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleCopyFriendLink() {
    if (!friendShareUrl) return;
    try {
      await navigator.clipboard.writeText(friendShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleNativeShareFriendLink() {
    if (!friendShareUrl) return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Add me on ShortDistance',
          text: `Join me on ShortDistance! My Friend Code is ${myCode}`,
          url: friendShareUrl,
        });
        return;
      } catch {
        // Fallback to copy if share cancelled
      }
    }
    await handleCopyFriendLink();
  }

  async function handleAddFriendSubmit(targetQuery: string) {
    if (!targetQuery.trim()) return;
    setFeedback(null);
    setSubmittingAdd(true);
    try {
      const res = (await onSendFriendRequest(targetQuery.trim())) as {
        status?: string;
        targetName?: string;
      };
      setQuery('');
      setSearchResults([]);
      setFeedback({
        type: 'success',
        text:
          res?.status === 'auto_accepted'
            ? `Added ${res.targetName ?? 'player'} as a friend!`
            : `Friend request sent to ${res?.targetName ?? 'player'}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmittingAdd(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChatFriendId || !chatText.trim() || sendingChat) return;
    const text = chatText.trim();
    setChatText('');
    setSendingChat(true);
    try {
      const next = await onSendChat(activeChatFriendId, { text, kind: 'text' });
      setMessages(next);
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message });
      setChatText(text);
    } finally {
      setSendingChat(false);
    }
  }

  async function handleSendGameInviteInChat() {
    if (!activeChatFriendId || sendingChat) return;
    setSendingChat(true);
    setPlusMenuOpen(false);
    try {
      const next = await onSendChat(activeChatFriendId, {
        kind: 'game_invite',
        gameInvite:
          inviteKind === 'word_battle'
            ? {
                kind: 'word_battle',
                totalRounds: inviteRounds === 3 || inviteRounds === 10 ? inviteRounds : 5,
                categoryLabel: inviteWbCategory,
                difficulty: 'mixed',
              }
            : {
                kind: 'couple_game',
                coupleGameId: inviteCoupleGameId,
                totalRounds: inviteRounds,
              },
      });
      setMessages(next);
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message });
    } finally {
      setSendingChat(false);
    }
  }

  async function handleSendNudgeOrMilestone(kind: 'nudge' | 'milestone', text: string) {
    if (!activeChatFriendId || sendingChat) return;
    setSendingChat(true);
    setPlusMenuOpen(false);
    try {
      const next = await onSendChat(activeChatFriendId, { kind, text });
      setMessages(next);
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message });
    } finally {
      setSendingChat(false);
    }
  }

  function formatActivity(f: FriendInfo): { label: string; highlight: 'playing' | 'online' | 'offline' } {
    if (!f.online) return { label: 'Offline', highlight: 'offline' };
    if (f.activityStatus === 'playing' && f.currentGameTitle) {
      return { label: `Playing ${f.currentGameTitle}`, highlight: 'playing' };
    }
    if (f.activityStatus === 'in_lobby' && f.currentGameTitle) {
      return { label: `In ${f.currentGameTitle}`, highlight: 'playing' };
    }
    return { label: 'Online', highlight: 'online' };
  }

  const lastMyMessage = [...messages].reverse().find((m) => m.senderUserId === session?.userId);
  const lastMyMessageSeen = Boolean(
    lastMyMessage &&
      partnerLastSeenAt &&
      Date.parse(partnerLastSeenAt) >= Date.parse(lastMyMessage.createdAt)
  );

  return (
    <main className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-6 sm:py-8">
      <div className={activeChatFriend ? 'hidden space-y-4 lg:block lg:space-y-5' : 'space-y-4 sm:space-y-5'}>
        <header>
          <p className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
            Social, Couples &amp; Direct Chat
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Friends, Couple Profile &amp; Chat
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Share your invite link, track your days together, pool couple points, and launch games right inside chat.
          </p>
        </header>

        {/* Couple Profile Card & Shared Score Pool */}
        <CoupleProfileCard
          coupleProfile={coupleProfile}
          incomingRequests={friendState?.incomingCoupleRequests ?? []}
          outgoingRequests={friendState?.outgoingCoupleRequests ?? []}
          friends={friends}
          onRespondCoupleRequest={onRespondCoupleRequest}
          onSendCoupleRequest={onSendCoupleRequest}
          onUpdateCoupleDetails={onUpdateCoupleDetails}
          onUnlinkCouple={onUnlinkCouple}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column: Share Link, Player Search, Requests & Friends List */}
        <div className={`space-y-4 lg:col-span-6 ${activeChatFriend ? 'hidden lg:block' : 'block'}`}>
          {/* Shareable Friend Link + Code Card */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">Your Friend Code</p>
                <p className="mt-0.5 font-mono text-xl font-extrabold tracking-wider text-slate-900">
                  {myCode || '—'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 text-xs font-bold text-slate-800 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied' : 'Code'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyFriendLink}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-[#FF4E1A]/30 bg-[#FFF3EE] px-3.5 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Link Copied' : 'Copy Link'}
                </button>
                <button
                  type="button"
                  onClick={handleNativeShareFriendLink}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-3.5 text-xs font-bold text-white hover:bg-[#E63E0D]"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
              </div>
            </div>

            {friendShareUrl && (
              <p className="truncate rounded-xl border border-slate-100 bg-[#FAFAFB] px-3 py-2 font-mono text-[11px] text-slate-500">
                {friendShareUrl}
              </p>
            )}
          </section>

          {/* Search Players & Add Friend */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddFriendSubmit(query);
            }}
            className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-2.5"
          >
            <label htmlFor="add-friend-input" className="block text-xs font-bold text-slate-800">
              Find Players by Username or Friend Code
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="add-friend-input"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search username or WB-XXXXXX..."
                  className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submittingAdd || !query.trim()}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-4 py-2 text-sm font-bold text-white hover:bg-[#E63E0D] disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                {submittingAdd ? 'Adding...' : 'Add'}
              </button>
            </div>

            {/* Live Directory Search Results */}
            {(searching || searchResults.length > 0) && (
              <div className="space-y-1.5 rounded-2xl border border-slate-100 bg-[#FAFAFB] p-2">
                {searching && searchResults.length === 0 ? (
                  <p className="px-2 py-1.5 text-xs text-slate-400">Searching players...</p>
                ) : (
                  searchResults.map((p) => (
                    <div
                      key={p.userId}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white p-2.5 shadow-2xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={getAvatarImage(p.avatar)}
                          alt={p.displayName}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-extrabold text-slate-900">{p.displayName}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {p.friendCode} · {p.locationLabel}
                          </p>
                        </div>
                      </div>
                      {p.isFriend ? (
                        <span className="shrink-0 text-xs font-bold text-emerald-600">Friends</span>
                      ) : p.hasOutgoingRequest ? (
                        <span className="shrink-0 text-xs font-semibold text-amber-600">Requested</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleAddFriendSubmit(p.friendCode)}
                          className="min-h-[34px] shrink-0 rounded-xl bg-[#FF4E1A] px-3 text-xs font-bold text-white hover:bg-[#E63E0D]"
                        >
                          {p.hasIncomingRequest ? 'Accept' : 'Add Friend'}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {feedback && (
              <p
                className={`text-xs font-semibold ${
                  feedback.type === 'error' ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </form>

          {/* Incoming Join Requests */}
          {incomingJoinRequests.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
                Requests to Join You
              </h2>
              {incomingJoinRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-emerald-300 bg-emerald-50 p-4"
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={getAvatarImage(req.fromAvatar)}
                      alt={req.fromDisplayName}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-xl object-cover"
                    />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {req.fromDisplayName} wants to play together
                      </p>
                      <p className="text-xs text-slate-600">{req.fromLocationLabel}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        setBusyId(req.id);
                        try {
                          await onRespondJoinRequest(req.id, true);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[38px] rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      Accept &amp; Open Lobby
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        setBusyId(req.id);
                        try {
                          await onRespondJoinRequest(req.id, false);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Incoming Friend Requests */}
          {incomingFriendRequests.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
                Incoming Friend Requests
              </h2>
              {incomingFriendRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#FF4E1A]/30 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={getAvatarImage(req.fromAvatar)}
                      alt={req.fromDisplayName}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-xl object-cover"
                    />
                    <div>
                      <p className="text-sm font-bold text-slate-900">{req.fromDisplayName}</p>
                      <p className="text-xs text-slate-500">
                        {req.fromFriendCode} · {req.fromLocationLabel}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        setBusyId(req.id);
                        try {
                          await onRespondFriendRequest(req.id, true);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[38px] rounded-xl bg-[#FF4E1A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#E63E0D]"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={async () => {
                        setBusyId(req.id);
                        try {
                          await onRespondFriendRequest(req.id, false);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 py-1.5 text-xs font-semibold text-slate-600"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Outgoing Friend Requests */}
          {outgoingFriendRequests.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Sent Requests ({outgoingFriendRequests.length})
              </h2>
              {outgoingFriendRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={getAvatarImage(req.toAvatar)}
                      alt={req.toDisplayName}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{req.toDisplayName}</p>
                      <p className="truncate text-[11px] text-slate-500">{req.toFriendCode} · Waiting acceptance</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={async () => {
                      setBusyId(req.id);
                      try {
                        await onCancelFriendRequest(req.id);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="min-h-[34px] rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 text-xs font-semibold text-slate-600 hover:border-rose-300 hover:text-rose-600"
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Friends List */}
          <div className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Your Friends ({friends.length})
            </h2>
            {friends.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <Users className="mx-auto h-7 w-7 text-slate-400" />
                <p className="mt-2 text-sm font-bold text-slate-700">No friends added yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Share your Friend Link above or search a username to chat, couple up &amp; play together.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {friends.map((f) => {
                  const isPendingJoin = pendingOutgoingByTarget.has(f.userId);
                  const activity = formatActivity(f);
                  const isChatting = activeChatFriendId === f.userId;

                  return (
                    <div
                      key={f.userId}
                      className={`rounded-3xl border bg-white p-4 shadow-xs transition-colors ${
                        isChatting ? 'border-[#FF4E1A]' : 'border-slate-200/80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="relative shrink-0">
                            <img
                              src={getAvatarImage(f.avatar)}
                              alt={f.displayName}
                              referrerPolicy="no-referrer"
                              className="h-11 w-11 rounded-2xl object-cover"
                            />
                            <span
                              className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-white ${
                                f.online ? 'bg-emerald-500' : 'bg-slate-300'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate text-sm font-extrabold text-slate-900">
                              <span className="truncate">{f.displayName}</span>
                              {f.isCouplePartner && (
                                <Heart className="h-3.5 w-3.5 shrink-0 fill-rose-500 text-rose-500" />
                              )}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {f.locationLabel} · <span className="font-mono">{f.friendCode}</span>
                            </p>
                            <p
                              className={`mt-0.5 truncate text-xs font-bold ${
                                activity.highlight === 'playing'
                                  ? 'text-[#FF4E1A]'
                                  : activity.highlight === 'online'
                                    ? 'text-emerald-600'
                                    : 'text-slate-400'
                              }`}
                            >
                              {activity.label}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveChatFriendId(f.userId)}
                            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                              isChatting
                                ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                                : 'border-slate-200 bg-[#FAFAFB] text-slate-800 hover:border-[#FF4E1A] hover:text-[#FF4E1A]'
                            }`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" /> Chat
                          </button>

                          {!coupleProfile && (
                            <button
                              type="button"
                              onClick={() => {
                                setCoupleModalFriend(f);
                                setModalCoupleName(
                                  `${session?.displayName ?? 'Me'} & ${f.displayName}`
                                );
                              }}
                              title="Link as a Couple"
                              className="flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                            >
                              <Heart className="h-3.5 w-3.5" /> Couple
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isPendingJoin || busyId === f.userId}
                            onClick={async () => {
                              setBusyId(f.userId);
                              setFeedback(null);
                              try {
                                await onRequestJoinFriend(f.userId);
                              } catch (err) {
                                setFeedback({ type: 'error', text: (err as Error).message });
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                              isPendingJoin
                                ? 'border border-amber-300 bg-amber-50 text-amber-800'
                                : 'bg-[#FF4E1A] text-white hover:bg-[#E63E0D]'
                            } disabled:opacity-70`}
                          >
                            {isPendingJoin
                              ? 'Requested...'
                              : busyId === f.userId
                                ? 'Sending...'
                                : 'Join'}
                          </button>

                          <button
                            type="button"
                            title={`Remove ${f.displayName}`}
                            aria-label={`Remove ${f.displayName}`}
                            onClick={() => {
                              if (activeChatFriendId === f.userId) setActiveChatFriendId(null);
                              void onRemoveFriend(f.userId);
                            }}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:border-rose-300 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Upgraded Direct Chat Panel with + Action Menu & Game Invite Cards */}
        <div className={`lg:col-span-6 ${activeChatFriend ? 'block' : 'hidden lg:block'}`}>
          {activeChatFriend ? (
            <section className="relative flex h-[calc(100dvh-9.5rem-env(safe-area-inset-bottom))] min-h-[410px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:h-[600px]">
              {/* Chat Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveChatFriendId(null)}
                    aria-label="Back to friends list"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFB] text-slate-700 lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <img
                    src={getAvatarImage(activeChatFriend.avatar)}
                    alt={activeChatFriend.displayName}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-xl object-cover"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-display text-base font-extrabold text-slate-900">
                      <span className="truncate">{activeChatFriend.displayName}</span>
                      {activeChatFriend.isCouplePartner && (
                        <Heart className="h-3.5 w-3.5 shrink-0 fill-rose-500 text-rose-500" />
                      )}
                    </p>
                    <p className="truncate text-xs font-semibold text-[#FF4E1A]">
                      {partnerTyping ? 'Typing...' : formatActivity(activeChatFriend).label}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPlusTab('game');
                    setPlusMenuOpen((v) => !v);
                  }}
                  className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#FF4E1A] px-3.5 text-xs font-bold text-white hover:bg-[#E63E0D]"
                >
                  <Gamepad2 className="h-3.5 w-3.5" /> Invite Game
                </button>
              </div>

              {/* Message Thread */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-[#FAFAFB] p-4">
                {loadingChat && messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">Loading conversation...</p>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center">
                    <MessageCircle className="mx-auto h-7 w-7 text-slate-300" />
                    <p className="mt-2 text-sm font-bold text-slate-700">
                      Say hi to {activeChatFriend.displayName}!
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Tap + next to the chat box to send a Game Invite Card or Nudge right here.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderUserId === session?.userId;
                    const reactions = Object.entries(m.reactions ?? {}).filter(
                      ([, users]) => users.length > 0
                    );

                    // Interactive Game Invite Bubble with Visual Artwork
                    if (m.kind === 'game_invite' && m.gameInvite) {
                      const inv = m.gameInvite;
                      const isAccepted = inv.status === 'accepted';
                      const isDeclined = inv.status === 'declined';
                      const coverId: AnyGameId =
                        inv.kind === 'word_battle'
                          ? 'word_battle'
                          : (inv.coupleGameId ?? 'would_you_rather');
                      return (
                        <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                          <div className="w-full max-w-[82vw] overflow-hidden rounded-3xl border border-[#FF4E1A]/30 bg-white shadow-xs sm:max-w-[300px]">
                            <div className="relative h-32 w-full">
                              <GameCoverArt
                                gameId={coverId}
                                alt={inv.gameTitle}
                                className="h-full w-full"
                              />
                              <div
                                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent"
                                aria-hidden="true"
                              />
                              <div className="absolute inset-x-3 top-2.5 flex items-center justify-between text-[10px] font-extrabold tracking-wider text-white/95 uppercase">
                                <span className="flex items-center gap-1 rounded-full bg-slate-950/60 px-2.5 py-0.5 backdrop-blur-xs">
                                  {inv.kind === 'word_battle' ? (
                                    <Swords className="h-3 w-3 text-[#FF8A65]" />
                                  ) : (
                                    <Gamepad2 className="h-3 w-3 text-[#FF8A65]" />
                                  )}
                                  Game Invite
                                </span>
                                <span className="rounded-full bg-slate-950/60 px-2.5 py-0.5 font-mono backdrop-blur-xs">
                                  {inv.totalRounds} {coverId === 'sentence_chain' ? 'turns' : 'rounds'}
                                </span>
                              </div>
                              <div className="absolute inset-x-3 bottom-2.5">
                                <p className="truncate font-display text-base font-extrabold text-white">
                                  {inv.gameTitle}
                                </p>
                              </div>
                            </div>

                            <div className="p-3.5">
                              <p className="text-xs text-slate-500">
                                {inv.kind === 'word_battle'
                                  ? `Word Duel · Category: ${inv.categoryLabel ?? 'Random'}`
                                  : 'Instant 2-player match · Couple Points Pool'}
                              </p>

                              {isAccepted ? (
                                <p className="mt-2.5 flex items-center gap-1.5 text-xs font-extrabold text-emerald-600">
                                  <Check className="h-4 w-4" /> Match Started · Room {inv.roomCode}
                                </p>
                              ) : isDeclined ? (
                                <p className="mt-2.5 text-xs font-semibold text-slate-400">
                                  Invite declined
                                </p>
                              ) : isMine ? (
                                <p className="mt-2.5 text-xs font-bold text-[#FF4E1A]">
                                  Waiting for {activeChatFriend.displayName} to accept...
                                </p>
                              ) : (
                                <div className="mt-3 flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busyInviteId === inv.inviteId}
                                    onClick={async () => {
                                      setBusyInviteId(inv.inviteId);
                                      try {
                                        const res = (await onRespondChatGameInvite(
                                          activeChatFriend.userId,
                                          inv.inviteId,
                                          true
                                        )) as { messages?: DirectChatMessage[] };
                                        if (res?.messages) setMessages(res.messages);
                                      } finally {
                                        setBusyInviteId(null);
                                      }
                                    }}
                                    className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF4E1A] px-3 text-xs font-bold text-white hover:bg-[#E63E0D] disabled:opacity-60"
                                  >
                                    <Play className="h-3.5 w-3.5 fill-current" />
                                    {busyInviteId === inv.inviteId ? 'Launching...' : 'Accept & Play'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyInviteId === inv.inviteId}
                                    onClick={async () => {
                                      setBusyInviteId(inv.inviteId);
                                      try {
                                        const res = (await onRespondChatGameInvite(
                                          activeChatFriend.userId,
                                          inv.inviteId,
                                          false
                                        )) as { messages?: DirectChatMessage[] };
                                        if (res?.messages) setMessages(res.messages);
                                      } finally {
                                        setBusyInviteId(null);
                                      }
                                    }}
                                    className="min-h-[38px] rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 text-xs font-semibold text-slate-600"
                                  >
                                    Decline
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="mt-1 px-1 text-[10px] text-slate-400">
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      );
                    }

                    // Milestone / Nudge / Text Message Bubble
                    const bubbleStyle =
                      m.kind === 'milestone'
                        ? 'border border-rose-200 bg-gradient-to-br from-[#FFF3EE] to-rose-50 font-bold text-slate-900 shadow-xs'
                        : m.kind === 'nudge'
                          ? 'border border-amber-200 bg-amber-50 font-bold text-amber-950'
                          : isMine
                            ? 'rounded-br-sm bg-[#FF4E1A] font-medium text-white'
                            : 'rounded-bl-sm border border-slate-200 bg-white font-medium text-slate-800';

                    return (
                      <div key={m.id} className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div className="flex max-w-[85%] items-end gap-1.5">
                          {isMine && (
                            <button
                              type="button"
                              aria-label="React to message"
                              onClick={() =>
                                setReactionPickerMsgId((curr) => (curr === m.id ? null : m.id))
                              }
                              className="mb-1 flex h-7 w-7 items-center justify-center rounded-full text-slate-300 opacity-70 transition-opacity hover:bg-slate-200/60 hover:text-slate-600 group-hover:opacity-100"
                            >
                              <SmilePlus className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <div className={`rounded-2xl px-4 py-2.5 text-sm ${bubbleStyle}`}>
                            {m.kind === 'milestone' && (
                              <span className="mb-0.5 flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-[#FF4E1A] uppercase">
                                <Sparkles className="h-3 w-3" /> Couple Milestone
                              </span>
                            )}
                            {m.text}
                          </div>

                          {!isMine && (
                            <button
                              type="button"
                              aria-label="React to message"
                              onClick={() =>
                                setReactionPickerMsgId((curr) => (curr === m.id ? null : m.id))
                              }
                              className="mb-1 flex h-7 w-7 items-center justify-center rounded-full text-slate-300 opacity-70 transition-opacity hover:bg-slate-200/60 hover:text-slate-600 group-hover:opacity-100"
                            >
                              <SmilePlus className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Emoji Reaction Picker Row */}
                        {reactionPickerMsgId === m.id && (
                          <div className="animate-pop mt-1 flex items-center gap-1 rounded-2xl border border-slate-200 bg-white px-2 py-1 shadow-md">
                            {CHAT_REACTION_SET.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={async () => {
                                  setReactionPickerMsgId(null);
                                  const next = await onReactChat(activeChatFriend.userId, m.id, emoji);
                                  setMessages(next);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-sm hover:bg-[#FFF3EE]"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Active Reactions Chips */}
                        {reactions.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1 px-1">
                            {reactions.map(([emoji, users]) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={async () => {
                                  const next = await onReactChat(activeChatFriend.userId, m.id, emoji);
                                  setMessages(next);
                                }}
                                className={`flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[11px] font-bold ${
                                  users.includes(session?.userId ?? '')
                                    ? 'border-[#FF4E1A]/40 bg-[#FFF3EE] text-[#FF4E1A]'
                                    : 'border-slate-200 bg-white text-slate-600'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="font-mono text-[10px]">{users.length}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        <span className="mt-1 px-1 text-[10px] text-slate-400">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {isMine && lastMyMessage?.id === m.id && lastMyMessageSeen && ' · Seen'}
                        </span>
                      </div>
                    );
                  })
                )}
                {partnerTyping && (
                  <p className="px-2 text-xs font-semibold text-[#FF4E1A]">
                    {activeChatFriend.displayName} is typing...
                  </p>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* "+" Action Drawer inside Chat */}
              {plusMenuOpen && (
                <div className="animate-pop border-t border-slate-200 bg-white p-3.5 shadow-lg">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPlusTab('game')}
                        className={`min-h-[34px] rounded-xl px-3 text-xs font-bold ${
                          plusTab === 'game'
                            ? 'bg-[#FF4E1A] text-white'
                            : 'bg-[#FAFAFB] text-slate-600'
                        }`}
                      >
                        Send Game Invite
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlusTab('nudge')}
                        className={`min-h-[34px] rounded-xl px-3 text-xs font-bold ${
                          plusTab === 'nudge'
                            ? 'bg-[#FF4E1A] text-white'
                            : 'bg-[#FAFAFB] text-slate-600'
                        }`}
                      >
                        Nudges &amp; Milestones
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPlusMenuOpen(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {plusTab === 'game' ? (
                    <div className="space-y-3">
                      {/* Visual Game Picture Grid */}
                      <div className="grid max-h-[34dvh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:max-h-[215px] sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() => {
                            setInviteKind('word_battle');
                            setInviteRounds(5);
                          }}
                          className={`group overflow-hidden rounded-2xl border-2 text-left transition-all ${
                            inviteKind === 'word_battle'
                              ? 'border-[#FF4E1A] bg-[#FFF3EE] shadow-xs'
                              : 'border-slate-200 bg-[#FAFAFB] hover:border-slate-300'
                          }`}
                        >
                          <GameCoverArt gameId="word_battle" alt="Word Battle" className="aspect-[16/9] w-full" />
                          <div className="px-2.5 py-2">
                            <p className="truncate font-display text-xs font-extrabold text-slate-900">WORD BATTLE</p>
                            <p className="truncate text-[10px] font-bold text-[#FF4E1A]">Word Duel</p>
                          </div>
                        </button>

                        {COUPLE_GAMES_CATALOG.map((g) => {
                          const isSelected = inviteKind === 'couple_game' && inviteCoupleGameId === g.id;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => {
                                setInviteKind('couple_game');
                                setInviteCoupleGameId(g.id);
                                setInviteRounds(g.defaultRounds);
                              }}
                              className={`group overflow-hidden rounded-2xl border-2 text-left transition-all ${
                                isSelected
                                  ? 'border-[#FF4E1A] bg-[#FFF3EE] shadow-xs'
                                  : 'border-slate-200 bg-[#FAFAFB] hover:border-slate-300'
                              }`}
                            >
                              <GameCoverArt gameId={g.id} alt={g.title} className="aspect-[16/9] w-full" />
                              <div className="px-2.5 py-2">
                                <p className="truncate font-display text-xs font-extrabold text-slate-900">
                                  {g.title}
                                </p>
                                <p className="truncate text-[10px] font-semibold text-slate-500">{g.category}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Selected Options & Round Chips */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-[#FAFAFB] px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold text-slate-500">
                            {inviteKind === 'couple_game' && inviteCoupleGameId === 'sentence_chain'
                              ? 'Turns:'
                              : 'Rounds:'}
                          </span>
                          {(inviteKind === 'word_battle'
                            ? [3, 5, 10]
                            : COUPLE_GAMES_CATALOG.find((g) => g.id === inviteCoupleGameId)?.roundOptions ?? [3, 5, 6]
                          ).map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setInviteRounds(r)}
                              className={`min-h-[28px] rounded-lg border px-2.5 font-mono text-xs font-bold ${
                                inviteRounds === r
                                  ? 'border-[#FF4E1A] bg-[#FF4E1A] text-white'
                                  : 'border-slate-200 bg-white text-slate-700'
                              }`}
                            >
                              {r}
                            </button>
                          ))}
                        </div>

                        {inviteKind === 'word_battle' && (
                          <select
                            value={inviteWbCategory}
                            onChange={(e) => setInviteWbCategory(e.target.value)}
                            className="min-h-[30px] rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900"
                          >
                            {WB_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={sendingChat}
                        onClick={handleSendGameInviteInChat}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-4 text-xs font-bold text-white shadow-xs hover:bg-[#E63E0D] disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send{' '}
                        {inviteKind === 'word_battle'
                          ? 'WORD BATTLE'
                          : COUPLE_GAMES_CATALOG.find((g) => g.id === inviteCoupleGameId)?.title}{' '}
                        Invite
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        {QUICK_NUDGES.map((text) => (
                          <button
                            key={text}
                            type="button"
                            onClick={() => void handleSendNudgeOrMilestone('nudge', text)}
                            className="min-h-[38px] rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-bold text-amber-950 hover:bg-amber-100"
                          >
                            {text}
                          </button>
                        ))}
                      </div>
                      {coupleProfile && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleSendNudgeOrMilestone(
                              'milestone',
                              `${coupleProfile.coupleName}: ${calculateDaysTogether(coupleProfile.metDate)} days together & ${coupleProfile.combinedPoints} pooled couple points!`
                            )
                          }
                          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <Heart className="h-3.5 w-3.5 fill-current" /> Share Couple Milestone Card
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Chat Input with "+" Button */}
              <form onSubmit={handleSendMessage} className="flex items-center gap-2 border-t border-slate-100 bg-white p-3">
                <button
                  type="button"
                  onClick={() => setPlusMenuOpen((v) => !v)}
                  aria-label="Open chat actions menu"
                  className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl border transition-colors ${
                    plusMenuOpen
                      ? 'border-[#FF4E1A] bg-[#FF4E1A] text-white'
                      : 'border-slate-200 bg-[#FAFAFB] text-slate-700 hover:border-[#FF4E1A] hover:text-[#FF4E1A]'
                  }`}
                >
                  <Plus className={`h-5 w-5 transition-transform ${plusMenuOpen ? 'rotate-45' : ''}`} />
                </button>
                <input
                  type="text"
                  maxLength={400}
                  value={chatText}
                  onChange={(e) => {
                    setChatText(e.target.value);
                    const now = Date.now();
                    if (activeChatFriendId && now - lastTypingPingRef.current > 2200) {
                      lastTypingPingRef.current = now;
                      void onPingTyping(activeChatFriendId);
                    }
                  }}
                  placeholder={`Message ${activeChatFriend.displayName}...`}
                  className="min-h-[44px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatText.trim() || sendingChat}
                  aria-label="Send message"
                  className="flex min-h-[44px] min-w-[48px] items-center justify-center rounded-2xl bg-[#FF4E1A] px-4 text-white hover:bg-[#E63E0D] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </section>
          ) : (
            <div className="flex h-[600px] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <MessageCircle className="h-9 w-9 text-slate-300" />
              <p className="mt-3 font-display text-lg font-extrabold text-slate-800">Direct Friend Chat</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                Select &ldquo;Chat&rdquo; next to any friend to message live, use the + menu to send Game Invites, or share Couple Milestones.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Couple-Up Modal */}
      {coupleModalFriend && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSendingCouple(true);
              try {
                await onSendCoupleRequest(
                  coupleModalFriend.userId,
                  modalMetDate,
                  modalCoupleName.trim() || undefined
                );
                setCoupleModalFriend(null);
              } catch (err) {
                setFeedback({ type: 'error', text: (err as Error).message });
                setCoupleModalFriend(null);
              } finally {
                setSendingCouple(false);
              }
            }}
            className="animate-pop w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <CalendarHeart className="h-5 w-5 text-[#FF4E1A]" />
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Couple Up with {coupleModalFriend.displayName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCoupleModalFriend(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Once accepted, both of your points from every Word Battle and Couple Game automatically pool together into your Couple Profile.
            </p>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">When did you meet?</label>
                <input
                  type="date"
                  required
                  max={new Date().toISOString().slice(0, 10)}
                  value={modalMetDate}
                  onChange={(e) => setModalMetDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 text-sm text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Couple Name (Optional)
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={modalCoupleName}
                  onChange={(e) => setModalCoupleName(e.target.value)}
                  className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 text-sm text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCoupleModalFriend(null)}
                className="min-h-[42px] rounded-2xl border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingCouple}
                className="flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-5 text-xs font-bold text-white hover:bg-[#E63E0D]"
              >
                <Heart className="h-3.5 w-3.5 fill-current" />
                {sendingCouple ? 'Sending...' : 'Send Couple Invite'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
