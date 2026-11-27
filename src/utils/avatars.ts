export interface AvatarOption {
  id: string;
  label: string;
  imageSrc: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'cartographer',
    label: 'Cartographer',
    imageSrc: '/src/assets/images/avatar_cartographer_1795736046727.jpg',
  },
  {
    id: 'archivist',
    label: 'Archivist',
    imageSrc: '/src/assets/images/avatar_archivist_1795736046149.jpg',
  },
  {
    id: 'tactician',
    label: 'Tactician',
    imageSrc: '/src/assets/images/avatar_tactician_1795736046728.jpg',
  },
  {
    id: 'linguist',
    label: 'Linguist',
    imageSrc: '/src/assets/images/avatar_linguist_1795736047278.jpg',
  },
];

export const EMBLEM_IMAGE_SRC = '/src/assets/images/word_battle_emblem_1795736046717.jpg';

export function getAvatarImage(avatarId: string): string {
  return AVATAR_OPTIONS.find((a) => a.id === avatarId)?.imageSrc ?? AVATAR_OPTIONS[0].imageSrc;
}

export const LOCATION_PRESETS: string[] = [
  'Malta 🇲🇹',
  'London 🇬🇧',
  'Tokyo 🇯🇵',
  'New York 🇺🇸',
  'Lisbon 🇵🇹',
  'Paris 🇫🇷',
  'Sydney 🇦🇺',
  'São Paulo 🇧🇷',
  'Seoul 🇰🇷',
  'Cairo 🇪🇬',
  'Toronto 🇨🇦',
  'Reykjavik 🇮🇸',
];
