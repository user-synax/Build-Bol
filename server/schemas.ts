import { z } from "zod";

export const LANGUAGE_VALUES = ["hinglish", "hindi", "english"] as const;
export type OutputLanguage = (typeof LANGUAGE_VALUES)[number];

// Sarvam 105B se expected JSON output. Zod fail ho to route ek baar retry karta hai.
export const generateOutputSchema = z.object({
  hooks: z.array(z.string().trim().min(1)).length(3),
  xPost: z.string().trim().min(1).max(280),
  linkedinPost: z.string().trim().min(1),
  scenes: z
    .array(
      z.object({
        caption: z.string().trim().min(1),
        voiceText: z.string().trim().min(1),
        visual: z.enum(["stat", "screenshot", "title"]),
        durationMs: z.number().positive(),
      })
    )
    .min(1),
});

export type GenerateOutput = z.infer<typeof generateOutputSchema>;

// Client se aane wale summary ka minimal shape (commits route ka response)
export interface CommitSummaryInput {
  repo: string;
  date: string;
  totals?: { commits: number; filesChanged: number; additions: number; deletions: number };
  commits: {
    message: string;
    additions: number;
    deletions: number;
    files?: { filename: string }[];
  }[];
}
