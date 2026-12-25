import { DAILY_LIMITS, getIpUsage, type DailyRoute } from "@/server/usage";
import { rateLimited } from "@/server/ratelimit";

// User ko uska apna aaj ka quota dikhane ke liye. IP header se aati hai —
// user khud guess nahi kar sakta, server uski asli IP pehchanta hai (Vercel pe x-forwarded-for).
export async function GET(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`usage:${ip}`, 30)) {
    return Response.json({ error: "Bahut zyada requests" }, { status: 429 });
  }

  const routes = Object.keys(DAILY_LIMITS) as DailyRoute[];
  let counts: Record<string, number> = {};
  try {
    counts = await getIpUsage(ip);
  } catch {
    counts = {};
  }

  const usage = Object.fromEntries(
    routes.map((r) => [r, { used: counts[r] ?? 0, limit: DAILY_LIMITS[r].perIp }])
  );
  return Response.json({ usage });
}
