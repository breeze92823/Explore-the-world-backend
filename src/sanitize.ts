import {
  XP_MAX, STREAK_MAX, MISSIONS_MAX, MISSION_SEEN_MAX, FOUND_MAX, OWNED_MAX, SCORE_MAX, DAY_TEXT_MAX,
  COINS_MAX, PLAY_SECONDS_MAX, FLIGHTS_MAX, PURCHASE_KINDS_MAX, PURCHASE_COUNT_MAX, STAMPS_MAX, STAMP_TEXT_MAX, ID_PATTERN,
} from "./constants.js";
import type { PlayerDoc, SavedMission, SavedMissions, SavedStamp } from "./db.js";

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

const day = (v: unknown) => (typeof v === "string" && /^[0-9W-]{0,10}$/.test(v) ? v : "");

export function sanitizeIds(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const v of raw) {
    if (out.size >= max) break;
    if (isId(v)) out.add(v);
  }
  return [...out];
}

function sanitizeMissionList(raw: unknown): SavedMission[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedMission[] = [];
  for (const m of raw) {
    if (out.length >= MISSIONS_MAX) break;
    if (!isObject(m) || !isId(m.id)) continue;
    const e: SavedMission = { id: m.id, n: finite(m.n) ? clampInt(m.n, SCORE_MAX) : 0, c: m.c === true };
    if (m.s !== undefined) e.s = sanitizeIds(m.s, MISSION_SEEN_MAX);
    out.push(e);
  }
  return out;
}

export function sanitizeMissions(raw: unknown): SavedMissions | undefined {
  if (!isObject(raw)) return undefined;
  return { day: day(raw.day), d: sanitizeMissionList(raw.d), week: day(raw.week), w: sanitizeMissionList(raw.w) };
}

// { slug: slug } (equipped cosmetics) or { slug: number } (best scores), at most `max` keys.
function sanitizeSlots(raw: unknown, max: number, numbers: boolean): Record<string, any> {
  const out: Record<string, any> = {};
  if (!isObject(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (Object.keys(out).length >= max) break;
    if (!isId(k)) continue;
    if (numbers ? finite(v) : isId(v)) out[k] = numbers ? clampInt(v as number, SCORE_MAX) : v;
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
  if (isObject(raw.daily)) out.daily = { last: day(raw.daily.last), streak: finite(raw.daily.streak) ? clampInt(raw.daily.streak, STREAK_MAX) : 0 };
  if (raw.missions !== undefined) {
    const m = sanitizeMissions(raw.missions);
    if (m) out.missions = m;
  }
  if (finite(raw.missionsDone)) out.missionsDone = clampInt(raw.missionsDone, SCORE_MAX);
  if (finite(raw.xp)) out.xp = clampInt(raw.xp, XP_MAX);
  if (raw.found !== undefined) out.found = sanitizeIds(raw.found, FOUND_MAX);
  if (raw.owned !== undefined) out.owned = sanitizeIds(raw.owned, OWNED_MAX);
  if (raw.equipped !== undefined) out.equipped = sanitizeSlots(raw.equipped, 8, false);
  if (raw.best !== undefined) out.best = sanitizeSlots(raw.best, 8, true);
  if (isObject(raw.week)) out.week = { id: day(raw.week.id), flights: finite(raw.week.flights) ? clampInt(raw.week.flights, FLIGHTS_MAX) : 0 };
  return out;
}
