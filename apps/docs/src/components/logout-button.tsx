'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';

export function LogoutButton() {
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch('/docs/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.assign('/docs/login');
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-lg border border-fd-border bg-fd-background px-2.5 py-1.5 text-xs font-medium text-fd-muted-foreground transition hover:bg-fd-accent hover:text-fd-accent-foreground disabled:opacity-60"
      title="خروج از مستندات"
    >
      <LogOut className="size-3.5" />
      <span>خروج</span>
    </button>
  );
}
