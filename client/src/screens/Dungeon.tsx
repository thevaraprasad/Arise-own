'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../api';
import CameraWorkoutTracker from '../components/CameraWorkoutTracker';

const timeNow = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// optional tutorial video: hidden until the player opens it
function VideoPanel({ ex, onClose }) {
  const search = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(ex.name + ' exercise proper form');
  return (
    <div className="video-panel">
      {ex.video_id ? (
        <>
          <div className="video-frame">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${ex.video_id}?rel=0`}
              title={ex.name + ' tutorial'}
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
          <p className="hint">
            Video not playing? <a href={`https://www.youtube.com/watch?v=${ex.video_id}`} target="_blank" rel="noreferrer">Open it on YouTube</a>
          </p>
        </>
      ) : (
        <p className="hint">
          No saved video for this exercise yet.{' '}
          <a href={search} target="_blank" rel="noreferrer">Find a tutorial on YouTube</a>
        </p>
      )}
      <button type="button" className="mini" onClick={onClose}>Skip / hide video</button>
    </div>
  );
}

export default function Dungeon() {
  const nav = useRouter();
  const [quest, setQuest] = useState(null);
  const [sets, setSets] = useState({});
  const [dirty, setDirty] = useState({});   // exercises with unsaved edits
  const [notes, setNotes] = useState({});   // save messages per exercise
  const [videos, setVideos] = useState({}); // exercises whose video is open
  const [cameraCoaches, setCameraCoaches] = useState({});
  const [saving, setSaving] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [reward, setReward] = useState(null);

  useEffect(() => {
    api('/quest/today')
      .then((q) => {
        const init = {};
        const restored = {};
        q.exercises.forEach((ex) => {
          const draft = ex.draft || [];
          const draftBy = new Map<number, any>(draft.map((d: any) => [d.set_number, d]));
          const count = Math.max(ex.target_sets, ...draft.map((d) => d.set_number));
          init[ex.id] = Array.from({ length: count }, (_, i) => {
            const d = draftBy.get(i + 1);
            if (d) {
              // a saved draft wins over suggestions
              return {
                weight: d.weight_kg === null ? '' : String(d.weight_kg),
                reps: d.reps === null || d.reps === 0 ? '' : String(d.reps),
              };
            }
            const prev = ex.last[i];
            const weight = ex.recommended ? String(ex.recommended.weight_kg) : prev ? String(prev.weight_kg) : '';
            return { weight, reps: prev ? String(prev.reps) : '' };
          });
          if (draft.length) restored[ex.id] = { type: 'ok', text: 'Saved sets restored' };
        });
        setSets(init);
        setNotes(restored);
        setQuest(q);
      })
      .catch((e) => setErr(e.message));
  }, []);

  // warn before leaving the page with unsaved edits
  useEffect(() => {
    if (!Object.values(dirty).some(Boolean)) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const toggleVideo = (id) => setVideos((v) => ({ ...v, [id]: !v[id] }));
  const toggleCameraCoach = (id) => setCameraCoaches((current) => ({ ...current, [id]: !current[id] }));

  const markDirty = (id) => {
    setDirty((d) => ({ ...d, [id]: true }));
    setNotes((n) => ({ ...n, [id]: null }));
  };

  const update = (id, i, field, value) => {
    setSets({ ...sets, [id]: sets[id].map((s, idx) => (idx === i ? { ...s, [field]: value } : s)) });
    markDirty(id);
  };

  const addSet = (id) => {
    setSets({ ...sets, [id]: [...sets[id], { weight: sets[id].at(-1)?.weight ?? '', reps: '' }] });
    markDirty(id);
  };

  const removeSet = (id) => {
    if (sets[id].length > 1) {
      setSets({ ...sets, [id]: sets[id].slice(0, -1) });
      markDirty(id);
    }
  };

  const saveExercise = async (ex) => {
    setSaving(ex.id);
    setNotes((n) => ({ ...n, [ex.id]: null }));
    try {
      const payload = sets[ex.id].map((s, i) => ({ set_number: i + 1, reps: s.reps, weight_kg: s.weight }));
      const r = await api('/quest/draft', 'POST', { quest_id: ex.id, sets: payload });
      setDirty((d) => ({ ...d, [ex.id]: false }));
      setNotes((n) => ({
        ...n,
        [ex.id]: { type: 'ok', text: r.saved ? `Saved ${r.saved} set${r.saved === 1 ? '' : 's'} at ${timeNow()}` : 'Nothing to save yet. Enter a weight or reps first.' },
      }));
    } catch (e) {
      setNotes((n) => ({ ...n, [ex.id]: { type: 'err', text: e.message } }));
    }
    setSaving(null);
  };

  const complete = async () => {
    setErr('');
    const payload = [];
    for (const ex of quest.exercises) {
      for (let i = 0; i < sets[ex.id].length; i++) {
        const s = sets[ex.id][i];
        if (Number(s.reps) > 0) {
          if (s.weight === '') return setErr(`Enter the weight for ${ex.name}, set ${i + 1}`);
          payload.push({ quest_id: ex.id, set_number: i + 1, reps: Number(s.reps), weight_kg: Number(s.weight) });
        }
      }
    }
    if (!payload.length) return setErr('Log at least one set (weight and reps) before completing the quest.');

    setBusy(true);
    try {
      setReward(await api('/quest/complete', 'POST', { sets: payload }));
      setDirty({}); // the quest is finished, nothing is left to save
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  if (!quest) return <div className="page">{err ? <p className="error">{err}</p> : <p className="glow">Entering the Dungeon...</p>}</div>;

  return (
    <div className="page">
      <h2 className="glow">The Dungeon</h2>
      <p>Today's quest: <b className="glow upper">{quest.day_type.replace('_', ' ')}</b></p>
      {quest.locked && <p className="error">You already completed today's quest. Come back tomorrow.</p>}
      <p className="hint">Tap Save on each exercise to keep your progress. Leave a set's reps empty to skip it. Weight is in kg.</p>

      {quest.exercises.map((ex, n) => (
        <div className="card ex-card" key={ex.id}>
          <div className="ex-head">
            <h3>{n + 1}. {ex.name}</h3>
            <div className="ex-head-actions">
              {dirty[ex.id] && <span className="unsaved">Unsaved changes</span>}
              <button type="button" className="mini" onClick={() => toggleVideo(ex.id)}>
                {videos[ex.id] ? 'Hide tutorial' : 'Watch tutorial'}
              </button>
              <button type="button" className="mini" onClick={() => toggleCameraCoach(ex.id)}>
                {cameraCoaches[ex.id] ? 'Close camera coach' : 'Start Camera Coach'}
              </button>
            </div>
          </div>
          <p className="hint">Target: {ex.target_sets} sets x {ex.target_reps} reps</p>

          {videos[ex.id] && <VideoPanel ex={ex} onClose={() => toggleVideo(ex.id)} />}
          {cameraCoaches[ex.id] && <CameraWorkoutTracker exerciseName={ex.name} onClose={() => toggleCameraCoach(ex.id)} />}

          {ex.recommended && (
            <p className={'rec status-' + ex.recommended.status}>
              System recommends: <b>{ex.recommended.weight_kg}kg</b>
              {ex.recommended.status === 'increase' && ' (increase)'}
              {ex.recommended.status === 'hold' && ' (hold)'}
              {ex.recommended.status === 'deload' && ' (deload)'}
            </p>
          )}
          {ex.last.length > 0 && (
            <p className="hint last">Last time: {ex.last.map((s) => `${s.weight_kg}kg x ${s.reps}`).join('  |  ')}</p>
          )}
          <div className="set-head"><span>Set</span><span>Weight (kg)</span><span>Reps</span></div>
          {sets[ex.id].map((s, i) => (
            <div className="set-row" key={i}>
              <span className="set-no">{i + 1}</span>
              <input type="number" min="0" step="0.5" placeholder="kg" value={s.weight}
                onChange={(e) => update(ex.id, i, 'weight', e.target.value)} />
              <input type="number" min="0" placeholder={String(ex.target_reps)} value={s.reps}
                onChange={(e) => update(ex.id, i, 'reps', e.target.value)} />
            </div>
          ))}
          <div className="set-actions">
            <button type="button" className="mini" onClick={() => addSet(ex.id)}>+ Add set</button>
            <button type="button" className="mini red" onClick={() => removeSet(ex.id)}>- Remove set</button>
            <button type="button" className="mini save-btn" onClick={() => saveExercise(ex)}
              disabled={saving === ex.id || quest.locked}>
              {saving === ex.id ? 'Saving...' : 'Save'}
            </button>
          </div>
          {notes[ex.id] && <p className={'note ' + notes[ex.id].type}>{notes[ex.id].text}</p>}
        </div>
      ))}

      {err && <p className="error">{err}</p>}
      <button className="btn" onClick={complete} disabled={busy || quest.locked}>
        {busy ? 'The System is analyzing your performance...' : 'Complete Quest'}
      </button>

      {reward && (
        <div className="overlay quest-done">
          <div className="quest-done-box">
            <div className="quest-done-title">QUEST COMPLETED</div>
            <p className="quest-done-sub">Rewards Granted</p>
            <p className="glow big">+{reward.gained} XP</p>
            <p>{reward.setsLogged} sets logged | Streak: {reward.streak} day{reward.streak === 1 ? '' : 's'}</p>
            {reward.leveledUp && <p className="levelup">LEVEL UP! You are now Level {reward.level}</p>}
            {reward.feedback && (
              <div className="fb-box">
                <div className="fb-title">SYSTEM FEEDBACK <span className="pill">{reward.feedback.source === 'ai' ? 'AI' : 'RULES'}</span></div>
                <p className="fb-text">{reward.feedback.message}</p>
              </div>
            )}
            <button className="btn" onClick={() => nav.push('/feedback')}>View feedback history</button>
            <button className="btn ghost" onClick={() => nav.push('/')}>Return to Status Window</button>
          </div>
        </div>
      )}
    </div>
  );
}