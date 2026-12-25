"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ReelPlayer from "@/components/ReelPlayer";
import type { DaySummary } from "@/server/github";
import { LANGUAGE_VALUES, type GenerateOutput, type OutputLanguage } from "@/server/schemas";
import type { JourneyEntry } from "@/server/journey";

// IST mein aaj ki date, YYYY-MM-DD
const todayIST = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const MAX_SECONDS = 30;

const STEPS = [
  { n: 1, label: "Repo", desc: "Public link aur date" },
  { n: 2, label: "Awaaz", desc: "Record ya upload karo" },
  { n: 3, label: "Posts", desc: "Transcript se posts" },
  { n: 4, label: "Reel", desc: "Voiceover aur export" },
  { n: 5, label: "Journey", desc: "Day 1–5 ka recap" },
] as const;

// Mic/upload bina chal sake iske liye commits se hi voice-note jaisa text.
// Ye sirf editable starting point hai — asal posts iske baad LLM se bante hain.
function transcriptFromCommits(summary: DaySummary): string {
  const name = summary.repo.split("/")[1] ?? summary.repo;
  if (summary.commits.length === 0) {
    return `Aaj maine ${name} mein koi commit nahi kiya. Bas yahi tha aaj ka update.`;
  }
  const titles = summary.commits
    .map((c) => c.message.split("\n")[0].trim())
    .filter(Boolean)
    .slice(0, 8);
  const extra =
    summary.commits.length > 8 ? `, aur ${summary.commits.length - 8} commits aur hue` : "";
  const n = summary.commits.length;
  return [
    `Aaj maine ${name} mein kaam kiya.`,
    `Total ${n} commit${n === 1 ? " hua" : "s hue"} — ${titles.join(", ")}${extra}.`,
    `${summary.totals.filesChanged} files change hui, ${summary.totals.additions} lines add hui aur ${summary.totals.deletions} lines remove hui.`,
    "Bas yahi tha aaj ka update.",
  ].join(" ");
}

type UsageInfo = Record<string, { used: number; limit: number }>;
const USAGE_ORDER: { key: string; label: string }[] = [
  { key: "generate", label: "Posts" },
  { key: "transcribe", label: "Text banao" },
  { key: "voice", label: "Voiceover" },
  { key: "commits", label: "Commits" },
];

