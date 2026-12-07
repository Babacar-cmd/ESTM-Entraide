import type { Request, Response } from 'express';
import {
  ADM,
  type DbState,
  type DbUser,
  getDb,
  passwordVersion,
  sessionSecret,
  verifySessionToken,
} from '../models/databaseModel.ts';
import { liftExpiredSuspensions } from '../models/domainModel.ts';

export interface AuthContext {
  db: DbState;
  user: DbUser;
  space: string;
}

export function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return req.ip || '0.0.0.0';
}

export function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function isHttpsReq(req: Request): boolean {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => ts <= cutoff)) rateBuckets.delete(k);
    }
  }
  return true;
}

export function setAppCookie(req: Request, res: Response, name: string, value: string, maxAgeSec: number): void {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly'];
  if (isHttpsReq(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  if (maxAgeSec <= 0) {
    parts.push('Max-Age=0', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  } else {
    parts.push(`Max-Age=${maxAgeSec}`);
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function resolveSpace(db: DbState, user: DbUser, cookies: Record<string, string>): string {
  if (user.role === 'staff') return ADM;
  if (user.role === 'admin') {
    const reqSpace = cookies.estm_space || ADM;
    if (reqSpace === ADM || db.promotions.some((p) => p.code === reqSpace)) {
      return reqSpace;
    }
    return ADM;
  }
  return user.level || db.promotions[0]?.code || 'L3';
}

export async function resolveSessionUser(req: Request, db: DbState): Promise<DbUser | null> {
  const cookies = parseCookies(req);
  const tokenStr = cookies.estm_sid;
  if (!tokenStr) return null;
  const tok = verifySessionToken(tokenStr, sessionSecret(db));
  if (!tok) return null;
  const epoch = Number(db.settings.session_epoch || 0);
  if (tok.t0 < epoch) return null;
  const user = db.users.find((u) => u.id === tok.uid);
  if (!user) return null;
  if (user.min_session_ts && tok.t0 < user.min_session_ts) return null;
  if (passwordVersion(user.password_hash) !== tok.pwv) return null;
  if (user.status !== 'active') return null;
  return user;
}

export async function requireAuth(req: Request, res: Response): Promise<AuthContext | null> {
  const db = await getDb();
  liftExpiredSuspensions(db);
  const user = await resolveSessionUser(req, db);
  if (!user) {
    res.status(401).json({ error: 'Connexion requise.' });
    return null;
  }
  if (user.role === 'staff' && user.staff_ok !== 1) {
    res.status(403).json({ error: 'Compte en attente de validation par l’administrateur.' });
    return null;
  }
  if (user.pending_approval === 1) {
    res.status(403).json({ error: 'Compte en attente de validation par l’administration.' });
    return null;
  }
  const space = resolveSpace(db, user, parseCookies(req));
  return { db, user, space };
}

export function formatClassesForPromo(db: DbState, code: string): string[] {
  return db.classes
    .filter((c) => c.promo === code)
    .sort((a, b) => a.sort - b.sort)
    .map((c) => c.name);
}
