'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import './Feedback.css';

const toLocal = (d) => new Date(d + 'T00:00:00');
const pretty = (d) =>
  toLocal(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const label = (t) => t.replace('_', ' ');

export default function Feedback() {
  const [items, setItems] = useState(null);
  const [sel, setSel] = useState(null);   // id of the feedback being shown
  const [date, setDate] = useState('');   // date in the picker
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api('/feedback')
      .then((d) => {
        setItems(d);
        setSel(d[0] ? d[0].id : null);
        setDate(d[0] ? d[0].date : '');
      })
      .catch(() => setItems([]));
  }, []);

  // feedback grouped by date (newest first, same order as the server sends it)
  const byDate = useMemo(() => {
    const m = new Map();
    for (const i of items || []) {
      if (!m.has(i.date)) m.set(i.date, []);
      m.get(i.date).push(i);
    }
    return m;
  }, [items]);
  const dates = useMemo(() => [...byDate.keys()], [byDate]);

  // keep the selected entry visible inside the history list
  useEffect(() => {
    const box = listRef.current;
    if (!box || sel == null) return;
    const el = box.querySelector<HTMLElement>(`[data-id="${sel}"]`);
    if (el) box.scrollTo({ top: Math.max(0, el.offsetTop - 8), behavior: 'smooth' });
  }, [sel]);

  if (!items) return <div className="page"><p className="glow">Loading...</p></div>;

  if (!items.length) {
    return (
      <div className="page wide-page">
        <h2 className="glow">System Feedback</h2>
        <div className="card"><p>No feedback yet. Complete a quest in the Dungeon and the System will analyze your performance.</p></div>
      </div>
    );
  }

  const missing = !!date && !byDate.has(date);
  const current = missing ? null : items.find((i) => i.id === sel) || items[0];
  const index = current ? items.findIndex((i) => i.id === current.id) : -1;
  const sameDay = current ? byDate.get(current.date) : [];

  // nearest dates that do have feedback, around a date with none
  const olderDate = date ? dates.find((d) => d < date) : null;
  const newerDate = date ? [...dates].reverse().find((d) => d > date) : null;

  const pickDate = (value) => {
    setDate(value);
    const list = byDate.get(value);
    if (list) setSel(list[0].id);
  };
  const pickItem = (it) => { setSel(it.id); setDate(it.date); };

  const goOlder = () => (missing ? olderDate && pickDate(olderDate) : items[index + 1] && pickItem(items[index + 1]));
  const goNewer = () => (missing ? newerDate && pickDate(newerDate) : items[index - 1] && pickItem(items[index - 1]));
  const noOlder = missing ? !olderDate : index >= items.length - 1;
  const noNewer = missing ? !newerDate : index <= 0;

  return (
    <div className="page wide-page">
      <h2 className="glow">System Feedback</h2>

      <div className="fb-layout">
        <div className="card fb-list">
          <h3>History</h3>

          <div className="fb-datebar">
            <label htmlFor="fb-date">Go to date</label>
            <input
              id="fb-date"
              type="date"
              value={date}
              min={dates[dates.length - 1]}
              max={dates[0]}
              onChange={(e) => pickDate(e.target.value)}
            />
            <div className="fb-datenav">
              <button type="button" className="mini" onClick={goOlder} disabled={noOlder}>Older</button>
              <button type="button" className="mini" onClick={goNewer} disabled={noNewer}>Newer</button>
              <button type="button" className="mini" onClick={() => pickItem(items[0])} disabled={!missing && index === 0}>Latest</button>
            </div>
            <p className="hint fb-count">
              {current ? `Feedback ${index + 1} of ${items.length}` : `${items.length} feedback entries`} on {dates.length} day{dates.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="fb-scroll" ref={listRef}>
            {items.map((i) => (
              <button
                key={i.id}
                type="button"
                data-id={i.id}
                className={'fb-item' + (current && current.id === i.id ? ' active' : '')}
                onClick={() => pickItem(i)}
              >
                <span>{pretty(i.date)}</span>
                <span className="hint">{label(i.day_type)} | {i.source === 'ai' ? 'AI' : 'Rules'}</span>
              </button>
            ))}
          </div>
        </div>

        {missing && (
          <div className="card fb-detail fb-missing">
            <h3>{pretty(date)}</h3>
            <p>No feedback on this date. No workout was completed that day.</p>
            <div className="fb-missing-actions">
              {olderDate && <button type="button" className="btn ghost" onClick={() => pickDate(olderDate)}>Previous: {pretty(olderDate)}</button>}
              {newerDate && <button type="button" className="btn ghost" onClick={() => pickDate(newerDate)}>Next: {pretty(newerDate)}</button>}
            </div>
          </div>
        )}

        {current && (
          <div className="card fb-detail">
            <h3>
              {pretty(current.date)} <span className="tag upper">{label(current.day_type)}</span>
              <span className="pill">{current.source === 'ai' ? 'AI' : 'RULES'}</span>
            </h3>

            {sameDay.length > 1 && (
              <div className="fb-day-tabs">
                {sameDay.map((s, n) => (
                  <button
                    key={s.id}
                    type="button"
                    className={'chip' + (s.id === current.id ? ' active' : '')}
                    onClick={() => setSel(s.id)}
                  >
                    Workout {sameDay.length - n}: {label(s.day_type)}
                  </button>
                ))}
              </div>
            )}

            <p className="fb-text">{current.message}</p>

            <h4 className="glow">Exercise breakdown</h4>
            {(current.facts?.exercises || []).map((e) => (
              <div className="fb-ex" key={e.name}>
                <div className="fb-ex-head">
                  <b>{e.name}</b>
                  <span className={'pill status-' + e.status}>{e.status}</span>
                </div>
                <p className="hint">{e.sets.map((s) => `${s.reps} x ${s.weight_kg}kg`).join('  |  ')}</p>
                <p className="hint">
                  Next weight: <b className="glow">{e.next_weight_kg}kg</b>
                  {e.volume_change_pct !== null && e.volume_change_pct !== undefined && ` | Volume ${e.volume_change_pct >= 0 ? '+' : ''}${e.volume_change_pct}%`}
                  {e.personal_record && ' | Personal record'}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}