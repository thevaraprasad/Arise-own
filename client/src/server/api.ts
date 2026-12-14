import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import db from './db';
import { generateFeedback, calibrate } from './feedback';
import { activityFromRoutine, calcNutrition, placeRank, recommendSplit } from './split';

const query = async (sql: string, values: any[] = []) => {
  const [rows] = await db.query(sql, values);
  return rows as any;
};

const respond = (data: unknown, status = 200) => NextResponse.json(data, { status });
const blank = (value: any) => value === '' || value === null || value === undefined;
const addDays = (iso: string, n: number) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + n)).toISOString().slice(0, 10);
};
const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const goals = ['bulk', 'cut', 'recomp'];

async function userId(request: NextRequest) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const secret = process.env.JWT_SECRET;
  if (!token || !secret) return null;
  try {
    const user = jwt.verify(token, secret) as jwt.JwtPayload;
    return typeof user.id === 'number' ? user.id : Number(user.id) || null;
  } catch {
    return null;
  }
}

async function getContext(playerId: number) {
  const [p] = await query(
    `SELECT level, xp, streak, split_plan, onboarded,
            DATEDIFF(CURDATE(), last_workout_date) AS diff,
            DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today
     FROM players WHERE id=?`, [playerId]);
  if (!p || !p.onboarded || !p.split_plan) return null;
  const [{ total }] = await query('SELECT COUNT(*) AS total FROM workout_sessions WHERE player_id=?', [playerId]);
  const plan = p.split_plan.split(',');
  return { p, total, dayType: plan[total % plan.length] };
}

async function getQuestToday(playerId: number) {
  const ctx = await getContext(playerId);
  if (!ctx) return respond({ error: 'Complete onboarding first' }, 400);
  const quests = await query(
    `SELECT q.id, q.exercise_name, q.target_sets, q.target_reps, v.video_id
     FROM quests q LEFT JOIN exercise_videos v ON v.exercise_name=q.exercise_name
     WHERE q.day_type=? ORDER BY q.order_index`, [ctx.dayType]);

  let history: any[] = [];
  if (quests.length) {
    history = await query(
      `SELECT exercise_name, set_number, reps, weight_kg, session_date FROM logs
       WHERE player_id=? AND exercise_name IN (?) ORDER BY session_date DESC, id DESC`,
      [playerId, quests.map((quest: any) => quest.exercise_name)]);
  }

  const feedbackRows = await query('SELECT facts FROM feedback WHERE player_id=? ORDER BY id DESC LIMIT 20', [playerId]);
  const recommendations = new Map();
  for (const row of feedbackRows) {
    const facts = typeof row.facts === 'string' ? JSON.parse(row.facts) : row.facts;
    for (const exercise of (facts && facts.exercises) || []) {
      if (!recommendations.has(exercise.name)) {
        recommendations.set(exercise.name, { weight_kg: exercise.next_weight_kg, status: exercise.status });
      }
    }
  }

  await query('DELETE FROM workout_drafts WHERE player_id=? AND draft_date<CURDATE()', [playerId]);
  const draftRows = await query(
    'SELECT quest_id, set_number, reps, weight_kg FROM workout_drafts WHERE player_id=? AND draft_date=CURDATE() ORDER BY set_number',
    [playerId]);
  const drafts = new Map();
  for (const draft of draftRows) {
    if (!drafts.has(draft.quest_id)) drafts.set(draft.quest_id, []);
    drafts.get(draft.quest_id).push({
      set_number: draft.set_number,
      reps: draft.reps,
      weight_kg: draft.weight_kg === null ? null : Number(draft.weight_kg),
    });
  }

  const exercises = quests.map((quest: any) => {
    const rows = history.filter((row) => row.exercise_name === quest.exercise_name);
    let last: any[] = [];
    if (rows.length) {
      const latestDate = String(rows[0].session_date);
      const seen = new Set();
      last = rows
        .filter((row) => String(row.session_date) === latestDate)
        .filter((row) => (seen.has(row.set_number) ? false : seen.add(row.set_number)))
        .sort((a, b) => a.set_number - b.set_number)
        .map((row) => ({ set_number: row.set_number, reps: row.reps, weight_kg: Number(row.weight_kg) }));
    }
    return {
      id: quest.id, name: quest.exercise_name, target_sets: quest.target_sets, target_reps: quest.target_reps,
      video_id: quest.video_id || null, last,
      recommended: recommendations.get(quest.exercise_name) || null,
      draft: drafts.get(quest.id) || [],
    };
  });

  const doneToday = ctx.p.diff === 0;
  let completed = null;
  if (doneToday) {
    const [session] = await query(
      `SELECT s.day_type, s.xp_earned,
              (SELECT COUNT(*) FROM logs l WHERE l.session_id=s.id) AS sets
       FROM workout_sessions s WHERE s.player_id=? AND s.session_date=CURDATE()
       ORDER BY s.id DESC LIMIT 1`, [playerId]);
    if (session) completed = { day_type: session.day_type, xp: session.xp_earned, sets: Number(session.sets) };
  }
  return respond({
    day_type: ctx.dayType, exercises, doneToday, completed,
    locked: doneToday && process.env.ALLOW_MULTIPLE_PER_DAY !== 'true',
  });
}

