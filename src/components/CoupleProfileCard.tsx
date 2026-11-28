import { useState } from 'react';
import { CalendarHeart, Check, Edit3, Flame, Heart, Sparkles, Trophy, Unlink, X } from 'lucide-react';
import type { CoupleRelationshipProfile, CoupleRequestItem, FriendInfo } from '../../shared/social';
import coupleEmblemImg from '../assets/images/couple_emblem_1795805120627.jpg';
import { getAvatarImage } from '../utils/avatars';

interface CoupleProfileCardProps {
  coupleProfile: CoupleRelationshipProfile | null;
  incomingRequests?: CoupleRequestItem[];
  outgoingRequests?: CoupleRequestItem[];
  friends?: FriendInfo[];
  compact?: boolean;
  onRespondCoupleRequest?: (requestId: string, accept: boolean) => Promise<unknown>;
  onSendCoupleRequest?: (friendUserId: string, metDate: string, coupleName?: string) => Promise<unknown>;
  onUpdateCoupleDetails?: (patch: { metDate?: string; coupleName?: string }) => Promise<unknown>;
  onUnlinkCouple?: () => Promise<void>;
  onOpenFriends?: () => void;
}

export function calculateDaysTogether(metDate: string): number {
  const start = Date.parse(`${metDate}T00:00:00Z`);
  if (!Number.isFinite(start)) return 0;
  const todayUtc = Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate()
  );
  return Math.max(1, Math.floor((todayUtc - start) / 86400000) + 1);
}

