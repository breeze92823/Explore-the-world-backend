// Shows this server's live rooms in the "Open Rooms" list on the game's Boxity page.
// Every 2 s the pod posts a snapshot of its public rooms to the matchmaker's directory:
//   POST {MATCHMAKER_REPORT_URL}/{BLOXITY_GAME_ID}/rooms   Authorization: Bearer {BLOXITY_REPORT_TOKEN}
//   body { podName, players, rooms: [{ colyseusRoomId, name, clients, maxClients, locked, private, started, metadata }] }
// Best effort: the directory tolerates gaps, so errors are swallowed. A no-op outside a Boxity deployment
// (the env vars are only injected there), so local `npm start` and the tests are unaffected.
// Private rooms are never listed by Boxity. This game has one mode, so rooms need no `mode` metadata.
import { matchMaker } from "colyseus";

const INTERVAL_MS = 2000;

export function installRoomReporter(): void {
  const base = process.env.MATCHMAKER_REPORT_URL?.replace(/\/+$/, "");
  const token = process.env.BLOXITY_REPORT_TOKEN;
  const gameId = process.env.BLOXITY_GAME_ID;
  if (!base || !token || !gameId) return;
  const podName = process.env.POD_NAME || process.env.HOSTNAME || "";
  const url = `${base}/${encodeURIComponent(gameId)}/rooms`;

  async function tick() {
    try {
      const listings = await matchMaker.query({});
      const rooms = listings.map((r) => {
        const metadata = (r.metadata ?? {}) as Record<string, unknown>;
        return {
          colyseusRoomId: r.roomId,
          name: r.name,
          clients: r.clients,
          maxClients: r.maxClients,
          locked: !!r.locked,
          private: !!r.private,
          started: !!metadata.started,
          metadata,
        };
      });
      await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ podName, players: rooms.reduce((n, r) => n + r.clients, 0), rooms }),
        signal: AbortSignal.timeout(4_000),
      });
    } catch {
      // Best effort.
    }
  }

  void tick();
  setInterval(tick, INTERVAL_MS).unref();
}