export default function Home() {
  const [step, setStep] = useState(1);

  // Step 1: commits
  const [repoUrl, setRepoUrl] = useState("");
  const [date, setDate] = useState(todayIST);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<DaySummary | null>(null);

  // Step 2: voice note
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const secondsRef = useRef(0);

  // Step 3: transcript + generate
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [language, setLanguage] = useState<OutputLanguage>("hinglish");
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<GenerateOutput | null>(null);
  const [scenes, setScenes] = useState<GenerateOutput["scenes"]>([]);
  const [selectedHook, setSelectedHook] = useState(0);
  const [copied, setCopied] = useState("");

  // Step 5: journey (MongoDB via /api/journey)
  const [journey, setJourney] = useState<JourneyEntry[]>([]);
  const [recap, setRecap] = useState<GenerateOutput | null>(null);
  const [recapLoading, setRecapLoading] = useState(false);
  const [recapTotals, setRecapTotals] = useState<DaySummary["totals"] | null>(null);
  const [reelTotals, setReelTotals] = useState<DaySummary["totals"] | null>(null);
  const [usage, setUsage] = useState<UsageInfo | null>(null);

  useEffect(() => {
    loadUsage();
    fetch("/api/journey")
      .then((r) => r.json())
      .then((data) => {
        if (data.entries) setJourney(data.entries);
      })
      .catch(() => setError("Journey load nahi hua — MongoDB chal raha hai kya?"));
  }, []);

  async function deleteJourneyEntry(key: string) {
    try {
      const res = await fetch(`/api/journey?key=${encodeURIComponent(key)}`, { method: "DELETE" });
      const data = await res.json();
      if (data.entries) setJourney(data.entries);
    } catch {}
  }

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  async function loadUsage() {
    try {
      const res = await fetch("/api/usage");
      const data = await res.json();
      if (data.usage) setUsage(data.usage);
    } catch {}
  }

  const canGo = (n: number) =>
    n === 1 ||
    n === 5 ||
    (n <= 3 && !!summary) ||
    (n === 4 && (!!result || scenes.length > 0));
  const sortedJourney = [...journey].sort((a, b) => a.date.localeCompare(b.date));
  const isDone = (n: number) =>
    n === 1 ? !!summary : n === 2 ? !!transcript.trim() : n === 3 ? !!result : false;

  async function fetchCommits(e: React.FormEvent) {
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
      loadUsage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kuch gadbad hui");
    } finally {
      setLoading(false);
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  async function startRecording() {
    setError("");
    setAudioBlob(null);
    setAudioUrl(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(
        (m) => MediaRecorder.isTypeSupported(m)
      );
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      secondsRef.current = 0;
      setSeconds(0);
      recorder.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        setRecording(false);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      const timer = setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
        if (secondsRef.current >= MAX_SECONDS) {
          clearInterval(timer);
          stopRecording();
        }
      }, 1000);
      recorder.addEventListener("stop", () => clearInterval(timer), { once: true });
    } catch {
      setError("Mic permission nahi mili — browser mein allow karo, ya audio file upload karo");
    }
  }

  // Mic bina kaam chalane ke liye: phone voice note ya koi bhi audio file upload
  async function onAudioFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    const url = URL.createObjectURL(file);
    const duration = await new Promise<number>((resolve) => {
      const a = new Audio(url);
      a.onloadedmetadata = () => resolve(a.duration);
      a.onerror = () => resolve(0);
    });
    if (duration > 30) {
      setError(`Ye audio ${duration.toFixed(0)} sec ka hai — Saaras sirf 30 sec tak leta hai. Chhota clip upload karo.`);
      return;
    }
    setAudioBlob(file);
    setAudioUrl(url);
    setSeconds(0);
  }

  async function transcribe() {
    if (!audioBlob) return;
    setTranscribing(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", audioBlob, audioBlob.type.includes("mp4") ? "note.m4a" : "note.webm");
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Transcription fail");
      setTranscript(data.transcript);
      loadUsage();
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription fail");
    } finally {
      setTranscribing(false);
    }
  }

  async function generate() {
    if (!summary || !transcript.trim()) return;
    setGenerating(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ summary, transcript, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Generation fail");
      setResult(data);
      setScenes(data.scenes);
      setReelTotals(null);
      setSelectedHook(0);
      loadUsage();
      // Din journey mein save (wahi repo+date dobara banaya to purana replace)
      const entry: JourneyEntry = {
        id: `${summary.repo}-${summary.date}`,
        repo: summary.repo,
        date: summary.date,
        totals: summary.totals,
        commits: summary.commits.map((c) => ({
          message: c.message,
          additions: c.additions,
          deletions: c.deletions,
        })),
        transcript,
        xPost: (data as GenerateOutput).xPost,
      };
      fetch("/api/journey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.entries) setJourney(data.entries);
        })
        .catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation fail");
    } finally {
      setGenerating(false);
    }
  }

  async function makeRecap() {
    if (sortedJourney.length === 0) return;
    setRecapLoading(true);
    setError("");
    setRecap(null);
    try {
      const combinedSummary = {
        repo: [...new Set(sortedJourney.map((e) => e.repo))].join(", "),
        date: sortedJourney[sortedJourney.length - 1].date,
        totals: {
          commits: sortedJourney.reduce((a, e) => a + e.totals.commits, 0),
          filesChanged: sortedJourney.reduce((a, e) => a + e.totals.filesChanged, 0),
          additions: sortedJourney.reduce((a, e) => a + e.totals.additions, 0),
          deletions: sortedJourney.reduce((a, e) => a + e.totals.deletions, 0),
        },
        commits: sortedJourney.flatMap((e) => e.commits),
      };
      const combinedTranscript = sortedJourney
        .map((e, i) => `Day ${i + 1} (${e.date}): ${e.transcript}`)
        .join("\n");
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: combinedSummary,
          transcript: combinedTranscript,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Recap fail ho gaya");
      setRecap(data);
      setRecapTotals(combinedSummary.totals);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recap fail ho gaya");
    } finally {
      setRecapLoading(false);
    }
  }

  async function copyText(text: string, key: string) {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(""), 1500);
  }

  const stepHint =
    step === 1
      ? summary
        ? "Commits mil gaye — Continue dabao"
        : "Repo link daalo, phir Commits dikhao dabao"
      : step === 2
        ? recording
          ? "Bolna shuru karo — 30 sec baad khud rukega"
          : audioUrl
            ? "Awaaz sun lo, phir Text banao dabao"
            : "Record karo ya file upload karo — ek option chuno"
        : step === 3
          ? result
            ? "Posts copy karo — Reel chahiye to Continue dabao"
            : transcript.trim()
              ? "Transcript check karo, phir Posts banao dabao"
              : "Text likho, ya Step 2 se commits se text banao"
          : step === 4
            ? "Voiceover banao → Preview suno → Export karo"
            : journey.length
              ? "Recap banao — saare din ek post mein"
              : "Posts banaoge to din yahan save hoga";

  const textareaClass =
    "w-full rounded-md border border-input bg-transparent p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
      {/* Header */}
      <header className="mb-8 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5" title="Home">
          <span className="rounded-lg bg-foreground px-2.5 py-1 font-display text-lg font-bold text-background">
            B
          </span>
          <span className="font-display text-xl font-bold tracking-tight">BuildBol</span>
        </Link>
        <p className="hidden text-xs text-muted-foreground sm:block">
          Commits + awaaz → Posts + Reel
        </p>
      </header>

      <div className="flex items-start gap-10">
        {/* Step rail (desktop) */}
        <aside className="sticky top-6 hidden w-52 shrink-0 flex-col gap-1 lg:flex">
          {STEPS.map((s) => (
            <button
              key={s.n}
              disabled={!canGo(s.n)}
              onClick={() => setStep(s.n)}
              className={`flex items-start gap-3 rounded-xl p-3 text-left transition-colors ${
                step === s.n
                  ? "bg-accent"
                  : canGo(s.n)
                    ? "hover:bg-accent/60"
                    : "opacity-40"
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  isDone(s.n) || step === s.n
                    ? "bg-foreground text-background"
                    : "border border-border text-muted-foreground"
                }`}
              >
                {isDone(s.n) ? "✓" : s.n}
              </span>
              <span>
                <span className="block text-sm font-medium">{s.label}</span>
                <span className="block text-xs text-muted-foreground">{s.desc}</span>
              </span>
            </button>
          ))}
        </aside>

        {/* Main panel */}
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          {/* Stepper (mobile) */}
          <nav className="flex flex-wrap gap-1.5 text-xs lg:hidden">
            {STEPS.map((s) => (
              <button
                key={s.n}
                disabled={!canGo(s.n)}
                onClick={() => setStep(s.n)}
                className={`rounded-full px-2.5 py-1 ${
                  step === s.n
                    ? "bg-foreground font-medium text-background"
                    : "border border-border text-muted-foreground"
                }`}
              >
                {isDone(s.n) ? "✓ " : ""}
                {s.n}. {s.label}
              </button>
            ))}
          </nav>

          {/* Abhi kya karna hai — hamesha dikhta guidance bar */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
            <p className="text-sm">
              <span className="font-medium">Abhi karna hai:</span>{" "}
              <span className="text-muted-foreground">{stepHint}</span>
            </p>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {step === 5 ? "Journey" : `Step ${step}/4`}
            </span>
          </div>
          <div className="-mt-3 h-1 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-foreground transition-all duration-500"
              style={{ width: `${(Math.min(step, 4) / 4) * 100}%` }}
            />
          </div>

          {usage && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>Aaj ka istemal:</span>
              {USAGE_ORDER.filter(({ key }) => usage[key]).map(({ key, label }) => {
                const u = usage[key];
                return (
                  <span
                    key={key}
                    className={u.used / u.limit >= 0.8 ? "font-medium text-amber-400" : undefined}
                  >
                    {label} {u.used}/{u.limit}
                  </span>
                );
              })}
            </p>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          {/* STEP 1 — Repo */}
          {step === 1 && (
            <section className="flex max-w-2xl flex-col gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight">Aaj kya banaya?</h2>
                <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                  Pehle apna public GitHub repo link dalo — commits hum khud nikaal lenge.
                  Abhi bas itna hi karna hai.
                </p>
              </div>
              <form onSubmit={fetchCommits} className="flex flex-wrap gap-2">
                <Input
                  className="h-11 min-w-56 flex-1 text-base"
                  placeholder="https://github.com/owner/repo"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  required
                />
                <Input
                  type="date"
                  className="h-11"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
                <Button type="submit" className="h-11 w-full sm:w-auto" disabled={loading || !repoUrl}>
                  {loading ? "Checking…" : "Commits dikhao →"}
                </Button>
              </form>

              {summary && (
                <div className="rounded-2xl border border-border p-5">
                  <p className="text-sm text-muted-foreground">
                    {summary.date} ko{" "}
                    <span className="font-mono text-foreground">{summary.repo}</span> mein{" "}
                    {summary.totals.commits} commits mile — {summary.totals.filesChanged} files
                    badli, +{summary.totals.additions} lines judin, −
                    {summary.totals.deletions} lines hatai gayin.
                  </p>
                  {summary.commits.length > 0 ? (
                    <ul className="mt-4 flex flex-col divide-y divide-border">
                      {summary.commits.map((c) => (
                        <li key={c.sha} className="flex items-baseline justify-between gap-4 py-2.5">
                          <span className="truncate text-sm font-medium">
                            {c.message.split("\n")[0]}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            +{c.additions} −{c.deletions}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 text-sm text-muted-foreground">
                      Is din koi commit nahi mila — doosri date try karo, ya phir bhi aage badho
                      aur sirf voice note se posts banao.
                    </p>
                  )}
                  <Button className="mt-5 h-11 w-full sm:w-auto" onClick={() => setStep(2)}>
                    Continue → Awaaz batao
                  </Button>
                </div>
              )}
            </section>
          )}

          {/* STEP 2 — Awaaz */}
          {step === 2 && (
            <section className="flex max-w-2xl flex-col gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight">Ab apni awaaz mein batao</h2>
                <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                  Sirf ek option chuno — record, upload, ya commits se text auto-banao.
                  Awaaz nahi de sakte to koi baat nahi, teesra option sabke liye hai.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-border p-6 text-center">
                  <p className="font-medium">Option A · Record karo</p>
                  {recording ? (
                    <div className="flex w-full flex-col items-center gap-3">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-destructive transition-all"
                          style={{ width: `${(seconds / MAX_SECONDS) * 100}%` }}
                        />
                      </div>
                      <Button variant="destructive" onClick={stopRecording}>
                        Stop karo ({seconds}s)
                      </Button>
                    </div>
                  ) : (
                    <Button onClick={startRecording}>Record shuru karo</Button>
                  )}
                </div>

                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border p-6 text-center transition-colors hover:border-foreground/40">
                  <p className="font-medium">Option B · Audio upload karo</p>
                  <p className="text-xs text-muted-foreground">
                    Mic nahi hai to phone ka voice note yahan daalo (max 30 sec)
                  </p>
                  <input
                    type="file"
                    accept="audio/*"
                    className="mt-1 block text-xs"
                    onChange={onAudioFile}
                  />
                </label>
              </div>

              {audioUrl && (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-border p-5">
                  <audio src={audioUrl} controls className="w-full max-w-sm" />
                  <Button className="h-11 px-6 text-base" onClick={transcribe} disabled={transcribing}>
                    {transcribing ? "Transcribe ho raha…" : "Text mein badlo →"}
                  </Button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (summary) {
                      setTranscript(transcriptFromCommits(summary));
                      setStep(3);
                    }
                  }}
                >
                  Mic/upload nahi? Commits se text banao
                </Button>
                <Button variant="ghost" onClick={() => setStep(3)}>
                  Seedha text likhunga →
                </Button>
              </div>
            </section>
          )}

          {/* STEP 3 — Posts */}
          {step === 3 && (
            <section className="flex max-w-2xl flex-col gap-5">
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight">Bas ek click — posts taiyaar</h2>
                <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                  Neeche text check karo (galti ho to sudhaar lo), phir bada wala button dabao.
                  Hooks, X post aur LinkedIn post khud ban jayenge.
                </p>
              </div>

              <textarea
                className={textareaClass}
                rows={4}
                placeholder="Voice note ka text yahan aayega — galti ho to theek kar do. Yahan seedha type bhi kar sakte ho."
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
              />

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Language:</span>
                {LANGUAGE_VALUES.map((lang) => (
                  <Button
                    key={lang}
                    size="sm"
                    variant={language === lang ? "default" : "outline"}
                    onClick={() => setLanguage(lang)}
                    className="capitalize"
                  >
                    {lang}
                  </Button>
                ))}
              </div>

              <Button
                className="h-11 w-full px-6 text-base sm:w-auto"
                onClick={generate}
                disabled={!summary || !transcript.trim() || generating}
              >
                {generating ? "Posts ban rahe hain…" : "Posts banao"}
              </Button>

              {result && (
                <div className="flex flex-col gap-6 border-t border-border pt-6">
                  <p className="text-xs text-muted-foreground">
                    ✓ Ye din Journey (Step 5) mein save ho gaya — saare din milke final recap banega.
                  </p>
                  <div>
                    <h3 className="mb-2 font-medium">Hook choose karo</h3>
                    <div className="flex flex-col gap-2">
                      {result.hooks.map((hook, i) => (
                        <button
                          key={i}
                          onClick={() => setSelectedHook(i)}
                          className={`rounded-xl border p-4 text-left text-sm transition-colors ${
                            selectedHook === i
                              ? "border-foreground bg-accent"
                              : "border-border hover:bg-accent/50"
                          }`}
                        >
                          {hook}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-sm font-medium">
                        X post{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          ({result.xPost.length}/280)
                        </span>
                      </h3>
                      <Button size="sm" variant="ghost" onClick={() => copyText(result.xPost, "x")}>
                        {copied === "x" ? "Copied!" : "Copy"}
                      </Button>
                    </div>
                    <textarea
                      className="w-full resize-y bg-transparent text-sm outline-none"
                      rows={4}
                      value={result.xPost}
                      onChange={(e) => setResult({ ...result, xPost: e.target.value })}
                    />
                  </div>

                  <div className="rounded-2xl border border-border p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-sm font-medium">LinkedIn post</h3>
                      <Button size="sm" variant="ghost" onClick={() => copyText(result.linkedinPost, "li")}>
                        {copied === "li" ? "Copied!" : "Copy"}
                      </Button>
                    </div>
                    <textarea
                      className="w-full resize-y bg-transparent text-sm outline-none"
                      rows={7}
                      value={result.linkedinPost}
                      onChange={(e) => setResult({ ...result, linkedinPost: e.target.value })}
                    />
                  </div>

                  <Button className="h-11 w-full sm:w-auto" onClick={() => setStep(4)}>
                    Continue → Reel banao
                  </Button>
                </div>
              )}
            </section>
          )}

          {/* STEP 4 — Reel */}
          {step === 4 && (
            <section className="flex flex-col gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight">Reel suno, phir download karo</h2>
                <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                  Teen steps — 1) Voiceover banao 2) Preview suno 3) Export karke download karo.
                </p>
              </div>
              {scenes.length > 0 && (reelTotals || summary) ? (
                <ReelPlayer
                  scenes={scenes}
                  onScenesChange={setScenes}
                  totals={
                    reelTotals ??
                    summary?.totals ?? { commits: 0, filesChanged: 0, additions: 0, deletions: 0 }
                  }
                  language={language}
                  onUsageChange={loadUsage}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Pehle Step 3 mein posts banao, phir reel banegi.
                </p>
              )}
            </section>
          )}

          {/* STEP 5 — Journey */}
          {step === 5 && (
            <section className="flex flex-col gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold">Journey</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Har din ke posts yahan save hote hain. Saare din milke ek final recap post banta hai.
                </p>
              </div>

              {sortedJourney.length === 0 ? (
                <div className="rounded-2xl border border-border p-6 text-center">
                  <p className="text-sm text-muted-foreground">
                    Abhi journey khaali hai. Step 3 mein jab posts banao ge, wo din yahan save ho jayega.
                  </p>
                  <Button className="mt-4" onClick={() => setStep(1)}>
                    Pehla din shuru karo →
                  </Button>
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    {sortedJourney.length} din save hai · total{" "}
                    {sortedJourney.reduce((a, e) => a + e.totals.commits, 0)} commits
                  </p>
                  <ul className="flex flex-col gap-3">
                    {sortedJourney.map((e, i) => (
                      <li key={e.id} className="rounded-2xl border border-border p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium">
                              Day {i + 1} · <span className="font-mono text-sm">{e.date}</span>
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {e.repo} · {e.totals.commits} commits · +{e.totals.additions} −
                              {e.totals.deletions}
                            </p>
                            <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                              {e.transcript}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="shrink-0 text-muted-foreground"
                            onClick={() => deleteJourneyEntry(e.id)}
                          >
                            Hatao
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <Button className="self-start" onClick={makeRecap} disabled={recapLoading}>
                    {recapLoading ? "Recap ban raha hai…" : "Final recap post banao"}
                  </Button>

                  {recap && (
                    <div className="flex flex-col gap-4 border-t border-border pt-5">
                      <div className="rounded-2xl border border-border p-4">
                        <div className="mb-2 flex items-center justify-between">
                          <h3 className="text-sm font-medium">
                            Recap X post{" "}
                            <span className="font-mono text-xs text-muted-foreground">
                              ({recap.xPost.length}/280)
                            </span>
                          </h3>
                          <Button size="sm" variant="ghost" onClick={() => copyText(recap.xPost, "recap-x")}>
                            {copied === "recap-x" ? "Copied!" : "Copy"}
                          </Button>
                        </div>
                        <p className="whitespace-pre-wrap text-sm">{recap.xPost}</p>
                      </div>
                      <div className="rounded-2xl border border-border p-4">
                        <div className="mb-2 flex items-center justify-between">
                          <h3 className="text-sm font-medium">Recap LinkedIn post</h3>
                          <Button size="sm" variant="ghost" onClick={() => copyText(recap.linkedinPost, "recap-li")}>
                            {copied === "recap-li" ? "Copied!" : "Copy"}
                          </Button>
                        </div>
                        <p className="whitespace-pre-wrap text-sm">{recap.linkedinPost}</p>
                      </div>
                      <Button
                        className="self-start"
                        onClick={() => {
                          setScenes(recap.scenes);
                          if (recapTotals) setReelTotals(recapTotals);
                          setStep(4);
                        }}
                      >
                        Is recap se reel banao →
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* Bottom nav */}
          {step > 1 && (
            <div className="mt-2">
              <Button variant="ghost" onClick={() => setStep(step - 1)}>
                ← Peeche
              </Button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
