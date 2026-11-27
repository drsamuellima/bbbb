import { useState } from 'react';
import { getAvatarImage } from '../utils/avatars';

interface PlayerAvatarProps {
  avatarId: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  highlighted?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, string> = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-20 h-20',
};

export function PlayerAvatar({ avatarId, name, size = 'md', highlighted = false }: PlayerAvatarProps) {
  const [failed, setFailed] = useState(false);
  const src = getAvatarImage(avatarId);
  const initial = (name.trim()[0] || 'P').toUpperCase();

  return (
    <div
      className={`${SIZE_CLASSES[size]} relative shrink-0 overflow-hidden rounded-xl border transition-colors ${
        highlighted
          ? 'border-violet-400 ring-2 ring-violet-500/30'
          : 'border-slate-700/60 bg-slate-900'
      }`}
    >
      {!failed ? (
        <img
          src={src}
          alt={`${name} avatar`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-900 to-slate-900 font-display text-lg font-bold text-slate-100">
          {initial}
        </div>
      )}
    </div>
  );
}
