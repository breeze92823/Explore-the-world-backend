# Explore the World — BACKEND (game server)

Frontend (3D client) lives at `../Explore-the-world` (`src/net.js`, `src/remotePlayers.js`). Colyseus + Mongo, originally ported from the Bowling Roll server (package name `bowling-roll-server` is a leftover).

- `npm start` (tsx watch, port 2567), `npm run build` (tsc -> `build/`), `npm test` (mocha + `@colyseus/testing`, Mongo faked via `__setPlayersForTest`; tests share one booted server, `test/server.ts`). Node >= 22.
- One room, `world` (`src/rooms/WorldRoom.ts`, client calls `joinOrCreate("world", { userId, username, pfp, pose, avatar })`). Client-authoritative: the server only bounds/sanitises saves (`src/sanitize.ts`). `src/db.ts` degrades to "no persistence" when `MONGODB_URI` is unset/unreachable; guests (`guest-` ids) are never saved. `/health` for Legion; `/monitor` and the playground are dev-only.
- The client keeps NO progress in the browser: this server's Mongo doc is the player's only save.
- Client -> server: `saveProgress` (whole snapshot, debounced client-side; ignored until the session's load answered), `identify` `{ userId, username, pfp }` (sign-in/out mid-session), `pose` `{ x, y, z, yaw, speed }` (~10/s), `setAvatar` `{ avatar }`. Server -> client (private): `progress` (saved doc), `noProgress` (new account / guest / no database: client keeps its fresh state and saves it), `serverError` (save unreadable: saving stays off). A second live session on the same account is evicted.
- Roster (`PlayerState`): `username`, `signedIn`, `pfp`, `x/y/z` (feet, metres; x > 500 = aircraft cabin), `yaw`, `speed`, `avatar`. Every client draws the others from it.
- Saved doc (`PlayerDoc`, client `game.snapshot()`): `coins`, `purchases { "<shopId>-<itemId>": n }`, `stamps [{ label, date }]`, `flights`, `playtime` (s), `lastSeen`. Coins only: nothing is sold for Gems/Robux (root CLAUDE.md).
- `src/constants.ts` bounds must cover the client's values. A contract change goes in both projects (header of the client's `src/net.js` documents the same contract).
- CI/CD: `.github/workflows/deploy.yml` tests on PRs and pushes to `main`/`dev`; pushes also build+push a GHCR image and deploy to Bloxity Legion, sending `roomSize` = `ROOM_MAX_CLIENTS` from `src/constants.ts`. Needs repo var/secret `LEGION_GAME_ID` (= `bowling-roll`, the registered slug) and secret `LEGION_DEPLOY_TOKEN`.
