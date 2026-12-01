import { MongoClient, type Collection } from "mongodb";

// Bloxity Legion hosting injects MONGODB_URI per game+channel -- an isolated database with
// scoped credentials. A local `npm start` normally has no Mongo reachable, so a missing or
// unreachable URI must degrade to "no persistence" rather than crash the room.

// The persisted client state (what `saveProgress` carries, see sanitize.ts). The client keeps
// nothing in the browser: this document is the player's only save.
export interface PlayerDoc {
  _id: string; // Bloxity user id -- see WorldRoom.ts (guests are never saved)
  username?: string; // display name as of the last save
  coins?: number; // the HUD coin chip (the only currency)
  purchases?: Record<string, number>; // shop item id -> times bought
  stamps?: SavedStamp[]; // passport stamps
  flights?: number; // completed take-offs
  playtime?: number; // s with the game visible
  lastSeen?: number; // epoch ms of the last activity
  // Engagement (client src/progress.js); all optional, older saves simply lack them.
  daily?: { last: string; streak: number }; // last claimed UTC day + login streak
  missions?: SavedMissions; // today's + this week's missions
  missionsDone?: number; // missions claimed, ever
  xp?: number; // frequent-flyer points (tier = Bronze/Silver/Gold/Platinum)
  found?: string[]; // snow globe + postcard ids collected
  owned?: string[]; // cosmetic ids bought with coins
  equipped?: Record<string, string>; // slot (bag | trail | tag) -> cosmetic id
  best?: Record<string, number>; // seat-screen game -> best score
  week?: { id: string; flights: number }; // flights this ISO week (weekly leaderboard)
  version: number;
  updatedAt: Date;
}

export interface SavedMission {
  id: string;
  n: number; // progress
  c: boolean; // reward claimed
  s?: string[]; // distinct values seen (e.g. cities), for "different" missions
}
export interface SavedMissions {
  day: string;
  d: SavedMission[];
  week: string;
  w: SavedMission[];
}

export interface SavedStamp {
  label: string;
  date: string;
}

let client: MongoClient | null = null;
let players: Collection<PlayerDoc> | null = null;

export async function connectDb(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn("[db] MONGODB_URI not set -- player progress will not persist");
    return;
  }
  try {
    client = new MongoClient(uri);
    await client.connect();
    // No dbName passed to .db() -- the injected URI already points at this game+channel's database.
    players = client.db().collection<PlayerDoc>("players");
    console.log("[db] connected to MongoDB");
  } catch (err) {
    console.warn("[db] connect failed -- player progress will not persist:", err);
    client = null;
    players = null;
  }
}

// Null whenever Mongo is unset/unreachable -- every caller must treat that as "skip persistence".
export function getPlayers(): Collection<PlayerDoc> | null {
  return players;
}

// Test-only seam: exercise the save/load logic against an in-memory fake collection.
export function __setPlayersForTest(fake: Collection<PlayerDoc> | null): void {
  players = fake;
}
