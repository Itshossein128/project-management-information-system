import { NextRequest, NextResponse } from 'next/server';
import { isMarkdownPreferred } from 'fumadocs-core/negotiation';
import { DOCS_SESSION_COOKIE, verifySessionToken } from '@/lib/auth';

function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/api/auth/login' ||
    pathname === '/api/auth/logout' ||
    pathname === '/api/health' ||
    pathname === '/icon.svg' ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/_next/')
  );
}

function isApiOrAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/llms') ||
    pathname.startsWith('/og/') ||
    /\.(md|txt)$/.test(pathname)
  );
}

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const sessionToken = request.cookies.get(DOCS_SESSION_COOKIE)?.value;
  if (!verifySessionToken(sessionToken)) {
    if (isApiOrAssetPath(pathname)) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    const nextPath = `${pathname}${search}`;
    if (nextPath && nextPath !== '/') {
      loginUrl.searchParams.set('next', nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (isMarkdownPreferred(request) && !isApiOrAssetPath(pathname)) {
    const rewriteUrl = request.nextUrl.clone();
    const normalized = pathname.replace(/\/+$/, '');
    rewriteUrl.pathname = normalized ? `/llms.mdx${normalized}.md` : '/llms.mdx/index.md';
    return NextResponse.rewrite(rewriteUrl, {
      headers: { Vary: 'Accept' },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg).*)'],
};
