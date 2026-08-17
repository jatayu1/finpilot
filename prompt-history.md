# AI Prompt History

> The App Dev Lab guidelines (**Section 2 · Prompt History Submission**) require this file. It is a **living document**: add one entry each time you use an AI tool while building, in date order.

**Log each real AI interaction as it happens.** Keep it short and honest:

- Log what actually happened. Do not make up or polish prompts to look better.
- Keep excerpts short. Do not paste whole chats — just the part that matters.
- Show real work, including times you fixed a prompt, debugged an error, or rewrote AI code.
- A missing history can lower your score, add viva questions, or (in bad cases) get the work rejected.

**Entry format** (copy this for each new entry):

```
### [YYYY-MM-DD] Module/Feature — short title
- **Prompt used:** the actual prompt you gave the AI
- **AI response summary:** the useful part of what it produced (not the full output)
- **Your understanding / modification:** what you understood, changed, or improved after
```

---

## Entries

### [2026-07-23] Database Config (`data-source.ts`) — TypeORM ↔ Postgres connection
- **Prompt used:** *(roughly)* "Give me the code for `config/data-source.ts` — the TypeORM connection to my `finpilot` Postgres database, with `synchronize` on in dev so it builds the tables from my entities."
- **AI response summary:** Provided `export const AppDataSource = new DataSource({...})` — `type: 'postgres'`, `url` from the env config, `synchronize: env.nodeEnv !== 'production'` (auto-builds tables from entities in dev, off in production), `logging` in dev, and an empty `entities: []` to fill as entities are added. Imports `reflect-metadata` first.
- **Your understanding / modification:** AppDataSource is my single DB connection; services get their repositories from it. `synchronize` builds tables from my entity classes (the no-manual-tables rule) and is off in production for safety. `reflect-metadata` must load before the decorators work.

---

### [2026-07-24] App & Server Setup (`app.ts` + `server.ts`) — Express app + boot
- **Prompt used:** *(roughly)* "Give me `app.ts` (Express app with cors, express.json, and an inline `/api/health` route, exported) and `server.ts` (the entry point that connects to Postgres via `AppDataSource.initialize()` then `app.listen(4000)`)."
- **AI response summary:** `app.ts` — creates the Express app, adds `cors({ origin: env.corsOrigin })` and `express.json()`, defines an inline `/api/health` route, and `export default app`. `server.ts` — imports `reflect-metadata`, `app`, `AppDataSource`, `env`; an async `start()` that `await`s `AppDataSource.initialize()` then `app.listen(env.port)`, wrapped in try/catch with `process.exit(1)` on failure.
- **Your understanding / modification:** app.ts just configures and exports the app; server.ts is the entry point that starts it. I connect the DB first, then listen, so the server only accepts requests once Postgres is ready. `app.listen` keeps the process alive.

---

### [2026-07-24] Routes — health.routes.ts
- **Prompt used:** *(roughly)* "implement `server/src/routes/health.routes.ts`"
- **AI response summary:** A small Express `Router` with `GET /health` that returns `ok(res, { status: 'up', time })` using the standard response envelope; exported default, to be mounted under `/api` in `app.ts`. Moves the health check out of `app.ts` into its own routes file (the routes → controller → service pattern).
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "My first routes file. A `Router` groups routes; `app.ts` mounts it at `/api` so `/health` becomes `/api/health`. It uses the `ok()` helper so the health check returns the same envelope as every other endpoint."

---

### [2026-08-17] Frontend Services — client/src/services/api.ts
- **Prompt used:** *(roughly)* "implement `client/src/services/api.ts` — axios instance with `baseURL` from `VITE_API_BASE_URL` + an auth-interceptor placeholder for M1"
- **AI response summary:** A single axios instance (`api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL })`) exported for the whole frontend, plus a request interceptor placeholder that currently passes requests through and has a `TODO` to attach `Authorization: Bearer <token>` in M1.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "One shared axios instance sets the base URL (and later the auth token) in one place. `import.meta.env.VITE_API_BASE_URL` reads my `client/.env`. The request interceptor runs before every request; in M1 I fill it in to add the JWT header."

---

### [2026-08-17] Routes — aggregator (routes/index.ts) + relative paths
- **Prompt used:** *(roughly)* "implement Way 3 — the routes aggregator with relative paths, so adding new APIs doesn't touch app.ts"
- **AI response summary:** Changed `health.routes.ts` to a relative path (`router.get('/')`); created `routes/index.ts` that mounts each feature router under its prefix (`router.use('/health', healthRoutes)`); simplified `app.ts` to mount the aggregator once (`app.use('/api', apiRoutes)`). Adding a new API is now one line in `routes/index.ts` — `app.ts` stays untouched.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "The aggregator is the one place that lists all API routers. Relative paths keep the feature name and `/api` each in one spot (DRY), and I add new features without editing app.ts."

---

### [2026-08-17] Frontend — App shell, theme (design system), Card, health panel
- **Prompt used:** *(roughly)* "implement `client/src/App.tsx` — a minimal layout shell with a health-check panel, but make it real/reusable with the same theme as the eventual UI"
- **AI response summary:** Set up a reusable design system in `index.css` (CSS-variable tokens for colors/spacing/radius/shadow, light + dark, plus `.card`/`.badge` primitives and the `.app` layout); a reusable `components/Card.tsx`; and `App.tsx` — a header + main layout rendering a `HealthPanel` that calls `GET /api/health` via the axios instance and shows loading / up / unreachable states (reading `res.data.data` from the standard envelope).
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "The theme lives in `index.css` as CSS variables, so every screen reuses the same colors/spacing. `Card` is a reusable container. The health panel proves the frontend can reach the API and shows the loading/empty/error pattern I'll use on every data screen."

---

### [YYYY-MM-DD] «Module/Feature» — «title»
- **Prompt used:**
- **AI response summary:**
- **Your understanding / modification:**

*(Copy the block above for each new AI interaction as you build. Good things to log honestly: TypeORM or config setup you needed help with, an error you debugged with AI, a snippet you asked it to explain, or boilerplate it generated that you then rewrote.)*
