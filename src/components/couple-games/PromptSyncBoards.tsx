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
      <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-3">
        {Object.keys(revealedNotes).length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {players.map((p) =>
              revealedNotes[p.id] ? (
                <div key={p.id} className="rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 py-2 text-xs">
                  <span className="font-bold text-[#FF4E1A]">{p.displayName}: </span>
                  <span className="text-slate-700">{revealedNotes[p.id]}</span>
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
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!noteInput.trim()}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:border-[#FF4E1A] hover:text-[#FF4E1A] disabled:opacity-40"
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
          <p className="text-xs font-semibold text-[#FF4E1A]">
            {gameId === 'would_you_rather' ? 'Secret Dilemma' : 'Rapid Chemistry Check'}
            {round.categoryTag ? ` · ${round.categoryTag.toUpperCase()}` : ''}
          </p>
          {!myPick && !isRoundOver && (
            <button
              type="button"
              onClick={() => onAction({ kind: 'toggle_wager' })}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-semibold transition-colors ${
                round.myWager
                  ? 'border-amber-400 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-700 hover:border-amber-400'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {round.myWager ? 'x2 Confidence Bet ON' : 'Double-Down x2'}
            </button>
          )}
        </div>

        <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl">{round.prompt}</h2>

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
                className={`flex min-h-[92px] flex-col justify-between rounded-2xl border-2 p-4 text-left transition-all ${
                  selectedByMe
                    ? 'border-[#FF4E1A] bg-[#FFF3EE] text-slate-900'
                    : 'border-slate-200 bg-[#FAFAFB] text-slate-800 hover:border-[#FF4E1A]/60 disabled:hover:border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>Option {opt}</span>
                  {selectedByMe && !isRoundOver && <Lock className="h-3.5 w-3.5 text-[#FF4E1A]" />}
                </div>
                <p className="my-1.5 font-display text-base font-bold text-slate-900">{label}</p>
                <div className="text-xs text-slate-500">
                  {revealed ? (
                    <span className="font-semibold text-slate-700">
                      {[p1Picked ? p1.displayName : null, p2Picked ? p2.displayName : null]
                        .filter(Boolean)
                        .join(' & ') || 'Neither picked'}
                    </span>
                  ) : selectedByMe ? (
                    <span className="font-semibold text-[#FF4E1A]">Locked {round.myWager ? '(x2 Wager)' : ''}</span>
                  ) : (
                    <span>Tap to lock in secret</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {!isRoundOver && (
          <p className="text-xs font-medium text-slate-500">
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
          <p className="text-xs font-semibold text-[#FF4E1A]">Secret Partner Vote</p>
          {!myPick && !isRoundOver && (
            <button
              type="button"
              onClick={() => onAction({ kind: 'toggle_wager' })}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-semibold transition-colors ${
                round.myWager
                  ? 'border-amber-400 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-700 hover:border-amber-400'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {round.myWager ? 'x2 Confidence Bet ON' : 'Double-Down x2'}
            </button>
          )}
        </div>

        <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl">{round.prompt}</h2>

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
                className={`flex min-h-[88px] flex-col justify-between rounded-2xl border-2 p-4 text-left transition-all ${
                  selectedByMe
                    ? 'border-[#FF4E1A] bg-[#FFF3EE] text-slate-900'
                    : 'border-slate-200 bg-[#FAFAFB] text-slate-800 hover:border-[#FF4E1A]/60'
                }`}
              >
                <div>
                  <p className="font-display text-lg font-bold text-slate-900">{p.displayName}</p>
                  <p className="text-xs text-slate-500">{p.locationLabel}</p>
                </div>
                <p className="mt-2 text-xs font-medium text-slate-500">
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
          <p className="text-xs font-semibold text-[#FF4E1A]">
            Spotlight: {subjectName} · {isSubject ? 'Lock your true answer' : `Predict ${subjectName}'s pick`}
          </p>
          {!isRoundOver && !isSubject && round.stage === 'guesser_picking' && (
            <div className="flex items-center gap-2">
              {eliminated.size === 0 && (
                <button
                  type="button"
                  onClick={() => onAction({ kind: 'use_fifty_fifty' })}
                  className="flex min-h-[36px] items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <Sparkles className="h-3.5 w-3.5" /> 50/50 Lifeline
                </button>
              )}
              <button
                type="button"
                onClick={() => onAction({ kind: 'toggle_wager' })}
                className={`flex min-h-[36px] items-center gap-1 rounded-xl border px-3 py-1 text-xs font-semibold ${
                  round.myWager
                    ? 'border-amber-400 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-[#FAFAFB] text-slate-700'
                }`}
              >
                <Zap className="h-3.5 w-3.5" /> x2 Bet
              </button>
            </div>
          )}
        </div>

        <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl">{round.prompt}</h2>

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
                className={`flex min-h-[54px] items-center justify-between gap-3 rounded-2xl border-2 px-4 py-2.5 text-left text-sm font-semibold transition-all ${
                  isEliminated
                    ? 'border-slate-100 bg-slate-50 text-slate-400 line-through opacity-50'
                    : isTrueAnswer
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                      : pickedByMe
                        ? 'border-[#FF4E1A] bg-[#FFF3EE] text-[#FF4E1A]'
                        : 'border-slate-200 bg-[#FAFAFB] text-slate-800 hover:border-[#FF4E1A]/60 disabled:opacity-75'
                }`}
              >
                <span>{opt}</span>
                {isTrueAnswer && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
              </button>
            );
          })}
        </div>

        {!isRoundOver && (
          <p className="text-xs font-medium text-slate-500">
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
          <div className="py-5 text-center">
            <p className="font-display text-lg font-bold text-slate-900">
              {writerName} is crafting a statement...
            </p>
            <p className="mt-1 text-xs text-slate-500">Get ready to interrogate &amp; decide Truth or Bluff.</p>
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
          <p className="text-xs font-semibold text-[#FF4E1A]">Write a short Truth or Bluff</p>
          <textarea
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            rows={2}
            maxLength={180}
            placeholder="e.g., I once accidentally boarded the wrong train and ended up in another city..."
            className="w-full rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsTruthChoice(true)}
              className={`min-h-[44px] rounded-2xl border-2 text-xs font-bold ${
                isTruthChoice
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
              }`}
            >
              This is a Truth
            </button>
            <button
              type="button"
              onClick={() => setIsTruthChoice(false)}
              className={`min-h-[44px] rounded-2xl border-2 text-xs font-bold ${
                !isTruthChoice
                  ? 'border-amber-500 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-[#FAFAFB] text-slate-600'
              }`}
            >
              This is a Bluff
            </button>
          </div>
          <button
            type="submit"
            disabled={statement.trim().length < 4}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E63E0D] disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Send to {partner?.displayName ?? 'Partner'}
          </button>
        </form>
      );
    }

    return (
      <div className="space-y-4">
        <p className="text-xs font-semibold text-[#FF4E1A]">{writerName} says:</p>
        <blockquote className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4 font-display text-lg font-bold text-slate-900">
          &ldquo;{round.statement}&rdquo;
        </blockquote>

        {round.interrogationQuestion && (
          <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-3.5 text-xs">
            <p className="font-semibold text-blue-700">Interrogation Q: &ldquo;{round.interrogationQuestion}&rdquo;</p>
            {round.interrogationAnswer ? (
              <p className="mt-1 text-slate-700">Reply: &ldquo;{round.interrogationAnswer}&rdquo;</p>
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
                  className="min-h-[38px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
                <button
                  type="submit"
                  disabled={!replyInput.trim()}
                  className="min-h-[38px] rounded-xl bg-[#FF4E1A] px-3.5 text-xs font-semibold text-white"
                >
                  Reply
                </button>
              </form>
            ) : (
              <p className="mt-1 text-slate-500">Waiting for {writerName}&apos;s reply...</p>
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
                  placeholder="Optional: ask 1 follow-up question..."
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 text-xs text-slate-900 placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={interrogationInput.trim().length < 2}
                  className="flex min-h-[42px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-40"
                >
                  <HelpCircle className="h-3.5 w-3.5" /> Ask
                </button>
              </form>
            )}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onAction({ kind: 'guess_truth_bluff', isTruth: true })}
                className="min-h-[48px] rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-700 hover:bg-emerald-100"
              >
                Truth
              </button>
              <button
                type="button"
                onClick={() => onAction({ kind: 'guess_truth_bluff', isTruth: false })}
                className="min-h-[48px] rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-800 hover:bg-amber-100"
              >
                Bluff
              </button>
            </div>
          </div>
        )}

        {!isRoundOver && isWriter && (
          <p className="text-xs font-medium text-slate-500">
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
          <div className="py-5 text-center">
            <p className="font-display text-lg font-bold text-slate-900">
              {writerName} is writing Two Truths &amp; A Lie...
            </p>
            <p className="mt-1 text-xs text-slate-500">Get ready to spot the fake statement.</p>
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
          <p className="text-xs font-semibold text-[#FF4E1A]">Enter 3 statements &amp; mark the lie</p>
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
                className="min-h-[44px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setLieIdx(i)}
                className={`min-h-[44px] shrink-0 rounded-2xl border-2 px-3.5 py-2 text-xs font-bold ${
                  lieIdx === i
                    ? 'border-rose-400 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-[#FAFAFB] text-slate-500'
                }`}
              >
                {lieIdx === i ? 'Marked as Lie' : 'Mark as Lie'}
              </button>
            </div>
          ))}
          <button
            type="submit"
            disabled={claims.some((c) => c.trim().length < 3)}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4E1A] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#E63E0D] disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Lock &amp; Challenge {partner?.displayName ?? 'Partner'}
          </button>
        </form>
      );
    }

    return (
      <div className="space-y-3">
        <p className="text-xs font-semibold text-[#FF4E1A]">
          {isRoundOver
            ? `${writerName}'s lie is highlighted below`
            : isWriter
              ? `Waiting for ${partner?.displayName ?? 'partner'} to spot your lie...`
              : `Tap the statement from ${writerName} that you think is the LIE:`}
        </p>

        {round.interrogationQuestion && (
          <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-3 text-xs">
            <p className="font-semibold text-blue-700">Follow-Up Q: &ldquo;{round.interrogationQuestion}&rdquo;</p>
            {round.interrogationAnswer ? (
              <p className="mt-1 text-slate-700">Reply: &ldquo;{round.interrogationAnswer}&rdquo;</p>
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
                  className="min-h-[38px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
                <button
                  type="submit"
                  disabled={!replyInput.trim()}
                  className="min-h-[38px] rounded-xl bg-[#FF4E1A] px-3 text-xs font-semibold text-white"
                >
                  Reply
                </button>
              </form>
            ) : (
              <p className="mt-1 text-slate-500">Waiting for reply...</p>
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
                className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-2.5 text-left text-sm font-semibold transition-all ${
                  isActualLie
                    ? 'border-rose-400 bg-rose-50 text-rose-800'
                    : wasGuessed
                      ? 'border-blue-400 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-[#FAFAFB] text-slate-800 hover:border-[#FF4E1A]/60 disabled:hover:border-slate-200'
                }`}
              >
                <span>
                  {idx + 1}. {claim}
                </span>
                {isActualLie && <span className="shrink-0 text-xs font-bold text-rose-600">THE LIE</span>}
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
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-[#FAFAFB] px-3 text-xs text-slate-900"
            />
            <button
              type="submit"
              disabled={interrogationInput.trim().length < 2}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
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
          <p className="text-xs font-semibold text-[#FF4E1A]">Mind Sync Prompt</p>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900 sm:text-xl">{round.prompt}</h2>
        </div>

        {round.stage === 'writing' ? (
          mySentence ? (
            <div className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
              <p className="text-xs text-slate-500">Your ending is locked:</p>
              <p className="mt-1 font-display text-base font-bold text-slate-900">&ldquo;{mySentence}&rdquo;</p>
              <p className="mt-2 text-xs font-semibold text-[#FF4E1A]">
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
                className="min-h-[46px] flex-1 rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4E1A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={sentenceText.trim().length < 2}
                className="min-h-[46px] rounded-2xl bg-[#FF4E1A] px-6 py-2 text-sm font-semibold text-white hover:bg-[#E63E0D] disabled:opacity-50"
              >
                Lock Answer
              </button>
            </form>
          )
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {players.map((p) => (
                <div key={p.id} className="rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
                  <p className="text-xs font-medium text-slate-500">{p.displayName} wrote:</p>
                  <p className="mt-1 font-display text-base font-bold text-slate-900">
                    &ldquo;{revealed?.[p.id] ?? ''}&rdquo;
                  </p>
                </div>
              ))}
            </div>

            {!isRoundOver && (
              <div>
                {round.myMatchVote !== null && round.myMatchVote !== undefined ? (
                  <p className="text-xs font-medium text-slate-500">
                    Waiting for {partner?.displayName ?? 'partner'} to confirm...
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700">Did your answers match in spirit?</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onAction({ kind: 'vote_sentence_match', matched: true })}
                        className="min-h-[42px] rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                      >
                        Yes, We Synced!
                      </button>
                      <button
                        type="button"
                        onClick={() => onAction({ kind: 'vote_sentence_match', matched: false })}
                        className="min-h-[42px] rounded-2xl border border-slate-200 bg-[#FAFAFB] px-4 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300"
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
