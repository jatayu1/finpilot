# FinPilot — Dev Notes (my personal reference)

> My own cheat-sheet: the tools I'm using, the commands I run (one-time vs every day), and the files/folders they create — all in plain English, for my own understanding. **Not a college deliverable.** This file is kept up to date automatically as we add new tools/commands/files.

---

## 1. Tools I'm using

| Tool | What it is | What I use it for |
|------|-----------|-------------------|
| **Node.js** | JavaScript runtime | Runs my backend and all the dev tooling. Installed once for the whole machine. |
| **npm** | Node's package manager | Installs packages and runs my scripts (`npm run dev`). Comes with Node. |
| **PostgreSQL** | Relational database | Stores all the app's data. Runs as a background Windows service. |
| **psql** | Postgres command-line client | Run SQL / admin commands from the terminal. |
| **pgAdmin** | Postgres GUI | Click-based way to view my database and tables. |
| **Git** | Version control | Tracks my changes; lets me commit and push to GitHub. |
| **Vite** | Frontend build tool + dev server | Runs my React app in development (port 5175) with instant reloads. |
| **TypeScript** | Typed JavaScript | The language I write both backend and frontend in; catches errors before running. |
| **ts-node** | Runs TypeScript directly | Lets me run `.ts` files in dev without compiling to JS first. |
| **nodemon** | Auto-restart tool | Restarts the backend automatically whenever I save a file (dev only). |
| **Express** | Backend web framework (runs on Node) | Builds my REST API. *(installed; wired up in M0)* |
| **TypeORM** | ORM for Postgres | Builds DB tables from my entity classes and runs queries. *(installed; used from M1/M2)* |
| **pg** | Postgres driver for Node | Lets Node/TypeORM actually talk to Postgres. |
| **React** | Frontend UI library | Builds the user interface. |
| **axios** | HTTP client | The frontend uses it to call my backend API. |
| **react-router-dom** | Routing for React | Page navigation in the frontend. |
| **ESLint** | Linter | Flags code mistakes and style issues. |
| **Helper packages** | `bcryptjs` (hash passwords), `jsonwebtoken` (JWT login), `class-validator` + `class-transformer` (validate requests), `dotenv` (load `.env`), `cors` (allow frontend→backend calls), `multer` (file upload), `reflect-metadata` (needed by TypeORM decorators) | Backend building blocks — installed now, used in later milestones. |

---

## 2. Commands

### 2a. One-time setup — already done, no need to run again

| Command | What it did | What it created / changed |
|---------|-------------|---------------------------|
| *(installed Node.js via the installer)* | The runtime | — |
| *(installed PostgreSQL 18 via the installer)* | The database server + `psql` + pgAdmin | — |
| `[Environment]::SetEnvironmentVariable("Path", $userPath + ";C:\Program Files\PostgreSQL\18\bin","User")` | Added `psql` to my PATH so it works in any terminal | System PATH (permanent) |
| `psql -U postgres -c "CREATE DATABASE finpilot;"` | Created my database | The `finpilot` database |
| `npm init -y` *(in `server/`)* | Started the backend Node project | `server/package.json` |
| `npm install express pg typeorm reflect-metadata bcryptjs jsonwebtoken class-validator class-transformer dotenv cors multer` *(server/)* | Installed backend runtime packages | `server/node_modules/`, `package-lock.json` (+ deps in `package.json`) |
| `npm install -D typescript ts-node nodemon @types/node @types/express @types/bcryptjs @types/jsonwebtoken @types/cors @types/multer` *(server/)* | Installed backend dev tools | same folders (devDependencies) |
| `npm create vite@latest client -- --template react-ts` | Scaffolded the React frontend | the whole `client/` folder |
| `npm install` *(client/)* | Installed the frontend's base packages | `client/node_modules/`, `package-lock.json` |
| `npm install axios react-router-dom` *(client/)* | Added frontend packages | client `package.json` |
| `git init` | Started version control | `.git/` folder |
| `git add .` + `git commit -m "Initial commit"` | Saved the first snapshot | a commit inside `.git/` |
| `git branch -M main` | Renamed the main branch to `main` | — |
| `git remote add origin https://github.com/jatayu1/finpilot.git` | Linked my repo to GitHub | — |
| `git push -u origin main --force` | Uploaded everything to GitHub | the remote repo |

### 2b. Recurring — commands I run throughout the project

| Command | When | What it does |
|---------|------|--------------|
| `cd d:\finpilot\server` → `npm run dev` | Start the backend | Runs the API on **:4000** (auto-restarts on save via nodemon) |
| `cd d:\finpilot\client` → `npm run dev` | Start the frontend | Runs the React app on **:5175** |
| `git add .` | Save, step 1 | Stages my changes |
| `git commit -m "what I did"` | Save, step 2 | Records a snapshot |
| `git push` | Save, step 3 | Uploads it to GitHub |
| `psql -U postgres -c "\l"` | Anytime | Lists my databases (check `finpilot` is there) |
| `npm install <package>` | When I add a library | Installs it into the current folder's `node_modules` and records it in `package.json` |
| `npm run build` *(server/)* | Only before production | Compiles TypeScript → `dist/` (not needed in dev) |

