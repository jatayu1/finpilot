import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import apiRoutes from './routes';

const app = express();

// Log every incoming request (method + path). App-level and placed first, so it covers
// ALL routes. Handy while developing; swap for morgan/pino in production later.
app.use((req, _res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Let the React app (:5176) call this API (:4000). Without this, the browser blocks it (CORS).
app.use(cors({ origin: env.corsOrigin, credentials: true }));

// Parse incoming JSON request bodies so I can read them as req.body.
app.use(express.json());

// All API routes, mounted once at /api. To add a new API, edit routes/index.ts — not this file.
app.use('/api', apiRoutes);

app.use(notFoundHandler); // no route matched → 404
app.use(errorHandler);    // any error thrown above → standard error envelope (must be last)

export default app;