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

### [2026-08-18] Entities — User (`users` table)
- **Prompt used:** *(roughly)* "implement `server/src/entities/User.ts` — id uuid PK, email unique lowercased, passwordHash, fullName, role enum (MEMBER/ADVISOR/ADMIN default MEMBER), status enum (ACTIVE/SUSPENDED default ACTIVE), baseCurrency char(3) default INR, avatarUrl nullable, createdAt/updatedAt; unique index on email; Postgres enum types; add User to data-source.entities[]"
- **AI response summary:** A TypeORM entity `User` mapped to the `users` table: two string enums (`UserRole`, `UserStatus`), a uuid primary key, a unique `email` column (which creates the unique index), `passwordHash`, `fullName`, Postgres-enum `role`/`status` with defaults, `char(3)` `baseCurrency` default `'INR'`, nullable `avatarUrl`, and `@CreateDateColumn`/`@UpdateDateColumn` timestamps. Also registered `User` in `data-source.entities[]`.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "The entity is the `users` table; each decorator maps a class field to a column. `unique: true` on email gives the unique index. `role`/`status` are Postgres enums so the DB rejects invalid values. The `!` marks fields TypeORM assigns at runtime. I registered it in `data-source` so `synchronize` creates the table; email is lowercased in `auth.service`, and `passwordHash` holds the bcrypt hash, never the plaintext."

---

### [2026-08-18] Middlewares — validate (generic DTO validator)
- **Prompt used:** *(roughly)* "implement `server/src/middlewares/validate.ts` — a generic body/query validator (class-validator/class-transformer) that throws `ValidationError` (VALIDATION_ERROR/400) with field messages"
- **AI response summary:** A higher-order middleware `validate(DtoClass, source='body')` that: `plainToInstance` turns the raw request part into a DTO instance (running `@Transform`, e.g. email lowercasing); `class-validator`'s `validate(..., { whitelist: true })` checks it (whitelist strips undecorated fields like a client-sent `role`); on failure it collects each field's constraint messages and throws `ValidationError` (→ 400 via the errorHandler); on success it writes the cleaned instance back and calls `next()`. Uses `next(err)` so it works under Express 5.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "One reusable middleware for every endpoint: I give it a DTO, it turns `req.body` into that class, validates, and either throws a 400 with the field messages or passes the cleaned data on. `whitelist: true` drops extra fields the client sent (so `role` can't sneak in). It needs `plainToInstance` first or the decorators wouldn't fire."

---

### [2026-08-18] Services — auth.service `register` (+ signToken / toPublicUser)
- **Prompt used:** *(roughly)* "implement `server/src/services/auth.service.ts` register({ email, password, fullName }) — lowercase email; reject duplicate with ConflictError (409); bcrypt-hash (rounds from BCRYPT_ROUNDS); create user role=MEMBER, status=ACTIVE; return { user, token }; never let the caller choose role"
- **AI response summary:** `register()` lowercases the email, rejects a duplicate via `ConflictError (409)`, bcrypt-hashes the password with `env.bcryptRounds`, creates the user with `role=MEMBER`/`status=ACTIVE` set in code (never from the caller), saves it, and returns the safe user + a JWT. Plus two helpers: `signToken(user)` (signs `{ sub, role }` with `env.jwtSecret`/`jwtExpiresIn`) and `toPublicUser(user)` (returns every field EXCEPT `passwordHash`). Repository fetched lazily via `AppDataSource.getRepository(User)`.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "register is the business logic: check the email isn't taken, hash the password, save a MEMBER, hand back a token. I set role/status myself so a client can't self-promote. `toPublicUser` guarantees the hash never leaves the server; `signToken` is the only place a token is minted."

---

