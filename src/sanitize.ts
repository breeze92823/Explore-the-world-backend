import {
  COINS_MAX, PLAY_SECONDS_MAX, FLIGHTS_MAX, PURCHASE_KINDS_MAX, PURCHASE_COUNT_MAX, STAMPS_MAX, STAMP_TEXT_MAX, ID_PATTERN,
} from "./constants.js";
import type { PlayerDoc, SavedStamp } from "./db.js";

export function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
export const clampNum = (v: number, max: number) => Math.min(max, Math.max(0, v));
export const clampInt = (v: number, max: number) => Math.min(max, Math.max(0, Math.floor(v)));
function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
const isId = (v: unknown): v is string => typeof v === "string" && ID_PATTERN.test(v);

export function sanitizePurchases(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObject(raw)) return out;
  for (const [id, n] of Object.entries(raw)) {
    if (Object.keys(out).length >= PURCHASE_KINDS_MAX) break;
    if (isId(id) && finite(n)) out[id] = clampInt(n, PURCHASE_COUNT_MAX);
  }
  return out;
}

export function sanitizeStamps(raw: unknown): SavedStamp[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedStamp[] = [];
  for (const s of raw) {
    if (out.length >= STAMPS_MAX) break;
    if (!isObject(s) || typeof s.label !== "string" || !s.label) continue;
    out.push({ label: s.label.slice(0, STAMP_TEXT_MAX), date: typeof s.date === "string" ? s.date.slice(0, STAMP_TEXT_MAX) : "" });
  }
  return out;
}

// The game is client-authoritative: only shape and bounds are enforced, so a malformed payload can
// never corrupt the sender's own Mongo document (a forged number only affects the sender's save).
export function sanitizeProgress(raw: unknown): Partial<PlayerDoc> | null {
  if (!isObject(raw)) return null;
  const out: Partial<PlayerDoc> = {};
  if (finite(raw.coins)) out.coins = clampNum(raw.coins, COINS_MAX);
  if (finite(raw.flights)) out.flights = clampInt(raw.flights, FLIGHTS_MAX);
  if (finite(raw.playtime)) out.playtime = clampInt(raw.playtime, PLAY_SECONDS_MAX);
  if (finite(raw.lastSeen)) out.lastSeen = clampInt(raw.lastSeen, Date.now() + 10 * 60 * 1000);
  if (raw.purchases !== undefined) out.purchases = sanitizePurchases(raw.purchases);
  if (raw.stamps !== undefined) out.stamps = sanitizeStamps(raw.stamps);
  return out;
}
