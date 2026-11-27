import { useEffect, useState } from 'react';
import { ArrowLeft, Layers, Plus, Trash2 } from 'lucide-react';
import type { CustomWordItem, CustomWordPack, Difficulty } from '../../shared/types';
import { apiUrl, readJsonOrThrow } from '../utils/http';

interface CustomPacksViewProps {
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onBack: () => void;
  onUseInNewGame: () => void;
}

const EMPTY_WORD = (): CustomWordItem => ({
  word: '',
  difficulty: 'mixed',
  hints: ['', '', '', '', ''],
  aliases: [],
  explanation: '',
  attributes: {},
});

export function CustomPacksView({ authFetch, onBack, onUseInNewGame }: CustomPacksViewProps) {
  const [packs, setPacks] = useState<CustomWordPack[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [words, setWords] = useState<CustomWordItem[]>([EMPTY_WORD(), EMPTY_WORD(), EMPTY_WORD()]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadPacks() {
    try {
      const res = await fetch(apiUrl('/api/packs'));
      const data = await readJsonOrThrow<{ packs?: CustomWordPack[]; categories?: string[] }>(res);
      if (Array.isArray(data.packs)) setPacks(data.packs);
      if (Array.isArray(data.categories)) setCategories(data.categories);
    } catch {
      // Ignore
    }
  }

  useEffect(() => {
    loadPacks();
  }, []);

  function updateWordField(index: number, patch: Partial<CustomWordItem>) {
    setWords((prev) => prev.map((w, i) => (i === index ? { ...w, ...patch } : w)));
  }

  function updateHint(wordIdx: number, hintIdx: number, val: string) {
    setWords((prev) =>
      prev.map((w, i) => {
        if (i !== wordIdx) return w;
        const nextHints = [...w.hints];
        nextHints[hintIdx] = val;
        return { ...w, hints: nextHints };
      })
    );
  }

  async function handleCreatePack(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const validWords = words.filter((w) => w.word.trim().length > 0 && w.hints.some((h) => h.trim().length > 0));
    if (name.trim().length < 2) {
      setError('Give your custom pack a name (at least 2 characters).');
      return;
    }
    if (validWords.length < 3) {
      setError('Add at least 3 words with at least one hint each.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/packs', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          words: validWords,
        }),
      });
      const data = await readJsonOrThrow<{ pack: CustomWordPack }>(res, 'Failed to save pack');
      setName('');
      setDescription('');
      setWords([EMPTY_WORD(), EMPTY_WORD(), EMPTY_WORD()]);
      setSuccess(`Created "${data.pack.name}" with ${data.pack.wordCount} words!`);
      await loadPacks();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-300 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Home
      </button>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Builder Form */}
        <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6 lg:col-span-7">
          <h1 className="font-display text-2xl font-bold text-white">Create Custom Word Pack</h1>
          <p className="mt-1 text-sm text-slate-400">
            Add custom categories and words to play with friends in private rooms.
          </p>

          <form onSubmit={handleCreatePack} className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Pack Name</label>
                <input
                  type="text"
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mediterranean Landmarks"
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0A1022] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Description</label>
                <input
                  type="text"
                  maxLength={140}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional pack summary"
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0A1022] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-4">
              {words.map((item, wIdx) => (
                <div key={wIdx} className="rounded-xl border border-slate-800 bg-[#0A1022] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-violet-300">Word #{wIdx + 1}</span>
                    {words.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setWords((prev) => prev.filter((_, i) => i !== wIdx))}
                        className="flex min-h-[32px] items-center gap-1 text-xs text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={item.word}
                      onChange={(e) => updateWordField(wIdx, { word: e.target.value })}
                      placeholder="Secret word"
                      className="min-h-[40px] rounded-lg border border-slate-700 bg-[#070B19] px-3 py-2 text-sm text-white sm:col-span-2 focus:border-violet-500 focus:outline-none"
                    />
                    <select
                      value={item.difficulty}
                      onChange={(e) => updateWordField(wIdx, { difficulty: e.target.value as Difficulty })}
                      className="min-h-[40px] rounded-lg border border-slate-700 bg-[#070B19] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                    >
                      <option value="easy">Easy</option>
                      <option value="mixed">Mixed</option>
                      <option value="hard">Hard</option>
                      <option value="expert">Expert</option>
                    </select>
                  </div>

                  <div className="grid gap-2">
                    {[0, 1, 2].map((hIdx) => (
                      <input
                        key={hIdx}
                        type="text"
                        value={item.hints[hIdx] ?? ''}
                        onChange={(e) => updateHint(wIdx, hIdx, e.target.value)}
                        placeholder={`Hint ${hIdx + 1}${hIdx === 0 ? ' (broad)' : hIdx === 2 ? ' (more specific)' : ''}`}
                        className="min-h-[38px] rounded-lg border border-slate-800 bg-[#070B19] px-3 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                      />
                    ))}
                  </div>

                  <input
                    type="text"
                    value={item.explanation}
                    onChange={(e) => updateWordField(wIdx, { explanation: e.target.value })}
                    placeholder="Short end-of-round explanation (optional)"
                    className="min-h-[38px] w-full rounded-lg border border-slate-800 bg-[#070B19] px-3 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setWords((prev) => [...prev, EMPTY_WORD()])}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0A1022] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-violet-500"
            >
              <Plus className="h-4 w-4" /> Add Another Word
            </button>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
                {error}
              </div>
            )}
            {success && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
                {success}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] w-full rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-3 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-60"
            >
              {submitting ? 'Saving Word Pack...' : 'Publish Custom Pack'}
            </button>
          </form>
        </div>

        {/* Right: Built-in Categories & Community Packs */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Custom Word Packs</h2>
              <Layers className="h-5 w-5 text-violet-400" />
            </div>
            {packs.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">
                No custom packs created yet. Build one on the left to play with your own words!
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-800">
                {packs.map((p) => (
                  <li key={p.id} className="py-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{p.name}</span>
                      <span className="font-mono text-xs text-violet-300 tabular-nums">{p.wordCount} words</span>
                    </div>
                    {p.description && <p className="mt-0.5 text-xs text-slate-400">{p.description}</p>}
                    <p className="mt-1 text-xs text-slate-500">By {p.creatorName}</p>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={onUseInNewGame}
              className="mt-5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0A1022] px-4 py-2.5 text-sm font-semibold text-white hover:border-violet-500"
            >
              Create Match Using Packs
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0E152B] p-6">
            <h2 className="font-display text-lg font-bold text-white">11 Built-In Categories</h2>
            <p className="mt-1 text-xs text-slate-400">330+ verified words with progressive hints and attributes</p>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              {categories.join(' · ')}
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
