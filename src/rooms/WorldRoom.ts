import { Room, Client, CloseCode } from "colyseus";
import { WorldState, PlayerState } from "./schema/WorldState.js";
import { GUEST_ID_PREFIX, NAME_MAX, PFP_MAX_LEN, RECONNECT_SECONDS, ROOM_MAX_CLIENTS } from "../constants.js";
import { getPlayers, type PlayerDoc } from "../db.js";
import { sanitizeProgress } from "../sanitize.js";
import { applyAvatar, applyEmote, applyFlair, applyPose } from "../presence.js";
import { verifyAdReward } from "../ads.js";
import { reportScores } from "../leaderboard.js";
import { resolveIdentity } from "../identity.js";
import { awardEarned } from "../badges.js";

function sanitizeName(raw: unknown): string {
  return typeof raw === "string" ? raw.slice(0, NAME_MAX) : "";
}

function sanitizePfp(raw: unknown): string {
  return typeof raw === "string" && raw.length <= PFP_MAX_LEN && /^https?:\/\//i.test(raw) ? raw : "";
}

/**
 * Room every client joins via `client.joinOrCreate("world", { userId, username, pfp })`. Loads and
 * saves each signed-in player's progress (MongoDB, see db.ts) and relays the live roster (pose,
 * avatar) so players see each other in the airport. Client-authoritative: saves are only bounded
 * (sanitize.ts). Full rooms spill into a fresh one automatically (maxClients).
 */
export class WorldRoom extends Room<{ state: WorldState }> {
  state = new WorldState();
  maxClients = ROOM_MAX_CLIENTS;

  // sessionId -> user id (Bloxity id). Deliberately NOT part of WorldState. Guests have no entry.
  userIds = new Map<string, string>();

  // sessionIds that already got a progress/noProgress answer for their current identity.
  private identified = new Set<string>();
  // sessionIds whose current identity's save has been read: only these may write. A save sent
  // before the load answered would overwrite the stored progress with a fresh player's defaults.
  private loaded = new Set<string>();
  // sessionId -> the verified username older saves were keyed by (one-time migration, see loadProgress).
  private legacyIds = new Map<string, string>();
  // Last badge check per session, so a stream of saves hits the Bloxity API at most every 30 s.
  private badgeAt = new Map<string, number>();
  private adAt = new Map<string, number>();