async function saveDraft(playerId: number, body: any) {
  const ctx = await getContext(playerId);
  if (!ctx) return respond({ error: 'Complete onboarding first' }, 400);
  if (ctx.p.diff === 0 && process.env.ALLOW_MULTIPLE_PER_DAY !== 'true') {
    return respond({ error: "Today's quest is already completed." }, 409);
  }
  const questId = Number(body.quest_id);
  const [quest] = await query('SELECT id FROM quests WHERE id=? AND day_type=?', [questId, ctx.dayType]);
  if (!quest) return respond({ error: "That exercise is not part of today's quest" }, 400);

  const incoming = Array.isArray(body.sets) ? body.sets.slice(0, 20) : [];
  const rows = [];
  for (const set of incoming) {
    const setNumber = parseInt(set.set_number, 10);
    const reps = blank(set.reps) ? null : parseInt(set.reps, 10);
    const weight = blank(set.weight_kg) ? null : parseFloat(set.weight_kg);
    if (!(setNumber >= 1)) continue;
    if (reps !== null && !(reps >= 0 && reps <= 100)) continue;
    if (weight !== null && !(weight >= 0 && weight <= 500)) continue;
    if (reps === null && weight === null) continue;
    rows.push([playerId, questId, setNumber, reps, weight, ctx.p.today]);
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query('DELETE FROM workout_drafts WHERE player_id=? AND quest_id=?', [playerId, questId]);
    if (rows.length) {
      await connection.query(
        'INSERT INTO workout_drafts (player_id, quest_id, set_number, reps, weight_kg, draft_date) VALUES ?',
        [rows]);
    }
    await connection.commit();
    return respond({ ok: true, saved: rows.length });
  } catch (error) {
    await connection.rollback();
    console.error('Draft save failed:', error);
    return respond({ error: 'Could not save this exercise' }, 500);
  } finally {
    connection.release();
  }
}

