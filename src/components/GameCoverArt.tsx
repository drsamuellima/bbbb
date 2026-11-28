import { useState } from 'react';
import type { CoupleGameId } from '../../shared/coupleGames';
import imgWordBattle from '../assets/images/spotlight_word_battle_1795805118902.jpg';
import imgSentenceChain from '../assets/images/spotlight_sentence_chain_1795819899561.jpg';
import imgWavelength from '../assets/images/spotlight_wavelength_1795805119546.jpg';
import imgConnectFour from '../assets/images/spotlight_connect_four_1795805120061.jpg';
import imgHeartbeat from '../assets/images/spotlight_heartbeat_1795805119927.jpg';
import imgCrossyHop from '../assets/images/game_crossy_hop_1795883694563.jpg';
import imgMiniGolf from '../assets/images/game_mini_golf_1795883694882.jpg';
import imgSketch from '../assets/images/game_sketch_charades_1795883695423.jpg';
import imgWouldYouRather from '../assets/images/game_would_you_rather_1795883696110.jpg';
import imgMemory from '../assets/images/game_memory_cards_1795883696128.jpg';
import imgTruthBluff from '../assets/images/game_truth_trivia_1795883696495.jpg';

export type AnyGameId = 'word_battle' | CoupleGameId;

const PHOTO_MAP: Partial<Record<AnyGameId, string>> = {
  word_battle: imgWordBattle,
  sentence_chain: imgSentenceChain,
  wavelength: imgWavelength,
  connect_four: imgConnectFour,
  heartbeat_sync: imgHeartbeat,
  crossy_hop: imgCrossyHop,
  mini_golf: imgMiniGolf,
  sketch_guess: imgSketch,
  would_you_rather: imgWouldYouRather,
  memory_match: imgMemory,
  truth_or_bluff: imgTruthBluff,
};

const GRADIENT_MAP: Record<AnyGameId, string> = {
  word_battle: 'from-orange-500 via-rose-500 to-amber-500',
  crossy_hop: 'from-emerald-500 via-teal-500 to-sky-500',
  mini_golf: 'from-lime-500 via-emerald-500 to-cyan-500',
  sentence_chain: 'from-amber-400 via-orange-500 to-rose-500',
  wavelength: 'from-indigo-500 via-blue-500 to-orange-500',
  connect_four: 'from-sky-500 via-blue-600 to-indigo-600',
  heartbeat_sync: 'from-rose-500 via-pink-500 to-orange-500',
  sketch_guess: 'from-amber-400 via-rose-400 to-violet-500',
  would_you_rather: 'from-orange-500 via-pink-500 to-indigo-500',
  memory_match: 'from-violet-500 via-purple-500 to-pink-500',
  truth_or_bluff: 'from-slate-800 via-indigo-900 to-orange-600',
  how_well_know_me: 'from-[#FF4E1A] via-amber-500 to-yellow-400',
  this_or_that: 'from-cyan-500 via-sky-500 to-blue-600',
  whos_most_likely: 'from-fuchsia-500 via-rose-500 to-orange-400',
  two_truths_lie: 'from-emerald-500 via-teal-600 to-slate-800',
  finish_sentence: 'from-sky-400 via-indigo-500 to-purple-500',
  emoji_charades: 'from-yellow-400 via-orange-500 to-pink-500',
  tic_tac_toe: 'from-orange-500 via-red-500 to-blue-600',
  partner_hangman: 'from-rose-500 via-red-500 to-amber-500',
};

