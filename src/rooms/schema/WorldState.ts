import { schema, t, type SchemaType } from "@colyseus/schema";

// The live roster: who is in the airport. Durable progress lives in Mongo (src/db.ts).
export const PlayerState = schema(
  {
    username: t.string().default(""), // client-reported Bloxity displayName/username, not validated
    signedIn: t.boolean().default(false), // has a Bloxity id: only signed-in players are saved
    pfp: t.string().default(""), // Bloxity profile picture URL ("" = none)
    // Presence (presence.ts, `pose` / `setAvatar`): what the others draw in the world.
    x: t.float64().default(0), // feet position, metres (x > 500 = inside the aircraft cabin)
    y: t.float64().default(0),
    z: t.float64().default(0),
    yaw: t.float32().default(0), // heading, rad
    speed: t.float32().default(0), // m/s, for the walk animation
    avatar: t.string().default(""), // Bloxity look JSON, "" = default
    emote: t.string().default(""), // Bloxity emote id being played ("" = none), see presence.ts applyEmote
    flair: t.string().default(""), // "<tier>.<tag>.<trail>" cosmetics (presence.ts applyFlair), "" = none
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const WorldState = schema(
  {
    players: t.map(PlayerState), // keyed by sessionId
  },
  "WorldState",
);
export type WorldState = SchemaType<typeof WorldState>;
