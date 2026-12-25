"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DaySummary } from "@/server/github";
import { LANGUAGE_VALUES, type GenerateOutput, type OutputLanguage } from "@/server/schemas";

// IST mein aaj ki date, YYYY-MM-DD
const todayIST = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const MAX_SECONDS = 30;

export default function Home() {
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
  const [selectedHook, setSelectedHook] = useState(0);
  const [copied, setCopied] = useState("");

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
      setError("Mic permission nahi mili — browser mein allow karke dobara try karo");
    }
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
      setSelectedHook(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation fail");
    } finally {
      setGenerating(false);
    }
  }

  async function copyText(text: string, key: string) {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(""), 1500);
  }

  const textareaClass =
    "w-full rounded-md border border-input bg-transparent p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <main className="flex flex-1 flex-col items-center gap-10 p-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="font-display text-4xl font-bold tracking-tight">BuildBol</h1>
        <p className="max-w-md text-muted-foreground">
          Apna build bolo — din ke commits aur ek chhote voice note se ready-to-publish
          post aur reel.
        </p>
      </div>

      {error && <p className="-my-4 text-destructive">{error}</p>}

      {/* Step 1: commits */}
      <section className="flex w-full max-w-xl flex-col items-center gap-4">
        <h2 className="font-display text-lg font-semibold">1. Repo aur din</h2>
        <form onSubmit={fetchCommits} className="flex w-full flex-wrap gap-2">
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

        {summary && (
          <div className="w-full">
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
          </div>
        )}
      </section>

      {/* Step 2: voice note */}
      <section className="flex w-full max-w-xl flex-col items-center gap-3">
        <h2 className="font-display text-lg font-semibold">2. Voice note (30 sec tak)</h2>
        {recording ? (
          <Button variant="destructive" onClick={stopRecording}>
            Stop karo ({seconds}s / {MAX_SECONDS}s)
          </Button>
        ) : (
          <Button onClick={startRecording}>Record karo</Button>
        )}
        {audioUrl && (
          <div className="flex flex-col items-center gap-2">
            <audio src={audioUrl} controls />
            <Button variant="outline" onClick={transcribe} disabled={transcribing}>
              {transcribing ? "Transcribe ho raha…" : "Transcribe karo"}
            </Button>
          </div>
        )}
      </section>

      {/* Step 3: transcript + language + generate */}
      <section className="flex w-full max-w-xl flex-col items-center gap-3">
        <h2 className="font-display text-lg font-semibold">3. Transcript check karo</h2>
        <textarea
          className={textareaClass}
          rows={3}
          placeholder="Voice note ka text yahan aayega — galti ho to theek kar do. Chaaho to seedha yahan type bhi kar sakte ho."
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
        />
        <div className="flex gap-2">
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
        <Button onClick={generate} disabled={!summary || !transcript.trim() || generating}>
          {generating ? "Posts ban rahe hain…" : "Posts banao"}
        </Button>
        {!summary && (
          <p className="text-xs text-muted-foreground">Pehle Step 1 mein commits fetch karo.</p>
        )}
      </section>

      {/* Step 4: result */}
      {result && (
        <section className="flex w-full max-w-xl flex-col gap-6">
          <div>
            <h3 className="mb-2 font-display font-semibold">Hook choose karo</h3>
            <div className="flex flex-col gap-2">
              {result.hooks.map((hook, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedHook(i)}
                  className={`rounded-md border p-3 text-left text-sm ${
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

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display font-semibold">
                X post <span className="font-mono text-xs text-muted-foreground">({result.xPost.length}/280)</span>
              </h3>
              <Button size="sm" variant="outline" onClick={() => copyText(result.xPost, "x")}>
                {copied === "x" ? "Copied!" : "Copy"}
              </Button>
            </div>
            <textarea className={textareaClass} rows={5} defaultValue={result.xPost} readOnly />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display font-semibold">LinkedIn post</h3>
              <Button size="sm" variant="outline" onClick={() => copyText(result.linkedinPost, "li")}>
                {copied === "li" ? "Copied!" : "Copy"}
              </Button>
            </div>
            <textarea className={textareaClass} rows={8} defaultValue={result.linkedinPost} readOnly />
          </div>

          <div>
            <h3 className="mb-2 font-display font-semibold">Reel scenes (Day-3 par voiceover lagega)</h3>
            <ul className="flex flex-col gap-2">
              {result.scenes.map((s, i) => (
                <li key={i} className="rounded-md border border-border p-3 text-sm">
                  <p className="font-medium">{s.caption}</p>
                  <p className="text-muted-foreground">{s.voiceText}</p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    {s.visual} · ~{(s.durationMs / 1000).toFixed(1)}s
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </main>
  );
}
