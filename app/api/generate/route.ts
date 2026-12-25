import { z } from "zod";
import { chatCompletion, SarvamError, type ChatMessage } from "@/server/sarvam";
import { buildGenerateMessages } from "@/server/prompts";
import {
  generateOutputSchema,
  LANGUAGE_VALUES,
  type CommitSummaryInput,
  type GenerateOutput,
  type OutputLanguage,
} from "@/server/schemas";
import { rateLimited } from "@/server/ratelimit";
import { DAILY_LIMITS, withinDailyBudget } from "@/server/usage";

const bodySchema = z.object({
  summary: z.object({
    repo: z.string(),
    date: z.string(),
    totals: z
      .object({
        commits: z.number(),
        filesChanged: z.number(),
        additions: z.number(),
        deletions: z.number(),
      })
      .optional(),
    commits: z.array(
      z.object({
        message: z.string(),
        additions: z.number(),
        deletions: z.number(),
        files: z.array(z.object({ filename: z.string() })).optional(),
      })
    ),
  }),
  transcript: z.string().trim().min(1),
  language: z.enum(LANGUAGE_VALUES),
});

// Scene duration voiceText ke words se estimate (~340ms/word ≈ Bulbul pace 1.0).
// Asli duration Day-3 par Bulbul audio se sync hogi.
function withEstimatedDurations(out: GenerateOutput): GenerateOutput {
  return {
    ...out,
    scenes: out.scenes.map((s) => ({
      ...s,
      durationMs: Math.max(2000, s.voiceText.trim().split(/\s+/).length * 340),
    })),
  };
}

async function generateOnce(messages: ChatMessage[]): Promise<GenerateOutput> {
  const raw = await chatCompletion(messages, { maxTokens: 4096, temperature: 0.7 });
  const jsonText = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  const parsed = generateOutputSchema.safeParse(JSON.parse(jsonText));
  if (!parsed.success) {
    throw new Error(`Invalid model JSON: ${parsed.error.issues[0].message}`);
  }
  return withEstimatedDurations(parsed.data);
}

// Reel chhoti rah gayi ho to scenes ko expand karke dobara sahi length par lao.
// Facts/hooks/posts same rehte hain, sirf voiceText lamba hota hai.
async function expandScenes(
  output: GenerateOutput,
  language: OutputLanguage
): Promise<GenerateOutput> {
  const raw = await chatCompletion(
    [
      {
        role: "system",
        content: [
          `Tu JSON editor hai (language: ${language}). Diye gaye JSON ke hooks, xPost, linkedinPost bilkul same rakh.`,
          "Sirf scenes ki voiceText expand kar: har scene 12-15 words, 2 chhote sentences, total mila kar 95-110 words (30-35 second reel). Facts same, koi naya claim nahi, zyada lamba mat karna.",
          "voiceText script: hinglish mein Hindi Devanagari + English Latin (codemix), hindi mein pura Devanagari, english mein pura English.",
          'Sirf JSON return kar, same schema: {"hooks":[],"xPost":"","linkedinPost":"","scenes":[{"caption":"","voiceText":"","visual":"stat","durationMs":5000}]}',
        ].join("\n"),
      },
      { role: "user", content: JSON.stringify(output) },
    ],
    { maxTokens: 4096, temperature: 0.6 }
  );
  const jsonText = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  const parsed = generateOutputSchema.safeParse(JSON.parse(jsonText));
  if (!parsed.success) throw new Error("Invalid expanded JSON");
  return withEstimatedDurations(parsed.data);
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`generate:${ip}`, 10)) {
    return Response.json({ error: "Bahut zyada requests — thoda ruk ke try karo" }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { summary, transcript, language } = parsed.data;
  if (!(await withinDailyBudget("generate", ip, DAILY_LIMITS.generate.perIp, DAILY_LIMITS.generate.global))) {
    return Response.json(
      { error: "Aaj ka free quota khatm ho gaya hai — credits bachane ke liye limit lagi hai. Kal dobara try karo." },
      { status: 429 }
    );
  }
  const messages = buildGenerateMessages(summary as CommitSummaryInput, transcript, language);

  try {
    // Ek retry: JSON invalid ho, ya reel 30 sec se chhoti ban rahi ho (words < 95) to dobara likhwao.
    let output: GenerateOutput | null = null;
    let lastNote = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const msgs: ChatMessage[] = lastNote
        ? [...messages, { role: "user", content: lastNote }]
        : messages;
      try {
        output = await generateOnce(msgs);
      } catch (err) {
        lastNote = `Pichla output is wajah se reject hua: ${err instanceof Error ? err.message : "invalid"}. Sirf valid JSON dobara bhej, schema exactly follow kar. Dhyaan de: xPost max 280 characters.`;
        if (output) break;
        if (attempt === 1) throw err;
        continue;
      }
      const words = output.scenes.reduce(
        (a, s) => a + s.voiceText.trim().split(/\s+/).length,
        0
      );
      if (words >= 95) break;
      lastNote = `Pichli reel sirf ${words} words ki thi — 30 second se chhoti banegi. Dobara likho: 8 scenes, har scene voiceText 18-22 words (2-3 sentences), total kam se kam 100 words. Sirf JSON.`;
    }
    if (output) {
      const words = output.scenes.reduce(
        (a, s) => a + s.voiceText.trim().split(/\s+/).length,
        0
      );
      if (words < 95) {
        try {
          const expanded = await expandScenes(output, language);
          const eWords = expanded.scenes.reduce(
            (a, s) => a + s.voiceText.trim().split(/\s+/).length,
            0
          );
          if (eWords > words) output = expanded;
        } catch {}
      }
    }
    return Response.json(output);
  } catch (err) {
    if (err instanceof SarvamError) {
      return Response.json({ error: `Generation fail (${err.status})` }, { status: 502 });
    }
    return Response.json({ error: "Valid posts nahi ban paye, dobara try karo" }, { status: 502 });
  }
}
