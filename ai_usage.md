# AI Usage Declaration

## Evidence boundary

The available records support the following statements:

- The embedded prompt history contains 27 dated AI interactions concerning implementation or scaffolding work.
- The recorded interactions cover 15 backend/infrastructure entries and 12 frontend entries.
- The existing quantification records a weighted AI contribution of 28.9%.
- The prompt excerpts are explicitly marked as approximate (`roughly`), not verbatim transcripts.
- The AI tool used was **Claude**.

## Section 1 - AI usage quantification

The guideline calculation is:

```text
Contribution for a component = component weight x approximate AI involvement
Total AI contribution         = sum of all component contributions
```

The `Approximate AI involvement` values below reproduce the contribution figures already recorded in the original quantification. They are approximate estimates, not measurements based on lines of code or prompt count.

### Frontend - React

| Component / module                     | Guideline weight | Recorded AI-assisted scope                                                        | Assistance | Approximate AI involvement | Weighted contribution |
| -------------------------------------- | ---------------: | --------------------------------------------------------------------------------- | :--------: | -------------------------: | --------------------: |
| Components (`/components`)             |              10% | App shell/theme, `Card`, health panel, `ProtectedRoute`, and UI-only `RoleGuard`  |  Partial   |                        25% |                  2.5% |
| Pages (`/pages`)                       |              15% | `Login`, `Register`, and the Member, Advisor, and Admin placeholder dashboards    |  Partial   |                      13.3% |                  2.0% |
| Services (`/services`)                 |               5% | Shared Axios client and authentication interceptors                               |  Partial   |                        30% |                  1.5% |
| Context / Hooks (`/context`, `/hooks`) |               5% | `AuthContext` authentication state and actions                                    |  Partial   |                        40% |                  2.0% |
| Main setup (`App`, `main`)             |               5% | Route map, role-based landing behavior, `BrowserRouter`, and `AuthProvider` setup |  Partial   |                        50% |                  2.5% |
| **Frontend subtotal**                  |          **40%** |                                                                                   |            |                            |             **10.5%** |

Frontend calculation:

```text
2.5 + 2.0 + 1.5 + 2.0 + 2.5 = 10.5%
```

### Backend - Express and TypeORM

| Component / module           | Guideline weight | Recorded AI-assisted scope                                                                                    | Assistance | Approximate AI involvement | Weighted contribution |
| ---------------------------- | ---------------: | ------------------------------------------------------------------------------------------------------------- | :--------: | -------------------------: | --------------------: |
| Entities (`/entities`)       |              10% | `User` entity and its registration in the data source                                                         |  Partial   |                        10% |                  1.0% |
| Controllers (`/controllers`) |              15% | Authentication controller handlers for register, login, logout, and current-user lookup                       |  Partial   |                       6.7% |                  1.0% |
| Services (`/services`)       |              10% | Authentication service for register, login, logout, current-user lookup, token signing, and safe-user mapping |  Partial   |                         9% |                  0.9% |
| Routes (`/routes`)           |               5% | Health route, route aggregator, and authentication registration route                                         |  Partial   |                        30% |                  1.5% |
| Middlewares (`/middlewares`) |               5% | DTO validation, JWT authentication, and backend role guard                                                    |  Partial   |                        60% |                  3.0% |
| Utils (`/utils`)             |               5% | Idempotent admin seed utility                                                                                 |  Partial   |                        20% |                  1.0% |
| **Backend subtotal**         |          **50%** |                                                                                                               |            |                            |              **8.4%** |

Backend calculation:

```text
1.0 + 1.0 + 0.9 + 1.5 + 3.0 + 1.0 = 8.4%
```

### Infrastructure / Optional