### [2026-08-18] Services — auth.service `login`
- **Prompt used:** *(roughly)* "implement `login({ email, password })` — find by lowercased email; bcrypt compare; on failure UnauthenticatedError (401); sign JWT { sub, role } with JWT_EXPIRES_IN; return { user, token }"
- **AI response summary:** `login()` lowercases the email, looks the user up, and uses a single short-circuit `if (!user || !(await bcrypt.compare(password, user.passwordHash)))` that throws one generic `UnauthenticatedError (401)` ("Invalid email or password.") for both unknown-email and wrong-password cases (prevents user enumeration). On success it returns `toPublicUser(user)` + `signToken(user)`. Reuses the existing helpers.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "login checks credentials: find by email, bcrypt.compare against the stored hash. I return the SAME error whether the email is unknown or the password is wrong, so nobody can probe which emails exist. On success I mint a token with signToken and return the safe user."

---

### [2026-08-18] Services — auth.service `logout`
- **Prompt used:** *(roughly)* "implement logout() — stateless no-op (client discards token); returns success"
- **AI response summary:** A one-line `logout()` returning `{ message: 'Logged out.' }`. It's a deliberate no-op: with stateless JWT the server keeps no session to invalidate — the client discards its token. Kept as an explicit endpoint for API symmetry and as a seam for future token revocation / refresh tokens.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "Logout does nothing server-side because JWT is stateless — the token isn't stored anywhere, so there's nothing to delete. The client just discards its token. I keep the endpoint so the API stays consistent and so there's a place to add refresh-token revocation later."

---

### [2026-08-18] Services — auth.service `me`
- **Prompt used:** *(roughly)* "implement me(userId) — return current user (id, email, fullName, role, status, baseCurrency, avatarUrl); hasAdvisorProfile scaffolded as false (wired for real in M5)"
- **AI response summary:** `me(userId)` loads the user by id and returns `toPublicUser(user)` plus `hasAdvisorProfile: false` (a scaffold the frontend uses to decide advisor UI; M5 computes it from a real AdvisorProfile lookup). Throws `UnauthenticatedError` if the id has no row (defensive — `authenticate` normally guarantees existence). Completes `auth.service`.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "me returns the logged-in user's safe profile so the frontend can hydrate on load. hasAdvisorProfile is hard-coded false for now; in M5 it becomes a real check. It reuses toPublicUser so the hash never leaks."

---

### [2026-08-18] Controllers — auth.controller (register/login/logout/me)
- **Prompt used:** *(roughly)* "implement `server/src/controllers/auth.controller.ts` — register, login, logout, me handlers; call the service, return via ok(); never expose passwordHash"
- **AI response summary:** Four thin Express handlers that read the validated request (`req.body`, or the user id from `req.user` for `me`), call the matching `auth.service` function, and send the result via `ok()` — `register` with 201, the rest 200. Errors are forwarded with `next(err)` to the central errorHandler. No business logic in the controller; `passwordHash` never appears because the service returns users via `toPublicUser`. (`me` reads `req.user` via a temporary typed cast until the Express `Request` augmentation lands with `authenticate`.)
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "The controller is just the bridge: take the HTTP request, call the service, format the response with ok(). All the real logic is in auth.service. register returns 201 because it creates a resource; me gets the user id from req.user (set by authenticate)."

---

### [2026-08-18] Routes — auth.routes (POST /register) + aggregator mount
- **Prompt used:** *(roughly)* "implement `server/src/routes/auth.routes.ts` — POST /register, public; validate(RegisterDto) → register (mounted at /api/auth)"
- **AI response summary:** Created `auth.routes.ts` with `router.post('/register', validate(RegisterDto), authController.register)` (relative path), and mounted it in `routes/index.ts` via `router.use('/auth', authRoutes)` → endpoint is `POST /api/auth/register`. The chain runs `validate` (checks/normalizes the body, drops `role`, 400 on bad input) before the controller. First endpoint where the DTO + validate middleware are actually used.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "The route wires the pieces together: validate(RegisterDto) runs first as middleware, then the controller. Relative path '/register' + the aggregator mounting at '/auth' makes /api/auth/register. This is where my DTO and validator finally do their job."

---

