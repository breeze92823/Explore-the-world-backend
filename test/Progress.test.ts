import assert from "assert";
import type { ColyseusTestServer } from "@colyseus/testing";

import type appConfig from "../src/app.config.js";
import { WorldState } from "../src/rooms/schema/WorldState.js";
import { __setPlayersForTest } from "../src/db.js";
import { fakePlayers, sleep } from "./fakePlayers.js";
import { testServer } from "./server.js";

describe("progress", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;
  before(async () => (colyseus = await testServer()));
  beforeEach(async () => await colyseus.cleanup());
  afterEach(() => __setPlayersForTest(null));

  it("sends a saved player their progress and saves what they send back", async () => {
    const fake = fakePlayers([{ _id: "u1", coins: 500, purchases: { latte: 2 }, stamps: [{ label: "North Pole", date: "Today" }], version: 1, updatedAt: new Date() }]);
    __setPlayersForTest(fake);
    const room = await colyseus.createRoom<WorldState>("world", {});
    const c = await colyseus.connectTo(room, { userId: "u1", username: "Ann" });
    let got: any = null;
    c.onMessage("progress", (m: any) => (got = m));
    fake.release();
    await sleep(150);
    assert.strictEqual(got?.coins, 500);
    assert.deepStrictEqual(got?.purchases, { latte: 2 });
    assert.strictEqual(got?.stamps?.[0]?.label, "North Pole");

    c.send("saveProgress", { coins: 320, purchases: { latte: 3, "bad id!": 1 }, flights: 1.9, hack: 1 });
    await sleep(150);
    const doc = fake.docs.get("u1")! as any;
    assert.strictEqual(doc.coins, 320);
    assert.deepStrictEqual(doc.purchases, { latte: 3 });
    assert.strictEqual(doc.flights, 1);
    assert.strictEqual(doc.username, "Ann");
    assert.ok(!("hack" in doc));
  });

  it("creates a new account's save and never saves a guest", async () => {
    const fake = fakePlayers();
    __setPlayersForTest(fake);
    const room = await colyseus.createRoom<WorldState>("world", {});
    const c = await colyseus.connectTo(room, { userId: "new1" });
    let none = false;
    c.onMessage("noProgress", () => (none = true));
    fake.release();
    await sleep(150);
    assert.ok(none);
    c.send("saveProgress", { coins: 10 });
    await sleep(150);
    assert.strictEqual(fake.docs.get("new1")?.coins, 10);

    const guest = await colyseus.connectTo(room, { userId: "guest-abc" });
    guest.onMessage("noProgress", () => {});
    await sleep(150);
    guest.send("saveProgress", { coins: 99 });
    await sleep(150);
    assert.strictEqual(fake.docs.size, 1, "a guest is never written");
    assert.strictEqual(room.state.players.get(guest.sessionId)?.signedIn, false);
  });

  it("loads the new identity when a guest signs in mid-session", async () => {
    const fake = fakePlayers([{ _id: "u2", coins: 42, version: 1, updatedAt: new Date() }]);
    __setPlayersForTest(fake);
    const room = await colyseus.createRoom<WorldState>("world", {});
    const c = await colyseus.connectTo(room, { userId: "guest-x" });
    let got: any = null;
    c.onMessage("noProgress", () => {});
    c.onMessage("progress", (m: any) => (got = m));
    fake.release();
    await sleep(150);
    c.send("identify", { userId: "u2", username: "Bea" });
    await sleep(150);
    assert.strictEqual(got?.coins, 42);
    assert.strictEqual(room.state.players.get(c.sessionId)?.signedIn, true);
  });

  it("keeps saving off when the save could not be read", async () => {
    const fake = fakePlayers([{ _id: "u3", coins: 1e9, version: 1, updatedAt: new Date() }]);
    (fake as any).findOne = async () => {
      await fake.gate;
      throw new Error("down");
    };
    __setPlayersForTest(fake);
    const room = await colyseus.createRoom<WorldState>("world", {});
    const c = await colyseus.connectTo(room, { userId: "u3" });
    let failed = false;
    c.onMessage("serverError", () => (failed = true));
    fake.release();
    await sleep(150);
    assert.ok(failed);
    c.send("saveProgress", { coins: 0 });
    await sleep(150);
    assert.strictEqual(fake.docs.get("u3")!.coins, 1e9, "the unread save is never overwritten");
  });
});

