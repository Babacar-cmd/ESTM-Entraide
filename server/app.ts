import express from 'express';
import path from 'path';
import { apiRouter } from './routes/apiRoutes.ts';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  let normalizedPath = req.path;
  try {
    normalizedPath = decodeURIComponent(req.path);
  } catch {
    res.status(400).end();
    return;
  }
  normalizedPath = path.posix.normalize(normalizedPath);
  if (/^\/assets\/aistudio\/(?:fichier_|mail_lib|\.user_|image_)/i.test(normalizedPath)) {
    res.status(404).end();
    return;
  }
  next();
});

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const host = rawHost.split(',')[0].trim();

    if (origin && host) {
      try {
        if (new URL(origin).host !== host) {
          res.status(403).json({ error: 'Requête refusée.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Requête refusée.' });
        return;
      }
    } else if (!origin && req.headers['x-requested-with'] !== 'XMLHttpRequest') {
      const ref = req.headers.referer;
      let refOk = false;
      if (typeof ref === 'string' && host) {
        try {
          refOk = new URL(ref).host === host;
        } catch {
          refOk = false;
        }
      }
      if (!refOk) {
        res.status(403).json({ error: 'Requête refusée.' });
        return;
      }
    }
  }
  next();
});

app.use('/api', apiRouter);

app.use(
  (
    err: { status?: number; statusCode?: number; type?: string; message?: string },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (res.headersSent) return;
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Requête ou fichier trop volumineux.' });
      return;
    }
    if (err instanceof SyntaxError || err?.status === 400) {
      res.status(400).json({ error: 'Requête invalide.' });
      return;
    }
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
    const msg =
      typeof err?.message === 'string' && err.message.trim()
        ? err.message.trim()
        : 'Erreur interne du serveur.';
    console.error('[API error]', status, msg);
    res.status(status).json({ error: msg });
  }
);

