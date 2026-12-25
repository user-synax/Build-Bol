import { transcribeAudio, SarvamError } from "@/server/sarvam";
import { rateLimited } from "@/server/ratelimit";
import { DAILY_LIMITS, withinDailyBudget } from "@/server/usage";

// Max 30s audio (Saaras REST limit) — recorder UI bhi 30s par rokta hai.
export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`transcribe:${ip}`, 20)) {
    return Response.json({ error: "Bahut zyada requests — thoda ruk ke try karo" }, { status: 429 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ error: "Audio file bhejo (field name: file)" }, { status: 400 });
  }

  if (!(await withinDailyBudget("transcribe", ip, DAILY_LIMITS.transcribe.perIp, DAILY_LIMITS.transcribe.global))) {
    return Response.json(
      { error: "Aaj ka free quota khatm ho gaya hai — kal dobara try karo." },
      { status: 429 }
    );
  }

  try {
    // codemix: Hinglish ke liye best; BuildBol proper noun sahi sunne ke liye keyterm
    const { transcript, languageCode } = await transcribeAudio(file, file.name, {
      mode: "codemix",
      keyterms: ["BuildBol"],
    });
    return Response.json({ transcript, languageCode });
  } catch (err) {
    if (err instanceof SarvamError) {
      return Response.json({ error: `Transcription fail (${err.status})` }, { status: 502 });
    }
    return Response.json({ error: "Transcription fail ho gayi" }, { status: 502 });
  }
}
