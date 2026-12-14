'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../api';
import './Dashboard.css';

const label = (t) => t.replace('_', ' ');

const Bar = ({ label: text, value, max = 100, color }) => (
  <div className="bar-wrap">
    <div className="bar-label"><span>{text}</span><span>{value}/{max}</span></div>
    <div className="bar"><div className={'fill ' + (color || '')} style={{ width: Math.min(100, (value / max) * 100) + '%' }} /></div>
  </div>
);

// barbell plates and bar, drawn twice: an empty outline and a filled copy that is clipped to the XP percentage
const DumbbellShape = () => (
  <>
    <rect x="4" y="4" width="16" height="48" rx="4" />
    <rect x="24" y="11" width="14" height="34" rx="3" />
    <rect x="38" y="20" width="6" height="16" rx="2" />
    <rect x="44" y="24" width="152" height="8" rx="2" />
    <rect x="196" y="20" width="6" height="16" rx="2" />
    <rect x="202" y="11" width="14" height="34" rx="3" />
    <rect x="220" y="4" width="16" height="48" rx="4" />
  </>
);

// gym style level indicator: the dumbbell fills as the player nears the next level
function LevelMeter({ level, xp, max }) {
  const pct = max ? Math.min(100, Math.round((xp / max) * 100)) : 0;
  const near = pct >= 80;
  return (
    <div className={'level-meter' + (near ? ' near' : '')}>
      <div className="lm-level">
        <span className="lm-lv">LV</span>
        <span className="lm-num">{level}</span>
      </div>
      <div className="lm-main">
        <svg viewBox="0 0 240 56" className="dumbbell" role="img" aria-label={`${pct}% of the way to level ${level + 1}`}>
          <defs>
            <clipPath id="lvlClip"><rect x="0" y="0" width={(240 * pct) / 100} height="56" /></clipPath>
          </defs>
          <g className="db-empty"><DumbbellShape /></g>
          <g className="db-full" clipPath="url(#lvlClip)"><DumbbellShape /></g>
        </svg>
        <div className="lm-text">
          <span>{xp} / {max} XP</span>
          <b>{near ? 'Almost there! ' : ''}{pct}% to Lv {level + 1}</b>
        </div>
      </div>
    </div>
  );
}

