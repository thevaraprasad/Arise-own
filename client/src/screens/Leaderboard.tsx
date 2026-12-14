'use client';

import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Leaderboard() {
  const [scope, setScope] = useState('global');
  const [data, setData] = useState({ me: null, rows: [] });

  useEffect(() => { api('/leaderboard?scope=' + scope).then(setData); }, [scope]);

  return (
    <div className="page">
      <h2 className="glow">Hunter Rankings</h2>
      <div className="tabs">
        <button className={scope === 'global' ? 'active' : ''} onClick={() => setScope('global')}>Global</button>
        <button className={scope === 'region' ? 'active' : ''} onClick={() => setScope('region')}>My Region</button>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>#</th><th>Player</th><th>Region</th><th>LV</th><th>HP</th><th>Streak</th><th>Score</th></tr></thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={r.id} className={(r.id === data.me ? 'me ' : '') + (i < 3 ? 'top' + (i + 1) : '')}>
                <td>{i + 1}</td><td>{r.username}</td><td>{r.region}</td><td>{r.level}</td><td>{r.hp}</td><td>{r.streak}</td><td>{r.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.rows.length && <p>No players ranked yet.</p>}
      </div>
      <p className="hint">Score = Level × 50 + HP × 2 + Streak × 10</p>
    </div>
  );
}