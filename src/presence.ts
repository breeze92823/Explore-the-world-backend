import { AVATAR_MAX_LEN, FLAIR_PATTERN, POSE_BOUNDS } from "./constants.js";
import type { PlayerState } from "./rooms/schema/WorldState.js";

// Presence: what the other clients need to draw a player in the airport (client remotePlayers.js).
// Relayed through the roster as sent, only bounded: cosmetic and client-authoritative.
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// `pose` { x, y, z, yaw, speed }: feet position (m), heading (rad), speed (m/s).
export function applyPose(p: PlayerState, msg: unknown): void {
  if (!msg || typeof msg !== "object") return;
  const m = msg as Record<string, unknown>;
  const b = POSE_BOUNDS;
  if (finite(m.x)) p.x = clamp(m.x, -b.xy, b.xy);
  if (finite(m.y)) p.y = clamp(m.y, -b.xy, b.xy);
  if (finite(m.z)) p.z = clamp(m.z, -b.xy, b.xy);
  if (finite(m.yaw)) p.yaw = Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw));
  if (finite(m.speed)) p.speed = clamp(m.speed, 0, b.speed);
}

// `emote` { id }: the Bloxity catalogue id (24-char hex string) of the emote this player is playing, "" = stopped.
// Only a plain id is relayed; the others fetch the clip from Bloxity themselves.
export function applyEmote(p: PlayerState, msg: unknown): void {
  const id = (msg as { id?: unknown })?.id;
  if (id === "" || id === null || id === undefined) p.emote = "";
  else if (typeof id === "string" && /^[A-Za-z0-9]{1,32}$/.test(id)) p.emote = id;
}

// `setAvatar` { avatar }: the Bloxity look as an opaque JSON string ("" = default), length-capped.
export function applyAvatar(p: PlayerState, msg: unknown): void {
  const a = (msg as { avatar?: unknown })?.avatar;
  if (typeof a === "string" && a.length <= AVATAR_MAX_LEN) p.avatar = a;
}

// `setFlair` { flair }: "<tier>.<tag>.<trail>" (frequent-flyer tier, name tag style, footstep trail), slugs only.
// Cosmetic: the others colour this player's name tag and draw the trail from it.
export function applyFlair(p: PlayerState, msg: unknown): void {
  const f = (msg as { flair?: unknown })?.flair;
  if (typeof f === "string" && FLAIR_PATTERN.test(f)) p.flair = f;
}
