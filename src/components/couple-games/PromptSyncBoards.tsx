import { useState } from 'react';
import { Check, HelpCircle, Lock, Send, Sparkles, Zap } from 'lucide-react';
import type { CoupleActionPayload, CouplePlayer, CoupleRoundPublicData } from '../../../shared/coupleGames';

interface BoardProps {
  round: CoupleRoundPublicData;
  me: CouplePlayer;
  partner: CouplePlayer | undefined;
  players: CouplePlayer[];
  isRoundOver: boolean;
  onAction: (action: CoupleActionPayload) => void;
}

export function PromptSyncBoards({ round, me, partner, players, isRoundOver, onAction }: BoardProps) {
  const [statement, setStatement] = useState('');
  const [isTruthChoice, setIsTruthChoice] = useState(true);
  const [claims, setClaims] = useState<[string, string, string]>(['', '', '']);
  const [lieIdx, setLieIdx] = useState(0);
  const [sentenceText, setSentenceText] = useState('');
  const [interrogationInput, setInterrogationInput] = useState('');
  const [replyInput, setReplyInput] = useState('');
  const [noteInput, setNoteInput] = useState('');

  const gameId = round.gameId;

  function renderNoteBar() {
    if (!isRoundOver) return null;
    const revealedNotes = round.revealedNotes ?? {};
    const mySavedNote = round.myNote;

    return (
      <div className="mt-4 space-y-2.5 border-t border-slate-800/80 pt-3">
        {Object.keys(revealedNotes).length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {players.map((p) =>
              revealedNotes[p.id] ? (
                <div key={p.id} className="rounded-lg border border-slate-800 bg-[#0A1022] px-3 py-2 text-xs">
                  <span className="font-semibold text-violet-300">{p.displayName}: </span>
                  <span className="text-slate-200">{revealedNotes[p.id]}</span>
                </div>
              ) : null
            )}
          </div>
        )}
        {!mySavedNote && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!noteInput.trim()) return;
              onAction({ kind: 'submit_note', note: noteInput });
              setNoteInput('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={noteInput}
              maxLength={120}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Share a quick reaction note with your partner..."
              className="min-h-[40px] flex-1 rounded-xl border border-slate-700/80 bg-[#0A1022] px-3 text-xs text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!noteInput.trim()}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-[#101831] px-3.5 text-xs font-semibold text-slate-200 hover:border-violet-400 disabled:opacity-40"
            >
              Send Note
            </button>
          </form>
        )}
      </div>
    );
  }

  // 1. Would You Rather / This or That
  if (gameId === 'would_you_rather' || gameId === 'this_or_that') {
    const myPick = round.myLockedChoice as string | null;
    const revealed = round.revealedChoices;
    const p1 = players[0];
    const p2 = players[1];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-violet-300">
            {gameId === 'would_you_rather' ? 'Secret Dilemma' : 'Rapid Chemistry Check'}
            {round.categoryTag ? ` · ${round.categoryTag.toUpperCase()}` : ''}
          </p>
          {!myPick && !isRoundOver && (
            <button
              type="button"
              onClick={() => onAction({ kind: 'toggle_wager' })}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-semibold transition-colors ${
                round.myWager
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-[#0A1022] text-slate-300 hover:border-amber-400/60'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {round.myWager ? 'x2 Confidence Bet ON' : 'Double-Down x2'}
            </button>
          )}
        </div>

        <h2 className="font-display text-lg font-bold text-white sm:text-xl">{round.prompt}</h2>

        <div className="grid gap-3 sm:grid-cols-2">
          {(['A', 'B'] as const).map((opt) => {
            const label = opt === 'A' ? round.optionA : round.optionB;
            const selectedByMe = myPick === opt;
            const p1Picked = revealed && p1 && revealed[p1.id] === opt;
            const p2Picked = revealed && p2 && revealed[p2.id] === opt;

            return (
              <button
                key={opt}
                type="button"
                disabled={Boolean(myPick) || isRoundOver}
                onClick={() => onAction({ kind: 'pick_choice', value: opt })}
                className={`flex min-h-[88px] flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                  selectedByMe
                    ? 'border-violet-400 bg-violet-600/20 text-white'
                    : 'border-slate-800 bg-[#0A1022] text-slate-200 hover:border-slate-600 disabled:hover:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                  <span>Option {opt}</span>
                  {selectedByMe && !isRoundOver && <Lock className="h-3.5 w-3.5 text-violet-300" />}
                </div>
                <p className="my-1.5 font-display text-base font-semibold text-white">{label}</p>
                <div className="text-xs text-slate-400">
                  {revealed ? (
                    <span>
                      {[p1Picked ? p1.displayName : null, p2Picked ? p2.displayName : null]
                        .filter(Boolean)
                        .join(' & ') || 'Neither picked'}
                    </span>
                  ) : selectedByMe ? (
                    <span className="text-violet-300">Locked {round.myWager ? '(x2 Wager)' : ''}</span>
                  ) : (
                    <span>Tap to lock in secret</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {!isRoundOver && (
          <p className="text-xs text-slate-400">
            {myPick
              ? round.partnerLocked
                ? 'Revealing choices...'
                : `Waiting for ${partner?.displayName ?? 'your partner'} to lock their answer...`
              : round.partnerLocked
                ? `${partner?.displayName ?? 'Partner'} already locked in — your turn!`
                : 'Both picks stay secret until you both lock in.'}
          </p>
        )}

        {renderNoteBar()}
      </div>
    );
  }

  // 2. Who's Most Likely To?
  if (gameId === 'whos_most_likely') {
    const myPick = round.myLockedChoice as string | null;
    const revealed = round.revealedChoices;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-blue-300">Secret Partner Vote</p>
          {!myPick && !isRoundOver && (
            <button
              type="button"
              onClick={() => onAction({ kind: 'toggle_wager' })}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-semibold transition-colors ${
                round.myWager
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-[#0A1022] text-slate-300 hover:border-amber-400/60'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {round.myWager ? 'x2 Confidence Bet ON' : 'Double-Down x2'}
            </button>
          )}
        </div>

        <h2 className="font-display text-lg font-bold text-white sm:text-xl">{round.prompt}</h2>

        <div className="grid gap-3 sm:grid-cols-2">
          {players.map((p) => {
            const selectedByMe = myPick === p.id;
            const voters = revealed
              ? players.filter((voter) => revealed[voter.id] === p.id).map((v) => v.displayName)
              : [];

            return (
              <button
                key={p.id}
                type="button"
                disabled={Boolean(myPick) || isRoundOver}
                onClick={() => onAction({ kind: 'pick_choice', value: p.id })}
                className={`flex min-h-[88px] flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                  selectedByMe
                    ? 'border-blue-400 bg-blue-600/20 text-white'
                    : 'border-slate-800 bg-[#0A1022] text-slate-200 hover:border-slate-600'
                }`}
              >
                <div>
                  <p className="font-display text-lg font-bold text-white">{p.displayName}</p>
                  <p className="text-xs text-slate-400">{p.locationLabel}</p>
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  {revealed
                    ? voters.length > 0
                      ? `Voted by: ${voters.join(' & ')}`
                      : 'No votes'
                    : selectedByMe
                      ? `Locked ${round.myWager ? '(x2)' : ''}`
                      : 'Tap to vote'}
                </p>
              </button>
            );
          })}
        </div>

        {renderNoteBar()}
      </div>
    );
  }

  // 3. How Well Do You Know Me?
  if (gameId === 'how_well_know_me') {
    const isSubject = round.actorPlayerId === me.id;
    const subjectName = players.find((p) => p.id === round.actorPlayerId)?.displayName ?? 'Partner';
    const myPick = round.myLockedChoice as number | null;
    const revealed = round.revealedChoices;
    const eliminated = new Set(round.eliminatedIndices ?? []);
    const canPick =
      !isRoundOver &&
      ((round.stage === 'subject_picking' && isSubject) ||
        (round.stage === 'guesser_picking' && !isSubject));

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-violet-300">
            Spotlight: {subjectName} · {isSubject ? 'Lock your true answer' : `Predict ${subjectName}'s pick`}
          </p>
          {!isRoundOver && !isSubject && round.stage === 'guesser_picking' && (
            <div className="flex items-center gap-2">
              {eliminated.size === 0 && (
                <button
                  type="button"
                  onClick={() => onAction({ kind: 'use_fifty_fifty' })}
                  className="flex min-h-[36px] items-center gap-1 rounded-xl border border-blue-500/50 bg-blue-600/15 px-3 py-1 text-xs font-semibold text-blue-200 hover:bg-blue-600/25"
                >
                  <Sparkles className="h-3.5 w-3.5" /> 50/50 Lifeline
                </button>
              )}
              <button
                type="button"
                onClick={() => onAction({ kind: 'toggle_wager' })}
                className={`flex min-h-[36px] items-center gap-1 rounded-xl border px-3 py-1 text-xs font-semibold ${
                  round.myWager
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-[#0A1022] text-slate-300'
                }`}
              >
                <Zap className="h-3.5 w-3.5" /> x2 Bet
              </button>
            </div>
          )}
        </div>

        <h2 className="font-display text-lg font-bold text-white sm:text-xl">{round.prompt}</h2>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {(round.options ?? []).map((opt, idx) => {
            const isEliminated = eliminated.has(idx);
            const pickedByMe = myPick === idx;
            const subjectPickIdx =
              revealed && round.actorPlayerId ? Number(revealed[round.actorPlayerId]) : null;
            const isTrueAnswer = isRoundOver && subjectPickIdx === idx;

            return (
              <button
                key={idx}
                type="button"
                disabled={!canPick || isEliminated}
                onClick={() => onAction({ kind: 'pick_choice', value: idx })}
                className={`flex min-h-[54px] items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition-all ${
                  isEliminated
                    ? 'border-slate-900 bg-[#070B19] text-slate-600 line-through opacity-45'
                    : isTrueAnswer
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-100'
                      : pickedByMe
                        ? 'border-violet-400 bg-violet-600/20 text-white'
                        : 'border-slate-800 bg-[#0A1022] text-slate-200 hover:border-slate-600 disabled:opacity-75'
                }`}
              >
                <span>{opt}</span>
                {isTrueAnswer && <Check className="h-4 w-4 shrink-0 text-emerald-400" />}
              </button>
            );
          })}
        </div>

        {!isRoundOver && (
          <p className="text-xs text-slate-400">
            {round.stage === 'subject_picking'
              ? isSubject
                ? 'Choose your real preference in secret.'
                : `Waiting for ${subjectName} to lock their true answer...`
              : isSubject
                ? `Your answer is locked! Waiting for ${partner?.displayName ?? 'partner'} to guess...`
                : `Which option did ${subjectName} pick?`}
          </p>
        )}

        {renderNoteBar()}
      </div>
    );
  }

  // 4. Truth or Bluff
  if (gameId === 'truth_or_bluff') {
    const isWriter = round.actorPlayerId === me.id;
    const writerName = players.find((p) => p.id === round.actorPlayerId)?.displayName ?? 'Partner';

    if (round.stage === 'writing') {
      if (!isWriter) {
        return (
          <div className="py-4 text-center">
            <p className="font-display text-lg font-semibold text-white">
              {writerName} is crafting a statement...
            </p>
            <p className="mt-1 text-xs text-slate-400">Get ready to interrogate & decide Truth or Bluff.</p>
          </div>
        );
      }
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAction({ kind: 'submit_truth_bluff', statement, isTruth: isTruthChoice });
            setStatement('');
          }}
          className="space-y-3"
        >
          <p className="text-xs font-medium text-violet-300">Write a short Truth or Bluff</p>
          <textarea
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            rows={2}
            maxLength={180}
            placeholder="e.g., I once accidentally boarded the wrong train and ended up in another city..."
            className="w-full rounded-xl border border-slate-700/80 bg-[#0A1022] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsTruthChoice(true)}
              className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                isTruthChoice
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-100'
                  : 'border-slate-800 bg-[#0A1022] text-slate-300'
              }`}
            >
              This is a Truth
            </button>
            <button
              type="button"
              onClick={() => setIsTruthChoice(false)}
              className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                !isTruthChoice
                  ? 'border-amber-500 bg-amber-500/20 text-amber-100'
                  : 'border-slate-800 bg-[#0A1022] text-slate-300'
              }`}
            >
              This is a Bluff
            </button>
          </div>
          <button
            type="submit"
            disabled={statement.trim().length < 4}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Send to {partner?.displayName ?? 'Partner'}
          </button>
        </form>
      );
    }

    return (
      <div className="space-y-4">
        <p className="text-xs font-medium text-blue-300">{writerName} says:</p>
        <blockquote className="rounded-xl border border-slate-800 bg-[#0A1022] p-4 font-display text-lg font-semibold text-white">
          &ldquo;{round.statement}&rdquo;
        </blockquote>

        {/* Interrogation Follow-Up Clue */}
        {round.interrogationQuestion && (
          <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-3 text-xs">
            <p className="text-blue-300 font-semibold">Interrogation Q: &ldquo;{round.interrogationQuestion}&rdquo;</p>
            {round.interrogationAnswer ? (
              <p className="mt-1 text-slate-200">Reply: &ldquo;{round.interrogationAnswer}&rdquo;</p>
            ) : isWriter && !isRoundOver ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onAction({ kind: 'answer_interrogation', answer: replyInput });
                  setReplyInput('');
                }}
                className="mt-2 flex gap-2"
              >
                <input
                  type="text"
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  placeholder="Answer without giving it away..."
                  className="min-h-[38px] flex-1 rounded-lg border border-slate-700 bg-[#070B19] px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={!replyInput.trim()}
                  className="min-h-[38px] rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white"
                >
                  Reply
                </button>
              </form>
            ) : (
              <p className="mt-1 text-slate-400">Waiting for {writerName}&apos;s reply...</p>
            )}
          </div>
        )}

        {!isRoundOver && !isWriter && (
          <div className="space-y-3">
            {!round.interrogationQuestion && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onAction({ kind: 'ask_interrogation', question: interrogationInput });
                  setInterrogationInput('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={interrogationInput}
                  onChange={(e) => setInterrogationInput(e.target.value)}
                  placeholder="Optional: ask 1 interrogation follow-up question..."
                  className="min-h-[40px] flex-1 rounded-xl border border-slate-700 bg-[#0A1022] px-3 text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={interrogationInput.trim().length < 2}
                  className="flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-700 bg-[#101831] px-3 text-xs font-semibold text-slate-200 disabled:opacity-40"
                >
                  <HelpCircle className="h-3.5 w-3.5" /> Ask
                </button>
              </form>
            )}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onAction({ kind: 'guess_truth_bluff', isTruth: true })}
                className="min-h-[48px] rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/25"
              >
                Truth
              </button>
              <button
                type="button"
                onClick={() => onAction({ kind: 'guess_truth_bluff', isTruth: false })}
                className="min-h-[48px] rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2 text-sm font-semibold text-amber-100 hover:bg-amber-500/25"
              >
                Bluff
              </button>
            </div>
          </div>
        )}

        {!isRoundOver && isWriter && (
          <p className="text-xs text-slate-400">
            Waiting for {partner?.displayName ?? 'partner'} to call Truth or Bluff...
          </p>
        )}

        {renderNoteBar()}
      </div>
    );
  }

  // 5. Two Truths & A Lie
  if (gameId === 'two_truths_lie') {
    const isWriter = round.actorPlayerId === me.id;
    const writerName = players.find((p) => p.id === round.actorPlayerId)?.displayName ?? 'Partner';

    if (round.stage === 'writing') {
      if (!isWriter) {
        return (
          <div className="py-4 text-center">
            <p className="font-display text-lg font-semibold text-white">
              {writerName} is writing Two Truths &amp; A Lie...
            </p>
            <p className="mt-1 text-xs text-slate-400">Get ready to spot the fake statement.</p>
          </div>
        );
      }

      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAction({ kind: 'submit_two_truths', claims, lieIndex: lieIdx });
            setClaims(['', '', '']);
          }}
          className="space-y-3"
        >
          <p className="text-xs font-medium text-violet-300">Enter 3 statements &amp; mark the lie</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={claims[i]}
                maxLength={140}
                onChange={(e) => {
                  const next = [...claims] as [string, string, string];
                  next[i] = e.target.value;
                  setClaims(next);
                }}
                placeholder={`Statement ${i + 1}`}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-700/80 bg-[#0A1022] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setLieIdx(i)}
                className={`min-h-[42px] shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                  lieIdx === i
                    ? 'border-rose-500 bg-rose-500/20 text-rose-100'
                    : 'border-slate-800 bg-[#0A1022] text-slate-400'
                }`}
              >
                {lieIdx === i ? 'Marked as Lie' : 'Mark as Lie'}
              </button>
            </div>
          ))}
          <button
            type="submit"
            disabled={claims.some((c) => c.trim().length < 3)}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Lock &amp; Challenge {partner?.displayName ?? 'Partner'}
          </button>
        </form>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-xs font-medium text-blue-300">
          {isRoundOver
            ? `${writerName}'s lie is highlighted below`
            : isWriter
              ? `Waiting for ${partner?.displayName ?? 'partner'} to spot your lie...`
              : `Tap the statement from ${writerName} that you think is the LIE:`}
        </p>

        {round.interrogationQuestion && (
          <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-3 text-xs">
            <p className="text-blue-300 font-semibold">Follow-Up Q: &ldquo;{round.interrogationQuestion}&rdquo;</p>
            {round.interrogationAnswer ? (
              <p className="mt-1 text-slate-200">Reply: &ldquo;{round.interrogationAnswer}&rdquo;</p>
            ) : isWriter && !isRoundOver ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onAction({ kind: 'answer_interrogation', answer: replyInput });
                  setReplyInput('');
                }}
                className="mt-2 flex gap-2"
              >
                <input
                  type="text"
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  placeholder="Reply to follow-up..."
                  className="min-h-[36px] flex-1 rounded-lg border border-slate-700 bg-[#070B19] px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={!replyInput.trim()}
                  className="min-h-[36px] rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white"
                >
                  Reply
                </button>
              </form>
            ) : (
              <p className="mt-1 text-slate-400">Waiting for reply...</p>
            )}
          </div>
        )}

        <div className="space-y-2">
          {(round.claims ?? []).map((claim, idx) => {
            const isActualLie = isRoundOver && round.secretLieIndex === idx;
            const wasGuessed = round.guessedLieIndex === idx;
            return (
              <button
                key={idx}
                type="button"
                disabled={isWriter || isRoundOver}
                onClick={() => onAction({ kind: 'guess_lie', lieIndex: idx })}
                className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition-all ${
                  isActualLie
                    ? 'border-rose-500 bg-rose-500/15 text-rose-100'
                    : wasGuessed
                      ? 'border-blue-500 bg-blue-500/15 text-blue-100'
                      : 'border-slate-800 bg-[#0A1022] text-slate-200 hover:border-slate-600 disabled:hover:border-slate-800'
                }`}
              >
                <span>
                  {idx + 1}. {claim}
                </span>
                {isActualLie && <span className="shrink-0 text-xs font-bold text-rose-300">THE LIE</span>}
              </button>
            );
          })}
        </div>

        {!isWriter && !isRoundOver && !round.interrogationQuestion && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onAction({ kind: 'ask_interrogation', question: interrogationInput });
              setInterrogationInput('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={interrogationInput}
              onChange={(e) => setInterrogationInput(e.target.value)}
              placeholder="Optional: ask 1 follow-up question..."
              className="min-h-[40px] flex-1 rounded-xl border border-slate-700 bg-[#0A1022] px-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={interrogationInput.trim().length < 2}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-[#101831] px-3 text-xs font-semibold text-slate-200"
            >
              Ask Follow-up
            </button>
          </form>
        )}

        {renderNoteBar()}
      </div>
    );
  }

  // 6. Finish My Sentence
  if (gameId === 'finish_sentence') {
    const mySentence = round.mySentence;
    const revealed = round.revealedSentences;

    return (
      <div className="space-y-4">
        <div>
          <p className="text-xs font-medium text-violet-300">Mind Sync Prompt</p>
          <h2 className="mt-1 font-display text-lg font-bold text-white sm:text-xl">{round.prompt}</h2>
        </div>

        {round.stage === 'writing' ? (
          mySentence ? (
            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
              <p className="text-xs text-slate-400">Your ending is locked:</p>
              <p className="mt-1 font-display text-base font-semibold text-white">&ldquo;{mySentence}&rdquo;</p>
              <p className="mt-2 text-xs text-violet-300">
                Waiting for {partner?.displayName ?? 'partner'} to finish typing...
              </p>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAction({ kind: 'submit_sentence', text: sentenceText });
                setSentenceText('');
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={sentenceText}
                maxLength={140}
                onChange={(e) => setSentenceText(e.target.value)}
                placeholder="Complete the sentence..."
                className="min-h-[46px] flex-1 rounded-xl border border-slate-700/80 bg-[#0A1022] px-4 py-2 text-sm text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sentenceText.trim().length < 2}
                className="min-h-[46px] rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Lock Answer
              </button>
            </form>
          )
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {players.map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-800 bg-[#0A1022] p-3.5">
                  <p className="text-xs font-medium text-slate-400">{p.displayName} wrote:</p>
                  <p className="mt-1 font-display text-base font-semibold text-white">
                    &ldquo;{revealed?.[p.id] ?? ''}&rdquo;
                  </p>
                </div>
              ))}
            </div>

            {!isRoundOver && (
              <div>
                {round.myMatchVote !== null && round.myMatchVote !== undefined ? (
                  <p className="text-xs text-slate-400">
                    Waiting for {partner?.displayName ?? 'partner'} to confirm...
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-200">Did your answers match in spirit?</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onAction({ kind: 'vote_sentence_match', matched: true })}
                        className="min-h-[40px] rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25"
                      >
                        Yes, We Synced!
                      </button>
                      <button
                        type="button"
                        onClick={() => onAction({ kind: 'vote_sentence_match', matched: false })}
                        className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0A1022] px-4 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500"
                      >
                        Not This Time
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {renderNoteBar()}
      </div>
    );
  }

  return null;
}
