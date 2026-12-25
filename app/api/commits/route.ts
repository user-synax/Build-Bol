import { z } from "zod";
import { getDayCommits, GitHubError, parseRepoUrl } from "@/server/github";
import { rateLimited } from "@/server/ratelimit";
import { DAILY_LIMITS, withinDailyBudget } from "@/server/usage";

const bodySchema = z.object({
  repoUrl: z.string().trim().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date YYYY-MM-DD format mein do"),
});

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`commits:${ip}`)) {
    return Response.json({ error: "Bahut zyada requests — thoda ruk ke try karo" }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const repo = parseRepoUrl(parsed.data.repoUrl);
  if (!repo) {
    return Response.json(
      { error: "Valid public GitHub repo URL do, e.g. https://github.com/owner/repo" },
      { status: 400 }
    );
  }

  if (!(await withinDailyBudget("commits", ip, DAILY_LIMITS.commits.perIp, DAILY_LIMITS.commits.global))) {
    return Response.json(
      { error: "Aaj ka free quota khatm ho gaya hai — kal dobara try karo." },
      { status: 429 }
    );
  }

  try {
    const summary = await getDayCommits(repo.owner, repo.repo, parsed.data.date);
    return Response.json(summary);
  } catch (err) {
    if (err instanceof GitHubError && err.status === 404) {
      return Response.json(
        { error: "Repo nahi mila — public hai kya? URL check karo" },
        { status: 404 }
      );
    }
    return Response.json({ error: "GitHub se commits nahi mile, dobara try karo" }, { status: 502 });
  }
}
