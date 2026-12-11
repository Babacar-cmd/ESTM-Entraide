import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { app } from './server/app.ts';
import { getDb, saveDb } from './server/models/databaseModel.ts';
import { runNotificationSweeps } from './server/models/domainModel.ts';

const rawPort = process.env.PORT && process.env.PORT !== process.env.NGINX_PORT ? process.env.PORT : '';
const PORT = Number(rawPort || process.env.DEFAULT_APP_PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;
    let viteInitError: unknown = null;
    const hmrDisabled = process.env.DISABLE_HMR === 'true';

    const viteReady = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          ...(hmrDisabled ? { hmr: false, ws: false } : {}),
        },
        appType: 'spa',
      });
      viteMiddleware = vite.middlewares;
    })().catch((err) => {
      viteInitError = err;
      console.error('Failed to initialize Vite middleware:', err);
    });

    app.use(async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (!viteMiddleware && !viteInitError) {
        await viteReady;
      }
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
        return;
      }
      res.status(500).send('Erreur de démarrage du serveur frontend.');
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ESTM Entraide PWA listening on http://localhost:${PORT}`);
  });

  // Periodic background sweep so agenda & deadline reminders fire push notifications even when no app window is open
  setInterval(() => {
    void (async () => {
      try {
        const db = await getDb();
        if (db.users.length > 0 && runNotificationSweeps(db)) {
          await saveDb(db);
        }
      } catch {
        // Ignore transient sweep errors
      }
    })();
  }, 60_000).unref();
}

startServer();
