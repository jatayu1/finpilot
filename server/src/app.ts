import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import apiRoutes from './routes';
import { localStorageService } from './services/localStorage.service';

const app = express();

// Log every incoming request (method + path). App-level and placed first, so it covers
// ALL routes. Handy while developing; swap for morgan/pino in production later.
app.use((req, _res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Let the React app (:5176) call this API (:4000). Without this, the browser blocks it (CORS).
app.use(cors({ origin: env.corsOrigin, credentials: true }));

// Avatars and advisor covers are public profile media with random immutable filenames. Mount only
// these namespaces: receipts live under the same storage root but must remain authorization-gated.
for (const namespace of ['avatars', 'advisor-covers']) {
  app.use(
    `${localStorageService.publicPrefix}/${namespace}`,
    express.static(localStorageService.ensureNamespace(namespace), {
      dotfiles: 'deny',
      index: false,
      redirect: false,
      immutable: true,
      maxAge: '1y',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );
}

// Parse incoming JSON request bodies so I can read them as req.body.
app.use(express.json());

// All API routes, mounted once at /api. To add a new API, edit routes/index.ts — not this file.
app.use('/api', apiRoutes);

app.use(notFoundHandler); // no route matched → 404
app.use(errorHandler); // any error thrown above → standard error envelope (must be last)

export default app;
