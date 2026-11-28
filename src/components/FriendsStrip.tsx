import { useState } from 'react';
import { BellOff, Check, Copy, ExternalLink, Headphones, Plus, Radio, Trash2, Users, Volume2 } from 'lucide-react';
import { formatPanPosition } from '../lib/spatialAudio';
import type { FriendView } from '../../shared/walkieTypes';

interface FriendsStripProps {
  myCode: string;
  friends: FriendView[];
  selectedTargetUid: string | 'ALL';
  onSelectTarget: (uid: string | 'ALL') => void;
  onAddFriendByCode: (code: string) => Promise<void>;
  onRemoveFriend: (uid: string) => Promise<void>;
  friendFeedback: { type: 'ok' | 'err'; text: string } | null;
  onClearFeedback: () => void;
  spatialAudioEnabled: boolean;
  onAuditionFriendSpatial: (friend: FriendView) => Promise<void>;
}

export function FriendsStrip({
  myCode,
  friends,
  selectedTargetUid,
  onSelectTarget,
  onAddFriendByCode,
  onRemoveFriend,
  friendFeedback,
  onClearFeedback,
  spatialAudioEnabled,
  onAuditionFriendSpatial,
}: FriendsStripProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [copied, setCopied] = useState(false);

  const onlineCount = friends.filter((f) => f.online && f.status !== 'dnd').length;
  const inviteUrl = `${window.location.origin}${window.location.pathname}?add=${myCode}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    await onAddFriendByCode(codeInput);
    setCodeInput('');
  };

  return (
    <section className="bg-white border border-[#E5E3DC] rounded-3xl p-4 sm:p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[#FF441F]" />
          <h2 className="font-display font-bold text-base text-[#121316]">
            Friends
          </h2>
          <span className="font-mono text-xs text-[#64666E] tabular-nums">
            {onlineCount}/{friends.length} ready
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="min-h-[44px] px-3 rounded-xl bg-[#F6F5F1] hover:bg-[#ECEAE2] text-[#121316] text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Invite'}
          </button>
          <button
            type="button"
            onClick={() => {
              onClearFeedback();
              setShowAddForm((v) => !v);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-[#121316] hover:bg-[#23252C] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
      </div>

      {showAddForm && (
        <form onSubmit={handleSubmit} className="mb-4 p-3.5 rounded-2xl bg-[#F6F5F1] border border-[#E5E3DC] space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#121316]">Enter friend&apos;s walkie code</span>
            <span className="font-mono text-[#64666E]">Yours: {myCode}</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g. K7M9P2"
              maxLength={8}
              className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-white border border-[#E5E3DC] font-mono text-sm font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-[#FF441F]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#FF441F] hover:bg-[#E63814] text-white font-semibold text-sm transition-colors"
            >
              Connect
            </button>
          </div>
          {friendFeedback && (
            <p
              className={`text-xs font-medium ${
                friendFeedback.type === 'ok' ? 'text-[#059669]' : 'text-[#DC2626]'
              }`}
            >
              {friendFeedback.text}
            </p>
          )}
        </form>
      )}

      {/* Channel selector strip: Broadcast All + Individual Friends */}
      {friends.length === 0 ? (
        <div className="rounded-2xl bg-[#F6F5F1] border border-dashed border-[#D6D3C9] p-4 text-center">
          <p className="font-display font-bold text-sm text-[#121316]">
            No friends connected yet
          </p>
          <p className="text-xs text-[#64666E] mt-1 leading-relaxed">
            Share your walkie code <span className="font-mono font-bold text-[#121316]">{myCode}</span> or open a second browser tab with your invite link to talk live right now.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <a
              href={inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 rounded-xl bg-[#121316] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#23252C] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Second Tab to Test
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onSelectTarget('ALL')}
            className={`w-full min-h-[54px] px-3.5 rounded-2xl border flex items-center justify-between transition-all ${
              selectedTargetUid === 'ALL'
                ? 'bg-[#121316] text-white border-[#121316]'
                : 'bg-[#F6F5F1] text-[#121316] border-[#E5E3DC] hover:bg-[#ECEAE2]'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  selectedTargetUid === 'ALL' ? 'bg-[#FF441F] text-white' : 'bg-white text-[#121316]'
                }`}
              >
                <Radio className="w-4 h-4" />
              </div>
              <div className="text-left">
                <p className="font-display font-bold text-sm">All Online Friends</p>
                <p className={`text-xs ${selectedTargetUid === 'ALL' ? 'text-[#A1A4AE]' : 'text-[#64666E]'}`}>
                  Broadcast to {onlineCount} available {onlineCount === 1 ? 'friend' : 'friends'}
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-bold uppercase tracking-wider">
              {selectedTargetUid === 'ALL' ? 'ACTIVE' : 'GROUP'}
            </span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2 max-h-[320px] overflow-y-auto pr-0.5">
            {friends.map((friend) => {
              const isSelected = selectedTargetUid === friend.uid;
              const isFriendTalking = friend.online && friend.isTalking;
              const isDnd = friend.online && friend.status === 'dnd';

              return (
                <div
                  key={friend.uid}
                  className={`rounded-2xl border p-2.5 flex items-center justify-between gap-2 transition-all ${
                    isFriendTalking
                      ? 'bg-[#ECFDF5] border-[#10B981]'
                      : isSelected
                        ? 'bg-[#FFF3F0] border-[#FF441F]'
                        : 'bg-white border-[#E5E3DC]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTarget(friend.uid)}
                    className="flex-1 min-w-0 min-h-[44px] flex items-center gap-3 text-left"
                  >
                    <div
                      className="w-10 h-10 rounded-xl text-white font-display font-bold text-sm flex items-center justify-center shrink-0 relative"
                      style={{ backgroundColor: friend.avatarColor }}
                    >
                      {friend.displayName.slice(0, 2).toUpperCase()}
                      <span
                        className={`w-3 h-3 rounded-full border-2 border-white absolute -bottom-0.5 -right-0.5 ${
                          !friend.online
                            ? 'bg-[#9CA3AF]'
                            : isDnd
                              ? 'bg-[#F59E0B]'
                              : 'bg-[#10B981]'
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="font-display font-bold text-sm text-[#121316] truncate">
                          {friend.displayName}
                        </p>
                        {isFriendTalking && (
                          <Volume2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                        )}
                        {isDnd && (
                          <BellOff className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[#64666E] truncate tabular-nums">
                        {isFriendTalking
                          ? 'Talking now'
                          : !friend.online
                            ? 'Offline'
                            : isDnd
                              ? 'Do Not Disturb'
                              : friend.webrtcState === 'connected'
                                ? 'Live WebRTC'
                                : 'Online'}
                        {' · '}
                        Closeness {friend.friendshipStrength}%
                        {spatialAudioEnabled ? ` · ${formatPanPosition(friend.spatialPan)}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onAuditionFriendSpatial(friend)}
                      title={`Test stereo pan (${formatPanPosition(friend.spatialPan)})`}
                      aria-label={`Test spatial audio position for ${friend.displayName}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl text-[#64666E] hover:text-[#FF441F] hover:bg-[#FFF3F0] flex items-center justify-center transition-colors"
                    >
                      <Headphones className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRemoveFriend(friend.uid)}
                      aria-label={`Remove ${friend.displayName}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
