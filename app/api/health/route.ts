import { listEntries } from "@/server/journey";
import { rateLimited } from "@/server/ratelimit";

// Deploy ke baad env verify karne ke liye: /api/health kholo aur dekho sab true hai ya nahi.
// Keys ke values kabhi expose nahi hote, sirf present hai ya nahi.
export async function GET(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`health:${ip}`, 60)) {
    return Response.json({ error: "Bahut zyada requests" }, { status: 429 });
  }

  let mongo = false;
  let journeyEntries: number | null = null;
  try {
    journeyEntries = (await listEntries()).length;
    mongo = true;
  } catch {
    mongo = false;
  }

  const sarvamKey = !!process.env.SARVAM_API_KEY;
  return Response.json({
    ok: mongo && sarvamKey,
    sarvamKey,
    githubToken: !!process.env.GITHUB_TOKEN,
    mongo,
    journeyEntries,
  });
}
