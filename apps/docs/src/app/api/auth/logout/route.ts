import { NextResponse } from 'next/server';
import { DOCS_BASE_PATH, DOCS_SESSION_COOKIE, isSecureRequest } from '@/lib/auth';

export async function POST(request: Request) {
  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: DOCS_SESSION_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: DOCS_BASE_PATH,
    maxAge: 0,
  });
  return response;
}
