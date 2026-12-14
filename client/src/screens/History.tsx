'use client';

import { useEffect, useState } from 'react';
import { api } from '../api';

const toDate = (iso) => new Date(iso + 'T00:00:00');
const pretty = (iso) => toDate(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const short = (iso) => toDate(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const label = (t) => t.replace('_', ' ');

// Monday of the week that contains the date
const monday = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
};

export default function History() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/history')
      .then((d) => { setData(d); setOpen(d.sessions[0] ? d.sessions[0].id : null); })
      .catch((e) => setErr(e.message));
  }, []);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const d = await api('/history?offset=' + data.sessions.length);
      setData({ ...data, sessions: [...data.sessions, ...d.sessions], has_more: d.has_more });
    } catch (e) { setErr(e.message); }
    setLoadingMore(false);
  };

  if (!data) return <div className="page">{err ? <p className="error">{err}</p> : <p className="glow">Loading...</p>}</div>;

  const shown = filter === 'all' ? data.sessions : data.sessions.filter((s) => s.day_type === filter);

  // group by week (newest first)
  const weeks = [];
  const index = new Map();
  for (const s of shown) {
    const k = monday(s.date);
    if (!index.has(k)) { index.set(k, weeks.length); weeks.push({ key: k, sessions: [] }); }
    weeks[index.get(k)].sessions.push(s);
  }

  return (
    <div className="page">
      <h2 className="glow">Workout History</h2>

      <div className="stat-row">
        <div className="card stat"><b className="glow">{data.totals.sessions}</b><span className="hint">Workouts</span></div>
        <div className="card stat"><b className="glow">{data.totals.sets}</b><span className="hint">Sets logged</span></div>
        <div className="card stat"><b className="glow">{data.totals.volume_kg.toLocaleString()}</b><span className="hint">Total volume (kg)</span></div>
        <div className="card stat"><b className="glow">{data.totals.xp.toLocaleString()}</b><span className="hint">XP earned</span></div>
      </div>

      {!data.sessions.length ? (
        <div className="card"><p>No workouts yet. Complete a quest in the Dungeon and it will appear here.</p></div>
      ) : (
        <>
          <div className="chips">
            <button type="button" className={'chip' + (filter === 'all' ? ' active' : '')} onClick={() => setFilter('all')}>All</button>
            {data.by_type.map((t) => (
              <button key={t.day_type} type="button" className={'chip upper' + (filter === t.day_type ? ' active' : '')}
                onClick={() => setFilter(t.day_type)}>
                {label(t.day_type)} ({t.count})
              </button>
            ))}
          </div>

          {!shown.length && <p className="hint">No loaded workouts match this filter.</p>}

          {weeks.map((w) => (
            <div className="card" key={w.key}>
              <div className="week-head">
                <h3>Week of {short(w.key)}</h3>
                <span className="hint">
                  {w.sessions.length} workout{w.sessions.length === 1 ? '' : 's'} | {w.sessions.reduce((t, s) => t + s.volume_kg, 0).toLocaleString()} kg volume
                </span>
              </div>
              <p className="hint upper">Split: {[...w.sessions].reverse().map((s) => label(s.day_type)).join(' → ')}</p>

              {w.sessions.map((s) => (
                <div key={s.id} className="sess-wrap">
                  <button type="button" className={'sess' + (open === s.id ? ' active' : '')} onClick={() => setOpen(open === s.id ? null : s.id)}>
                    <span>{pretty(s.date)} <span className="tag upper">{label(s.day_type)}</span></span>
                    <span className="hint">{s.total_sets} sets | {s.volume_kg.toLocaleString()} kg | +{s.xp_earned} XP</span>
                  </button>

                  {open === s.id && (
                    <div className="sess-detail">
                      {!s.exercises.length && <p className="hint">No set details were saved for this workout.</p>}
                      {s.exercises.map((e) => (
                        <div className="hist-ex" key={e.name}>
                          <div className="fb-ex-head"><b>{e.name}</b><span className="hint">{e.volume_kg.toLocaleString()} kg</span></div>
                          <p className="hint">{e.sets.map((x) => `${x.reps} x ${x.weight_kg}kg`).join('  |  ')}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}

          {data.has_more && (
            <button className="btn ghost" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Loading...' : 'Load older workouts'}
            </button>
          )}
          {err && <p className="error">{err}</p>}
        </>
      )}
    </div>
  );
}