describe("presence", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;
  before(async () => (colyseus = await testServer()));
  beforeEach(async () => await colyseus.cleanup());

  it("relays a bounded pose and avatar through the roster", async () => {
    const room = await colyseus.createRoom<WorldState>("world", {});
    const a = await colyseus.connectTo(room, { username: "Ann", pose: { x: 1, y: 0, z: 2, yaw: 0.5, speed: 3 } });
    a.onMessage("noProgress", () => {});
    await sleep(100);
    const p = room.state.players.get(a.sessionId)!;
    assert.strictEqual(p.x, 1);
    assert.strictEqual(p.z, 2);

    a.send("pose", { x: 1e9, y: -3, z: -40, yaw: 7, speed: -5 });
    a.send("setAvatar", { avatar: "{\"a\":1}" });
    await sleep(100);
    assert.strictEqual(p.x, 5000, "x is clamped");
    assert.strictEqual(p.z, -40);
    assert.ok(Math.abs(p.yaw) <= Math.PI + 1e-6, "yaw is wrapped");
    assert.strictEqual(p.speed, 0);
    assert.strictEqual(p.avatar, "{\"a\":1}");
  });
});

describe("engagement save fields", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;
  before(async () => (colyseus = await testServer()));
  beforeEach(async () => await colyseus.cleanup());
  afterEach(() => __setPlayersForTest(null));

  it("bounds daily, missions, xp, globes, cosmetics, scores and the weekly count", async () => {
    const fake = fakePlayers();
    __setPlayersForTest(fake);
    const room = await colyseus.createRoom<WorldState>("world", {});
    const c = await colyseus.connectTo(room, { userId: "e1", flair: "gold.tag-star.trail-snow" });
    c.onMessage("noProgress", () => {});
    fake.release();
    await sleep(150);
    assert.strictEqual(room.state.players.get(c.sessionId)?.flair, "gold.tag-star.trail-snow");
    c.send("saveProgress", {
      daily: { last: "2026-12-01", streak: 3.7 },
      missions: { day: "2026-12-01<script>", d: [{ id: "fly1", n: 1, c: true }, { id: "bad id", n: 1 }], week: "2026-W49", w: [{ id: "cities3", n: 2, c: false, s: ["NPL", "CDG", "x y"] }] },
      missionsDone: 4, xp: -10, found: ["g-air-1", "g-air-1", "<b>"], owned: ["bag-candy"], equipped: { bag: "bag-candy", trail: "nope nope" },
      best: { snow: 14, tap: "x" }, week: { id: "2026-W49", flights: 2 },
    });
    c.send("setFlair", { flair: "<img>" });
    await sleep(150);
    const doc = fake.docs.get("e1")! as any;
    assert.deepStrictEqual(doc.daily, { last: "2026-12-01", streak: 3 });
    assert.strictEqual(doc.missions.day, "", "a malformed day is dropped");
    assert.deepStrictEqual(doc.missions.d, [{ id: "fly1", n: 1, c: true }]);
    assert.deepStrictEqual(doc.missions.w[0].s, ["NPL", "CDG"]);
    assert.strictEqual(doc.xp, 0);
    assert.deepStrictEqual(doc.found, ["g-air-1"]);
    assert.deepStrictEqual(doc.equipped, { bag: "bag-candy" });
    assert.deepStrictEqual(doc.best, { snow: 14 });
    assert.deepStrictEqual(doc.week, { id: "2026-W49", flights: 2 });
    assert.strictEqual(room.state.players.get(c.sessionId)?.flair, "gold.tag-star.trail-snow", "bad flair ignored");
  });
});
