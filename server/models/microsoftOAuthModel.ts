import crypto from 'crypto';
import type { Request } from 'express';
import { type DbState, sessionSecret } from './databaseModel.ts';
import { nowSec } from './domainModel.ts';

export interface MicrosoftOAuthStatePayload {
  nonce: string;
  mode: 'login' | 'register';
  expectedEmail?: string;
  redirectUri: string;
  openerOrigin: string;
  exp: number;
}

export interface MicrosoftHandoffPayload {
  jti: string;
  uid: number;
  pwv: string;
  t0: number;
  exp: number;
}

export interface MicrosoftVerifiedEmailPayload {
  email: string;
  name: string;
  exp: number;
}

export interface MicrosoftUserProfile {
  email: string;
  name: string;
}

const usedHandoffJtis = new Map<string, number>();

function getEnvTrimmed(name: string): string {
  return String(process.env[name] || '').trim();
}

export function isMicrosoftOAuthConfigured(): boolean {
  const cid = getEnvTrimmed('MICROSOFT_CLIENT_ID');
  const secret = getEnvTrimmed('MICROSOFT_CLIENT_SECRET');
  return Boolean(cid && secret && cid !== 'MY_MICROSOFT_CLIENT_ID' && secret !== 'MY_MICROSOFT_CLIENT_SECRET');
}

export function getMicrosoftTenant(): string {
  const tenant = getEnvTrimmed('MICROSOFT_TENANT_ID');
  if (!tenant || !/^[a-zA-Z0-9.-]+$/.test(tenant)) {
    return 'organizations';
  }
  return tenant;
}

function isValidHttpUrl(raw: string): boolean {
  if (!raw || raw === 'MY_APP_URL') return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolvePublicOrigin(req: Request): string {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (rawHost && /^[a-z0-9.-]+(:\d+)?$/i.test(rawHost)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost);
    const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = isLocal ? (protoHeader === 'https' ? 'https' : 'http') : 'https';
    return `${proto}://${rawHost}`;
  }
  const appUrl = getEnvTrimmed('APP_URL');
  if (isValidHttpUrl(appUrl)) {
    return appUrl.replace(/\/+$/, '');
  }
  const vercelProd = getEnvTrimmed('VERCEL_PROJECT_PRODUCTION_URL');
  if (vercelProd && /^[a-z0-9.-]+$/i.test(vercelProd)) {
    return `https://${vercelProd}`;
  }
  const vercelUrl = getEnvTrimmed('VERCEL_URL');
  if (vercelUrl && /^[a-z0-9.-]+$/i.test(vercelUrl)) {
    return `https://${vercelUrl}`;
  }
  return 'http://localhost:3000';
}

export function resolveMicrosoftRedirectUri(req: Request): string {
  return `${resolvePublicOrigin(req)}/api/auth/microsoft/callback`;
}

