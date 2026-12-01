// Server-side leaderboard reports (hosted games): POST {BLOXITY_API_URL}/v1/leaderboards/hosted/{BLOXITY_GAME_ID}/report.
// The boards themselves ("flights", "stamps", "globes", "arcade", weekly "flights-week") are declared by the client with Legion.SDK.leaderboard.define().
// Without Bloxity hosting's env (BLOXITY_API_URL, BLOXITY_GAME_ID, BLOXITY_REPORT_TOKEN) this is a no-op.
import type { PlayerDoc } from "./db.js";

export async function reportScores(accountId: string, doc: Partial<PlayerDoc>): Promise<void> {
  const api = process.env.BLOXITY_API_URL;
  const id = process.env.BLOXITY_GAME_ID;
  const token = process.env.BLOXITY_REPORT_TOKEN;
  if (!api || !id || !token || !accountId) return;
  const userId = accountId.startsWith("legion_") ? accountId : `legion_${accountId}`;
  const scores: { board: string; userId: string; score: number }[] = [];
  if ((doc.flights ?? 0) > 0) scores.push({ board: "flights", userId, score: doc.flights as number });
  if ((doc.stamps?.length ?? 0) > 0) scores.push({ board: "stamps", userId, score: doc.stamps!.length });
  const globes = (doc.found ?? []).filter((id) => id.startsWith("g-")).length;
  if (globes > 0) scores.push({ board: "globes", userId, score: globes });
  const arcade = Math.max(0, ...Object.values(doc.best ?? {}));
  if (arcade > 0) scores.push({ board: "arcade", userId, score: arcade });
  if ((doc.week?.flights ?? 0) > 0) scores.push({ board: "flights-week", userId, score: doc.week!.flights });
  if (!scores.length) return;
  try {
    const res = await fetch(`${api.replace(/\/$/, "")}/v1/leaderboards/hosted/${encodeURIComponent(id)}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ scores }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.warn("[leaderboard] report ->", res.status);
  } catch (err) {
    console.warn("[leaderboard] report failed", err);
  }
}