async function completeQuest(playerId: number, body: any) {
  const ctx = await getContext(playerId);
  if (!ctx) return respond({ error: 'Complete onboarding first' }, 400);
  if (ctx.p.diff === 0 && process.env.ALLOW_MULTIPLE_PER_DAY !== 'true') {
    return respond({ error: "Today's quest is already completed. Come back tomorrow." }, 409);
  }

  const quests = await query('SELECT id, exercise_name FROM quests WHERE day_type=?', [ctx.dayType]);
  const nameById = new Map(quests.map((quest: any) => [quest.id, quest.exercise_name]));
  const incoming = Array.isArray(body.sets) ? body.sets.slice(0, 80) : [];
  const valid = [];
  for (const set of incoming) {
    const name = nameById.get(Number(set.quest_id));
    const setNumber = parseInt(set.set_number, 10);
    const reps = parseInt(set.reps, 10);
    const weight = parseFloat(set.weight_kg);
    if (!name || !(setNumber >= 1) || !(reps >= 1 && reps <= 100) || !(weight >= 0 && weight <= 500)) continue;
    valid.push({ quest_id: Number(set.quest_id), name, setNumber, reps, weight });
  }
  if (!valid.length) return respond({ error: 'Log at least one valid set (reps and weight)' }, 400);

  const gained = 100 + valid.length * 5;
  let { level, xp, streak } = ctx.p;
  xp += gained;
  let leveledUp = false;
  while (xp >= level * 200) {
    xp -= level * 200;
    level++;
    leveledUp = true;
  }
  const diff = ctx.p.diff;
  if (diff === null || diff > 1) streak = 1;
  else if (diff === 1) streak += 1;
  else streak = Math.max(streak, 1);

  let sessionId: number;
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [inserted]: any = await connection.query(
      'INSERT INTO workout_sessions (player_id, day_type, session_date, xp_earned) VALUES (?,?,?,?)',
      [playerId, ctx.dayType, ctx.p.today, gained]);
    sessionId = inserted.insertId;
    const rows = valid.map((set: any) => [
      playerId, sessionId, set.quest_id, set.name, set.setNumber, set.reps, set.weight, ctx.p.today,
    ]);
    await connection.query(
      'INSERT INTO logs (player_id, session_id, quest_id, exercise_name, set_number, reps, weight_kg, session_date) VALUES ?',
      [rows]);
    await connection.query(
      'UPDATE players SET level=?, xp=?, streak=?, last_workout_date=? WHERE id=?',
      [level, xp, streak, ctx.p.today, playerId]);
    await connection.query('DELETE FROM workout_drafts WHERE player_id=?', [playerId]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    console.error('Workout save failed:', error);
    return respond({ error: 'Could not save workout' }, 500);
  } finally {
    connection.release();
  }

  let calibration = null;
  let feedback = null;
  try {
    calibration = await calibrate(playerId, ctx.total + 1);
  } catch (error) {
    console.error('Calibration error:', error);
  }
  try {
    feedback = await generateFeedback({
      playerId, sessionId, dayType: ctx.dayType, date: ctx.p.today, calibration,
    });
  } catch (error) {
    console.error('Feedback error:', error);
  }
  return respond({ gained, leveledUp, level, streak, setsLogged: valid.length, feedback, calibration });
}

async function playerOnboard(playerId: number, body: any) {
  const goal = body.goal;
  const sex = body.sex;
  const region = body.region;
  const age = parseInt(body.age, 10);
  const days = parseInt(body.days_per_week, 10);
  const history = parseInt(body.training_history, 10);
  const recent = history >= 2 ? parseInt(body.recent_sessions, 10) : 0;
  if (!goals.includes(goal) || !['male', 'female'].includes(sex) || !region || String(region).length > 60
    || !(age >= 12 && age <= 90) || !(days >= 2 && days <= 6)
    || !(history >= 0 && history <= 3) || !(recent >= 0 && recent <= 3)) {
    return respond({ error: 'Please fill all fields correctly' }, 400);
  }
  const rank = placeRank(history, recent);
  const { plan, warning } = recommendSplit(days, rank);
  await query(
    `UPDATE players SET age=?, sex=?, goal=?, region=?, experience=?, experience_status='probation',
     training_history=?, recent_sessions=?, days_per_week=?, split_plan=?, onboarded=1 WHERE id=?`,
    [age, sex, goal, region, rank, history, recent, plan.length, plan.join(','), playerId]);
  const [player] = await query('SELECT height_cm, weight_kg, activity_level FROM players WHERE id=?', [playerId]);
  if (player.height_cm && player.weight_kg && player.activity_level) {
    const nutrition = calcNutrition({
      weight_kg: Number(player.weight_kg), height_cm: Number(player.height_cm), age, sex,
      activity_level: player.activity_level, goal,
    });
    await query(
      'UPDATE players SET tdee=?, calorie_target=?, protein_g=?, carbs_g=?, fat_g=? WHERE id=?',
      [nutrition.tdee, nutrition.calorie_target, nutrition.protein_g, nutrition.carbs_g, nutrition.fat_g, playerId]);
  }
  return respond({ ok: true, split: plan, warning, experience: rank });
}

async function playerBody(playerId: number, body: any) {
  const height = parseFloat(body.height_cm);
  const weight = parseFloat(body.weight_kg);
  const activity = activityFromRoutine(body.routine);
  if (!(height >= 100 && height <= 250) || !(weight >= 30 && weight <= 300)) {
    return respond({ error: 'Enter a valid height (100-250 cm) and weight (30-300 kg)' }, 400);
  }
  const [player] = await query('SELECT age, sex, goal, onboarded FROM players WHERE id=?', [playerId]);
  if (!player || !player.onboarded) return respond({ error: 'Complete the first step first' }, 400);
  const nutrition = calcNutrition({
    weight_kg: weight, height_cm: height, age: player.age, sex: player.sex,
    activity_level: activity, goal: player.goal,
  });
  await query(
    `UPDATE players SET height_cm=?, weight_kg=?, activity_level=?, tdee=?, calorie_target=?,
     protein_g=?, carbs_g=?, fat_g=? WHERE id=?`,
    [height, weight, activity, nutrition.tdee, nutrition.calorie_target, nutrition.protein_g, nutrition.carbs_g, nutrition.fat_g, playerId]);
  return respond({ ok: true, ...nutrition });
}

