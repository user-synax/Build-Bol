"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { GenerateOutput, OutputLanguage } from "@/server/schemas";

type Scene = GenerateOutput["scenes"][number];
interface Totals {
  commits: number;
  filesChanged: number;
  additions: number;
  deletions: number;
}

const W = 1080;
const H = 1920;
const CAPTURE_FPS = 30;
const MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface ReelPlayerProps {
  scenes: Scene[];
  onScenesChange: (scenes: Scene[]) => void;
  totals: Totals;
  language: OutputLanguage;
}

export default function ReelPlayer({ scenes, onScenesChange, totals, language }: ReelPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const blobsRef = useRef<Map<number, Blob>>(new Map());
  const durationsRef = useRef<number[]>(scenes.map((s) => s.durationMs / 1000));
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const imagesRef = useRef<HTMLImageElement[]>([]);

  const [voiceUrls, setVoiceUrls] = useState<(string | null)[]>([]);
  const [durations, setDurations] = useState<number[]>(scenes.map((s) => s.durationMs / 1000));
  const [makingVoice, setMakingVoice] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");
  const [shots, setShots] = useState<string[]>([]);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState("");

  // Generate naya aaye to durations reset (manual scenes edit par estimate re-measure nahi hota)
  useEffect(() => {
    durationsRef.current = scenes.map((s) => s.durationMs / 1000);
    setDurations(durationsRef.current);
    blobsRef.current.clear();
    setVoiceUrls([]);
    setExportUrl(null);
    stopPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes.length]);

  const totalSec = durations.reduce((a, b) => a + b, 0);

  function drawAt(elapsedSec: number) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let idx = scenes.length - 1;
    let local = durationsRef.current[idx] ?? 0;
    let acc = 0;
    for (let i = 0; i < scenes.length; i++) {
      const d = durationsRef.current[i] ?? 0;
      if (elapsedSec < acc + d) {
        idx = i;
        local = elapsedSec - acc;
        break;
      }
      acc += d;
    }
    const scene = scenes[idx];
    if (!scene) return;
    const dur = durationsRef.current[idx] || 1;
    const progress = Math.min(local / dur, 1);

    // background
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#0a0a0b");
    grad.addColorStop(1, "#18181b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = "center";

    if (scene.visual === "screenshot" && imagesRef.current.length > 0) {
      const shotCount = scenes.slice(0, idx + 1).filter((s) => s.visual === "screenshot").length - 1;
      const img = imagesRef.current[Math.min(shotCount, imagesRef.current.length - 1)];
      if (img) {
        const scale = Math.max(W / img.width, H / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        const shade = ctx.createLinearGradient(0, H - 620, 0, H);
        shade.addColorStop(0, "rgba(0,0,0,0)");
        shade.addColorStop(1, "rgba(0,0,0,0.85)");
        ctx.fillStyle = shade;
        ctx.fillRect(0, H - 620, W, 620);
      }
    }

    // watermark
    ctx.fillStyle = "rgba(250,250,250,0.55)";
    ctx.font = '600 40px "Space Grotesk", sans-serif';
    ctx.fillText("BuildBol", W / 2, 140);

    if (scene.visual === "title") {
      ctx.fillStyle = "#fafafa";
      ctx.font = '700 110px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 240);
      lines.forEach((l, i) => ctx.fillText(l, W / 2, 820 + i * 140));
    } else if (scene.visual === "stat" || scene.visual === "screenshot") {
      const stats: [string, string, string][] = [
        [String(totals.commits), "commits", "#fafafa"],
        [String(totals.filesChanged), "files changed", "#fafafa"],
        [`+${totals.additions}`, "lines added", "#4ade80"],
        [`−${totals.deletions}`, "lines removed", "#f87171"],
      ];
      stats.forEach(([value, label, color], i) => {
        const y = 560 + i * 250;
        ctx.fillStyle = color;
        ctx.font = '700 120px "Geist Mono", monospace';
        ctx.fillText(value, W / 2, y);
        ctx.fillStyle = "#a1a1aa";
        ctx.font = '500 44px "Space Grotesk", sans-serif';
        ctx.fillText(label, W / 2, y + 64);
      });
      ctx.fillStyle = "#fafafa";
      ctx.font = '700 72px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 200);
      lines.forEach((l, i) => ctx.fillText(l, W / 2, 1580 + i * 92));
    }

    // subtitle (voiceText)
    ctx.font = '500 46px "Space Grotesk", sans-serif';
    const subLines = wrapText(ctx, scene.voiceText, W - 220).slice(0, 3);
    const subH = subLines.length * 62 + 36;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(60, H - 230 - subH, W - 120, subH);
    ctx.fillStyle = "#e4e4e7";
    subLines.forEach((l, i) => ctx.fillText(l, W / 2, H - 230 - subH + 62 + i * 62));

    // global progress
    const total = durationsRef.current.reduce((a, b) => a + b, 0) || 1;
    ctx.fillStyle = "#27272a";
    ctx.fillRect(0, H - 16, W, 16);
    ctx.fillStyle = "#fafafa";
    ctx.fillRect(0, H - 16, W * Math.min(elapsedSec / total, 1), 16);

    // scene progress (unused var guard for future per-scene bar)
    void progress;
  }

  useEffect(() => {
    drawAt(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes, totals]);

  async function makeVoiceovers() {
    setMakingVoice(true);
    setStatus("Bulbul voiceover ban raha hai…");
    const urls: (string | null)[] = [];
    const durs: number[] = [];
    try {
      for (let i = 0; i < scenes.length; i++) {
        const res = await fetch("/api/voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: scenes[i].voiceText, language }),
        });
        if (!res.ok) throw new Error(`Scene ${i + 1} voice fail`);
        const blob = await res.blob();
        blobsRef.current.set(i, blob);
        const url = URL.createObjectURL(blob);
        urls.push(url);
        const dur = await new Promise<number>((resolve) => {
          const a = new Audio(url);
          a.onloadedmetadata = () => resolve(a.duration || scenes[i].durationMs / 1000);
          a.onerror = () => resolve(scenes[i].durationMs / 1000);
        });
        durs.push(dur);
      }
      durationsRef.current = durs;
      setDurations(durs);
      setVoiceUrls(urls);
      setStatus(`Voiceover ready · total ${(durs.reduce((a, b) => a + b, 0) / 1000).toFixed(1)}s`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Voiceover fail ho gaya");
    } finally {
      setMakingVoice(false);
    }
  }

  function stopPreview() {
    audioRef.current?.pause();
    audioRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setPlaying(false);
  }

  function playFrom(idx: number) {
    const url = voiceUrls[idx];
    if (!url) {
      stopPreview();
      drawAt(0);
      return;
    }
    setPlaying(true);
    const audio = new Audio(url);
    audioRef.current = audio;
    const offsetBefore = durationsRef.current.slice(0, idx).reduce((a, b) => a + b, 0);
    const loop = () => {
      drawAt(offsetBefore + audio.currentTime);
      if (audioRef.current === audio) rafRef.current = requestAnimationFrame(loop);
    };
    audio.onended = () => {
      if (idx + 1 < scenes.length) playFrom(idx + 1);
      else {
        stopPreview();
        drawAt(totalSec);
      }
    };
    audio.play().catch(() => stopPreview());
    loop();
  }

  async function exportReel() {
    if (blobsRef.current.size < scenes.length) {
      setStatus("Pehle voiceover banao, phir export karo");
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    setExporting(true);
    setExportUrl(null);
    setStatus("Reel export ho rahi hai… tab band mat karna");

    try {
      const mime = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("Is browser mein supported video format nahi mila");

      const audioCtx = new AudioContext();
      const audioDest = audioCtx.createMediaStreamDestination();
      const buffers: AudioBuffer[] = [];
      for (let i = 0; i < scenes.length; i++) {
        const blob = blobsRef.current.get(i);
        if (!blob) throw new Error(`Scene ${i + 1} ka audio missing hai`);
        buffers.push(await audioCtx.decodeAudioData(await blob.arrayBuffer()));
      }
      const total = buffers.reduce((a, b) => a + b.duration, 0);

      const canvasStream = canvas.captureStream(CAPTURE_FPS);
      const stream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000 });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

      const start = performance.now();
      const tick = () => {
        drawAt((performance.now() - start) / 1000);
        if (performance.now() - start < total * 1000) rafRef.current = requestAnimationFrame(tick);
      };

      recorder.start(200);
      tick();
      let when = audioCtx.currentTime + 0.15;
      for (const buf of buffers) {
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        src.connect(audioDest);
        src.connect(audioCtx.destination);
        src.start(when);
        when += buf.duration;
      }

      await new Promise((r) => setTimeout(r, total * 1000 + 400));
      recorder.stop();
      await audioCtx.close();

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mime });
        setExportUrl(URL.createObjectURL(blob));
        setExportInfo(`${mime.split(";")[0]} · ${(blob.size / 1024 / 1024).toFixed(1)} MB · ${total.toFixed(1)}s`);
        setStatus("Reel ready — neeche dekho ya download karo");
        setExporting(false);
      };
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Export fail ho gaya");
      setExporting(false);
    }
  }

  function onShotsChosen(files: FileList | null) {
    if (!files) return;
    const urls: string[] = [];
    const imgs: HTMLImageElement[] = [];
    for (const file of [...files].slice(0, 3)) {
      const url = URL.createObjectURL(file);
      urls.push(url);
      const img = new Image();
      img.src = url;
      imgs.push(img);
    }
    imagesRef.current = imgs;
    setShots(urls);
    setTimeout(() => drawAt(0), 300);
  }

  function updateScene(i: number, patch: Partial<Scene>) {
    onScenesChange(scenes.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  const textareaClass =
    "w-full rounded-md border border-input bg-transparent p-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="flex flex-wrap items-start justify-center gap-6">
      <div className="flex flex-col items-center gap-3">
        <canvas ref={canvasRef} width={W} height={H} className="h-auto w-64 rounded-lg border border-border" />
        <p className="font-mono text-xs text-muted-foreground">
          {scenes.length} scenes · ~{totalSec.toFixed(1)}s
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={makeVoiceovers} disabled={makingVoice || exporting}>
            {makingVoice ? "Voiceover ban raha…" : "Voiceover banao"}
          </Button>
          {playing ? (
            <Button variant="outline" onClick={() => { stopPreview(); drawAt(0); }}>
              Roko
            </Button>
          ) : (
            <Button variant="outline" onClick={() => playFrom(0)} disabled={!voiceUrls.length || exporting}>
              Preview chalao
            </Button>
          )}
          <Button onClick={exportReel} disabled={exporting || makingVoice}>
            {exporting ? "Export ho raha…" : "Reel export karo"}
          </Button>
        </div>
        {status && <p className="max-w-64 text-center text-sm text-muted-foreground">{status}</p>}

        <label className="text-sm text-muted-foreground">
          Screenshots (max 3, optional)
          <input
            type="file"
            accept="image/*"
            multiple
            className="mt-1 block text-xs"
            onChange={(e) => onShotsChosen(e.target.files)}
          />
        </label>
        {shots.length > 0 && (
          <div className="flex gap-2">
            {shots.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt="" className="h-16 w-10 rounded object-cover" />
            ))}
          </div>
        )}

        {exportUrl && (
          <div className="flex flex-col items-center gap-2">
            <video src={exportUrl} controls className="w-64 rounded-lg border border-border" />
            <a
              href={exportUrl}
              download={`buildbol-reel.${exportInfo.startsWith("video/mp4") ? "mp4" : "webm"}`}
              className="text-sm underline"
            >
              Download reel ({exportInfo})
            </a>
          </div>
        )}
      </div>

      <div className="flex w-full max-w-sm flex-col gap-3">
        <h3 className="font-display font-semibold">Reel script (edit kar sakte ho)</h3>
        {scenes.map((s, i) => (
          <div key={i} className="rounded-md border border-border p-3">
            <p className="mb-2 font-mono text-xs text-muted-foreground">
              Scene {i + 1} · {s.visual} · ~{durations[i]?.toFixed(1)}s
            </p>
            <input
              className={textareaClass + " mb-2"}
              value={s.caption}
              onChange={(e) => updateScene(i, { caption: e.target.value })}
              placeholder="Caption"
            />
            <textarea
              className={textareaClass}
              rows={2}
              value={s.voiceText}
              onChange={(e) => updateScene(i, { voiceText: e.target.value })}
            />
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          Script badalne par dobara "Voiceover banao" dabana hoga.
        </p>
      </div>
    </div>
  );
}
