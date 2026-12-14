'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function Navbar() {
  const nav = useRouter();
  const logout = () => {
    localStorage.removeItem('token');
    sessionStorage.removeItem('noticeShown');
    nav.push('/login');
  };
  return (
    <header className="nav">
      <Link href="/" className="brand"><img src="/logo.png" alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> ARISE</Link>
      <nav>
        <Link href="/">Status</Link>
        <Link href="/dungeon">Dungeon</Link>
        <Link href="/history">History</Link>
        <Link href="/feedback">Feedback</Link>
        <Link href="/leaderboard">Rankings</Link>
        <button onClick={logout}>Logout</button>
      </nav>
    </header>
  );
}