function signTokenPayload<T extends object>(secret: string, purpose: string, payload: T): string {
  const body = Buffer.from(JSON.stringify({ purpose, ...payload }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${purpose}.${body}`).digest('base64url');
  return `${body}.${sig}`;
}

function verifyTokenPayload<T extends { exp: number }>(
  secret: string,
  purpose: string,
  token: string
): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expected = crypto.createHmac('sha256', secret).update(`${purpose}.${body}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length === 0 || sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & { purpose?: string };
    if (parsed.purpose !== purpose) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < nowSec()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildMicrosoftAuthorizeUrl(
  db: DbState,
  req: Request,
  mode: 'login' | 'register',
  expectedEmail?: string
): string {
  const clientId = getEnvTrimmed('MICROSOFT_CLIENT_ID');
  const tenant = getMicrosoftTenant();
  const redirectUri = resolveMicrosoftRedirectUri(req);
  const openerOrigin = resolvePublicOrigin(req);
  const cleanExpectedEmail = expectedEmail ? expectedEmail.trim().toLowerCase().slice(0, 120) : undefined;

  const state = signTokenPayload<MicrosoftOAuthStatePayload>(sessionSecret(db), 'ms_state', {
    nonce: crypto.randomBytes(16).toString('hex'),
    mode,
    ...(cleanExpectedEmail ? { expectedEmail: cleanExpectedEmail } : {}),
    redirectUri,
    openerOrigin,
    exp: nowSec() + 600,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope: 'openid profile email',
    state,
    prompt: mode === 'register' ? 'login' : 'select_account',
  });
  if (cleanExpectedEmail) {
    params.set('login_hint', cleanExpectedEmail);
  }

  return `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize?${params.toString()}`;
}

export function verifyMicrosoftState(db: DbState, stateToken: string): MicrosoftOAuthStatePayload | null {
  return verifyTokenPayload<MicrosoftOAuthStatePayload>(sessionSecret(db), 'ms_state', stateToken);
}

export function createMicrosoftHandoffToken(
  db: DbState,
  uid: number,
  pwv: string,
  t0: number
): string {
  return signTokenPayload<MicrosoftHandoffPayload>(sessionSecret(db), 'ms_handoff', {
    jti: crypto.randomBytes(16).toString('hex'),
    uid,
    pwv,
    t0,
    exp: nowSec() + 120,
  });
}

export function consumeMicrosoftHandoffToken(
  db: DbState,
  token: string
): MicrosoftHandoffPayload | null {
  const payload = verifyTokenPayload<MicrosoftHandoffPayload>(sessionSecret(db), 'ms_handoff', token);
  if (!payload || !payload.jti) return null;

  const now = nowSec();
  for (const [k, exp] of usedHandoffJtis.entries()) {
    if (exp < now) usedHandoffJtis.delete(k);
  }
  if (usedHandoffJtis.has(payload.jti)) return null;
  usedHandoffJtis.set(payload.jti, payload.exp);
  return payload;
}

export function createMicrosoftVerifiedEmailToken(
  db: DbState,
  email: string,
  name: string
): string {
  return signTokenPayload<MicrosoftVerifiedEmailPayload>(sessionSecret(db), 'ms_reg_verified', {
    email: email.trim().toLowerCase(),
    name: name.trim().slice(0, 80),
    exp: nowSec() + 1800,
  });
}

export function verifyMicrosoftVerifiedEmailToken(
  db: DbState,
  token: string
): MicrosoftVerifiedEmailPayload | null {
  return verifyTokenPayload<MicrosoftVerifiedEmailPayload>(sessionSecret(db), 'ms_reg_verified', token);
}

function decodeJwtPayloadUnsafe(jwt: string): Record<string, unknown> | null {
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function exchangeMicrosoftCodeForProfile(
  code: string,
  redirectUri: string
): Promise<MicrosoftUserProfile> {
  const clientId = getEnvTrimmed('MICROSOFT_CLIENT_ID');
  const clientSecret = getEnvTrimmed('MICROSOFT_CLIENT_SECRET');
  const tenant = getMicrosoftTenant();

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
    scope: 'openid profile email',
  });

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }
  );

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    id_token?: string;
    error_description?: string;
    error?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || 'Échec de validation auprès de Microsoft.'
    );
  }

  let claims: Record<string, unknown> = {};
  if (tokenData.id_token) {
    const idClaims = decodeJwtPayloadUnsafe(tokenData.id_token);
    if (idClaims) {
      if (idClaims.aud && idClaims.aud !== clientId) {
        throw new Error('Jeton Microsoft invalide (audience incorrecte).');
      }
      if (typeof idClaims.exp === 'number' && idClaims.exp < nowSec() - 30) {
        throw new Error('Jeton Microsoft expiré.');
      }
      claims = idClaims;
    }
  }

  // Vérification directe de l'utilisateur auprès de Microsoft Graph OIDC UserInfo
  const userInfoRes = await fetch('https://graph.microsoft.com/oidc/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (userInfoRes.ok) {
    const ui = (await userInfoRes.json().catch(() => ({}))) as Record<string, unknown>;
    claims = { ...claims, ...ui };
  }

  const rawEmail = String(
    claims.email ||
      claims.preferred_username ||
      claims.upn ||
      claims.unique_name ||
      claims.mail ||
      claims.userPrincipalName ||
      ''
  )
    .trim()
    .toLowerCase()
    .slice(0, 120);

  const rawName = String(claims.name || '').trim().slice(0, 80);
  if (!rawEmail) {
    throw new Error("Microsoft n'a pas renvoyé d'adresse e-mail pour ce compte.");
  }

  return {
    email: rawEmail,
    name: rawName,
  };
}
