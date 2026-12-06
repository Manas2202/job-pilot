import { createHmac, timingSafeEqual } from 'crypto';

/** Stateless session: base64url(JSON payload) + "." + HMAC-SHA256. Stored in an httpOnly cookie. */
export interface Session {
  u: string; // username
  exp: number; // unix seconds
}

export const COOKIE = 'jp_session';
export const SESSION_DAYS = 30;

function sign(secret: string, body: string): string {
  return createHmac('sha256', secret).update(`session:${body}`).digest('base64url');
}

export function createSession(secret: string, username: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: username, exp: Math.floor(now / 1000) + SESSION_DAYS * 86400 })).toString('base64url');
  return `${body}.${sign(secret, body)}`;
}

export function readSession(secret: string, token: string | undefined, now = Date.now()): Session | null {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const a = Buffer.from(sign(secret, body));
  const b = Buffer.from(sig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Session;
    return s.exp * 1000 > now ? s : null;
  } catch {
    return null;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