function IllustratedScene({ gameId }: { gameId: AnyGameId }) {
  switch (gameId) {
    case 'how_well_know_me':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="hwkm-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFF1EB" />
              <stop offset="55%" stopColor="#FFE1D4" />
              <stop offset="100%" stopColor="#FDE68A" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#hwkm-bg)" />
          <circle cx="160" cy="78" r="64" fill="#FF4E1A" fillOpacity="0.12" />
          <polygon points="160,12 108,168 212,168" fill="#FFFFFF" fillOpacity="0.45" />
          <rect x="44" y="42" width="106" height="96" rx="18" fill="#FFFFFF" stroke="#FED7AA" strokeWidth="2" />
          <rect x="170" y="42" width="106" height="96" rx="18" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2" />
          <circle cx="97" cy="74" r="16" fill="#FF4E1A" />
          <text x="97" y="80" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="800" fontFamily="sans-serif">?</text>
          <rect x="64" y="102" width="66" height="9" rx="4.5" fill="#FDBA74" />
          <rect x="74" y="117" width="46" height="7" rx="3.5" fill="#FFEDD5" />
          <circle cx="223" cy="74" r="16" fill="#2563EB" />
          <path d="M216 74l5 5 10-10" stroke="#FFFFFF" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="190" y="102" width="66" height="9" rx="4.5" fill="#93C5FD" />
          <rect x="198" y="117" width="50" height="7" rx="3.5" fill="#DBEAFE" />
          <rect x="136" y="144" width="48" height="20" rx="10" fill="#0F172A" />
          <text x="160" y="158" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="800" fontFamily="monospace">50/50</text>
        </svg>
      );
    case 'this_or_that':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="180" fill="#FFF3EE" />
          <rect x="160" y="0" width="160" height="180" fill="#EFF6FF" />
          <rect x="26" y="34" width="108" height="112" rx="20" fill="#FF4E1A" />
          <rect x="186" y="34" width="108" height="112" rx="20" fill="#2563EB" />
          <circle cx="80" cy="76" r="20" fill="#FFFFFF" fillOpacity="0.22" />
          <text x="80" y="84" textAnchor="middle" fill="#FFFFFF" fontSize="22" fontWeight="900" fontFamily="sans-serif">A</text>
          <rect x="52" y="108" width="56" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.8" />
          <circle cx="240" cy="76" r="20" fill="#FFFFFF" fillOpacity="0.22" />
          <text x="240" y="84" textAnchor="middle" fill="#FFFFFF" fontSize="22" fontWeight="900" fontFamily="sans-serif">B</text>
          <rect x="212" y="108" width="56" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.8" />
          <circle cx="160" cy="90" r="22" fill="#0F172A" stroke="#FFFFFF" strokeWidth="4" />
          <path d="M162 77l-7 13h7l-2 13 9-15h-7z" fill="#FACC15" />
        </svg>
      );
    case 'whos_most_likely':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="wml-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDF2F8" />
              <stop offset="100%" stopColor="#FFF7ED" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#wml-bg)" />
          <circle cx="96" cy="94" r="38" fill="#FF4E1A" fillOpacity="0.16" />
          <circle cx="224" cy="94" r="38" fill="#2563EB" fillOpacity="0.16" />
          <circle cx="96" cy="92" r="26" fill="#FF4E1A" />
          <circle cx="224" cy="92" r="26" fill="#2563EB" />
          <text x="96" y="99" textAnchor="middle" fill="#FFFFFF" fontSize="18" fontWeight="800" fontFamily="sans-serif">P1</text>
          <text x="224" y="99" textAnchor="middle" fill="#FFFFFF" fontSize="18" fontWeight="800" fontFamily="sans-serif">P2</text>
          <path d="M144 44l10-16 12 12 12-12 10 16z" fill="#F59E0B" stroke="#B45309" strokeWidth="2" strokeLinejoin="round" />
          <rect x="134" y="136" width="52" height="22" rx="11" fill="#0F172A" />
          <text x="160" y="151" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="800" fontFamily="sans-serif">VOTE</text>
        </svg>
      );
    case 'two_truths_lie':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="ttl-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ECFDF5" />
              <stop offset="100%" stopColor="#E0F2FE" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#ttl-bg)" />
          <rect x="24" y="34" width="84" height="112" rx="16" fill="#FFFFFF" stroke="#10B981" strokeWidth="2.5" />
          <circle cx="66" cy="70" r="15" fill="#10B981" />
          <path d="M59 70l5 5 9-9" stroke="#FFFFFF" strokeWidth="3" fill="none" strokeLinecap="round" />
          <rect x="40" y="98" width="52" height="7" rx="3.5" fill="#A7F3D0" />
          <rect x="46" y="112" width="40" height="7" rx="3.5" fill="#D1FAE5" />

          <rect x="118" y="26" width="84" height="122" rx="16" fill="#0F172A" />
          <circle cx="160" cy="68" r="17" fill="#F43F5E" />
          <path d="M154 62l12 12M166 62l-12 12" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          <rect x="134" y="98" width="52" height="8" rx="4" fill="#FB7185" />
          <rect x="142" y="114" width="36" height="7" rx="3.5" fill="#334155" />

          <rect x="212" y="34" width="84" height="112" rx="16" fill="#FFFFFF" stroke="#10B981" strokeWidth="2.5" />
          <circle cx="254" cy="70" r="15" fill="#10B981" />
          <path d="M247 70l5 5 9-9" stroke="#FFFFFF" strokeWidth="3" fill="none" strokeLinecap="round" />
          <rect x="228" y="98" width="52" height="7" rx="3.5" fill="#A7F3D0" />
          <rect x="234" y="112" width="40" height="7" rx="3.5" fill="#D1FAE5" />
        </svg>
      );
    case 'finish_sentence':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="fs-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EFF6FF" />
              <stop offset="100%" stopColor="#FDF4FF" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#fs-bg)" />
          <rect x="28" y="30" width="264" height="36" rx="12" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="44" y="44" width="120" height="8" rx="4" fill="#0F172A" />
          <rect x="172" y="44" width="96" height="8" rx="4" stroke="#FF4E1A" strokeWidth="2" strokeDasharray="4 4" fill="#FFF3EE" />
          <rect x="28" y="84" width="124" height="66" rx="16" fill="#FF4E1A" />
          <rect x="44" y="104" width="92" height="8" rx="4" fill="#FFFFFF" />
          <rect x="44" y="120" width="66" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.65" />
          <rect x="168" y="84" width="124" height="66" rx="16" fill="#2563EB" />
          <rect x="184" y="104" width="92" height="8" rx="4" fill="#FFFFFF" />
          <rect x="184" y="120" width="72" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.65" />
        </svg>
      );
    case 'emoji_charades':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="ec-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF3C7" />
              <stop offset="100%" stopColor="#FCE7F3" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#ec-bg)" />
          <rect x="34" y="28" width="74" height="74" rx="20" fill="#FFFFFF" stroke="#FDBA74" strokeWidth="2" transform="rotate(-6 71 65)" />
          <rect x="123" y="22" width="74" height="74" rx="20" fill="#FFFFFF" stroke="#FB7185" strokeWidth="2" />
          <rect x="212" y="28" width="74" height="74" rx="20" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="2" transform="rotate(6 249 65)" />
          <text x="71" y="76" textAnchor="middle" fontSize="34">🎬</text>
          <text x="160" y="72" textAnchor="middle" fontSize="34">🍿</text>
          <text x="249" y="76" textAnchor="middle" fontSize="34">🌙</text>
          <rect x="52" y="122" width="216" height="32" rx="12" fill="#0F172A" />
          <text x="160" y="143" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="800" fontFamily="monospace">M _ V _ E  N I G H T</text>
        </svg>
      );
    case 'tic_tac_toe':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="320" height="180" fill="#FAFAFB" />
          <rect x="86" y="16" width="148" height="148" rx="22" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="3" />
          <line x1="136" y1="28" x2="136" y2="152" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
          <line x1="184" y1="28" x2="184" y2="152" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
          <line x1="98" y1="66" x2="222" y2="66" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
          <line x1="98" y1="114" x2="222" y2="114" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
          <path d="M104 34l20 20M124 34l-20 20" stroke="#FF4E1A" strokeWidth="6" strokeLinecap="round" />
          <path d="M150 80l20 20M170 80l-20 20" stroke="#FF4E1A" strokeWidth="6" strokeLinecap="round" />
          <path d="M196 126l20 20M216 126l-20 20" stroke="#FF4E1A" strokeWidth="6" strokeLinecap="round" />
          <line x1="108" y1="38" x2="212" y2="142" stroke="#FF4E1A" strokeOpacity="0.32" strokeWidth="10" strokeLinecap="round" />
          <circle cx="160" cy="44" r="11" fill="none" stroke="#2563EB" strokeWidth="6" />
          <circle cx="114" cy="136" r="11" fill="none" stroke="#2563EB" strokeWidth="6" />
        </svg>
      );
    case 'partner_hangman':
      return (
        <svg viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="ph-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFF1F2" />
              <stop offset="100%" stopColor="#FFFBEB" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#ph-bg)" />
          <g fill="#F43F5E">
            <path d="M90 52c-6-9-20-6-20 5 0 9 11 16 20 23 9-7 20-14 20-23 0-11-14-14-20-5z" />
            <path d="M136 52c-6-9-20-6-20 5 0 9 11 16 20 23 9-7 20-14 20-23 0-11-14-14-20-5z" />
            <path d="M182 52c-6-9-20-6-20 5 0 9 11 16 20 23 9-7 20-14 20-23 0-11-14-14-20-5z" />
          </g>
          <path d="M228 52c-6-9-20-6-20 5 0 9 11 16 20 23 9-7 20-14 20-23 0-11-14-14-20-5z" fill="#E2E8F0" />
          <g fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2">
            <rect x="44" y="106" width="38" height="44" rx="10" />
            <rect x="90" y="106" width="38" height="44" rx="10" />
            <rect x="136" y="106" width="38" height="44" rx="10" />
            <rect x="182" y="106" width="38" height="44" rx="10" />
            <rect x="228" y="106" width="38" height="44" rx="10" />
          </g>
          <text x="63" y="135" textAnchor="middle" fill="#0F172A" fontSize="20" fontWeight="900" fontFamily="monospace">S</text>
          <text x="109" y="135" textAnchor="middle" fill="#94A3B8" fontSize="20" fontWeight="900" fontFamily="monospace">_</text>
          <text x="155" y="135" textAnchor="middle" fill="#FF4E1A" fontSize="20" fontWeight="900" fontFamily="monospace">N</text>
          <text x="201" y="135" textAnchor="middle" fill="#0F172A" fontSize="20" fontWeight="900" fontFamily="monospace">C</text>
          <text x="247" y="135" textAnchor="middle" fill="#94A3B8" fontSize="20" fontWeight="900" fontFamily="monospace">_</text>
        </svg>
      );
    default:
      return null;
  }
}

interface GameCoverArtProps {
  gameId: AnyGameId;
  alt?: string;
  className?: string;
}

export function GameCoverArt({ gameId, alt = '', className = '' }: GameCoverArtProps) {
  const photo = PHOTO_MAP[gameId];
  const [imgFailed, setImgFailed] = useState(false);
  const gradient = GRADIENT_MAP[gameId] ?? 'from-orange-500 to-rose-500';

  if (photo && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-gradient-to-br ${gradient} ${className}`}>
        <img
          src={photo}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const hasSvg = !photo || imgFailed;
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br ${gradient} ${className}`}>
      {hasSvg && <IllustratedScene gameId={gameId} />}
    </div>
  );
}