### [2026-08-18] Middlewares — authenticate (Layer 1, rule #6)
- **Prompt used:** *(roughly)* "implement `server/src/middlewares/auth.ts` → authenticate — read Bearer JWT; verify signature/expiry (else UnauthenticatedError); reload the fresh user from the DB by sub; 401 if missing; 401 if SUSPENDED; attach req.user with the DB's current role+status (not the token's)"
- **AI response summary:** `authenticate(req,res,next)` parses `Authorization: Bearer <token>` (checks the scheme), `jwt.verify`s signature+expiry (401 on failure), reads `sub`, then RELOADS the fresh user from the DB by id — 401 if missing, 401 if `status === SUSPENDED` — and attaches a slim `req.user = { id, role, status }` using the DB's current values, not the token's. Errors flow to the errorHandler via next(err). Also added `src/types/express.d.ts` (the global `Request.user` type) and set `"ts-node": { "files": true }` in tsconfig so ts-node loads that ambient augmentation.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "authenticate proves who the caller is on every protected route. The key is I re-read the user from the DB instead of trusting the token — so a promotion or a ban takes effect on the very next request without re-login. role/status on req.user come from the DB, not the JWT."

---

### [2026-08-18] Middlewares — roleGuard (Layer 2, rule #1)
- **Prompt used:** *(roughly)* "implement `server/src/middlewares/roleGuard.ts` → roleGuard(...allowed) — allow-set not a rank: MEMBER allows {MEMBER,ADVISOR,ADMIN}; ADVISOR allows {ADVISOR} only (admin excluded); ADMIN allows {ADMIN} only; 403 ForbiddenError; runs after authenticate"
- **AI response summary:** `roleGuard(...allowed: UserRole[])` returns a middleware. It builds an effective allow-SET: `MEMBER` expands to all three roles (everyone is a member at base), while `ADVISOR`/`ADMIN` stay literal (so an admin is NOT allowed on advisor routes). After authenticate, it rejects a missing `req.user` with 401 and a role not in the set with `ForbiddenError` (403). Explicitly an allow-set, not a rank comparison, so an admin can't slip into `/advisor/*`.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "roleGuard checks whether my role is in the route's allowed set. MEMBER means everyone; ADVISOR/ADMIN mean exactly that role — an admin does NOT get advisor access (403). It runs after authenticate because it reads req.user.role."

---

### [2026-08-18] Utils — seed (admin seeder)
- **Prompt used:** *(roughly)* "implement `server/src/utils/seed.ts` — create the admin from ADMIN_EMAIL/PASSWORD/NAME (bcrypt, role=ADMIN, status=ACTIVE); idempotent (skip if exists); wired to npm run seed; admin only ever created here"
- **AI response summary:** A standalone script `seed()` that reads the admin creds from env (throws if missing), initializes `AppDataSource`, checks for an existing user by that email (idempotent — logs + skips if found), else bcrypt-hashes the password and creates the user with `role=ADMIN`/`status=ACTIVE`, then `destroy()`s the connection so the process exits. Also exposed `adminEmail/adminPassword/adminName` on the `env` config and added the `"seed": "ts-node src/utils/seed.ts"` npm script.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "seed creates the one admin account from .env, and it's idempotent so running it twice is safe. Admin is only ever made here — never through /register — so nobody can self-register as admin. I run it with `npm run seed`."

---

