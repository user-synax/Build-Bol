import { z } from "zod";
import { chatCompletion, SarvamError, type ChatMessage } from "@/server/sarvam";
import { buildGenerateMessages } from "@/server/prompts";
import {
  generateOutputSchema,
  LANGUAGE_VALUES,
  type CommitSummaryInput,
  type GenerateOutput,
} from "@/server/schemas";
import { rateLimited } from "@/server/ratelimit";
import { withinDailyBudget } from "@/server/usage";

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

// Scene duration voiceText ke words se estimate (~300ms/word ≈ Bulbul pace 0.92).
// Asli duration Day-3 par Bulbul audio se sync hogi.
function withEstimatedDurations(out: GenerateOutput): GenerateOutput {
  return {
    ...out,
    scenes: out.scenes.map((s) => ({
      ...s,
      durationMs: Math.max(2000, s.voiceText.trim().split(/\s+/).length * 300),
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
  if (!(await withinDailyBudget("generate", ip, 20, 150))) {
    return Response.json(
      { error: "Aaj ka free quota khatm ho gaya hai — credits bachane ke liye limit lagi hai. Kal dobara try karo." },
      { status: 429 }
    );
  }
  const messages = buildGenerateMessages(summary as CommitSummaryInput, transcript, language);

  try {
    try {
      return Response.json(await generateOnce(messages));
    } catch (firstErr) {
      // PRD: model JSON validate karke ek baar retry
      const retryMessages: ChatMessage[] = [
        ...messages,
        {
          role: "user",
          content: `Pichla output is wajah se reject hua: ${firstErr instanceof Error ? firstErr.message : "invalid"}. Sirf valid JSON dobara bhej, schema exactly follow kar. Dhyaan de: xPost max 280 characters.`,
        },
      ];
      return Response.json(await generateOnce(retryMessages));
    }
  } catch (err) {
    if (err instanceof SarvamError) {
      return Response.json({ error: `Generation fail (${err.status})` }, { status: 502 });
    }
    return Response.json({ error: "Valid posts nahi ban paye, dobara try karo" }, { status: 502 });
  }
}