async function playerStatus(playerId: number) {
  const [player] = await query(
    `SELECT id, username, region, experience, experience_status, goal, days_per_week, split_plan, tdee, calorie_target,
            protein_g, carbs_g, fat_g, level, xp, streak, onboarded FROM players WHERE id=?`, [playerId]);
  if (!player) return respond({ error: 'Not found' }, 404);
  const [{ weekly }] = await query(
    `SELECT COUNT(*) AS weekly FROM workout_sessions WHERE player_id=? AND session_date >= CURDATE() - INTERVAL 6 DAY`,
    [player.id]);
  const [{ total }] = await query('SELECT COUNT(*) AS total FROM workout_sessions WHERE player_id=?', [player.id]);
  const plan = player.split_plan ? player.split_plan.split(',') : [];
  player.hp = player.days_per_week ? Math.min(100, Math.round((weekly / player.days_per_week) * 100)) : 0;
  player.weekly_sessions = weekly;
  player.xpNeeded = player.level * 200;
  player.todayQuest = plan.length ? plan[total % plan.length] : null;
  player.plan = plan;
  player.has_nutrition = !!player.tdee;
  return respond(player);
}

async function playerSchedule(playerId: number) {
  const [player] = await query(
    `SELECT split_plan, onboarded, DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today,
            DATE_FORMAT(CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY, '%Y-%m-%d') AS week_start,
            WEEKDAY(CURDATE()) AS wd FROM players WHERE id=?`, [playerId]);
  if (!player || !player.onboarded || !player.split_plan) {
    return respond({ error: 'Complete onboarding first' }, 400);
  }
  const plan = player.split_plan.split(',');
  const [{ total }] = await query('SELECT COUNT(*) AS total FROM workout_sessions WHERE player_id=?', [playerId]);
  const weekEnd = addDays(player.week_start, 6);
  const done = await query(
    `SELECT DATE_FORMAT(session_date, '%Y-%m-%d') AS d, day_type FROM workout_sessions
     WHERE player_id=? AND session_date BETWEEN ? AND ? ORDER BY id`,
    [playerId, player.week_start, weekEnd]);
  const doneBy = new Map();
  for (const session of done) {
    if (!doneBy.has(session.d)) doneBy.set(session.d, []);
    doneBy.get(session.d).push(session.day_type);
  }
  const goal = plan.length;
  const remaining = Math.max(0, goal - done.length);
  const firstOpen = doneBy.has(player.today) ? player.wd + 1 : player.wd;
  const open = [];
  for (let day = firstOpen; day < 7; day++) open.push(day);
  const slots = Math.min(remaining, open.length);
  const planned = new Map();
  for (let index = 0; index < slots; index++) {
    planned.set(open[Math.floor((index * open.length) / slots)], plan[(total + index) % plan.length]);
  }
  const days = [];
  for (let index = 0; index < 7; index++) {
    const date = addDays(player.week_start, index);
    const finished = doneBy.get(date) || [];
    let status = 'rest';
    let workouts: string[] = [];
    if (finished.length) {
      status = 'done';
      workouts = finished;
    } else if (planned.has(index)) {
      status = 'planned';
      workouts = [planned.get(index)];
    }
    days.push({ date, label: dayNames[index], day_num: Number(date.slice(8)), status, workouts, is_today: date === player.today });
  }
  const types = [...new Set(days.flatMap((day) => day.workouts))];
  const details: Record<string, any[]> = {};
  if (types.length) {
    const quests = await query(
      'SELECT day_type, exercise_name, target_sets, target_reps FROM quests WHERE day_type IN (?) ORDER BY day_type, order_index',
      [types]);
    for (const quest of quests) {
      if (!details[quest.day_type]) details[quest.day_type] = [];
      details[quest.day_type].push({ name: quest.exercise_name, sets: quest.target_sets, reps: quest.target_reps });
    }
  }
  return respond({
    week_start: player.week_start, week_end: weekEnd, goal, done: done.length, remaining,
    short_by: Math.max(0, remaining - slots), days, details,
  });
}

