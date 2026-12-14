import db, { query } from './db';
import { recommendSplit } from './split';

const RANKS = ['beginner', 'intermediate', 'advanced'];
const LOWER_BODY = /squat|leg|deadlift|calf/i;
const num = Number;
const sum = (arr, fn) => arr.reduce((t, x) => t + fn(x), 0);
const r1 = (n) => Math.round(n * 10) / 10;
const roundTo = (n, step) => Math.round(n / step) * step;

// ---------- 1. Facts: analyse one exercise ----------
async function analyzeExercise(playerId, ex) {
  const target = ex.target_reps || null;
  const targetSets = ex.target_sets || null;
  const top = Math.max(...ex.sets.map((s) => s.weight_kg));
  const topReps = Math.max(...ex.sets.filter((s) => s.weight_kg === top).map((s) => s.reps));
  const missed = target ? ex.sets.filter((s) => s.reps < target).length : 0;
  const hitAll = !!target && missed === 0 && (!targetSets || ex.sets.length >= targetSets);
  const avgReps = r1(sum(ex.sets, (s) => s.reps) / ex.sets.length);
  const volume = Math.round(sum(ex.sets, (s) => s.reps * s.weight_kg));
  const e1rm = Math.max(...ex.sets.map((s) => s.weight_kg * (1 + s.reps / 30)));

  // best estimated one-rep max before this session (personal record check)
  const [[bestRow]] = await query(
    'SELECT MAX(weight_kg * (1 + reps / 30)) AS best FROM logs WHERE player_id=? AND exercise_name=? AND id < ?',
    [playerId, ex.name, ex.firstId]);
  const personalRecord = bestRow.best !== null && e1rm > num(bestRow.best) + 0.01;

  // previous sessions of this exercise, newest first, grouped by session
  const [prev] = await query(
    `SELECT COALESCE(CAST(session_id AS CHAR), CONCAT('d', session_date)) AS grp, reps, weight_kg
     FROM logs WHERE player_id=? AND exercise_name=? AND id < ? ORDER BY id DESC LIMIT 80`,
    [playerId, ex.name, ex.firstId]);
  const sessions = [];
  const index = new Map();
  for (const r of prev) {
    if (!index.has(r.grp)) { index.set(r.grp, sessions.length); sessions.push([]); }
    sessions[index.get(r.grp)].push({ reps: r.reps, w: num(r.weight_kg) });
  }
  const stat = (arr) => ({ avg: sum(arr, (s) => s.reps) / arr.length, volume: sum(arr, (s) => s.reps * s.w) });
  const p1 = sessions[0] ? stat(sessions[0]) : null;
  const p2 = sessions[1] ? stat(sessions[1]) : null;
  const volumeChange = p1 && p1.volume > 0 ? Math.round(((volume - p1.volume) / p1.volume) * 100) : null;

  // progressive overload rules
  const dropping = !!(p1 && p2 && avgReps < p1.avg && p1.avg < p2.avg && missed > 0);
  const increment = LOWER_BODY.test(ex.name) ? 5 : 2.5;
  let status = 'hold';
  let next = top;
  if (dropping) { status = 'deload'; next = roundTo(top * 0.9, 2.5); }
  else if (hitAll && top > 0) { status = 'increase'; next = top + increment; }

  return {
    name: ex.name, target_sets: targetSets, target_reps: target,
    sets: ex.sets, top_weight_kg: top, top_reps: topReps, missed_sets: missed, hit_all: hitAll,
    avg_reps: avgReps, volume_kg: volume, volume_change_pct: volumeChange,
    status, next_weight_kg: next, personal_record: personalRecord,
  };
}

