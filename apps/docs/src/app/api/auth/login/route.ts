import { NextResponse } from 'next/server';
import {
  DOCS_BASE_PATH,
  DOCS_SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  getClientIp,
  isLoginRateLimited,
  isSecureRequest,
  recordFailedLogin,
  resetLoginRateLimit,
  verifyDocsPassword,
} from '@/lib/auth';

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  if (isLoginRateLimited(clientIp)) {
    return NextResponse.json(
      { error: 'تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً چند دقیقه دیگر دوباره تلاش کنید.' },
      { status: 429 },
    );
  }

  let password = '';
  try {
    const body = (await request.json()) as { password?: unknown };
    if (typeof body?.password === 'string') {
      password = body.password;
    }
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  if (!verifyDocsPassword(password)) {
    recordFailedLogin(clientIp);
    return NextResponse.json({ error: 'رمز عبور نادرست است.' }, { status: 401 });
  }

  resetLoginRateLimit(clientIp);
  const token = createSessionToken();
  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: DOCS_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: DOCS_BASE_PATH,
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}
