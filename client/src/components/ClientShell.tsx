'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Navbar from './Navbar';

const publicPaths = new Set(['/login']);

export default function ClientShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    if (publicPaths.has(pathname)) {
      setAuthorized(true);
      return;
    }

    if (!localStorage.getItem('token')) {
      setAuthorized(false);
      router.replace('/login');
      return;
    }

    setAuthorized(true);
  }, [pathname, router]);

  if (!authorized) return <div className="page"><p className="glow">Loading...</p></div>;
  if (publicPaths.has(pathname)) return children;

  return <><Navbar />{children}</>;
}
