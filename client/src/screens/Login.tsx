'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../api';

export default function Login() {
  const nav = useRouter();
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ username: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const d = await api(mode === 'login' ? '/auth/login' : '/auth/signup', 'POST', f);
      localStorage.setItem('token', d.token);
      if (mode === 'signup') setNotice(true);
      else nav.push(d.onboarded ? '/' : '/onboarding');
    } catch (e) { setErr(e.message); }
  };

  return (
    <div className="center">
      <div className="card auth">
        <img src="/logo.png" alt="ARISE" className="logo" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
        <h1 className="glow">ARISE</h1>
        <form onSubmit={submit}>
          {mode === 'signup' && <input placeholder="Username" value={f.username} onChange={set('username')} required />}
          <input type="email" placeholder="Email" value={f.email} onChange={set('email')} required />
          <input type="password" placeholder="Password" value={f.password} onChange={set('password')} required />
          {err && <p className="error">{err}</p>}
          <button className="btn">{mode === 'login' ? 'Enter' : 'Become a Player'}</button>
        </form>
        <p className="link" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? 'New here? Sign up' : 'Already a Player? Log in'}
        </p>
      </div>

      {notice && (
        <div className="overlay">
          <div className="notice">
            <div className="notice-title">SYSTEM NOTICE</div>
            <p>Notice: You have met the requirements to become a Player.</p>
            <button className="btn" onClick={() => nav.push('/onboarding')}>OK</button>
          </div>
        </div>
      )}
    </div>
  );
}