### [2026-08-25] Frontend Services — api.ts interceptors
- **Prompt used:** *(roughly)* "fill `client/src/services/api.ts` interceptors — request attaches Authorization: Bearer <token>; response catches 401 → clears auth + redirects to /login"
- **AI response summary:** Filled the two placeholder interceptors. Added `TOKEN_KEY = 'finpilot_token'` (exported for AuthContext to reuse). Request interceptor reads the token from localStorage and sets `Authorization: Bearer <token>` when present. Response interceptor, on a 401 WHERE a token existed, clears it and hard-redirects to /login (skips the redirect if already on /login, and — because it requires a token — lets a failed login attempt fall through to the form's own error handling).
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "The request interceptor auto-adds my JWT to every call so I don't repeat it. The response interceptor centralizes 'session expired' handling: a 401 while I had a token wipes it and sends me to login. It only fires when a token exists, so a wrong-password login still shows its own error instead of redirecting."

---

### [2026-08-25] Context/Hooks — AuthContext
- **Prompt used:** *(roughly)* "implement `client/src/context/AuthContext.tsx` — stores token (localStorage) + current user; login/register/logout/refreshMe; exposes user, role, isLoading; on load if a token exists, GET /me to hydrate"
- **AI response summary:** `AuthProvider` holds `user` + `isLoading` state (the token lives in localStorage under the shared `TOKEN_KEY`). `login`/`register` POST to the auth endpoints, save the returned token, and set the user; `logout` clears the token + user (stateless JWT); `refreshMe` GETs `/auth/me`. A load-time `useEffect` hydrates from `/me` if a token exists (clearing it on failure) and flips `isLoading` off. Exposes derived `role` and a `useAuth()` hook that throws outside the provider.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "AuthContext is the single source of truth for who's logged in. It saves the token to localStorage (the api interceptor reads it) and keeps the user in React state. On refresh it re-fetches `/me` so I stay logged in. `isLoading` stops the app flashing the login page before `/me` resolves."

---

### [2026-08-31] Components — ProtectedRoute
- **Prompt used:** *(roughly)* "implement `client/src/components/ProtectedRoute.tsx` — redirect unauthenticated users to /login; show a loading state while refreshMe resolves"
- **AI response summary:** A guard component using `useAuth()`: while `isLoading` (the on-load /me check) it renders a themed "Loading…" placeholder; once resolved, no `user` → `<Navigate to="/login" replace />`; otherwise it renders its `children`. The isLoading branch is what stops a logged-in user being bounced to /login on a refresh before /me resolves.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "ProtectedRoute wraps any page that needs login. It waits for isLoading first (so a refresh doesn't wrongly redirect), then either sends me to /login if I'm not logged in or shows the page. `replace` so Back doesn't return to the guarded page."

---

### [2026-08-31] Components — RoleGuard (UI-only, rule #9)
- **Prompt used:** *(roughly)* "implement `client/src/components/RoleGuard.tsx` — UI-only gate that hides/blocks children not in an allow-set of roles; comment that it's cosmetic only, the server re-checks every rule (rule #9)"
- **AI response summary:** A small component `RoleGuard({ allow, children, fallback })` that reads `role` from `useAuth` and renders `children` only if `role` is in the `allow` array, otherwise renders `fallback` (default null = hidden). A prominent comment states it is COSMETIC ONLY — a UX convenience so users don't see controls they can't use — and that the server re-enforces every rule via authenticate + roleGuard (rule #9).
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "RoleGuard just hides UI I'm not allowed to use (e.g. an admin-only button). It's not security — the backend still checks every request. I pass allow={['ADMIN']} and the children only show for admins."

---

### [2026-08-31] Pages — Login
- **Prompt used:** *(roughly)* "implement `client/src/pages/Login.tsx` — email/password form; on success store token + redirect to the role's dashboard; handle loading + error (bad credentials)"
- **AI response summary:** A Login page with controlled email/password inputs (useState), a submit handler that calls `useAuth().login(email, password)`, shows an "Invalid email or password." error on the API's 401, disables the button + shows "Signing in…" while submitting, and on success `navigate('/')` (the router routes each role to its dashboard). Reuses `Card` + theme tokens (small inline styles for the form). Token storage happens inside `login()` in AuthContext.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "Login is a controlled form: React holds email/password in state. On submit I call `login()` from AuthContext (which stores the token + sets the user). I show a loading state and a bad-credentials error, and on success navigate to `/` where the router sends me to my role's dashboard."

---

### [2026-08-31] Pages — Register
- **Prompt used:** *(roughly)* "implement `client/src/pages/Register.tsx` — email/password/fullName form with client-side validation mirroring §5 (not trusted); on success log in + redirect; handle loading + duplicate-email error"
- **AI response summary:** A Register page mirroring Login with an added fullName field and a client-side `validate()` checking email format + §5 password rules (≥8, upper/lower/digit) for fast feedback (server still re-validates). On submit it calls `useAuth().register(...)` (which auto-logs-in), navigates to `/` on success, maps a 409 to "An account with this email already exists." (generic fallback otherwise), and shows a loading state.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "Register is like Login plus a name field and client-side checks mirroring the server's password rules — but those are just quick feedback; the server re-checks (never trust the client). On success register() logs me in and I go to my dashboard; a duplicate email shows the 409 message."

---

### [2026-08-31] Pages — MemberDashboard (placeholder)
- **Prompt used:** *(roughly)* "implement `client/src/pages/MemberDashboard.tsx` — empty placeholder dashboard for MEMBER"
- **AI response summary:** A minimal placeholder page: the app shell + a `Card` ("Member dashboard") showing "Signed in as {email}" and a Log out button (`useAuth`). No feature content yet (real member features arrive in M4). Trivial — no meaningful AI logic, so the Pages % is left unchanged (2.0).
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "The member landing page after login. For now it just confirms who's signed in and offers logout; the real dashboard (wallets, transactions, summary) comes in M4."

---

### [2026-08-31] Pages — AdvisorDashboard (placeholder)
- **Prompt used:** *(roughly)* "implement `client/src/pages/AdvisorDashboard.tsx` — empty placeholder dashboard for ADVISOR"
- **AI response summary:** Identical to MemberDashboard, retitled "Advisor dashboard" (real advisor tools come in M5+). Trivial placeholder — Pages % unchanged (2.0).
- **Your understanding / modification:** *(in my own words — fill this in)* — same idea as MemberDashboard: the advisor's landing page after login; real content in M5+.

---

### [2026-08-31] Pages — AdminDashboard (placeholder)
- **Prompt used:** *(roughly)* "implement `client/src/pages/AdminDashboard.tsx` — empty placeholder dashboard for ADMIN"
- **AI response summary:** Identical to the other dashboards, retitled "Admin dashboard" (real admin tools come in M5/M9). Trivial placeholder — Pages % unchanged (2.0).
- **Your understanding / modification:** *(in my own words — fill this in)* — same idea as the Member/Advisor placeholders: the admin's landing page after login; real content in M5/M9.

---

### [2026-08-31] Main setup — router (App.tsx) + main.tsx providers
- **Prompt used:** *(roughly)* "implement the router (App.tsx) — public /login + /register; protected role-routed dashboards; post-login redirect sending each role to its own dashboard"
- **AI response summary:** Rewrote `App.tsx` from the M0 health panel into a `<Routes>` table: public `/login` + `/register`; `/` → `<RoleHome>` (redirects by role) inside ProtectedRoute; `/member`/`/advisor`/`/admin` each wrapped in ProtectedRoute + RoleGuard (UI convenience — server still enforces) with a wrong-role fallback that redirects home; a `*` catch-all → `/`. Also wrapped `main.tsx` in `<BrowserRouter><AuthProvider>` so routing + auth work app-wide.
- **Your understanding / modification:** *(in my own words — fill this in)* — e.g. "App.tsx is now my route map: /login and /register are public; the dashboards sit behind ProtectedRoute; RoleHome sends each role to its own dashboard after login. main.tsx wraps everything in BrowserRouter (routing) and AuthProvider (auth context)."

---

### [YYYY-MM-DD] «Module/Feature» — «title»
- **Prompt used:**
- **AI response summary:**
- **Your understanding / modification:**

*(Copy the block above for each new AI interaction as you build. Good things to log honestly: TypeORM or config setup you needed help with, an error you debugged with AI, a snippet you asked it to explain, or boilerplate it generated that you then rewrote.)*
