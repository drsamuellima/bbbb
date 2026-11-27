import { AVATAR_OPTIONS, LOCATION_PRESETS } from '../utils/avatars';
import { PlayerAvatar } from './PlayerAvatar';

interface ProfileCustomizerProps {
  displayName: string;
  avatar: string;
  locationLabel: string;
  onChangeName: (name: string) => void;
  onChangeAvatar: (avatar: string) => void;
  onChangeLocation: (location: string) => void;
  nameLabel?: string;
}

export function ProfileCustomizer({
  displayName,
  avatar,
  locationLabel,
  onChangeName,
  onChangeAvatar,
  onChangeLocation,
  nameLabel = 'Your Display Name',
}: ProfileCustomizerProps) {
  return (
    <div className="space-y-5">
      <div>
        <label className="mb-2 block text-sm font-medium text-slate-200">{nameLabel}</label>
        <input
          type="text"
          maxLength={28}
          value={displayName}
          onChange={(e) => onChangeName(e.target.value)}
          placeholder="e.g. Elena"
          className="min-h-[44px] w-full rounded-xl border border-slate-700/70 bg-[#0A1022] px-4 py-2.5 text-base text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
        />
      </div>

      <div>
        <span className="mb-2.5 block text-sm font-medium text-slate-200">Choose Avatar</span>
        <div className="grid grid-cols-4 gap-3">
          {AVATAR_OPTIONS.map((opt) => {
            const active = avatar === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeAvatar(opt.id)}
                className={`flex min-h-[44px] flex-col items-center gap-2 rounded-xl border p-2.5 transition-colors ${
                  active
                    ? 'border-violet-500 bg-violet-500/10 text-white'
                    : 'border-slate-800 bg-[#0A1022] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <PlayerAvatar avatarId={opt.id} name={opt.label} size="md" highlighted={active} />
                <span className="text-xs font-medium whitespace-nowrap">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-slate-200">
          City or Country Badge <span className="font-normal text-slate-400">(Display label only)</span>
        </label>
        <input
          type="text"
          maxLength={36}
          value={locationLabel}
          onChange={(e) => onChangeLocation(e.target.value)}
          placeholder="e.g. Malta 🇲🇹 or London 🇬🇧"
          className="min-h-[44px] w-full rounded-xl border border-slate-700/70 bg-[#0A1022] px-4 py-2.5 text-base text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
        />
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {LOCATION_PRESETS.slice(0, 8).map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => onChangeLocation(loc)}
              className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                locationLabel === loc
                  ? 'border-blue-500 bg-blue-500/15 text-blue-200'
                  : 'border-slate-800 bg-[#0A1022] text-slate-300 hover:border-slate-700'
              }`}
            >
              {loc}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
