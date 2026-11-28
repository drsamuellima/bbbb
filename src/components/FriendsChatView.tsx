import { useCallback, useEffect, useState } from 'react';
import {
  BellOff,
  Check,
  Copy,
  Gamepad2,
  MessageCircle,
  Play,
  Plus,
  Radio,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { GAME_CATALOG, getAvatarImage, getGameById } from '../../shared/gameCatalog';
import { apiRequest } from '../lib/apiClient';
import { GameIcon } from './GamesHubView';
import type {
  ChatMessageItem,
  FriendRequestItem,
  FriendSummary,
  UserProfile,
} from '../../shared/shortDistanceTypes';

interface FriendsChatViewProps {
  profile: UserProfile;
  refreshSignal: number;
  chatSyncSignal: number;
  onStartWalkieWithFriend: (friendUid: string) => void;
  onJoinInviteRoom: (gameId: string, roomCode: string) => Promise<void>;
}

export function FriendsChatView({
  profile,
  refreshSignal,
  chatSyncSignal,
  onStartWalkieWithFriend,
  onJoinInviteRoom,
}: FriendsChatViewProps) {
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [requests, setRequests] = useState<FriendRequestItem[]>([]);
  const [selectedFriendUid, setSelectedFriendUid] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);

  const [addCode, setAddCode] = useState('');
  const [addFeedback, setAddFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [textInput, setTextInput] = useState('');
  const [showInviteTray, setShowInviteTray] = useState(false);
  const [selectedInviteGameId, setSelectedInviteGameId] = useState<string>('mini_golf');
  const [inviteRounds, setInviteRounds] = useState<number>(5);
  const [sending, setSending] = useState(false);

  const loadFriends = useCallback(async () => {
    try {
      const data = await apiRequest<{
        friends: FriendSummary[];
        incomingRequests: FriendRequestItem[];
      }>('/api/friends');
      setFriends(data.friends);
      setRequests(data.incomingRequests);
      setSelectedFriendUid((prev) => {
        if (prev && data.friends.some((f) => f.userId === prev)) return prev;
        return data.friends[0]?.userId ?? null;
      });
    } catch {
      // Non-fatal
    }
  }, []);

  const loadMessages = useCallback(async (friendUid: string) => {
    try {
      const data = await apiRequest<{ messages: ChatMessageItem[] }>(`/api/chat/${friendUid}`);
      setMessages(data.messages);
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends, refreshSignal]);

  useEffect(() => {
    if (selectedFriendUid) {
      void loadMessages(selectedFriendUid);
    } else {
      setMessages([]);
    }
  }, [selectedFriendUid, loadMessages, chatSyncSignal]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(profile.friendCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleConnectFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addCode.trim()) return;
    setAddFeedback(null);
    try {
      const res = await apiRequest<{ ok: boolean; friendName: string }>('/api/friends/connect', {
        method: 'POST',
        body: JSON.stringify({ code: addCode.trim() }),
      });
      setAddCode('');
      setAddFeedback({ type: 'ok', text: `Connected with ${res.friendName}!` });
      await loadFriends();
    } catch (err) {
      setAddFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not connect.',
      });
    }
  };

  const handleRespondRequest = async (requestId: string, accept: boolean) => {
    await apiRequest('/api/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ requestId, accept }),
    });
    await loadFriends();
  };

  const handleRemoveFriend = async (friendUid: string) => {
    await apiRequest(`/api/friends/${friendUid}`, { method: 'DELETE' });
    await loadFriends();
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriendUid || !textInput.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiRequest<{ messages: ChatMessageItem[] }>(
        `/api/chat/${selectedFriendUid}`,
        {
          method: 'POST',
          body: JSON.stringify({ kind: 'text', text: textInput.trim() }),
        }
      );
      setMessages(res.messages);
      setTextInput('');
    } finally {
      setSending(false);
    }
  };

  const handleSendGameInvite = async () => {
    if (!selectedFriendUid || sending) return;
    setSending(true);
    try {
      const game = getGameById(selectedInviteGameId);
      const res = await apiRequest<{ messages: ChatMessageItem[] }>(
        `/api/chat/${selectedFriendUid}`,
        {
          method: 'POST',
          body: JSON.stringify({
            kind: 'game_invite',
            gameId: game.id,
            totalRounds: inviteRounds,
            text: `Challenge: ${game.title} (${inviteRounds} rounds)`,
          }),
        }
      );
      setMessages(res.messages);
      setShowInviteTray(false);
    } finally {
      setSending(false);
    }
  };

  const handleSendNudge = async () => {
    if (!selectedFriendUid || sending) return;
    setSending(true);
    try {
      const res = await apiRequest<{ messages: ChatMessageItem[] }>(
        `/api/chat/${selectedFriendUid}`,
        {
          method: 'POST',
          body: JSON.stringify({
            kind: 'nudge',
            text: `${profile.displayName} sent a nudge — hop on Walkie Radio or play a round!`,
          }),
        }
      );
      setMessages(res.messages);
    } finally {
      setSending(false);
    }
  };

  const selectedFriend = friends.find((f) => f.userId === selectedFriendUid) ?? null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
      {/* Left Column: Friend Code, Add Friend, Friends List */}
      <div className="lg:col-span-5 space-y-4">
        <section className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-extrabold text-base text-[#121316]">
                Your Friend Code
              </h2>
              <p className="font-mono text-sm font-bold text-[#FF441F] mt-0.5 tabular-nums">
                {profile.friendCode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="min-h-[44px] px-3.5 rounded-2xl bg-[#F6F5F1] hover:bg-[#ECEAE2] text-xs font-semibold flex items-center gap-1.5 text-[#121316]"
            >
              {copiedCode ? <Check className="w-4 h-4 text-[#10B981]" /> : <Copy className="w-4 h-4" />}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
          </div>

          <form onSubmit={handleConnectFriend} className="space-y-2">
            <label htmlFor="add-friend-code" className="block text-xs font-semibold text-[#64666E]">
              Add Friend by Code (e.g. WB-XXXXXX)
            </label>
            <div className="flex gap-2">
              <input
                id="add-friend-code"
                type="text"
                value={addCode}
                onChange={(e) => setAddCode(e.target.value.toUpperCase())}
                placeholder="WB-XXXXXX"
                maxLength={12}
                className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#F6F5F1] border border-[#E5E3DC] font-mono text-sm font-bold uppercase focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#121316] hover:bg-[#23252C] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                Add
              </button>
            </div>
            {addFeedback && (
              <p
                className={`text-xs font-medium ${
                  addFeedback.type === 'ok' ? 'text-[#059669]' : 'text-[#DC2626]'
                }`}
              >
                {addFeedback.text}
              </p>
            )}
          </form>
        </section>

        {requests.length > 0 && (
          <section className="bg-white border border-[#E5E3DC] rounded-3xl p-4 shadow-sm space-y-2.5">
            <h3 className="font-display font-bold text-sm text-[#121316]">Friend Requests</h3>
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 bg-[#F6F5F1] rounded-2xl p-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#121316] truncate">{r.fromDisplayName}</p>
                  <p className="text-xs text-[#64666E] font-mono">{r.fromFriendCode}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleRespondRequest(r.id, true)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#10B981] text-white text-xs font-bold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRespondRequest(r.id, false)}
                    className="min-h-[40px] px-2.5 rounded-xl bg-white border border-[#E5E3DC] text-[#64666E]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        <section className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-bold text-base text-[#121316]">Friends</h3>
            <span className="font-mono text-xs text-[#64666E] tabular-nums">{friends.length}</span>
          </div>

          {friends.length === 0 ? (
            <p className="text-xs text-[#64666E] py-4 text-center">
              Share your code <span className="font-mono font-bold text-[#121316]">{profile.friendCode}</span> with a friend or open a second tab to connect, chat, play games, and talk on Walkie Radio.
            </p>
          ) : (
            <div className="space-y-2.5">
              {friends.map((friend) => {
                const isSelected = friend.userId === selectedFriendUid;
                return (
                  <div
                    key={friend.userId}
                    className={`rounded-2xl border p-3 transition-all ${
                      isSelected
                        ? 'bg-[#FFF3F0] border-[#FF441F]'
                        : 'bg-[#F6F5F1] border-[#E5E3DC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedFriendUid(friend.userId)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <div className="relative shrink-0">
                          <img
                            src={getAvatarImage(friend.avatar)}
                            alt={friend.displayName}
                            className="w-11 h-11 rounded-2xl object-cover border border-white shadow-sm"
                          />
                          <span
                            className={`w-3 h-3 rounded-full border-2 border-white absolute -bottom-0.5 -right-0.5 ${
                              !friend.online
                                ? 'bg-[#9CA3AF]'
                                : friend.radioStatus === 'dnd'
                                  ? 'bg-[#F59E0B]'
                                  : 'bg-[#10B981]'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-display font-bold text-sm text-[#121316] truncate">
                              {friend.displayName}
                            </p>
                            {friend.isTalking && (
                              <Volume2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                            )}
                            {friend.radioStatus === 'dnd' && (
                              <BellOff className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-[#64666E] truncate">
                            {friend.isTalking
                              ? 'Speaking on Walkie Radio...'
                              : friend.online
                                ? `${friend.mood} · ${friend.locationLabel}`
                                : `Offline · ${friend.locationLabel}`}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartWalkieWithFriend(friend.userId)}
                          title="Open Walkie-Talkie Radio with friend"
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#121316] hover:bg-[#FF441F] text-white flex items-center justify-center transition-colors"
                        >
                          <Radio className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveFriend(friend.userId)}
                          aria-label={`Remove ${friend.displayName}`}
                          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#FEE2E2] text-[#9CA3AF] hover:text-[#DC2626] flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Direct Chat & Pictured Game Invites */}
      <div className="lg:col-span-7">
        <section className="bg-white border border-[#E5E3DC] rounded-3xl overflow-hidden shadow-sm flex flex-col min-h-[520px] max-h-[75dvh]">
          {!selectedFriend ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <MessageCircle className="w-10 h-10 text-[#9CA3AF] mb-3" />
              <h3 className="font-display font-bold text-lg text-[#121316]">
                Select a friend to chat
              </h3>
              <p className="text-xs text-[#64666E] mt-1 max-w-xs">
                Send pictured game invites, nudges, or jump straight into a live Walkie-Talkie radio call.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="p-4 border-b border-[#E5E3DC] flex items-center justify-between gap-3 bg-[#FAFAFA]">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={getAvatarImage(selectedFriend.avatar)}
                    alt={selectedFriend.displayName}
                    className="w-10 h-10 rounded-2xl object-cover border border-[#E5E3DC]"
                  />
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-[#121316] truncate">
                      {selectedFriend.displayName}
                    </h3>
                    <p className="text-xs text-[#64666E] truncate">
                      {selectedFriend.online
                        ? selectedFriend.radioStatus === 'dnd'
                          ? 'Online · Radio DND'
                          : 'Online · Radio Open'
                        : 'Offline'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleSendNudge()}
                    className="min-h-[44px] px-3 rounded-xl bg-[#F6F5F1] hover:bg-[#ECEAE2] text-[#121316] text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4 text-[#F59E0B]" />
                    Nudge
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartWalkieWithFriend(selectedFriend.userId)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#121316] hover:bg-[#FF441F] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <Radio className="w-4 h-4" />
                    Walkie Call
                  </button>
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F6F5F1]/60">
                {messages.length === 0 ? (
                  <p className="text-xs text-[#64666E] text-center py-8">
                    Say hey or send a pictured game invite below!
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderUserId === profile.userId;
                    if (m.kind === 'game_invite' && m.gameInvite) {
                      const invite = m.gameInvite;
                      const gameInfo = getGameById(invite.gameId);
                      return (
                        <div
                          key={m.id}
                          className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div className="w-full max-w-xs bg-white border border-[#E5E3DC] rounded-3xl overflow-hidden shadow-sm">
                            <div className="relative h-28 bg-[#121316]">
                              <img
                                src={invite.coverImage || gameInfo.coverImage}
                                alt={invite.gameTitle}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                              <div
                                className="absolute top-2.5 left-2.5 w-8 h-8 rounded-xl text-white flex items-center justify-center"
                                style={{ backgroundColor: gameInfo.accentColor }}
                              >
                                <GameIcon gameId={invite.gameId} className="w-4 h-4" />
                              </div>
                              <span className="absolute top-2.5 right-2.5 font-mono text-[10px] font-bold text-white bg-black/60 px-2 py-0.5 rounded-lg">
                                {invite.totalRounds} RDS · {invite.roomCode}
                              </span>
                              <p className="absolute bottom-2.5 left-3 right-3 font-display font-extrabold text-base text-white">
                                {invite.gameTitle}
                              </p>
                            </div>
                            <div className="p-3 flex items-center justify-between gap-2">
                              <span className="text-xs text-[#64666E] truncate">
                                Invited by {m.senderName}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void onJoinInviteRoom(invite.gameId, invite.roomCode)
                                }
                                className="min-h-[40px] px-3.5 rounded-xl bg-[#FF441F] hover:bg-[#E63814] text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                Play Now
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (m.kind === 'nudge') {
                      return (
                        <div key={m.id} className="flex justify-center">
                          <div className="bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] rounded-2xl px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" />
                            {m.text}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={m.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm space-y-1.5 ${
                            isMine
                              ? 'bg-[#121316] text-white rounded-br-md'
                              : 'bg-white border border-[#E5E3DC] text-[#121316] rounded-bl-md'
                          }`}
                        >
                          <p>{m.text}</p>
                          {m.audioVoiceDataUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                const audio = new Audio(m.audioVoiceDataUrl);
                                void audio.play().catch(() => {});
                              }}
                              className={`min-h-[32px] px-2.5 rounded-xl font-display font-bold text-xs flex items-center gap-1.5 transition-colors ${
                                isMine
                                  ? 'bg-white/15 hover:bg-white/25 text-white'
                                  : 'bg-[#F6F5F1] hover:bg-[#ECEAE2] text-[#121316]'
                              }`}
                            >
                              <Volume2 className="w-3.5 h-3.5 text-[#FF441F]" />
                              <span>Play Trained Voice</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pictured Game Invite Drawer inside Chat */}
              {showInviteTray && (
                <div className="border-t border-[#E5E3DC] bg-white p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-xs uppercase tracking-wider text-[#121316]">
                      Pick a Game to Send in Chat
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowInviteTray(false)}
                      className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[#F6F5F1] flex items-center justify-center text-[#64666E]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Horizontal Visual Game Cards with Pictures & Icons */}
                  <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                    {GAME_CATALOG.map((g) => {
                      const active = g.id === selectedInviteGameId;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setSelectedInviteGameId(g.id);
                            setInviteRounds(g.defaultRounds);
                          }}
                          className={`w-32 shrink-0 rounded-2xl overflow-hidden border text-left transition-all ${
                            active
                              ? 'border-[#FF441F] ring-2 ring-[#FF441F]'
                              : 'border-[#E5E3DC] opacity-85 hover:opacity-100'
                          }`}
                        >
                          <div className="relative h-16 bg-[#121316]">
                            <img
                              src={g.coverImage}
                              alt={g.title}
                              className="w-full h-full object-cover"
                            />
                            <div
                              className="absolute top-1.5 left-1.5 w-6 h-6 rounded-lg text-white flex items-center justify-center"
                              style={{ backgroundColor: g.accentColor }}
                            >
                              <GameIcon gameId={g.id} className="w-3.5 h-3.5" />
                            </div>
                          </div>
                          <div className="p-2 bg-white">
                            <p className="font-display font-bold text-xs text-[#121316] truncate">
                              {g.title}
                            </p>
                            <p className="text-[10px] text-[#64666E] truncate">{g.playersLabel}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Number of rounds"
                      value={inviteRounds}
                      onChange={(e) => setInviteRounds(Number(e.target.value))}
                      className="h-11 px-3 rounded-xl bg-[#F6F5F1] border border-[#E5E3DC] text-xs font-semibold text-[#121316]"
                    >
                      {[3, 5, 6, 8, 10].map((n) => (
                        <option key={n} value={n}>
                          {n} Rounds
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleSendGameInvite()}
                      disabled={sending}
                      className="flex-1 min-h-[44px] rounded-xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Gamepad2 className="w-4 h-4" />
                      Send Game Card in Chat
                    </button>
                  </div>
                </div>
              )}

              {/* Bottom Chat Composer */}
              <form
                onSubmit={handleSendText}
                className="p-3 border-t border-[#E5E3DC] bg-white flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setShowInviteTray((v) => !v)}
                  aria-label="Send pictured game invite"
                  className={`min-w-[44px] min-h-[44px] rounded-2xl flex items-center justify-center transition-colors shrink-0 ${
                    showInviteTray
                      ? 'bg-[#FF441F] text-white'
                      : 'bg-[#F6F5F1] hover:bg-[#ECEAE2] text-[#121316]'
                  }`}
                >
                  {showInviteTray ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                </button>
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={`Message ${selectedFriend.displayName}...`}
                  className="flex-1 min-w-0 h-11 px-4 rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
                />
                <button
                  type="submit"
                  disabled={sending || !textInput.trim()}
                  aria-label="Send message"
                  className="min-w-[44px] min-h-[44px] rounded-2xl bg-[#121316] hover:bg-[#FF441F] disabled:opacity-40 text-white flex items-center justify-center transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
