// Game Ribbons (Bloxity badges). Declared once at start-up, awarded from here only: the client never decides.
// Needs the env Bloxity hosting injects (BLOXITY_API_URL, BLOXITY_GAME_ID, BLOXITY_REPORT_TOKEN); without
// them every call is a no-op (local dev). Badges pay no Gems or XP.
import type { PlayerDoc } from "./db.js";

interface Badge {
  key: string; // permanent
  name: string;
  description: string;
  icon: string;
  rarity: "common" | "uncommon" | "rare" | "epic" | "legendary";
  earned: (d: Partial<PlayerDoc>) => boolean;
}

const stamps = (d: Partial<PlayerDoc>) => d.stamps?.length ?? 0;
const bought = (d: Partial<PlayerDoc>) => Object.values(d.purchases ?? {}).reduce((a, n) => a + (n > 0 ? 1 : 0), 0);

export const BADGES: Badge[] = [
  { key: "first-flight", name: "First Flight", description: "Take off for the first time.", icon: "✈️", rarity: "common", earned: (d) => (d.flights ?? 0) >= 1 },
  { key: "frequent-flyer", name: "Frequent Flyer", description: "Complete 5 flights.", icon: "🛫", rarity: "uncommon", earned: (d) => (d.flights ?? 0) >= 5 },
  { key: "jet-setter", name: "Jet Setter", description: "Complete 25 flights.", icon: "🌍", rarity: "epic", earned: (d) => (d.flights ?? 0) >= 25 },
  { key: "stamp-collector", name: "Stamp Collector", description: "Collect 3 passport stamps.", icon: "🛂", rarity: "uncommon", earned: (d) => stamps(d) >= 3 },
  { key: "world-traveller", name: "World Traveller", description: "Collect 6 passport stamps.", icon: "🗺️", rarity: "rare", earned: (d) => stamps(d) >= 6 },
  { key: "souvenir-shopper", name: "Souvenir Shopper", description: "Buy something in an airport shop.", icon: "🛍️", rarity: "common", earned: (d) => bought(d) >= 1 },
  { key: "big-spender", name: "Big Spender", description: "Buy 5 different things.", icon: "💳", rarity: "rare", earned: (d) => bought(d) >= 5 },
];

const base = () => {
  const api = process.env.BLOXITY_API_URL;
  const id = process.env.BLOXITY_GAME_ID;
  const token = process.env.BLOXITY_REPORT_TOKEN;
  return api && id && token ? { url: `${api.replace(/\/$/, "")}/v1/game-badges/hosted/${encodeURIComponent(id)}`, token } : null;
};

async function post(path: string, body: unknown): Promise<unknown> {
  const b = base();
  if (!b) return null;
  const res = await fetch(`${b.url}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${b.token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

// Sends the FULL badge list (max 50, keys permanent). Call once after the room is listening.
export async function declareBadges(): Promise<void> {
  try {
    await post("declare", { badges: BADGES.map(({ key, name, description, icon, rarity }) => ({ key, name, description, icon, rarity })) });
  } catch (err) {
    console.warn("[badges] declare failed", err);
  }
}

// Awards every badge this save has earned (Bloxity ignores ones the player already owns). `accountId` is
// the verified Bloxity user id; the API wants it as `legion_<id>`.
export async function awardEarned(accountId: string, doc: Partial<PlayerDoc>): Promise<void> {
  if (!base() || !accountId) return;
  const userId = accountId.startsWith("legion_") ? accountId : `legion_${accountId}`;
  const awards = BADGES.filter((b) => b.earned(doc)).map((b) => ({ userId, key: b.key }));
  if (!awards.length) return;
  try {
    await post("award", { awards });
  } catch (err) {
    console.warn("[badges] award failed", err);
  }
}
