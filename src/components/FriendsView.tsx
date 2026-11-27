import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Gamepad2,
  MessageCircle,
  Send,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { DirectChatMessage, FriendDashboardState, FriendInfo } from '../../shared/social';
import type { SessionState } from '../hooks/useGameSocket';
import { getAvatarImage } from '../utils/avatars';

interface FriendsViewProps {
  session: SessionState | null;
  friendState: FriendDashboardState | null;
  initialChatFriendId?: string | null;
  onClearInitialChatFriend?: () => void;
  onSendFriendRequest: (query: string) => Promise<unknown>;
  onRespondFriendRequest: (requestId: string, accept: boolean) => Promise<unknown>;
  onRemoveFriend: (friendUserId: string) => Promise<void>;
  onRequestJoinFriend: (friendUserId: string) => Promise<unknown>;
  onRespondJoinRequest: (requestId: string, accept: boolean) => Promise<unknown>;
  onFetchChat: (friendUserId: string) => Promise<DirectChatMessage[]>;
  onSendChat: (friendUserId: string, text: string) => Promise<DirectChatMessage[]>;
}

export function FriendsView({
  session,
  friendState,
  initialChatFriendId = null,
  onClearInitialChatFriend,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onRequestJoinFriend,
  onRespondJoinRequest,
  onFetchChat,
  onSendChat,
}: FriendsViewProps) {
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [activeChatFriendId, setActiveChatFriendId] = useState<string | null>(initialChatFriendId);
  const [messages, setMessages] = useState<DirectChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const myCode = friendState?.myFriendCode ?? session?.friendCode ?? '—';
  const friends = friendState?.friends ?? [];
  const incomingFriendRequests = friendState?.incomingFriendRequests ?? [];
  const incomingJoinRequests = (friendState?.incomingJoinRequests ?? []).filter(
    (r) => r.status === 'pending'
  );
  const pendingOutgoingByTarget = new Set(
    (friendState?.outgoingJoinRequests ?? [])
      .filter((r) => r.status === 'pending')
      .map((r) => r.toUserId)
  );

  const activeChatFriend: FriendInfo | null =
    friends.find((f) => f.userId === activeChatFriendId) ?? null;

  useEffect(() => {
    if (initialChatFriendId) {
      setActiveChatFriendId(initialChatFriendId);
      onClearInitialChatFriend?.();
    }
  }, [initialChatFriendId, onClearInitialChatFriend]);

  // Poll 1-on-1 chat every 1.6s when a conversation is open
  useEffect(() => {
    if (!activeChatFriendId) {
      setMessages([]);
      return;
    }
    let active = true;
    setLoadingChat(true);

    const load = async () => {
      try {
        const list = await onFetchChat(activeChatFriendId);
        if (active) setMessages(list);
      } catch {
        // Ignore transient poll errors
      } finally {
        if (active) setLoadingChat(false);
      }
    };

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 1600);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeChatFriendId, onFetchChat]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleCopyCode() {
    if (!myCode || myCode === '—') return;
    try {
      await navigator.clipboard.writeText(myCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  }

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setFeedback(null);
    setSubmittingAdd(true);
    try {
      const res = (await onSendFriendRequest(query.trim())) as {
        status?: string;
        targetName?: string;
      };
      setQuery('');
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
      const next = await onSendChat(activeChatFriendId, text);
      setMessages(next);
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message });
      setChatText(text);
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

  return (
    <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
      <header className="mb-5">
        <p className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">
          Social &amp; Direct Chat
        </p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-900">
          Friends, Live Activity &amp; Chat
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          See what games your friends are playing, message them live, or request to join in a shared lobby.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column: Friend Code, Add Friend, Requests & Friends List */}
        <div className={`space-y-4 lg:col-span-6 ${activeChatFriend ? 'hidden lg:block' : 'block'}`}>
          {/* Friend Code Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div>
              <p className="text-xs font-semibold text-slate-500">Your Friend Code</p>
              <p className="mt-0.5 font-mono text-xl font-extrabold tracking-wider text-slate-900">{myCode}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className="flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2 text-xs font-bold text-slate-800 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Code'}
            </button>
          </div>

          {/* Add Friend Form */}
          <form onSubmit={handleAddFriend} className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-2.5">
            <label htmlFor="add-friend-input" className="block text-xs font-bold text-slate-800">
              Add Friend by Code or Username
            </label>
            <div className="flex gap-2">
              <input
                id="add-friend-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. WB-X7K9P2 or Elena"
                className="min-h-[44px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingAdd || !query.trim()}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-4 py-2 text-sm font-bold text-white hover:bg-[#E63E0D] disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                {submittingAdd ? 'Adding...' : 'Add'}
              </button>
            </div>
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
                Friend Requests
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
                  Share your Friend Code above or enter your partner&apos;s code to chat &amp; play together.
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
                              className="h-11 w-11 rounded-2xl object-cover"
                            />
                            <span
                              className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-white ${
                                f.online ? 'bg-emerald-500' : 'bg-slate-300'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-slate-900">{f.displayName}</p>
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

                        <div className="flex items-center gap-1.5">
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
                                : 'Request to Join'}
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

        {/* Right Column: Live 1-on-1 Friend Chat Panel */}
        <div className={`lg:col-span-6 ${activeChatFriend ? 'block' : 'hidden lg:block'}`}>
          {activeChatFriend ? (
            <section className="flex h-[540px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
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
                    className="h-10 w-10 rounded-xl object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-extrabold text-slate-900">
                      {activeChatFriend.displayName}
                    </p>
                    <p className="truncate text-xs font-semibold text-[#FF4E1A]">
                      {formatActivity(activeChatFriend).label}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={pendingOutgoingByTarget.has(activeChatFriend.userId)}
                  onClick={() => void onRequestJoinFriend(activeChatFriend.userId)}
                  className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#FF4E1A] px-3.5 text-xs font-bold text-white hover:bg-[#E63E0D] disabled:opacity-60"
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  {pendingOutgoingByTarget.has(activeChatFriend.userId) ? 'Requested' : 'Play Together'}
                </button>
              </div>

              {/* Message Thread */}
              <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#FAFAFB] p-4">
                {loadingChat && messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">Loading messages...</p>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center">
                    <MessageCircle className="mx-auto h-7 w-7 text-slate-300" />
                    <p className="mt-2 text-sm font-bold text-slate-700">
                      Say hi to {activeChatFriend.displayName}!
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Messages stay synced between both of you in real time.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderUserId === session?.userId;
                    return (
                      <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm ${
                            isMine
                              ? 'rounded-br-sm bg-[#FF4E1A] font-medium text-white'
                              : 'rounded-bl-sm border border-slate-200 bg-white font-medium text-slate-800'
                          }`}
                        >
                          {m.text}
                        </div>
                        <span className="mt-1 px-1 text-[10px] text-slate-400">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="flex gap-2 border-t border-slate-100 bg-white p-3">
                <input
                  type="text"
                  maxLength={400}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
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
            <div className="flex h-[540px] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <MessageCircle className="h-9 w-9 text-slate-300" />
              <p className="mt-3 font-display text-lg font-extrabold text-slate-800">Direct Friend Chat</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                Select &ldquo;Chat&rdquo; next to any friend on the left to message them live or invite them into a shared lobby.
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
