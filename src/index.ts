import { listen } from "@colyseus/tools";

import app from "./app.config.js";
import { connectDb } from "./db.js";
import { declareBadges } from "./badges.js";
import { installRoomReporter } from "./legion-room-reporter.js";

// Player-progress persistence (src/db.ts) connects before the room accepts
// players; connectDb() itself never throws or hangs (degrades to "no persistence").
await connectDb();

// Listens on PORT (or 2567).
await listen(app);
installRoomReporter(); // Open Rooms list on the Boxity page; no-op outside a Boxity deployment

// Game Ribbons: (re)declare the badge list; a no-op without Bloxity hosting's env.
void declareBadges();