function Schedule({ s }) {
  const nav = useRouter();
  const [sel, setSel] = useState(() => (s.days.find((d) => d.is_today && d.status !== 'rest') || {}).date || null);
  const chosen = s.days.find((d) => d.date === sel);
  const hasDetail = chosen && chosen.workouts.length > 0;

  return (
    <div className="card pane">
      <h3>This Week's Schedule <span className="tag">{s.done} of {s.goal} done</span></h3>

      <div className="week-grid">
        {s.days.map((d) => (
          <button key={d.date} type="button" disabled={d.status === 'rest'}
            className={`day-cell ${d.status}${d.is_today ? ' today' : ''}${sel === d.date ? ' sel' : ''}`}
            onClick={() => setSel(sel === d.date ? null : d.date)}>
            <span className="dn">{d.label}</span>
            <span className="dd">{d.day_num}</span>
            <span className="dw">{d.status === 'rest' ? 'Rest' : d.workouts.map(label).join(' + ')}</span>
            {d.status === 'done' && <span className="dn">Done</span>}
          </button>
        ))}
      </div>

      {s.remaining === 0 && <p className="note ok">Weekly goal reached. Rest and recover.</p>}
      {s.short_by > 0 && (
        <p className="error">Only {s.remaining - s.short_by} of the {s.remaining} remaining sessions fit in this week. Try to train on the planned days.</p>
      )}

      <div className="pane-body day-detail">
        {hasDetail ? (
          <>
            <b className="glow">{new Date(chosen.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
            {chosen.workouts.map((w) => (
              <div key={w}>
                <p className="glow upper">{label(w)}</p>
                <ul className="quest-list">
                  {(s.details[w] || []).map((e) => (
                    <li key={e.name}><span>{e.name}</span><span className="hint">{e.sets} x {e.reps}</span></li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        ) : (
          <p className="hint">Tap a day with a workout to see its exercises here.</p>
        )}
      </div>

      <p className="hint pane-foot">Skipping a day moves your plan forward instead of losing it.</p>
      <div className="pane-actions">
        <button className="btn ghost" onClick={() => nav.push('/history')}>View workout history</button>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const nav = useRouter();
  const [p, setP] = useState(null);
  const [quest, setQuest] = useState(null);
  const [sched, setSched] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    api('/player/status')
      .then((d) => {
        if (!d.onboarded) return nav.push('/onboarding');
        setP(d);
        api('/quest/today').then(setQuest).catch(() => {});
        api('/player/schedule').then(setSched).catch(() => {});
        // show the latest feedback once per login
        api('/feedback/latest').then((fb) => {
          if (fb && !sessionStorage.getItem('noticeShown')) {
            sessionStorage.setItem('noticeShown', '1');
            setNotice(fb);
          }
        }).catch(() => {});
      })
      .catch(() => {
        localStorage.removeItem('token');
        sessionStorage.removeItem('noticeShown');
        nav.push('/login');
      });
  }, []);

  if (!p) return <div className="page"><p className="glow">Loading...</p></div>;

  const done = !!(quest && quest.doneToday);
  const doneType = quest && quest.completed ? quest.completed.day_type : null;

  return (
    <div className="page dash">
      <div className="status-head">
        <div className="status-title">
          <h2 className="glow">Player Status Window</h2>
          <div className="player-block">
            <div className="player-name">
              <b>{p.username}</b>
              <span className="tag">{p.experience}{p.experience_status === 'probation' ? ' (calibrating)' : ''}</span>
            </div>
            <span className="hint">Region: {p.region}</span>
          </div>
        </div>
        <LevelMeter level={p.level} xp={p.xp} max={p.xpNeeded} />
      </div>

      <div className="top-row">
        <div className="card compact">
          <h3>HP</h3>
          <Bar label="Weekly consistency" value={p.hp} color="red" />
          <p className="hint">{p.weekly_sessions} of {p.days_per_week} sessions in 7 days | Streak: <b className="glow">{p.streak} day{p.streak === 1 ? '' : 's'}</b></p>
        </div>

        <div className="card compact">
          <h3>Nutrition</h3>
          {p.has_nutrition ? (
            <>
              <p>Calories: <b className="glow">{p.calorie_target}</b> kcal <span className="hint">(TDEE {p.tdee})</span></p>
              <p className="hint">Protein {p.protein_g}g | Carbs {p.carbs_g}g | Fat {p.fat_g}g</p>
            </>
          ) : (
            <>
              <p className="hint">Add your height and weight to unlock calorie and macro targets.</p>
              <button className="btn small" onClick={() => nav.push('/nutrition')}>Unlock nutrition targets</button>
            </>
          )}
        </div>
      </div>

      <div className="main-row">
        {sched ? <Schedule s={sched} /> : <div className="card pane"><p className="hint">Loading schedule...</p></div>}

        <div className="card pane">
          <h3>
            Daily Quest{' '}
            {quest && !done && <span className="tag">{quest.exercises.length} exercises</span>}
            {done && <span className="tag">Completed</span>}
          </h3>

          <div className={'today-banner' + (done ? ' done' : '')}>
            <span className="tb-label">Today</span>
            <b className="glow upper tb-name">{!quest ? '-' : done ? (doneType ? label(doneType) : 'Done') : label(quest.day_type)}</b>
            {done && <span className="tb-done">Completed today</span>}
          </div>

          {done ? (
            <div className="pane-body quest-complete">
              <p className="qc-title glow">Quest complete</p>
              {quest.completed && <p>+{quest.completed.xp} XP | {quest.completed.sets} set{quest.completed.sets === 1 ? '' : 's'} logged</p>}
              <p className="hint">Rest and recover. Your next quest unlocks tomorrow.</p>
            </div>
          ) : (
            <div className="pane-body">
              {quest ? (
                <ul className="quest-list">
                  {quest.exercises.map((ex) => (
                    <li key={ex.id}><span>{ex.name}</span><span className="hint">{ex.target_sets} x {ex.target_reps}</span></li>
                  ))}
                </ul>
              ) : (
                <p className="hint">Loading today's exercises...</p>
              )}
            </div>
          )}

          <p className="hint pane-foot">Split: {p.plan.map(label).join(' / ')}</p>
          <div className="pane-actions">
            {done ? (
              <button className="btn ghost" onClick={() => nav.push('/feedback')}>View today's feedback</button>
            ) : (
              <button className="btn" onClick={() => nav.push('/dungeon')} disabled={!quest}>Enter the Dungeon</button>
            )}
          </div>
        </div>
      </div>

      {notice && (
        <div className="overlay">
          <div className="notice wide">
            <div className="notice-title">SYSTEM NOTICE</div>
            <p className="hint">Latest feedback: {notice.date}</p>
            <p className="fb-text">{notice.message}</p>
            <button className="btn" onClick={() => setNotice(null)}>OK</button>
            <button className="btn ghost" onClick={() => nav.push('/feedback')}>View feedback history</button>
          </div>
        </div>
      )}
    </div>
  );
}