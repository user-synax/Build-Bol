import { z } from "zod";
import { deleteEntry, listEntries, upsertEntry } from "@/server/journey";
import { rateLimited } from "@/server/ratelimit";

const entrySchema = z.object({
  id: z.string().min(1),
  repo: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totals: z.object({
    commits: z.number(),
    filesChanged: z.number(),
    additions: z.number(),
    deletions: z.number(),
  }),
  commits: z.array(
    z.object({
      message: z.string(),
      additions: z.number(),
      deletions: z.number(),
    })
  ),
  transcript: z.string(),
  xPost: z.string(),
});

function dbError() {
  return Response.json(
    { error: "Database se connect nahi ho raha — MongoDB chal raha hai kya? (mongodb://localhost:27017)" },
    { status: 502 }
  );
}

export async function GET(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`journey-get:${ip}`, 60)) {
    return Response.json({ error: "Bahut zyada requests" }, { status: 429 });
  }
  try {
    return Response.json({ entries: await listEntries() });
  } catch {
    return dbError();
  }
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`journey-post:${ip}`, 20)) {
    return Response.json({ error: "Bahut zyada requests" }, { status: 429 });
  }
  const parsed = entrySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  try {
    return Response.json({ entries: await upsertEntry(parsed.data) });
  } catch {
    return dbError();
  }
}

export async function DELETE(request: Request) {
  const key = new URL(request.url).searchParams.get("key");
  if (!key) {
    return Response.json({ error: "key query param do" }, { status: 400 });
  }
  try {
    return Response.json({ entries: await deleteEntry(key) });
  } catch {
    return dbError();
  }
}
