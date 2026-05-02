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
- **Client → Server**: `join_room({roomId, playerName})`, `start_game`, `roll_dice`
- **Server → Client**: `room_state` (full state broadcast), `roll_result` (dice details), `error`

### Important: socket.io bundling
Socket.io cannot be served via `/api/socket.io/socket.io.js` when bundled with esbuild (internal path resolution breaks). The client bundle is copied to `artifacts/snakes-and-ladders/public/socket.io.min.js` and referenced directly in the HTML.