| Component / module                     | Guideline weight | Recorded AI-assisted scope                                              | Assistance  | Approximate AI involvement | Weighted contribution |
| -------------------------------------- | ---------------: | ----------------------------------------------------------------------- | :---------: | -------------------------: | --------------------: |
| Database configuration (`data-source`) |               6% | TypeORM and PostgreSQL connection configuration                         |    Full     |                       100% |                  6.0% |
| Redis configuration                    |               4% | No recorded AI-assisted Redis work                                      | Not counted |                         0% |                  0.0% |
| App and server setup (`app`, `server`) |               4% | Express application setup, database-first startup, and server bootstrap |    Full     |                       100% |                  4.0% |
| **Recorded infrastructure subtotal**   |                  |                                                                         |             |                            |             **10.0%** |

Infrastructure calculation:

```text
6.0 + 0.0 + 4.0 = 10.0%
```

The guideline labels this section as 10%, although its three row weights total 14% (`6 + 4 + 4`). The weights have not been silently changed. Only the two infrastructure rows with recorded AI assistance contribute to this declaration.

### Total declared AI contribution

```text
Frontend       10.5%
Backend         8.4%
Infrastructure 10.0%
---------------------
Total           28.9%
```

**Approximate declared AI contribution: 28.9%.** The guideline describes 30% as a typical recommended threshold and says that a total above it may affect evaluation; it does not describe 30% as an absolute limit.

## Section 2 - Prompt history

The complete chronological history is included below, so no separate prompt-history document is required.

All 27 prompt excerpts were marked `roughly` in the source record. They are therefore labelled **Approximate prompt** here and are not represented as exact transcripts.

### 1. 2026-07-23 - Database configuration: TypeORM and PostgreSQL

- **Module / feature:** `data-source.ts`; establish the TypeORM connection to PostgreSQL.
- **Approximate prompt:** Give me the code for `config/data-source.ts`: the TypeORM connection to the `finpilot` PostgreSQL database, with `synchronize` enabled in development so it builds tables from the entities.
- **AI response summary:** Provided an exported `AppDataSource` using the PostgreSQL type, the database URL from environment configuration, development-only synchronization and logging, an entity list to populate, and an early `reflect-metadata` import.
- **My understanding:** I understand that `AppDataSource` is the single database connection and that services obtain repositories from it. `synchronize` creates tables from entity classes in development and is disabled in production. `reflect-metadata` must load before decorators work.

### 2. 2026-07-24 - App and server setup: Express application and boot process

- **Module / feature:** `app.ts` and `server.ts`; configure Express and start it only after the database connects.
- **Approximate prompt:** Give me `app.ts` with CORS, `express.json`, an inline `/api/health` route, and an exported Express app; also give me `server.ts`, which initializes `AppDataSource` before listening on port 4000.
- **AI response summary:** `app.ts` created and exported the Express app with CORS, JSON parsing, and a health endpoint. `server.ts` imported the app, database, and environment config; initialized the database before listening; and handled startup failure.
- **My understanding:** I understand that `app.ts` configures and exports the application, while `server.ts` is the entry point. Connecting to the database before `app.listen` prevents the server from accepting requests before PostgreSQL is ready.

### 3. 2026-07-24 - Health route

- **Module / feature:** `server/src/routes/health.routes.ts`; move the health endpoint into a router.
- **Approximate prompt:** Implement `server/src/routes/health.routes.ts`.
- **AI response summary:** Provided an Express router with `GET /health`, returning the standard success envelope with status and time, for mounting under `/api`.
- **My understanding:** I learned that an Express `Router` groups related routes. Because `app.ts` mounts this router at `/api`, its `/health` route becomes `/api/health`. The `ok()` helper keeps its response format consistent with other endpoints.

### 4. 2026-08-17 - Frontend Axios service

- **Module / feature:** `client/src/services/api.ts`; create the shared frontend API client.
- **Approximate prompt:** Implement `client/src/services/api.ts`: an Axios instance with `baseURL` from `VITE_API_BASE_URL` and an authentication-interceptor placeholder for M1.
- **AI response summary:** Provided one exported Axios instance using the Vite environment base URL and a request-interceptor placeholder for adding a bearer token later.
- **My understanding:** I use one Axios instance so the API base URL and authentication token can be managed in one place. `VITE_API_BASE_URL` comes from the client environment, and a request interceptor runs before each request.

