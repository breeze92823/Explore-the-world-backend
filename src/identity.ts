// Server-side identity: the client's `userId` is never trusted. A signed-in player sends the Bloxity JWT
// (Legion.SDK.auth.getToken()) and we ask Bloxity who it belongs to
// (POST {BLOXITY_API_URL}/v1/auth/game-token/verify). No token or a rejected token means guest.
//
// Local dev has no BLOXITY_API_URL (Bloxity hosting injects it), so there the claimed id is used as is
// to keep `npm start` and the tests working without a Bloxity account.
export interface Identity {
  userId: string; // "" = guest
  legacyId?: string; // the verified username: older saves were keyed by it (see WorldRoom.loadProgress)
  verified: boolean;
}

const GAME_SLUG = process.env.BLOXITY_GAME_ID || "explore-the-world";

export async function resolveIdentity(claimedId: unknown, token: unknown): Promise<Identity> {
  const claimed = typeof claimedId === "string" ? claimedId : "";
  const api = process.env.BLOXITY_API_URL;
  if (!api) return { userId: claimed, verified: false };
  if (typeof token !== "string" || !token || token.length > 4096) return { userId: "", verified: false };
  try {
    const res = await fetch(`${api.replace(/\/$/, "")}/v1/auth/game-token/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ gameSlug: GAME_SLUG }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { userId: "", verified: false };
    const body = (await res.json()) as { valid?: boolean; user?: { _id?: string; username?: string } };
    const id = body?.user?._id;
    if (body?.valid === false || typeof id !== "string" || !id) return { userId: "", verified: false };
    return { userId: id, legacyId: typeof body.user?.username === "string" ? body.user.username : undefined, verified: true };
  } catch (err) {
    console.warn("[identity] token verification failed", err);
    return { userId: "", verified: false };
  }
}