// ---------- 2. Facts: whole session ----------
async function analyzeSession({ playerId, sessionId, dayType }) {
  const [rows] = await query(
    `SELECT l.id, l.exercise_name, l.set_number, l.reps, l.weight_kg, q.target_sets, q.target_reps
     FROM logs l LEFT JOIN quests q ON q.day_type = ? AND q.exercise_name = l.exercise_name
     WHERE l.session_id = ? ORDER BY l.id`, [dayType, sessionId]);

  const byExercise = new Map();
  for (const r of rows) {
    if (!byExercise.has(r.exercise_name))
      byExercise.set(r.exercise_name, { name: r.exercise_name, target_sets: r.target_sets, target_reps: r.target_reps, firstId: r.id, sets: [] });
    byExercise.get(r.exercise_name).sets.push({ set: r.set_number, reps: r.reps, weight_kg: num(r.weight_kg) });
  }

  const exercises = [];
  for (const ex of byExercise.values()) exercises.push(await analyzeExercise(playerId, ex));

  const rated = exercises.flatMap((e) => (e.target_reps ? e.sets.map((s) => s.reps >= e.target_reps) : []));
  return {
    day_type: dayType,
    total_sets: rows.length,
    total_volume_kg: sum(exercises, (e) => e.volume_kg),
    hit_ratio: rated.length ? Math.round((rated.filter(Boolean).length / rated.length) * 100) : null,
    exercises,
  };
}

// ---------- 3. Rule-based message (always available, also the AI fallback) ----------
function ruleMessage(f) {
  const lines = [`System Notice: Today's ${f.day_type.replace('_', ' ')} quest is complete. ${f.total_sets} sets logged, ${f.total_volume_kg}kg total volume.`];
  for (const e of f.exercises) {
    let t;
    if (e.status === 'increase')
      t = `You have successfully lifted ${e.top_weight_kg}kg for ${e.top_reps} reps on ${e.name}. The System requires you to increase the weight to ${e.next_weight_kg}kg on your next attempt to continue leveling up.`;
    else if (e.status === 'deload')
      t = `${e.name}: your reps have dropped for two sessions in a row. The System orders a deload. Use ${e.next_weight_kg}kg next time to recover.`;
    else if (e.missed_sets > 0)
      t = `${e.name}: ${e.missed_sets} set${e.missed_sets > 1 ? 's' : ''} fell short of ${e.target_reps} reps at ${e.top_weight_kg}kg. Hold the weight at ${e.next_weight_kg}kg until every set reaches ${e.target_reps} reps.`;
    else
      t = `${e.name}: complete all ${e.target_sets || 'planned'} sets at ${e.top_weight_kg}kg before increasing the weight.`;
    if (e.personal_record) t += ' New personal record!';
    lines.push(t);
  }
  return lines.join('\n');
}

// ---------- 4. AI message with Google Gemini (numbers come from our rules) ----------
const SYSTEM_PROMPT = `You are the System from the anime Solo Leveling, acting as a strength coach for a player.
You receive JSON describing the workout the player just finished.
Write feedback of at most 130 words in plain text only (no markdown, no lists, no emoji).
Begin with "System Notice:". Use a calm, commanding System voice.
Rules:
- Use only the numbers in the JSON. Never invent weights, reps, records or dates.
- For every exercise whose status is "increase" or "deload", state its exact next_weight_kg as the weight for the next attempt.
- For "hold", tell the player to keep the weight and fix the missed reps.
- Mention a personal record only when personal_record is true.
- Do not comment on rank, level or experience.
- Give no medical advice. If pain or injury is relevant, tell the player to see a professional.
- End with one short motivating line.`;

