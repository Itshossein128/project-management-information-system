'use client';

import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Loader2, ShieldAlert } from 'lucide-react';

interface LoginFormProps {
  redirectTo: string;
}

export function LoginForm({ redirectTo }: LoginFormProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password.trim()) {
      setError('لطفاً رمز عبور را وارد کنید.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch('/docs/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? 'ورود ناموفق بود. لطفاً دوباره تلاش کنید.');
        return;
      }

      window.location.assign(redirectTo);
    } catch {
      setError('ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div>
        <label
          htmlFor="docs-password"
          className="mb-2 block text-sm font-medium text-fd-foreground"
        >
          رمز عبور
        </label>
        <div className="relative">
          <input
            id="docs-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            dir="ltr"
            autoFocus
            autoComplete="current-password"
            inputMode="tel"
            placeholder="•••••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className="w-full rounded-xl border border-fd-border bg-fd-background px-4 py-3 pe-11 text-sm text-fd-foreground shadow-xs outline-none transition placeholder:text-fd-muted-foreground/70 focus:border-fd-primary focus:ring-2 focus:ring-fd-primary/20 disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
            className="absolute inset-y-0 end-0 flex items-center px-3 text-fd-muted-foreground transition hover:text-fd-foreground"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <p className="mt-2 text-xs text-fd-muted-foreground">
          ورود با ارقام فارسی یا انگلیسی پشتیبانی می‌شود.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
        >
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-fd-primary px-5 py-3 text-sm font-semibold text-fd-primary-foreground shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            در حال بررسی...
          </>
        ) : (
          <>
            <Lock className="size-4" />
            ورود به مستندات
          </>
        )}
      </button>
    </form>
  );
}
