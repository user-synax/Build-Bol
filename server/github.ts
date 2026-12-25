export interface CommitFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
}

export interface DayCommit {
  sha: string;
  message: string;
  date: string;
  files: CommitFile[];
  additions: number;
  deletions: number;
}

export interface DaySummary {
  repo: string;
  date: string;
  commits: DayCommit[];
  totals: { commits: number; filesChanged: number; additions: number; deletions: number };
}

export class GitHubError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Accepts https://github.com/owner/repo(.git), trailing slash, or plain owner/repo
export function parseRepoUrl(input: string): { owner: string; repo: string } | null {
  const cleaned = input.trim().replace(/\.git$/, "").replace(/\/$/, "");
  const match = cleaned.match(
    /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+)$/
  );
  return match ? { owner: match[1], repo: match[2] } : null;
}

async function ghFetch(path: string) {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "BuildBol",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new GitHubError(res.status, `GitHub API ${res.status}`);
  return res.json();
}

interface ListCommit {
  sha: string;
  commit: {
    message: string;
    author: { date: string } | null;
    committer: { date: string } | null;
  };
}

interface CommitDetail {
  files?: CommitFile[];
}

// One day of commits in IST. Detail calls give files + line counts (list endpoint does not).
export async function getDayCommits(
  owner: string,
  repo: string,
  date: string
): Promise<DaySummary> {
  const params = new URLSearchParams({
    since: `${date}T00:00:00+05:30`,
    until: `${date}T23:59:59+05:30`,
    per_page: "100",
  });
  const list = (await ghFetch(
    `/repos/${owner}/${repo}/commits?${params}`
  )) as ListCommit[];

  const commits: DayCommit[] = await Promise.all(
    list.map(async (entry) => {
      let files: CommitFile[] = [];
      try {
        const detail = (await ghFetch(
          `/repos/${owner}/${repo}/commits/${entry.sha}`
        )) as CommitDetail;
        files = detail.files ?? [];
      } catch {
        // Token without Contents permission: fall back to message-only commit.
      }
      return {
        sha: entry.sha,
        message: entry.commit.message,
        date: entry.commit.committer?.date ?? entry.commit.author?.date ?? "",
        files,
        additions: files.reduce((sum, f) => sum + f.additions, 0),
        deletions: files.reduce((sum, f) => sum + f.deletions, 0),
      };
    })
  );

  const filenames = new Set(commits.flatMap((c) => c.files.map((f) => f.filename)));
  return {
    repo: `${owner}/${repo}`,
    date,
    commits,
    totals: {
      commits: commits.length,
      filesChanged: filenames.size,
      additions: commits.reduce((s, c) => s + c.additions, 0),
      deletions: commits.reduce((s, c) => s + c.deletions, 0),
    },
  };
}
