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
  nameLabel = 'Username',
}: ProfileCustomizerProps) {
  return (
    <div className="space-y-5">
      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-900">{nameLabel}</label>
        <input
          type="text"
          maxLength={28}
          value={displayName}
          onChange={(e) => onChangeName(e.target.value)}
          placeholder="e.g. Elena"
          className="min-h-[46px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
        />
      </div>

      <div>
        <span className="mb-2.5 block text-sm font-semibold text-slate-900">Choose Avatar</span>
        <div className="grid grid-cols-4 gap-2.5">
          {AVATAR_OPTIONS.map((opt) => {
            const active = avatar === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeAvatar(opt.id)}
                className={`flex min-h-[44px] flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition-all ${
                  active
                    ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A] shadow-sm'
                    : 'border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <PlayerAvatar avatarId={opt.id} name={opt.label} size="md" highlighted={active} />
                <span className="text-[11px] font-semibold whitespace-nowrap">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-900">
          City or Country Badge <span className="font-normal text-slate-400">(Display label)</span>
        </label>
        <input
          type="text"
          maxLength={36}
          value={locationLabel}
          onChange={(e) => onChangeLocation(e.target.value)}
          placeholder="e.g. Malta 🇲🇹 or London 🇬🇧"
          className="min-h-[46px] w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
        />
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {LOCATION_PRESETS.slice(0, 8).map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => onChangeLocation(loc)}
              className={`min-h-[34px] rounded-xl border px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                locationLabel === loc
                  ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300'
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
