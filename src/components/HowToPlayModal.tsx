import { X } from 'lucide-react';

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

export function HowToPlayModal({ open, onClose }: HowToPlayModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
    >
      <div className="animate-pop max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-bold tracking-wider text-[#FF4E1A] uppercase">ShortDistance Guide</p>
            <h2 id="how-to-play-title" className="mt-1 font-display text-2xl font-extrabold text-slate-900">
              How to Play WORD BATTLE &amp; Couple Games
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Two players · Real-time turns · Friends &amp; Live Rooms
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close instructions"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-2xl border border-slate-200 bg-[#FAFAFB] text-slate-600 hover:border-slate-300 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-600">
          <section className="space-y-2">
            <h3 className="font-display text-base font-extrabold text-slate-900">1. Connect &amp; Start</h3>
            <p>
              Pick any game from <strong>Find Game</strong>, share your 6-character room code or browse{' '}
              <strong>Live Rooms</strong>. Or add your partner under <strong>Friends</strong>, chat live, and tap{' '}
              <strong>Request to Join</strong> to load straight into a shared lobby together.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-extrabold text-slate-900">
              2. Five Moves During Your WORD BATTLE Turn
            </h3>
            <ul className="space-y-2 text-slate-600">
              <li>
                <strong className="text-slate-900">Reveal Hint:</strong> Unlocks the next progressive clue. Fewer hints used means higher round points.
              </li>
              <li>
                <strong className="text-slate-900">Multiple Choice:</strong> Generates a verified 4-option trivia check to narrow down facts without spoiling the word.
              </li>
              <li>
                <strong className="text-slate-900">Ask Yes/No Question:</strong> Ask anything factual like &ldquo;Is it in Europe?&rdquo; or &ldquo;Does it use the euro?&rdquo; and receive YES, NO, or NOT SURE.
              </li>
              <li>
                <strong className="text-slate-900">Make a Guess:</strong> Submit the secret word. Correct guesses win the round immediately; incorrect guesses pass the turn (or forfeit in Sudden Death).
              </li>
              <li>
                <strong className="text-slate-900">Pass Turn:</strong> Hand control to your partner without revealing another hint.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h3 className="font-display text-base font-extrabold text-slate-900">3. WORD BATTLE Scoring</h3>
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#FAFAFB]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">When Solved</th>
                    <th className="px-4 py-2.5 text-right font-bold">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 tabular-nums text-slate-700">
                  <tr><td className="px-4 py-2">Before revealing additional hints (Hint 1)</td><td className="px-4 py-2 text-right font-mono font-bold text-[#FF4E1A]">6 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 2</td><td className="px-4 py-2 text-right font-mono font-bold text-[#FF4E1A]">5 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 3</td><td className="px-4 py-2 text-right font-mono font-bold text-blue-600">4 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 4</td><td className="px-4 py-2 text-right font-mono font-bold text-blue-600">3 pts</td></tr>
                  <tr><td className="px-4 py-2">After Hint 5</td><td className="px-4 py-2 text-right font-mono font-bold text-slate-800">2 pts</td></tr>
                  <tr><td className="px-4 py-2">Hints 6–8 (if enabled)</td><td className="px-4 py-2 text-right font-mono font-bold text-slate-500">1 pt</td></tr>
                  <tr><td className="px-4 py-2">Incorrect guess / Unanswered round</td><td className="px-4 py-2 text-right font-mono text-slate-400">0 pts</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-extrabold text-slate-900">
              4. Sentence Chain Story Rules (Solo AI &amp; Live 2-Player)
            </h3>
            <ul className="space-y-1.5 text-slate-600">
              <li>
                <strong className="text-slate-900">One Sentence Per Turn:</strong> Every turn is strictly limited to one single sentence without chatter. Extra sentences trigger a reminder and only sentence #1 counts.
              </li>
              <li>
                <strong className="text-slate-900">Opening &amp; Pacing:</strong> Choose a genre for an AI opening line or submit Sentence #1 yourself. Stories naturally build toward a climax and conclude with <strong>[THE END]</strong> around turns 12–16.
              </li>
              <li>
                <strong className="text-slate-900">Compile Anytime:</strong> Type <strong>READ FULL STORY</strong> or <strong>COMPILE</strong> (or tap Read Full Story) to stitch every valid sentence into one clean paragraph.
              </li>
            </ul>
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-2xl bg-[#FF4E1A] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#E63E0D]"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
