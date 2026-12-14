'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../api';

const REGIONS = ['India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'France',
  'Japan', 'South Korea', 'Brazil', 'UAE', 'Singapore', 'South Africa', 'Other'];

const BY_COUNTRY = { IN: 'India', US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia',
  DE: 'Germany', FR: 'France', JP: 'Japan', KR: 'South Korea', BR: 'Brazil', AE: 'UAE', SG: 'Singapore', ZA: 'South Africa' };

// guess the region from the browser language, for example en-IN gives India
function guessRegion() {
  try {
    const cc = (navigator.language || '').split('-')[1] || '';
    return BY_COUNTRY[cc.toUpperCase()] || 'Other';
  } catch { return 'Other'; }
}

export default function Onboarding({ startAt = 'basic' }) {
  const nav = useRouter();
  const [step, setStep] = useState(startAt);
  const [f, setF] = useState({ goal: 'recomp', days_per_week: 3, age: '', sex: 'male',
    training_history: 0, recent_sessions: 2, region: 'Other' });
  const [b, setB] = useState({ height_cm: '', weight_kg: '', routine: 'sitting' });
  const [err, setErr] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setBody = (k) => (e) => setB({ ...b, [k]: e.target.value });

  useEffect(() => {
    setF((current) => ({ ...current, region: guessRegion() }));
  }, []);

  const submitBasic = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      setResult(await api('/player/onboard', 'POST', {
        ...f, age: Number(f.age), days_per_week: Number(f.days_per_week),
        training_history: Number(f.training_history), recent_sessions: Number(f.recent_sessions),
      }));
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const submitBody = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('/player/body', 'POST', { ...b, height_cm: Number(b.height_cm), weight_kg: Number(b.weight_kg) });
      nav.push('/');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  if (step === 'body')
    return (
      <div className="page">
        <form className="card form" onSubmit={submitBody}>
          <p className="hint">Step 2 of 2 (optional)</p>
          <h2 className="glow">Unlock Nutrition Targets</h2>
          <p className="hint">Add your body stats and the System will calculate your daily calories and macros.</p>
          <div className="grid">
            <label>Height (cm)<input type="number" value={b.height_cm} onChange={setBody('height_cm')} required /></label>
            <label>Weight (kg)<input type="number" step="0.1" value={b.weight_kg} onChange={setBody('weight_kg')} required /></label>
            <label>Your normal day
              <select value={b.routine} onChange={setBody('routine')}>
                <option value="sitting">Mostly sitting (desk or study)</option>
                <option value="standing">On my feet (light movement)</option>
                <option value="physical">Physical work</option>
              </select></label>
          </div>
          {err && <p className="error">{err}</p>}
          <button className="btn" disabled={busy}>{busy ? 'Calculating...' : 'Unlock nutrition targets'}</button>
          <button type="button" className="btn ghost" onClick={() => nav.push('/')}>Skip for now</button>
        </form>
      </div>
    );

  return (
    <div className="page">
      <form className="card form" onSubmit={submitBasic}>
        <p className="hint">Step 1 of 2</p>
        <h2 className="glow">Awakening: About You</h2>
        <div className="grid">
          <label>Goal
            <select value={f.goal} onChange={set('goal')}>
              <option value="bulk">Bulk (build size)</option>
              <option value="cut">Cut (lose fat)</option>
              <option value="recomp">Recomp (both)</option>
            </select></label>
          <label>Gym days per week
            <select value={f.days_per_week} onChange={set('days_per_week')}>{[2, 3, 4, 5, 6].map((d) => <option key={d}>{d}</option>)}</select></label>
          <label>Age<input type="number" value={f.age} onChange={set('age')} required /></label>
          <label>Sex
            <select value={f.sex} onChange={set('sex')}><option value="male">Male</option><option value="female">Female</option></select></label>
          <label>How long have you trained with weights?
            <select value={f.training_history} onChange={set('training_history')}>
              <option value={0}>Never</option>
              <option value={1}>Less than 6 months</option>
              <option value={2}>6 months to 3 years</option>
              <option value={3}>More than 3 years</option>
            </select></label>
          <label>Region
            <select value={f.region} onChange={set('region')}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></label>
          {Number(f.training_history) >= 2 && (
            <label>Sessions per week over the last 3 months
              <select value={f.recent_sessions} onChange={set('recent_sessions')}>
                <option value={0}>Not training</option>
                <option value={1}>1 to 2</option>
                <option value={2}>3 to 4</option>
                <option value={3}>5 or more</option>
              </select></label>
          )}
        </div>
        {err && <p className="error">{err}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Evaluating...' : 'Continue'}</button>
      </form>

      {result && (
        <div className="overlay">
          <div className="notice">
            <div className="notice-title">SYSTEM NOTICE</div>
            <p>Evaluation complete. Starting rank: <b>{result.experience.toUpperCase()}</b></p>
            <p>The System will adjust your rank during your first sessions, based on how you perform.</p>
            <p>Recommended split: <b>{result.split.map((d) => d.replace('_', ' ')).join(' / ')}</b></p>
            {result.warning && <p className="error">{result.warning}</p>}
            <button className="btn" onClick={() => { setResult(null); setStep('body'); }}>Continue</button>
          </div>
        </div>
      )}
    </div>
  );
}