async function getFeedback(playerId: number, latest: boolean) {
  const columns = `id, DATE_FORMAT(session_date, '%Y-%m-%d') AS date, day_type, message, source, facts`;
  const rows = await query(
    `SELECT ${columns} FROM feedback WHERE player_id=? ORDER BY ${latest ? 'id DESC LIMIT 1' : 'session_date DESC, id DESC LIMIT 100'}`,
    [playerId]);
  const parsed = rows.map((row: any) => ({
    ...row, facts: typeof row.facts === 'string' ? JSON.parse(row.facts) : row.facts,
  }));
  return respond(latest ? (parsed[0] || null) : parsed);
}

async function getHistory(request: NextRequest, playerId: number) {
  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '', 10) || 30));
  const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '', 10) || 0);
  const sessions = await query(
    `SELECT id, day_type, DATE_FORMAT(session_date, '%Y-%m-%d') AS date, xp_earned
     FROM workout_sessions WHERE player_id=? ORDER BY session_date DESC, id DESC LIMIT ? OFFSET ?`,
    [playerId, limit, offset]);
  const [totals] = await query(
    'SELECT COUNT(*) AS sessions, COALESCE(SUM(xp_earned), 0) AS xp FROM workout_sessions WHERE player_id=?',
    [playerId]);
  const [volume] = await query(
    'SELECT COALESCE(SUM(reps * weight_kg), 0) AS volume, COUNT(*) AS sets FROM logs WHERE player_id=?',
    [playerId]);
  const byType = await query(
    'SELECT day_type, COUNT(*) AS count FROM workout_sessions WHERE player_id=? GROUP BY day_type ORDER BY count DESC',
    [playerId]);
  let logs: any[] = [];
  if (sessions.length) {
    logs = await query(
      `SELECT id, session_id, exercise_name, set_number, reps, weight_kg, DATE_FORMAT(session_date, '%Y-%m-%d') AS date
       FROM logs WHERE player_id=? AND (session_id IN (?) OR (session_id IS NULL AND session_date IN (?))) ORDER BY id`,
      [playerId, sessions.map((session: any) => session.id), [...new Set(sessions.map((session: any) => session.date))]]);
  }
  const sessionsPerDate = new Map<string, number>();
  for (const session of sessions) sessionsPerDate.set(session.date, (sessionsPerDate.get(session.date) || 0) + 1);
  const dateToSession = new Map<string, number>();
  const bySession = new Map<number, Map<string, any[]>>();
  for (const session of sessions) {
    dateToSession.set(session.date, session.id);
    bySession.set(session.id, new Map());
  }
  for (const log of logs) {
    const sessionId = log.session_id || (sessionsPerDate.get(log.date) === 1 ? dateToSession.get(log.date) : null);
    const exercises = sessionId && bySession.get(sessionId);
    if (!exercises) continue;
    if (!exercises.has(log.exercise_name)) exercises.set(log.exercise_name, []);
    exercises.get(log.exercise_name).push({
      set: log.set_number, reps: log.reps, weight_kg: Number(log.weight_kg),
    });
  }
  return respond({
    totals: {
      sessions: totals.sessions, xp: Number(totals.xp), sets: volume.sets,
      volume_kg: Math.round(Number(volume.volume)),
    },
    by_type: byType,
    has_more: offset + sessions.length < totals.sessions,
    sessions: sessions.map((session: any) => {
      const exercises = [...bySession.get(session.id).entries()].map(([name, sets]: any) => ({
        name, sets, volume_kg: Math.round(sets.reduce((sum: number, set: any) => sum + set.reps * set.weight_kg, 0)),
      }));
      return {
        ...session, exercises,
        total_sets: exercises.reduce((sum: number, exercise: any) => sum + exercise.sets.length, 0),
        volume_kg: exercises.reduce((sum: number, exercise: any) => sum + exercise.volume_kg, 0),
      };
    }),
  });
}

