import express from 'express';
import cookieParser from 'cookie-parser';
import { HttpError } from './http.js';
import { authRoutes, loadUser } from './routes/auth.js';
import { catalogRoutes } from './routes/catalog.js';
import { resourceRoutes } from './routes/resources.js';

export function createApp({ db, config, mailer, storage, serveStatic = true }) {
  const app = express();
  const ctx = { db, config, mailer, storage };
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  // CSRF protection: state-changing API calls must carry a custom header, which a
  // cross-site form or a no-CORS fetch cannot send.
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Requested-With') !== 'iota') {
      throw new HttpError(403, 'Missing request header.');
    }
    next();
  });

  app.use('/api', loadUser(db));
  app.use('/api/auth', authRoutes(ctx));
  app.use('/api', catalogRoutes(ctx));
  app.use('/api', resourceRoutes(ctx));
  app.get('/api/config', (_req, res) =>
    res.json({ appName: config.appName, emailDomain: config.allowedDomains[0], maxUploadMb: config.maxUploadMb }));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.')));

  if (serveStatic) {
    app.use(express.static(config.publicDir, { index: 'index.html', maxAge: config.production ? '1h' : 0 }));
    app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: config.publicDir }));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const status = err instanceof HttpError ? err.status : err.status === 400 || err.type === 'entity.parse.failed' ? 400 : 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side.' : err.message, ...(err.extra || {}) });
  });

  return app;
}