### 5. 2026-08-17 - Route aggregator and relative paths

- **Module / feature:** `routes/index.ts` and feature routers; centralize API router mounting.
- **Approximate prompt:** Implement Way 3: a routes aggregator with relative paths so adding new APIs does not require changing `app.ts`.
- **AI response summary:** Changed the health router to use a relative path, created an aggregator that mounts feature routers under prefixes, and made `app.ts` mount the aggregator once under `/api`.
- **My understanding:** I use one aggregator to list all API routers. Relative paths avoid repeating `/api` and feature prefixes, and new feature routers can be added without changing `app.ts`.

### 6. 2026-08-17 - Frontend shell, design system, Card, and health panel

- **Module / feature:** `App.tsx`, `index.css`, and `components/Card.tsx`; create a reusable shell and API-health display.
- **Approximate prompt:** Implement `client/src/App.tsx` as a minimal layout shell with a health-check panel, using a real reusable theme suitable for the eventual UI.
- **AI response summary:** Added CSS design tokens and reusable card/badge styles, a `Card` component, and an application shell with a health panel that calls `/api/health` and displays loading, success, and failure states.
- **My understanding:** I keep shared colours, spacing, and other theme values as CSS variables in `index.css`. The reusable `Card` avoids duplicated layout code, while the health panel demonstrates loading, success, and error states for API requests.

### 7. 2026-08-18 - User entity

- **Module / feature:** `server/src/entities/User.ts`; define the `users` table and register the entity.
- **Approximate prompt:** Implement the `User` entity with a UUID primary key, unique lowercase email, password hash, name, MEMBER/ADVISOR/ADMIN role, ACTIVE/SUSPENDED status, INR base currency, optional avatar URL, timestamps, PostgreSQL enums, and registration in the data source.
- **AI response summary:** Provided the TypeORM `User` entity with the requested fields, enum types and defaults, unique email, timestamps, and data-source registration.
- **My understanding:** I understand that the `User` entity represents the `users` database table and its decorators define the columns. The database restricts duplicate emails and invalid enum values, stores only a password hash, and creates the table because the entity is registered in the data source.

### 8. 2026-08-18 - Generic DTO validation middleware

- **Module / feature:** `server/src/middlewares/validate.ts`; validate and clean request bodies or query values.
- **Approximate prompt:** Implement a generic body/query validator using `class-validator` and `class-transformer` that throws a 400 `ValidationError` with field messages.
- **AI response summary:** Provided a higher-order `validate` middleware that converts plain input to a DTO, validates with whitelisting, collects constraint messages, passes errors to Express, and replaces the request input with its cleaned DTO instance.
- **My understanding:** I use one reusable middleware to turn request data into a DTO, run its validation rules, remove unexpected fields, and return a `400` error when validation fails. Converting with `plainToInstance` first also allows DTO transformations to run.

### 9. 2026-08-18 - Authentication service registration

- **Module / feature:** `auth.service` registration plus token and safe-user helpers.
- **Approximate prompt:** Implement `register`: lowercase the email, reject duplicates with 409, hash the password using configured bcrypt rounds, force MEMBER and ACTIVE, return the safe user and JWT, and never let callers choose a role.
- **AI response summary:** Provided registration logic, duplicate detection, bcrypt hashing, fixed role/status assignment, JWT creation through `signToken`, and password-hash removal through `toPublicUser`.
- **My understanding:** I understand that registration checks for an existing email, hashes the password, saves a normal member, and returns a safe user with a token. The server sets the role and status itself, and `toPublicUser` prevents the password hash from being returned.

### 10. 2026-08-18 - Authentication service login