async function getLeaderboard(request: NextRequest, playerId: number) {
  const regionOnly = new URL(request.url).searchParams.get('scope') === 'region';
  let region = null;
  if (regionOnly) {
    const [player] = await query('SELECT region FROM players WHERE id=?', [playerId]);
    region = player.region;
  }
  const rows = await query(
    `SELECT p.id, p.username, p.region, p.level, p.streak,
            LEAST(100, ROUND(COUNT(s.id) / p.days_per_week * 100)) AS hp,
            (p.level * 50 + p.streak * 10 + LEAST(100, ROUND(COUNT(s.id) / p.days_per_week * 100)) * 2) AS score
     FROM players p
     LEFT JOIN workout_sessions s ON s.player_id=p.id AND s.session_date >= CURDATE() - INTERVAL 6 DAY
     WHERE p.onboarded=1 ${regionOnly ? 'AND p.region=?' : ''}
     GROUP BY p.id ORDER BY score DESC, p.username ASC LIMIT 50`,
    regionOnly ? [region] : []);
  return respond({ me: playerId, rows });
}

async function authSignup(body: any) {
  const { username, email, password } = body;
  if (!username || !email || !password || password.length < 6) {
    return respond({ error: 'Username, email and a password (6+ chars) are required' }, 400);
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  try {
    const hash = await bcrypt.hash(password, 10);
    const [result]: any = await db.query(
      'INSERT INTO players (username, email, password_hash) VALUES (?,?,?)',
      [username.trim(), email.trim().toLowerCase(), hash]);
    return respond({ token: jwt.sign({ id: result.insertId }, secret, { expiresIn: '7d' }), onboarded: false });
  } catch (error) {
    if ((error as any).code === 'ER_DUP_ENTRY') {
      return respond({ error: 'Username or email already exists' }, 409);
    }
    throw error;
  }
}

async function authLogin(body: any) {
  const { email, password } = body;
  const [player] = await query('SELECT * FROM players WHERE email=?', [(email || '').toLowerCase()]);
  if (!player || !(await bcrypt.compare(password || '', player.password_hash))) {
    return respond({ error: 'Invalid email or password' }, 401);
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return respond({ token: jwt.sign({ id: player.id }, secret, { expiresIn: '7d' }), onboarded: !!player.onboarded });
}

export async function handleApi(request: NextRequest) {
  const segments = new URL(request.url).pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const key = segments.join('/');
  const method = request.method.toUpperCase();
  const publicEndpoints = new Set(['POST auth/signup', 'POST auth/login']);
  const protectedEndpoints = new Set([
    'GET quest/today', 'POST quest/draft', 'POST quest/complete',
    'POST player/onboard', 'POST player/body', 'GET player/status', 'GET player/schedule',
    'GET feedback/latest', 'GET feedback', 'GET history', 'GET leaderboard',
  ]);
  if (!publicEndpoints.has(`${method} ${key}`) && !protectedEndpoints.has(`${method} ${key}`)) {
    return respond({ error: 'Not found' }, 404);
  }
  try {
    if (key === 'auth/signup' && method === 'POST') return await authSignup(await request.json());
    if (key === 'auth/login' && method === 'POST') return await authLogin(await request.json());

    const playerId = await userId(request);
    if (!playerId) return respond({ error: 'Unauthorized' }, 401);

    if (key === 'quest/today' && method === 'GET') return await getQuestToday(playerId);
    if (key === 'quest/draft' && method === 'POST') return await saveDraft(playerId, await request.json());
    if (key === 'quest/complete' && method === 'POST') return await completeQuest(playerId, await request.json());
    if (key === 'player/onboard' && method === 'POST') return await playerOnboard(playerId, await request.json());
    if (key === 'player/body' && method === 'POST') return await playerBody(playerId, await request.json());
    if (key === 'player/status' && method === 'GET') return await playerStatus(playerId);
    if (key === 'player/schedule' && method === 'GET') return await playerSchedule(playerId);
    if (key === 'feedback/latest' && method === 'GET') return await getFeedback(playerId, true);
    if (key === 'feedback' && method === 'GET') return await getFeedback(playerId, false);
    if (key === 'history' && method === 'GET') return await getHistory(request, playerId);
    if (key === 'leaderboard' && method === 'GET') return await getLeaderboard(request, playerId);
    return respond({ error: 'Not found' }, 404);
  } catch (error) {
    console.error(`API ${method} /${key} failed:`, error);
    if (error instanceof SyntaxError) return respond({ error: 'Invalid JSON body' }, 400);
    return respond({ error: 'Server error' }, 500);
  }
}