export function formatMetDateLabel(metDate: string): string {
  const parsed = new Date(`${metDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return metDate;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getCoupleRank(points: number): string {
  if (points >= 250) return 'Forever Legends';
  if (points >= 120) return 'Unstoppable Pair';
  if (points >= 50) return 'Dynamic Duo';
  if (points >= 15) return 'Synced Hearts';
  return 'New Spark';
}

export function CoupleProfileCard({
  coupleProfile,
  incomingRequests = [],
  outgoingRequests = [],
  friends = [],
  compact = false,
  onRespondCoupleRequest,
  onSendCoupleRequest,
  onUpdateCoupleDetails,
  onUnlinkCouple,
  onOpenFriends,
}: CoupleProfileCardProps) {
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDate, setEditDate] = useState(coupleProfile?.metDate ?? '');
  const [editName, setEditName] = useState(coupleProfile?.coupleName ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [newMetDate, setNewMetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newCoupleName, setNewCoupleName] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  if (coupleProfile) {
    const daysTogether = calculateDaysTogether(coupleProfile.metDate);
    const rankLabel = getCoupleRank(coupleProfile.combinedPoints);
    const recent = coupleProfile.recentContributions ?? [];

    async function handleSaveEdit(e: React.FormEvent) {
      e.preventDefault();
      if (!onUpdateCoupleDetails) return;
      setSaving(true);
      setFormErr(null);
      try {
        await onUpdateCoupleDetails({
          metDate: editDate,
          coupleName: editName.trim(),
        });
        setEditing(false);
      } catch (err) {
        setFormErr((err as Error).message);
      } finally {
        setSaving(false);
      }
    }

    return (
      <section className="overflow-hidden rounded-3xl border border-rose-200/80 bg-white shadow-[0_8px_30px_rgba(255,78,26,0.08)]">
        {/* Warm Editorial Couple Header */}
        <div className="relative flex flex-wrap items-center justify-between gap-4 bg-gradient-to-br from-[#FFF3EE] via-white to-rose-50/80 p-5 sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-rose-200 bg-rose-50 shadow-xs">
              {!emblemFailed ? (
                <img
                  src={coupleEmblemImg}
                  alt="Couple crest"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[#FF4E1A]">
                  <Heart className="h-7 w-7 fill-current" />
                </div>
              )}
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-extrabold tracking-wider text-[#FF4E1A] uppercase">
                Couple Profile · {rankLabel}
              </p>
              <h2 className="mt-0.5 truncate font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
                {coupleProfile.coupleName}
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-600">
                <CalendarHeart className="h-3.5 w-3.5 text-rose-500" />
                <span>Met {formatMetDateLabel(coupleProfile.metDate)}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-bold text-slate-900 tabular-nums">{daysTogether} days together</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Overlapping partner avatars */}
            <div className="flex -space-x-2.5">
              <img
                src={getAvatarImage(coupleProfile.partnerA.avatar)}
                alt={coupleProfile.partnerA.displayName}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-2xl border-2 border-white object-cover shadow-xs"
              />
              <img
                src={getAvatarImage(coupleProfile.partnerB.avatar)}
                alt={coupleProfile.partnerB.displayName}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-2xl border-2 border-white object-cover shadow-xs"
              />
            </div>

            {onUpdateCoupleDetails && !compact && (
              <button
                type="button"
                onClick={() => {
                  setEditDate(coupleProfile.metDate);
                  setEditName(coupleProfile.coupleName);
                  setFormErr(null);
                  setEditing((v) => !v);
                }}
                aria-label="Edit Couple Details"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#FF4E1A] hover:text-[#FF4E1A]"
              >
                <Edit3 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Shared Points Pool Metrics */}
        <div className="grid grid-cols-3 divide-x divide-slate-100 border-t border-slate-100 bg-white text-center tabular-nums">
          <div className="p-2.5 sm:p-4">
            <p className="text-[10px] font-semibold text-slate-500 sm:text-[11px]">Couple Points</p>
            <p className="mt-0.5 font-mono text-xl font-extrabold text-[#FF4E1A] sm:mt-1 sm:text-2xl">
              {coupleProfile.combinedPoints}
            </p>
            <p className="text-[10px] font-medium text-slate-400">Pooled</p>
          </div>
          <div className="p-2.5 sm:p-4">
            <p className="text-[10px] font-semibold text-slate-500 sm:text-[11px]">Days Together</p>
            <p className="mt-0.5 font-mono text-xl font-extrabold text-slate-900 sm:mt-1 sm:text-2xl">{daysTogether}</p>
            <p className="truncate text-[10px] font-medium text-slate-400">{coupleProfile.metDate}</p>
          </div>
          <div className="p-2.5 sm:p-4">
            <p className="text-[10px] font-semibold text-slate-500 sm:text-[11px]">Games Pooled</p>
            <p className="mt-0.5 font-mono text-xl font-extrabold text-rose-600 sm:mt-1 sm:text-2xl">
              {coupleProfile.matchesPlayedTogether}
            </p>
            <p className="text-[10px] font-medium text-slate-400">Shared matches</p>
          </div>
        </div>

        {/* Inline Edit Drawer */}
        {editing && (
          <form onSubmit={handleSaveEdit} className="space-y-3 border-t border-slate-100 bg-[#FAFAFB] p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Couple Name</label>
                <input
                  type="text"
                  maxLength={48}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">When We Met</label>
                <input
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
                />
              </div>
            </div>
            {formErr && <p className="text-xs font-semibold text-rose-600">{formErr}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {onUnlinkCouple ? (
                confirmUnlink ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmUnlink(false);
                        void onUnlinkCouple();
                      }}
                      className="min-h-[36px] rounded-xl bg-rose-600 px-3 text-xs font-bold text-white"
                    >
                      Confirm Unlink
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUnlink(false)}
                      className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmUnlink(true)}
                    className="flex min-h-[36px] items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-600"
                  >
                    <Unlink className="h-3.5 w-3.5" /> Unlink Couple
                  </button>
                )
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-600"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex min-h-[38px] items-center gap-1 rounded-xl bg-[#FF4E1A] px-4 text-xs font-bold text-white hover:bg-[#E63E0D] disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Recent Shared Contributions */}
        {!compact && recent.length > 0 && (
          <div className="border-t border-slate-100 bg-[#FAFAFB] px-5 py-3.5">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <Sparkles className="h-3.5 w-3.5 text-[#FF4E1A]" /> Recent Shared Points
            </p>
            <ul className="space-y-1.5">
              {recent.slice(0, 4).map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 text-xs text-slate-700"
                >
                  <span className="truncate font-medium">
                    {entry.gameTitle} · {entry.p1Name} +{entry.p1Points} &amp; {entry.p2Name} +{entry.p2Points}
                  </span>
                  <span className="shrink-0 font-mono font-extrabold text-[#FF4E1A] tabular-nums">
                    +{entry.totalAdded} pts
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  // Not yet coupled -> Show Incoming / Outgoing Couple Requests + "Are you a couple?" CTA
  const hasIncoming = incomingRequests.length > 0;
  const hasOutgoing = outgoingRequests.length > 0;

  return (
    <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF3EE] text-[#FF4E1A]">
            <Heart className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-extrabold text-slate-900">
              Couple Profile &amp; Shared Score Pool
            </h2>
            <p className="text-xs text-slate-500">
              Link as a couple, save when you met, and pool both players&apos; points across every game.
            </p>
          </div>
        </div>

        {onSendCoupleRequest && friends.length > 0 && !showCreateForm && (
          <button
            type="button"
            onClick={() => {
              setSelectedFriendId(friends[0].userId);
              setShowCreateForm(true);
              setFormErr(null);
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-[#FF4E1A] px-4 text-xs font-bold text-white shadow-xs hover:bg-[#E63E0D]"
          >
            <Heart className="h-3.5 w-3.5 fill-current" /> We&apos;re a Couple
          </button>
        )}

        {friends.length === 0 && onOpenFriends && (
          <button
            type="button"
            onClick={onOpenFriends}
            className="min-h-[40px] rounded-2xl border border-[#FF4E1A]/30 bg-[#FFF3EE] px-4 text-xs font-bold text-[#FF4E1A] hover:bg-[#FFE6DC]"
          >
            Add Partner in Friends →
          </button>
        )}
      </div>

      {/* Incoming Couple Invites */}
      {hasIncoming && (
        <div className="space-y-2 pt-1">
          {incomingRequests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5"
            >
              <div className="flex items-center gap-2.5">
                <img
                  src={getAvatarImage(req.fromAvatar)}
                  alt={req.fromDisplayName}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-xl object-cover"
                />
                <div>
                  <p className="text-xs font-extrabold text-slate-900">
                    {req.fromDisplayName} asked to link as a Couple!
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {req.coupleName} · Met {formatMetDateLabel(req.metDate)}
                  </p>
                </div>
              </div>
              {onRespondCoupleRequest && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyReqId === req.id}
                    onClick={async () => {
                      setBusyReqId(req.id);
                      try {
                        await onRespondCoupleRequest(req.id, true);
                      } finally {
                        setBusyReqId(null);
                      }
                    }}
                    className="flex min-h-[36px] items-center gap-1 rounded-xl bg-[#FF4E1A] px-3.5 text-xs font-bold text-white hover:bg-[#E63E0D]"
                  >
                    <Heart className="h-3 w-3 fill-current" /> Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyReqId === req.id}
                    onClick={async () => {
                      setBusyReqId(req.id);
                      try {
                        await onRespondCoupleRequest(req.id, false);
                      } finally {
                        setBusyReqId(null);
                      }
                    }}
                    className="flex min-h-[36px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600"
                  >
                    Decline
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Outgoing Pending Couple Requests */}
      {hasOutgoing && (
        <div className="space-y-1.5">
          {outgoingRequests.map((req) => (
            <div
              key={req.id}
              className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs"
            >
              <span className="font-semibold text-amber-900">
                Couple invite sent to {req.toDisplayName} (Met {formatMetDateLabel(req.metDate)})
              </span>
              <span className="font-mono font-bold text-amber-700">Pending</span>
            </div>
          ))}
        </div>
      )}

      {/* Inline "We're a Couple" Setup Form */}
      {showCreateForm && onSendCoupleRequest && friends.length > 0 && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedFriendId || !newMetDate) return;
            setSaving(true);
            setFormErr(null);
            try {
              await onSendCoupleRequest(selectedFriendId, newMetDate, newCoupleName.trim() || undefined);
              setShowCreateForm(false);
            } catch (err) {
              setFormErr((err as Error).message);
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-3 rounded-2xl border border-rose-200 bg-[#FFF9F7] p-4"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold text-slate-900">Link Your Couple Profile</p>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Select Partner</label>
              <select
                value={selectedFriendId}
                onChange={(e) => setSelectedFriendId(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
              >
                {friends.map((f) => (
                  <option key={f.userId} value={f.userId}>
                    {f.displayName} ({f.friendCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">When Did You Meet?</label>
              <input
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                value={newMetDate}
                onChange={(e) => setNewMetDate(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Couple Name (Optional)</label>
              <input
                type="text"
                maxLength={48}
                value={newCoupleName}
                onChange={(e) => setNewCoupleName(e.target.value)}
                placeholder="e.g. Lizi & Alex"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#FF4E1A] focus:outline-none"
              />
            </div>
          </div>
          {formErr && <p className="text-xs font-semibold text-rose-600">{formErr}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FF4E1A] px-4 text-xs font-bold text-white hover:bg-[#E63E0D] disabled:opacity-60"
            >
              <Flame className="h-3.5 w-3.5" />
              {saving ? 'Sending...' : 'Send Couple Request'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
