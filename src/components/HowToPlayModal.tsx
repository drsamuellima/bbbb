import { X } from 'lucide-react';

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

export function HowToPlayModal({ open, onClose }: HowToPlayModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
    >
      <div className="animate-pop max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/60 bg-[#0E152B] p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 id="how-to-play-title" className="font-display text-2xl font-bold text-white">
              How to Play WORD BATTLE
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Two players · Real-time turns · Server-protected secret words
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close instructions"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-300">
          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-white">1. Connect &amp; Start</h3>
            <p>
              Player 1 creates a private room, configures difficulty, category, rounds, and hints, then shares the
              6-character room code or invitation link. Player 2 joins from anywhere in the world.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-white">2. Five Moves During Your Turn</h3>
            <ul className="space-y-2 text-slate-300">
              <li>
                <strong className="text-white">Reveal Hint:</strong> Unlocks the next progressive clue. Fewer hints used means higher round points.
              </li>
              <li>
                <strong className="text-white">Multiple Choice:</strong> Generates a verified 4-option trivia check to narrow down facts without spoiling the word.
              </li>
              <li>
                <strong className="text-white">Ask Yes/No Question:</strong> Ask anything factual like &ldquo;Is it in Europe?&rdquo; or &ldquo;Does it use the euro?&rdquo; and receive YES, NO, or NOT SURE.
              </li>
              <li>
                <strong className="text-white">Make a Guess:</strong> Submit the secret word. Correct guesses win the round immediately; incorrect guesses pass the turn to your opponent (or forfeit the round in Sudden Death).
              </li>
              <li>
                <strong className="text-white">Pass Turn:</strong> Hand control to your opponent without revealing another hint.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h3 className="font-display text-base font-semibold text-white">3. Competitive Scoring</h3>
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0A1022]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">When Solved</th>
                    <th className="px-4 py-2.5 text-right font-medium">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  <tr><td className="px-4 py-2">Before revealing additional hints (Hint 1)</td><td className="px-4 py-2 text-right font-mono font-semibold text-violet-300">6 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 2</td><td className="px-4 py-2 text-right font-mono font-semibold text-violet-300">5 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 3</td><td className="px-4 py-2 text-right font-mono font-semibold text-blue-300">4 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 4</td><td className="px-4 py-2 text-right font-mono font-semibold text-blue-300">3 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 5</td><td className="px-4 py-2 text-right font-mono font-semibold text-slate-200">2 pts</td></tr>
                  <tr><td className="px-4 py-2">Hints 6–8 (if enabled)</td><td className="px-4 py-2 text-right font-mono font-semibold text-slate-400">1 pt</td></tr>
                  <tr><td className="px-4 py-2">Incorrect guess / Unanswered round</td><td className="px-4 py-2 text-right font-mono text-slate-500">0 pts</td></tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:brightness-110"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