- **Module / feature:** `auth.service` login; verify credentials and issue a JWT.
- **Approximate prompt:** Implement `login`: find by lowercased email, compare with bcrypt, return one 401 error for either invalid email or password, sign a JWT containing `sub` and `role`, and return the safe user and token.
- **AI response summary:** Provided lowercased lookup, bcrypt comparison, a single generic invalid-credentials response to reduce user enumeration, and reuse of the safe-user and token-signing helpers.
- **My understanding:** I find the user by email and compare the submitted password with the stored bcrypt hash. The same error is returned for an unknown email and an incorrect password so attackers cannot discover registered addresses.

### 11. 2026-08-18 - Authentication service logout

- **Module / feature:** `auth.service` logout; represent stateless JWT logout.
- **Approximate prompt:** Implement `logout` as a stateless no-op where the client discards the token and the server returns success.
- **AI response summary:** Provided a success response and explained that the endpoint is intentionally a no-op because the server stores no JWT session, while leaving a future seam for revocation or refresh tokens.
- **My understanding:** I understand that JWT logout does not delete a server-side session because the token is stateless. The client removes the token, while the endpoint remains available for API consistency and possible future token revocation.

### 12. 2026-08-18 - Current-user service

- **Module / feature:** `auth.service` current-user lookup.
- **Approximate prompt:** Implement `me(userId)` to return the current user's safe fields and a temporary `hasAdvisorProfile: false` scaffold.
- **AI response summary:** Provided lookup by user ID, safe-user mapping, the temporary advisor-profile flag, and an unauthenticated error if the user no longer exists.
- **My understanding:** I use `me` to return the logged-in user's safe profile so the frontend can restore the session after loading. The advisor-profile flag is temporarily `false`, and the password hash remains hidden through `toPublicUser`.

### 13. 2026-08-18 - Authentication controller

- **Module / feature:** `server/src/controllers/auth.controller.ts`; expose register, login, logout, and current-user handlers.
- **Approximate prompt:** Implement thin authentication controller handlers that call the service, respond through `ok`, and never expose `passwordHash`.
- **AI response summary:** Provided four thin handlers, used status 201 for registration and 200 elsewhere, read the authenticated user ID from `req.user`, and forwarded errors to the central error handler.
- **My understanding:** I understand that the controller is the bridge between HTTP requests and the service. It reads validated input, calls the relevant service, and formats the result; the business logic stays in `auth.service`.

### 14. 2026-08-18 - Authentication registration route

- **Module / feature:** `server/src/routes/auth.routes.ts` plus aggregator mount.
- **Approximate prompt:** Implement public `POST /register`, run `validate(RegisterDto)` before the register controller, and mount it under `/api/auth`.
- **AI response summary:** Created the relative `/register` route, placed DTO validation before the controller, and mounted the router so the complete endpoint is `POST /api/auth/register`.
- **My understanding:** I wired `validate(RegisterDto)` before the registration controller so input is cleaned and checked first. Combining the relative `/register` path with the `/auth` and `/api` mounts produces `/api/auth/register`.

### 15. 2026-08-18 - JWT authentication middleware

- **Module / feature:** `server/src/middlewares/auth.ts`; authenticate each protected request using current database state.
- **Approximate prompt:** Implement `authenticate`: read and verify a bearer JWT, reload the user from the database using `sub`, reject missing or suspended users, and attach the database's current role/status to `req.user`.
- **AI response summary:** Provided bearer parsing, JWT signature/expiry verification, fresh user lookup, suspension enforcement, typed `req.user` augmentation, and Express error forwarding.
- **My understanding:** I use `authenticate` to verify the JWT and then reload the user from the database on every protected request. This means a changed role or suspended status takes effect immediately instead of trusting old information inside the token.

### 16. 2026-08-18 - Backend role guard

- **Module / feature:** `server/src/middlewares/roleGuard.ts`; authorize through an allow-set rather than a role rank.
- **Approximate prompt:** Implement `roleGuard(...allowed)`: MEMBER routes allow MEMBER, ADVISOR, and ADMIN; ADVISOR routes allow only ADVISOR; ADMIN routes allow only ADMIN; reject other roles with 403 after authentication.
- **AI response summary:** Provided a middleware factory that expands MEMBER to all roles, treats ADVISOR and ADMIN literally, returns 401 without an authenticated user, and returns 403 when the current database role is not allowed.
- **My understanding:** I understand that authorization uses an allowed-role set rather than a role ranking. Member access includes every role, while advisor and admin routes accept their exact roles, and the middleware reads the role added by `authenticate`.

