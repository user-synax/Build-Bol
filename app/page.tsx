"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DaySummary } from "@/server/github";

// IST mein aaj ki date, YYYY-MM-DD
const todayIST = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export default function Home() {
  const [repoUrl, setRepoUrl] = useState("");
  const [date, setDate] = useState(todayIST);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<DaySummary | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSummary(null);
    try {
      const res = await fetch("/api/commits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl, date }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Kuch gadbad hui");
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kuch gadbad hui");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-6 p-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="font-display text-4xl font-bold tracking-tight">BuildBol</h1>
        <p className="max-w-md text-muted-foreground">
          Apna build bolo — din ke commits aur ek chhote voice note se ready-to-publish
          post aur reel.
        </p>
      </div>

      <form onSubmit={onSubmit} className="flex w-full max-w-xl flex-wrap gap-2">
        <Input
          className="min-w-56 flex-1"
          placeholder="https://github.com/owner/repo"
          value={repoUrl}
          onChange={(e) => setRepoUrl(e.target.value)}
          required
        />
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <Button type="submit" disabled={loading || !repoUrl}>
          {loading ? "Checking…" : "Fetch commits"}
        </Button>
      </form>

      {error && <p className="text-destructive">{error}</p>}

      {summary && (
        <section className="w-full max-w-xl">
          <p className="mb-3 font-mono text-sm text-muted-foreground">
            {summary.repo} · {summary.date} · {summary.totals.commits} commits ·{" "}
            {summary.totals.filesChanged} files · +{summary.totals.additions} −
            {summary.totals.deletions} lines
          </p>
          {summary.commits.length === 0 ? (
            <p className="text-muted-foreground">Is din koi commit nahi mila.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {summary.commits.map((c) => (
                <li key={c.sha} className="border-b border-border pb-3">
                  <p className="font-medium">{c.message.split("\n")[0]}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {new Date(c.date).toLocaleTimeString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    · +{c.additions} −{c.deletions}
                  </p>
                  {c.files.length > 0 && (
                    <ul className="mt-1 font-mono text-xs text-muted-foreground">
                      {c.files.map((f) => (
                        <li key={f.filename}>
                          {f.filename} (+{f.additions} −{f.deletions})
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