async function aiMessage(f) {
  if (process.env.AI_FEEDBACK === 'false' || !process.env.GEMINI_API_KEY) return null;

  const model = process.env.AI_MODEL || 'gemini-3.5-flash';
  const payload = {
    day_type: f.day_type, total_sets: f.total_sets, total_volume_kg: f.total_volume_kg, target_hit_percent: f.hit_ratio,
    exercises: f.exercises.map((e) => ({
      name: e.name, target: e.target_sets && e.target_reps ? `${e.target_sets}x${e.target_reps}` : null,
      sets: e.sets.map((s) => `${s.reps} reps at ${s.weight_kg}kg`), status: e.status,
      next_weight_kg: e.next_weight_kg, missed_sets: e.missed_sets,
      personal_record: e.personal_record, volume_change_percent: e.volume_change_pct,
    })),
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
        generationConfig: { maxOutputTokens: 2000, temperature: 0.7 },
      }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      console.error('Gemini feedback failed with status', r.status, body.slice(0, 300));
      return null;
    }
    const data = await r.json();
    const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    let text = parts.map((p) => p.text || '').join('').trim();
    if (text.length < 40 || text.length > 1500) return null;
    if (!/^System Notice:/i.test(text)) text = 'System Notice: ' + text;
    // guard: the AI must repeat every recommended weight exactly
    for (const e of f.exercises)
      if ((e.status === 'increase' || e.status === 'deload') && !text.includes(String(e.next_weight_kg))) return null;
    return text;
  } catch (e) {
    console.error('Gemini feedback error:', e.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function calibrationLine(c) {
  if (!c) return '';
  if (c.changed && RANKS.indexOf(c.to) > RANKS.indexOf(c.from))
    return `RANK UPDATE: Your performance exceeds expectations. Rank raised from ${c.from} to ${c.to}. Your split has been updated.${c.confirmed ? ' Calibration complete.' : ''}`;
  if (c.changed)
    return `RANK UPDATE: Recent sessions were too demanding. Rank adjusted from ${c.from} to ${c.to} and your split has been updated. You will be promoted again as you grow stronger.${c.confirmed ? ' Calibration complete.' : ''}`;
  if (c.confirmed) return `Calibration complete: your rank (${c.to}) is confirmed.`;
  return '';
}

// ---------- 5. Public: generate and store feedback ----------
async function generateFeedback({ playerId, sessionId, dayType, date, calibration }) {
  const facts: any = await analyzeSession({ playerId, sessionId, dayType });
  if (!facts.exercises.length) return null;
  facts.calibration = calibration || null;

  let message = ruleMessage(facts);
  let source = 'rules';
  const ai = await aiMessage(facts);
  if (ai) { message = ai; source = 'ai'; }
  const line = calibrationLine(calibration);
  if (line) message += '\n\n' + line;

  await db.query(
    'INSERT INTO feedback (player_id, session_id, session_date, day_type, message, source, facts) VALUES (?,?,?,?,?,?,?)',
    [playerId, sessionId, date, dayType, message, source, JSON.stringify(facts)]);
  return { message, source };
}

// ---------- 6. Calibration: promote or demote during the first 6 sessions ----------
async function calibrate(playerId, sessionCount) {
  const [[p]] = await query(
    'SELECT experience, experience_status, training_history, days_per_week FROM players WHERE id=?', [playerId]);
  if (!p || p.experience_status !== 'probation') return null;
  if (sessionCount !== 3 && sessionCount < 6) return null; // evaluate at sessions 3 and 6

  const [rows] = await query(
    `SELECT l.reps, q.target_reps FROM logs l
     JOIN workout_sessions s ON s.id = l.session_id
     LEFT JOIN quests q ON q.day_type = s.day_type AND q.exercise_name = l.exercise_name
     WHERE l.session_id IN (SELECT id FROM (SELECT id FROM workout_sessions WHERE player_id=? ORDER BY id DESC LIMIT 3) t)`,
    [playerId]);
  const rated = rows.filter((r) => r.target_reps);
  const ratio = rated.length ? rated.filter((r) => r.reps >= r.target_reps).length / rated.length : null;

  const from = p.experience;
  let to = from;
  const i = RANKS.indexOf(from);
  if (ratio !== null) {
    // advanced only for players who reported 3+ years of training
    if (ratio >= 0.9 && i < 2 && (i === 0 || num(p.training_history) === 3)) to = RANKS[i + 1];
    else if (ratio < 0.6 && i > 0) to = RANKS[i - 1];
  }
  const changed = to !== from;
  const confirmed = sessionCount >= 6;

  if (changed) {
    const { plan } = recommendSplit(p.days_per_week, to);
    await db.query(
      'UPDATE players SET experience=?, split_plan=?, days_per_week=?, experience_status=? WHERE id=?',
      [to, plan.join(','), plan.length, confirmed ? 'confirmed' : 'probation', playerId]);
  } else if (confirmed) {
    await db.query("UPDATE players SET experience_status='confirmed' WHERE id=?", [playerId]);
  }
  return { changed, from, to, confirmed, hit_percent: ratio === null ? null : Math.round(ratio * 100) };
}

export { generateFeedback, calibrate };