### 17. 2026-08-18 - Admin seed utility

- **Module / feature:** `server/src/utils/seed.ts`; create the administrator safely and idempotently.
- **Approximate prompt:** Implement a seed script using configured admin credentials, bcrypt, ADMIN/ACTIVE values, an existing-user check, an npm script, and no other admin-creation path.
- **AI response summary:** Provided an idempotent script that initializes the data source, skips an existing admin email, otherwise hashes the password and saves an active administrator, then destroys the database connection. It also exposed admin environment values and added the seed npm command.
- **My understanding:** I use the seed script to create the administrator securely from environment variables. It is safe to run repeatedly because it skips an existing account, and users cannot register themselves as administrators through the public registration endpoint.

### 18. 2026-08-25 - Axios authentication interceptors

- **Module / feature:** `client/src/services/api.ts`; automatically attach JWTs and handle authenticated 401 responses.
- **Approximate prompt:** Fill the Axios interceptors so requests attach `Authorization: Bearer <token>` and responses clear authentication and redirect to `/login` on 401.
- **AI response summary:** Added a shared token-storage key, bearer-token request handling, and conditional 401 cleanup/redirect logic that does not intercept an ordinary failed login when no token exists.
- **My understanding:** I use the request interceptor to attach the JWT automatically to API calls. If an authenticated request receives `401`, the response interceptor clears the invalid token and redirects to login without interfering with a normal wrong-password message.

### 19. 2026-08-25 - Authentication context

- **Module / feature:** `client/src/context/AuthContext.tsx`; share authentication state and actions across React.
- **Approximate prompt:** Implement `AuthContext` with local-storage token handling, current user, login/register/logout/refresh actions, role and loading state, and load-time `/me` hydration.
- **AI response summary:** Provided an `AuthProvider`, authentication actions, local-storage token persistence, current-user hydration, failure cleanup, a derived role, loading protection, and a guarded `useAuth` hook.
- **My understanding:** I use `AuthContext` as the frontend's central source of login state. It stores the token in local storage, keeps the current user in React state, and calls `/me` after a refresh so the session can be restored.

### 20. 2026-08-31 - ProtectedRoute

- **Module / feature:** `client/src/components/ProtectedRoute.tsx`; protect routes while authentication hydration is in progress.
- **Approximate prompt:** Implement `ProtectedRoute` to show loading while `refreshMe` resolves, redirect unauthenticated users to `/login`, and otherwise render its children.
- **AI response summary:** Provided a guard that checks `isLoading` before deciding whether to redirect with `replace` or display the protected content.
- **My understanding:** I wrap login-only pages with `ProtectedRoute`. It waits for the current-user check to finish, redirects unauthenticated users to `/login`, and displays the protected page when a user exists.

### 21. 2026-08-31 - UI-only RoleGuard

- **Module / feature:** `client/src/components/RoleGuard.tsx`; hide controls by role for user experience only.
- **Approximate prompt:** Implement a UI-only role allow-set that renders children for allowed roles, otherwise a fallback, and clearly states that the server must enforce the real security rule.
- **AI response summary:** Provided a small role-aware component with an optional fallback and a warning that it is cosmetic rather than a security boundary.
- **My understanding:** I use `RoleGuard` only to hide controls that are irrelevant to the current role. It improves the interface but is not security because the backend still checks permissions for every request.

### 22. 2026-08-31 - Login page

