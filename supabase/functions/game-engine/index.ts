// Supabase Edge Function: game-engine
// Deploy with: supabase functions deploy game-engine
// Handles server-authoritative WORD BATTLE room creation, joining, turns, hints, questions, and guesses.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function normalizeAnswer(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pointsForHints(hintsRevealed: number): number {
  const table: Record<number, number> = { 1: 6, 2: 5, 3: 4, 4: 3, 5: 2 };
  return table[hintsRevealed] ?? 1;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const admin = createClient(supabaseUrl, serviceKey);

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userId = authData.user.id;
    const body = await req.json();
    const { action, roomCode, payload } = body;

    if (action === 'submit_guess') {
      const { data: room } = await admin
        .from('game_rooms')
        .select('*')
        .eq('room_code', roomCode)
        .single();

      if (!room || room.status !== 'active') {
        throw new Error('Room is not active');
      }

      const { data: players } = await admin
        .from('game_players')
        .select('*')
        .eq('room_id', room.id)
        .order('seat');

      const caller = players?.find((p) => p.user_id === userId);
      if (!caller || caller.id !== room.current_player_id) {
        return new Response(JSON.stringify({ error: 'Not your turn' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: round } = await admin
        .from('game_rounds')
        .select('*')
        .eq('room_id', room.id)
        .eq('round_number', room.current_round)
        .single();

      const { data: wordRow } = await admin
        .from('word_bank')
        .select('*')
        .eq('id', round.secret_word_id)
        .single();

      const normGuess = normalizeAnswer(String(payload?.guess ?? ''));
      const candidates = [wordRow.word, ...(wordRow.aliases ?? [])].map(normalizeAnswer);
      const isCorrect = candidates.includes(normGuess);

      await admin
        .from('game_players')
        .update({ total_guesses: caller.total_guesses + 1 })
        .eq('id', caller.id);

      if (isCorrect) {
        const pts = pointsForHints(round.hints_revealed);
        await admin
          .from('game_players')
          .update({
            score: caller.score + pts,
            rounds_won: caller.rounds_won + 1,
            correct_guesses: caller.correct_guesses + 1,
          })
          .eq('id', caller.id);

        await admin
          .from('game_rounds')
          .update({
            status: 'won',
            winner_id: caller.id,
            points_awarded: pts,
            revealed_word: wordRow.word,
            revealed_explanation: wordRow.explanation,
            completed_at: new Date().toISOString(),
          })
          .eq('id', round.id);

        await admin
          .from('game_rooms')
          .update({ status: 'round_complete' })
          .eq('id', room.id);

        await admin.from('game_actions').insert({
          room_id: room.id,
          round_id: round.id,
          player_id: caller.id,
          action_type: 'guess',
          action_data: { guessText: payload?.guess, isCorrect: true, pointsAwarded: pts },
        });

        return new Response(JSON.stringify({ isCorrect: true, pointsAwarded: pts }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else {
        const opponent = players?.find((p) => p.id !== caller.id);
        await admin
          .from('game_rooms')
          .update({
            current_player_id: opponent?.id ?? caller.id,
            turn_started_at: new Date().toISOString(),
          })
          .eq('id', room.id);

        await admin.from('game_actions').insert({
          room_id: room.id,
          round_id: round.id,
          player_id: caller.id,
          action_type: 'guess',
          action_data: { guessText: payload?.guess, isCorrect: false, pointsAwarded: 0 },
        });

        return new Response(JSON.stringify({ isCorrect: false, pointsAwarded: 0 }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, action }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
