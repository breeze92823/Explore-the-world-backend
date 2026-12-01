// Keep in step with the client's src/net.js by hand.
export const ROOM_MAX_CLIENTS = 50;

export const NAME_MAX = 64;
// Profile picture URL (Bloxity `pfp`), relayed so other players can draw it.
export const PFP_MAX_LEN = 512;
// Presence: the Bloxity avatar JSON relayed for the others to draw, and the pose bounds
// (metres; the airport is ~150 m wide, ~270 m deep, the cabin pocket sits at x = 1000).
export const AVATAR_MAX_LEN = 3000;
export const POSE_BOUNDS = { xy: 5000, speed: 2000 };

// Colyseus drops the whole connection for a WebSocket message above this (default 4 KB).
export const MAX_PAYLOAD_BYTES = 128 * 1024;

// How long a dropped connection (WiFi blip, backgrounded tab) may reconnect with the same session.
export const RECONNECT_SECONDS = 20;

// Upper bounds for saved values (generous ceilings, not game rules).
export const COINS_MAX = 1e12;
export const PLAY_SECONDS_MAX = 31_536_000; // ~1 year
export const FLIGHTS_MAX = 1e6;
// Shop purchases { itemId: count }: distinct kinds and per-item count.
export const PURCHASE_KINDS_MAX = 256;
export const PURCHASE_COUNT_MAX = 1e6;
// Passport stamps [{ label, date }].
export const STAMPS_MAX = 64;
export const STAMP_TEXT_MAX = 48;

// Shop item ids (client game.js uses the shop item id), slugs only.
export const ID_PATTERN = /^[A-Za-z0-9_-]{1,48}$/;

// The client's per-browser fallback id for players who are not signed in to Bloxity.
// Guests are never persisted.
export const GUEST_ID_PREFIX = "guest-";
