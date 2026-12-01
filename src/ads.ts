// Rewarded-ad verification. The client only gets its coins after the server confirms the ad really
// finished: POST {BLOXITY_API_URL}/v1/ads/reward/verify { gameSlug, rewardToken } -> { valid }.
// Tokens are single-use and valid 5 minutes on Bloxity's side; we also remember the ones we saw.
// Local dev has no BLOXITY_API_URL, so there any token counts (Bloxity's preview ads are test ads anyway).
const GAME_SLUG = process.env.BLOXITY_GAME_ID || "explore-the-world";
const seen = new Set<string>();

export async function verifyAdReward(token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !token || token.length > 2048 || seen.has(token)) return false;
  seen.add(token);
  if (seen.size > 5000) seen.delete(seen.values().next().value as string);
  const api = process.env.BLOXITY_API_URL;
  if (!api) return true;
  try {
    const res = await fetch(`${api.replace(/\/$/, "")}/v1/ads/reward/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameSlug: GAME_SLUG, rewardToken: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { valid?: boolean };
    return body?.valid === true;
  } catch (err) {
    console.warn("[ads] verify failed", err);
    return false;
  }
}
