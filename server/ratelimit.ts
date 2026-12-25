// shortcut: in-memory per-instance limit, hackathon ke liye kaafi hai.
// Upgrade to Redis/Upstash when routes go beyond a single instance.

const hits = new Map<string, number[]>();

export function rateLimited(key: string, limit = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}