- **Module / feature:** `client/src/pages/Login.tsx`; authenticate and redirect to the role's dashboard.
- **Approximate prompt:** Implement an email/password login form that stores authentication through the context, redirects after success, and handles loading and bad-credential errors.
- **AI response summary:** Provided controlled form fields, submission through `useAuth().login`, a disabled loading state, 401 error handling, and navigation to `/` for role-based routing.
- **My understanding:** I understand that the login inputs are controlled by React state. Submitting calls `login()` from `AuthContext`, displays loading or credential errors, and then navigates to the dashboard route after success.

### 23. 2026-08-31 - Register page

- **Module / feature:** `client/src/pages/Register.tsx`; register, validate, authenticate, and redirect.
- **Approximate prompt:** Implement an email/password/full-name registration form with client-side validation mirroring the password rules, automatic login and redirect, loading state, and duplicate-email handling.
- **AI response summary:** Provided the form and validation, registration through `AuthContext`, successful navigation, a specific 409 duplicate-email message, and a generic error fallback, while noting that the server still revalidates input.
- **My understanding:** I use client-side checks to give quick feedback, but the server repeats all validation because client input cannot be trusted. Successful registration also logs the user in, while a duplicate email displays the server's conflict error.

### 24. 2026-08-31 - Member dashboard placeholder

- **Module / feature:** `client/src/pages/MemberDashboard.tsx`; provide the initial MEMBER landing screen.
- **Approximate prompt:** Implement an empty placeholder dashboard for MEMBER.
- **AI response summary:** Provided a minimal themed page that identifies the signed-in email and offers logout. The source entry calls this trivial placeholder work and leaves the Pages contribution unchanged.
- **My understanding:** I understand that this was the member's temporary landing page after login. It confirmed the signed-in account and offered logout until the wallet, transaction, and summary features were added.

### 25. 2026-08-31 - Advisor dashboard placeholder

- **Module / feature:** `client/src/pages/AdvisorDashboard.tsx`; provide the initial ADVISOR landing screen.
- **Approximate prompt:** Implement an empty placeholder dashboard for ADVISOR.
- **AI response summary:** Provided the same minimal placeholder pattern retitled for the advisor. The source entry calls it trivial and leaves the Pages contribution unchanged.
- **My understanding:** I understand that this was the advisor's temporary landing page after login, with the actual advisor tools planned for a later milestone.

### 26. 2026-08-31 - Admin dashboard placeholder

- **Module / feature:** `client/src/pages/AdminDashboard.tsx`; provide the initial ADMIN landing screen.
- **Approximate prompt:** Implement an empty placeholder dashboard for ADMIN.
- **AI response summary:** Provided the same minimal placeholder pattern retitled for the administrator. The source entry calls it trivial and leaves the Pages contribution unchanged.
- **My understanding:** I understand that this was the administrator's temporary landing page after login, with the administration tools planned for later milestones.

### 27. 2026-08-31 - Application router and root providers

- **Module / feature:** `App.tsx` and `main.tsx`; wire public authentication pages and protected role dashboards.
- **Approximate prompt:** Implement the router with public `/login` and `/register`, protected role-routed dashboards, and post-login redirection to the correct dashboard.
- **AI response summary:** Replaced the health-only application with a route table, public authentication routes, protected and role-gated dashboard routes, role-based home redirection, a catch-all route, and root `BrowserRouter`/`AuthProvider` wrappers.
- **My understanding:** I use `App.tsx` as the frontend route map: login and registration are public, dashboards require authentication, and `RoleHome` sends each role to the correct dashboard. `main.tsx` supplies routing and authentication context to the whole application.

## Section 3 - Declaration note

> **AI Usage Declaration:** Claude was used for the frontend, backend, and infrastructure components listed in the quantification tables above. The recorded scope includes initial UI and authentication scaffolding, API integration, routing and shared authentication state, the `User` entity, authentication controllers/services/routes/middleware, database configuration, server setup, and the admin seed utility. The approximate declared contribution to code is **28.9%**. A chronological history of all 27 recorded interactions is included in Section 2 of this document. This declaration intentionally excludes any AI work not present in the supplied records. I confirm that I understand the submitted code and can explain and modify it during the viva.
>
> **Name:** Akash Das
