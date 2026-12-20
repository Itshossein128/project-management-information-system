import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Lock } from 'lucide-react';
import type { Metadata } from 'next';
import { LoginForm } from '@/components/login-form';
import {
  DOCS_SESSION_COOKIE,
  buildPublicPath,
  sanitizeNextPath,
  verifySessionToken,
} from '@/lib/auth';
import { appName } from '@/lib/shared';

export const metadata: Metadata = {
  title: 'ورود',
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = 'force-dynamic';

type LoginPageProps = {
  searchParams: Promise<{ next?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next } = await searchParams;
  const safeInternalNext = sanitizeNextPath(next);
  const publicRedirectTarget = buildPublicPath(safeInternalNext);

  const cookieStore = await cookies();
  const token = cookieStore.get(DOCS_SESSION_COOKIE)?.value;
  if (verifySessionToken(token)) {
    redirect(safeInternalNext);
  }

  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-fd-background px-6 py-16">
      <div className="w-full max-w-md rounded-2xl border border-fd-border bg-fd-card p-8 shadow-sm">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-fd-primary/10 text-fd-primary ring-1 ring-fd-primary/20">
            <Lock className="size-6" />
          </div>
          <h1 className="text-xl font-bold text-fd-foreground">{appName}</h1>
          <p className="mt-2 text-sm leading-6 text-fd-muted-foreground">
            این مستندات محافظت‌شده است. برای دسترسی، رمز عبور را وارد کنید.
          </p>
        </div>

        <LoginForm redirectTo={publicRedirectTarget} />
      </div>
    </main>
  );
}