  messages = {
    // Debounced push of the client's whole progress. Upserts, so a first save creates the document.
    saveProgress: async (client: Client, msg: unknown) => {
      const p = this.state.players.get(client.sessionId);
      const patch = sanitizeProgress(msg);
      if (!p || !patch || !this.loaded.has(client.sessionId)) return;

      const userId = this.userIds.get(client.sessionId);
      if (!userId) return;
      const players = getPlayers();
      if (!players) return; // Mongo unset/unreachable -- degrade silently
      try {
        await players.updateOne(
          { _id: userId },
          {
            // Display name comes from this connection's own PlayerState, not `msg`.
            $set: { ...patch, username: p.username || "Player", updatedAt: new Date() },
            $setOnInsert: { version: 1 },
          },
          { upsert: true },
        );
        const now = Date.now();
        if (now - (this.badgeAt.get(client.sessionId) ?? 0) > 30_000) {
          this.badgeAt.set(client.sessionId, now);
          void awardEarned(userId, patch);
          void reportScores(userId, patch);
        }
      } catch (err) {
        console.warn("[WorldRoom] saveProgress failed", err);
      }
    },
    // The sender's pose ~10x/s, relayed through the roster so everyone draws them (client remotePlayers.js).
    pose: (client: Client, msg: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p) applyPose(p, msg);
    },
    // Emote start/stop ({ id } / { id: "" }), relayed through the roster so the others play it too.
    emote: (client: Client, msg: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p) applyEmote(p, msg);
    },
    // A finished rewarded ad: the client sends Bloxity's rewardToken and only grants its coins once we confirm it.
    adReward: async (client: Client, msg: { token?: unknown }) => {
      const now = Date.now();
      if (now - (this.adAt.get(client.sessionId) ?? 0) < 5000) return client.send("adRewardResult", { ok: false });
      this.adAt.set(client.sessionId, now);
      const ok = await verifyAdReward(msg?.token);
      client.send("adRewardResult", { ok });
    },
    setAvatar: (client: Client, msg: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p) applyAvatar(p, msg);
    },
    // Frequent-flyer tier + name tag style + trail, relayed so the others draw them.
    setFlair: (client: Client, msg: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p) applyFlair(p, msg);
    },
    // Re-states identity after a login/logout that happens AFTER join (a guest who signs in
    // mid-session). The server answers with progress/noProgress for the new identity.
    identify: async (client: Client, msg: { username?: string; userId?: string; token?: string; pfp?: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      if (typeof msg?.username === "string") p.username = sanitizeName(msg.username);
      if (typeof msg?.pfp === "string") p.pfp = sanitizePfp(msg.pfp);
      if (typeof msg?.userId === "string") {
        // No writes until the new identity is verified and its save read.
        this.loaded.delete(client.sessionId);
        const id = await resolveIdentity(msg.userId, msg.token);
        if (this.state.players.get(client.sessionId) !== p) return; // left meanwhile
        this.setUserId(client, p, id.userId, id.legacyId);
      }
    },
  };

  async onJoin(client: Client, options?: { username?: string; userId?: string; token?: string; pfp?: string; pose?: unknown; avatar?: string; flair?: string }) {
    const p = new PlayerState();
    p.username = sanitizeName(options?.username);
    p.pfp = sanitizePfp(options?.pfp);
    // Presence from the join options, so the others draw the newcomer right away.
    applyPose(p, options?.pose);
    applyAvatar(p, options);
    applyFlair(p, options);
    this.state.players.set(client.sessionId, p);
    // The client-sent userId is only a claim: the Bloxity token decides (identity.ts).
    const id = await resolveIdentity(options?.userId, options?.token);
    if (this.state.players.get(client.sessionId) !== p) return; // left while verifying
    this.setUserId(client, p, id.userId, id.legacyId);
  }

  // A deliberate `room.leave()` closes with CONSENTED -- drop the player at once. Anything
  // else (WiFi blip, backgrounded tab) gets RECONNECT_SECONDS to reconnect with the same session.
  async onLeave(client: Client, code?: number) {
    if (code === CloseCode.CONSENTED) {
      void this.stampLastSeen(client.sessionId);
      this.forgetSession(client.sessionId);
      return;
    }
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      void this.stampLastSeen(client.sessionId);
      this.forgetSession(client.sessionId);
    }
  }

  // Server-clock "last seen" for a player who has really gone. Call before forgetSession.
  private async stampLastSeen(sessionId: string) {
    const userId = this.userIds.get(sessionId);
    const players = getPlayers();
    if (!userId || !players) return;
    try {
      await players.updateOne({ _id: userId }, { $set: { lastSeen: Date.now() } });
    } catch (err) {
      console.warn("[WorldRoom] stampLastSeen failed", err);
    }
  }

  private forgetSession(sessionId: string) {
    this.state.players.delete(sessionId);
    this.userIds.delete(sessionId);
    this.identified.delete(sessionId);
    this.loaded.delete(sessionId);
    this.legacyIds.delete(sessionId);
    this.badgeAt.delete(sessionId);
    this.adAt.delete(sessionId);
  }

  // Client-trusted Bloxity user id (guest ids are dropped, see GUEST_ID_PREFIX). A forged id can
  // only read/overwrite the SENDER's own save. Called from both onJoin and `identify`; answers
  // with progress / noProgress / serverError.
  private setUserId(client: Client, p: PlayerState, raw: string, legacyId?: string) {
    let userId = raw.slice(0, 128);
    if (userId.startsWith(GUEST_ID_PREFIX)) userId = "";
    const prev = this.userIds.get(client.sessionId) || "";
    // No change (e.g. a username-only identify) -- but the very first call must still answer.
    if (userId === prev && this.identified.has(client.sessionId)) return;
    this.identified.add(client.sessionId);
    if (legacyId) this.legacyIds.set(client.sessionId, legacyId);
    else this.legacyIds.delete(client.sessionId);
    this.loaded.delete(client.sessionId); // no writes until the new identity's save is read
    p.signedIn = !!userId;

    if (userId) {
      // Evict any OTHER live session already claiming this account, so one account never has
      // two Mongo writers.
      for (const [sid, uid] of this.userIds) {
        if (sid === client.sessionId || uid !== userId) continue;
        this.forgetSession(sid);
        const stale = this.clients.find((c) => c.sessionId === sid);
        if (stale) {
          try {
            stale.leave(CloseCode.CONSENTED);
          } catch {
            // Already gone.
          }
        }
      }
      this.userIds.set(client.sessionId, userId);
    } else {
      this.userIds.delete(client.sessionId);
    }

    void this.loadProgress(client, userId, p);
  }

  // Sends the saved doc to just this client ("progress"), or "noProgress" when there is nothing
  // to load (new account, guest, or Mongo unset). A failed read sends "serverError" and keeps
  // saving off, so a save that could not be read is never overwritten.
  private async loadProgress(client: Client, userId: string, p: PlayerState) {
    const players = getPlayers();
    let doc: PlayerDoc | null = null;
    if (userId && players) {
      try {
        doc = await players.findOne({ _id: userId });
        // Saves made before token verification were keyed by the (then client-claimed) username. The
        // username is verified now, so a verified account may take over its old save once.
        const legacy = this.legacyIds.get(client.sessionId);
        if (!doc && legacy && legacy !== userId) doc = await players.findOne({ _id: legacy });
      } catch (err) {
        console.warn("[WorldRoom] loadProgress failed", err);
        client.send("serverError", {});
        return;
      }
    }
    // The player may have left, or switched identity again, while the read was in flight.
    if (this.state.players.get(client.sessionId) !== p || (this.userIds.get(client.sessionId) ?? "") !== userId) return;

    this.loaded.add(client.sessionId);
    const now = Date.now();
    if (!doc) client.send("noProgress", { serverTime: now });
    else client.send("progress", { ...(sanitizeProgress(doc) ?? {}), serverTime: now });
  }
}