### 2c. Situational — only if something goes wrong

| Command | When | What it does |
|---------|------|--------------|
| `$env:Path += ";C:\Program Files\PostgreSQL\18\bin"` | If `psql` says "not recognized" in a terminal opened *before* the PATH change | Adds psql to **just this** terminal session |

---

## 3. Files & folders — what each one is

### Root (`d:\finpilot`)
| File / folder | Created by | What it does |
|---------------|-----------|--------------|
| `.git/` | `git init` | Git's internal history database. Never edit by hand. |
| `.gitignore` | me | Lists files git should ignore (`node_modules`, `.env`, `dist`). |
| `docs/`, `README.md`, `IMPLEMENTATION_PLAN.md` | me (planning) | Design docs + the build plan. |
| `ai_usage.md`, `prompt-history.md` | me | College AI-declaration deliverables. |
| `CLAUDE.md` | me | My working-agreement notes (local-only). |
| `dev-notes.md` | me | **This file.** |
| `server/` | me | The backend project. |
| `client/` | Vite | The frontend project. |

### `server/`
| File / folder | Created by | What it does |
|---------------|-----------|--------------|
| `package.json` | `npm init` | Lists backend dependencies + my scripts (`dev`/`build`/`start`). |
| `package-lock.json` | `npm install` | The exact version of every installed package. |
| `node_modules/` | `npm install` | The actual package code (git-ignored). |
| `tsconfig.json` | me | TypeScript compiler settings (incl. the TypeORM decorator flags). |
| `nodemon.json` | me | Tells nodemon to watch `src/` and run `ts-node src/server.ts`. |
| `.env` | me | My real secrets/config (DB URL, JWT secret) — **git-ignored**. |
| `.env.example` | me | A no-secrets template of `.env` (committed, so others know what to set). |
| `src/` | me | My backend code, organised by layer: `config/`, `entities/`, `controllers/`, `services/`, `routes/`, `middlewares/`, `utils/`, `common/`, `app.ts`, `server.ts`. |
| `src/config/env.ts` | me | Loads `.env`, checks the important values exist, exports one typed `env` object. |
| `src/config/data-source.ts` | me | The one TypeORM connection to `finpilot`. `synchronize` auto-builds tables from my entity classes in dev. |
| `src/app.ts` | me | Creates the Express app: CORS, JSON parsing, and the `/api/health` route. Exports the app (doesn't start it). |
| `src/server.ts` | me | Entry point: connects to Postgres, then `app.listen(4000)`. This is what nodemon runs and what keeps the server alive. |
| `src/routes/health.routes.ts` | me | The health check route (relative path `/`), returning the standard envelope. Mounted at `/health` by `routes/index.ts` → `GET /api/health`. |
| `src/routes/index.ts` | me | The API router **aggregator** — lists every feature router under its prefix; mounted once at `/api` in `app.ts`. Add a new API here, not in `app.ts`. |
| `src/common/PaymentService.ts` | me | **Interface only** (a reserved "empty socket"): the payment contract. Real simulated version comes in M7; a real gateway could slot in later without changing callers. |
| `src/common/AIService.ts` | me | **Interface only** (reserved seam): the AI contract (categorise / summarise / answer). Not implemented in v1 — kept so adding AI later is additive. |

### `client/`
| File / folder | Created by | What it does |
|---------------|-----------|--------------|
| `package.json` / `package-lock.json` / `node_modules/` | Vite + npm | Same idea as the server's. |
| `vite.config.ts` | Vite | Vite settings (plugins, and where I'd set the dev-server port). |
| `index.html` | Vite | The single HTML page React mounts into. |
| `src/main.tsx` | Vite | Frontend entry point — starts React. |
| `src/App.tsx` | me | The app shell (header + main) + the M0 health-check panel (calls `/api/health`, shows loading/up/error). The reusable layout for real pages. |
| `src/index.css` | Vite → me | The **design system**: CSS-variable theme tokens (colors, spacing, radius) + reusable `.card`/`.badge` classes + the `.app` layout. Reused across the whole UI. |
| `src/components/Card.tsx` | me | Reusable card container component. |
| `src/services/api.ts` | me | The single axios instance (baseURL from `.env`); the whole frontend calls the API through it. Has a request-interceptor placeholder for attaching the JWT in M1. |
| `tsconfig*.json` | Vite | TypeScript settings for the frontend. |
| `eslint.config.js` | Vite | ESLint rules. |
| `.env` | me | `VITE_API_BASE_URL` — the backend URL the frontend calls. |

---

## 4. How to run the whole project (my daily routine)

1. Make sure **PostgreSQL** is running (it auto-starts with Windows).
2. **Terminal 1:** `cd d:\finpilot\server` → `npm run dev`  → backend on http://localhost:4000
3. **Terminal 2:** `cd d:\finpilot\client` → `npm run dev`  → frontend on http://localhost:5175
4. Open **http://localhost:5175** in the browser.
5. To save my work: `git add .` → `git commit -m "..."` → `git push`
