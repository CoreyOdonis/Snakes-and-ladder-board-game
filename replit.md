# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5 + Socket.io 4 (real-time multiplayer)
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (ESM bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Artifacts

### Snakes and Ladders (`artifacts/snakes-and-ladders`, preview `/`)
Real-time online multiplayer Snakes & Ladders game.

- **Frontend**: Vite static site (HTML/CSS/JS), served at `/`
- **Files**: `index.html`, `public/styles.css`, `public/script.js`, `public/socket.io.min.js`
- **Screens**: Join/Create Room → Waiting Room → Game
- **Socket.io client**: Bundled locally at `public/socket.io.min.js` (copied from api-server node_modules)

### API Server (`artifacts/api-server`, preview `/api`)
Express + Socket.io backend.

- **Socket.io path**: `/api/socket.io` (proxied from `/api` route)
- **Game logic**: `src/game/logic.ts` — rooms, snake/ladder rules, turn management
- **Socket events**: `src/game/socket.ts` — join_room, start_game, roll_dice, disconnect
- **HTTP server**: `src/index.ts` creates `http.createServer(app)` and attaches Socket.io

### Socket Event Contract
- **Client → Server**: `join_room({roomId, playerName, country?})`, `start_game`, `roll_dice`, `join_tournament`, `create_tournament`
- **Server → Client**: `room_state` (full state broadcast), `roll_result` (dice details), `error`, `leaderboard_update`

### Identity & Sessions
- **Session token**: UUID stored in `localStorage` under key `sal_session_token`, 90-day TTL
- **Login flow (no password)**: `POST /api/auth/login {username, country?}` → upsert user, create session, return `{token, user}`
- **Session restore**: on page load `GET /api/auth/me` with `Authorization: Bearer <token>` → returns user or 401
- **Logout**: `POST /api/auth/logout` → deletes session row, clears localStorage
- **Profile bar**: shown in join card when logged in — avatar initial circle, username, XP, wins, Logout button
- **Guest nudge**: shown when not logged in — "Save your stats across sessions" + "Create Profile" button
- **Locked input**: when logged in, name input is read-only with amber tint; country is pre-filled from profile

### Leaderboard & Persistence (`artifacts/api-server/src/lib/sqlite.ts`)
- **DB**: SQLite via `better-sqlite3`, stored at `artifacts/api-server/data/leaderboard.db`
- **Tables**: `users` (id, username, avatar, country, xp, wins, gamesPlayed, createdAt) + `leaderboard` (top-10 conditional, rankScore = wins*100 + xp)
- **XP awards**: winner +50 XP, participants +10 XP each
- **Conditional top-10**: insert if <10 entries; update if already in leaderboard; displace lowest if ranked higher
- **REST routes**: `GET /api/leaderboard`, `POST /api/user/create`, `POST /api/game/result`
- **Leaderboard columns**: Rank | Avatar+Name | Country | Wins | XP | Win%
- **Country select**: 80+ countries (African + world) on join screen, shared between Quick Game and Tournament modes

### Tournament Mode
- Single-elimination brackets for 4 or 8 players
- State in-memory Maps (`tournaments`, `matchRooms`) in `src/game/socket.ts`
- Bracket screen with real-time updates via `tournament_state` events

### Important: socket.io bundling
Socket.io cannot be served via `/api/socket.io/socket.io.js` when bundled with esbuild (internal path resolution breaks). The client bundle is copied to `artifacts/snakes-and-ladders/public/socket.io.min.js` and referenced directly in the HTML.
