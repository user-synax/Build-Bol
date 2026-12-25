import { z } from "zod";
import { textToSpeech, SarvamError } from "@/server/sarvam";
import { LANGUAGE_VALUES } from "@/server/schemas";
import { rateLimited } from "@/server/ratelimit";
import { DAILY_LIMITS, withinDailyBudget } from "@/server/usage";

const bodySchema = z.object({
  text: z.string().trim().min(1).max(2500),
  language: z.enum(LANGUAGE_VALUES),
});

// Reel-specific personas (Bulbul docs): Hindi/Hinglish ke liye sunny_hi_reels,
// English ke liye sunny_en_social. Ads persona ke mukable reels energy sahi lagti hai.
const VOICE_BY_LANGUAGE = {
  hinglish: { code: "hi-IN", speaker: "sunny_hi_reels" },
  hindi: { code: "hi-IN", speaker: "sunny_hi_reels" },
  english: { code: "en-IN", speaker: "sunny_en_social" },
} as const;

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`voice:${ip}`, 30)) {
    return Response.json({ error: "Bahut zyada requests — thoda ruk ke try karo" }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const voice = VOICE_BY_LANGUAGE[parsed.data.language];
  if (!(await withinDailyBudget("voice", ip, DAILY_LIMITS.voice.perIp, DAILY_LIMITS.voice.global))) {
    return Response.json(
      { error: "Aaj ka free quota khatm ho gaya hai — kal dobara try karo." },
      { status: 429 }
    );
  }
  try {
    const { audio } = await textToSpeech(parsed.data.text, voice.code, voice.speaker);
    return new Response(new Uint8Array(audio), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof SarvamError) {
      return Response.json({ error: `Voiceover fail (${err.status})` }, { status: 502 });
    }
    return Response.json({ error: "Voiceover fail ho gaya" }, { status: 502 });
  }
}
