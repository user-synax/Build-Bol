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
// Premium = restraint: ek hi accent (amber), baaki sab monochrome.
const ACCENT = "#f59e0b";

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const easeOut = (n: number) => 1 - Math.pow(1 - clamp01(n), 3);

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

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
  onUsageChange?: () => void;
}

export default function ReelPlayer({ scenes, onScenesChange, totals, language, onUsageChange }: ReelPlayerProps) {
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
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState("");

  useEffect(() => {
    durationsRef.current = scenes.map((s) => s.durationMs / 1000);
    setDurations(durationsRef.current);
    blobsRef.current.clear();
    setVoiceUrls([]);
    setExportUrl(null);
    stopPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes]);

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
    const p = clamp01(local / dur);

    // --- background: near-black + bahut halki ek radial light (premium restraint) ---
    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, W, H);
    const glowGrad = ctx.createRadialGradient(W / 2, 520, 0, W / 2, 520, 950);
    glowGrad.addColorStop(0, "rgba(255,255,255,0.055)");
    glowGrad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, W, H);

    // --- story-style segmented progress bars (top) ---
    const barY = 44;
    const totalBarW = W - 120;
    const gap = 14;
    const segW = (totalBarW - gap * (scenes.length - 1)) / Math.max(scenes.length, 1);
    scenes.forEach((_, i) => {
      const x = 60 + i * (segW + gap);
      const fill = i < idx ? 1 : i === idx ? p : 0;
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      rr(ctx, x, barY, segW, 10, 5);
      ctx.fill();
      if (fill > 0) {
        ctx.fillStyle = "#f5f5f4";
        rr(ctx, x, barY, segW * fill, 10, 5);
        ctx.fill();
      }
    });

    // --- scene counter (chhota, premium) ---
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = '500 32px "Geist Mono", monospace';
    ctx.fillText(`${String(idx + 1).padStart(2, "0")} / ${String(scenes.length).padStart(2, "0")}`, W - 60, 150);
    ctx.textAlign = "left";

    // --- scene entrance motion: content halke se settle hota hai ---
    ctx.save();
    ctx.translate(0, local < 0.6 ? (1 - easeOut(local / 0.6)) * 24 : 0);

    // --- karaoke subtitle layout (words with positions) ---
    ctx.font = '600 48px "Space Grotesk", sans-serif';
    const words = scene.voiceText.split(/\s+/).filter(Boolean);
    const spaceW = ctx.measureText(" ").width;
    const maxLineW = W - 300;
    const wordLines: { text: string; w: number; globalIdx: number }[][] = [[]];
    let lineW = 0;
    words.forEach((word, wi) => {
      const w = ctx.measureText(word).width;
      if (lineW > 0 && lineW + spaceW + w > maxLineW) {
        wordLines.push([]);
        lineW = 0;
      }
      lineW += (lineW ? spaceW : 0) + w;
      wordLines[wordLines.length - 1].push({ text: word, w, globalIdx: wi });
    });
    const visibleLines = wordLines.slice(0, 3);
    const subBoxH = visibleLines.length * 68 + 44;
    const subBoxY = H - 110 - subBoxH;
    const curWord = Math.min(words.length - 1, Math.floor(p * words.length));

    // --- scene visuals ---
    if (scene.visual === "screenshot" && imagesRef.current.length > 0) {
      const shotCount =
        scenes.slice(0, idx + 1).filter((s) => s.visual === "screenshot").length - 1;
      const img = imagesRef.current[Math.min(shotCount, imagesRef.current.length - 1)];
      if (img) {
        // Ken Burns: slow zoom + pan
        const base = Math.max(W / img.width, H / img.height);
        const scale = base * (1 + 0.09 * p);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.save();
        rr(ctx, 0, 0, W, H, 0);
        ctx.clip();
        ctx.drawImage(img, (W - dw) / 2 - 30 * p, (H - dh) / 2, dw, dh);
        ctx.restore();
      }
      const shade = ctx.createLinearGradient(0, H - 720, 0, H);
      shade.addColorStop(0, "rgba(0,0,0,0)");
      shade.addColorStop(1, "rgba(0,0,0,0.88)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, H - 720, W, 720);
      const shotGrad = ctx.createLinearGradient(90, 0, W - 90, 0);
      shotGrad.addColorStop(0, "#fafafa");
      shotGrad.addColorStop(1, "#d4d4d8");
      ctx.fillStyle = shotGrad;
      ctx.font = '700 78px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 180).slice(0, 2);
      lines.forEach((l, i) => ctx.fillText(l, 90, subBoxY - 70 - (lines.length - 1 - i) * 96));
     } else if (scene.visual === "stat") {
      const capGrad = ctx.createLinearGradient(90, 0, W - 90, 0);
      capGrad.addColorStop(0, "#fafafa");
      capGrad.addColorStop(1, "#d4d4d8");
      ctx.fillStyle = capGrad;
      ctx.font = '700 80px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 180).slice(0, 2);
      lines.forEach((l, i) => {
        const lp = easeOut((p - i * 0.06) / 0.45);
        ctx.globalAlpha = lp;
        ctx.fillText(l, 90, 250 + i * 100 + (1 - lp) * 50);
      });
      ctx.globalAlpha = 1;

      // Editorial stat rows — cards/gradients nahi, sirf type aur hairlines
      const stats: [number, string, string][] = [
        [totals.commits, "Commits", ""],
        [totals.filesChanged, "Files changed", ""],
        [totals.additions, "Lines added", "+"],
        [totals.deletions, "Lines removed", "−"],
      ];
      stats.forEach(([value, label, prefix], i) => {
        const lp = easeOut((p - i * 0.07) / 0.5);
        const y = 640 + i * 235;
        ctx.save();
        ctx.globalAlpha = lp;
        // divider hairline jo progress ke saath badhti hai
        ctx.fillStyle = "rgba(255,255,255,0.16)";
        ctx.fillRect(80, y - 95, (W - 160) * lp, 1.5);
        ctx.fillStyle = "#a1a1aa";
        ctx.font = '500 32px "Geist Mono", monospace';
        ctx.fillText(label.toUpperCase(), 80, y);
        const shown = Math.round(value * easeOut((p - i * 0.07) / 0.6));
        ctx.fillStyle = "#f5f5f4";
        ctx.font = '700 108px "Geist Mono", monospace';
        ctx.textAlign = "right";
        ctx.fillText(`${prefix}${shown.toLocaleString("en-IN")}`, W - 80, y + 16);
        ctx.textAlign = "left";
        ctx.restore();
      });
    } else {
      // title scene: kinetic staggered lines + gradient text + animated accent bar
      ctx.font = '700 124px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 180).slice(0, 4);
      const titleGrad = ctx.createLinearGradient(90, 0, W - 90, 0);
      titleGrad.addColorStop(0, "#fafafa");
      titleGrad.addColorStop(1, "#a1a1aa");
      // slow push-in zoom — title scene ko cinematic feel deta hai
      ctx.save();
      ctx.translate(W / 2, 900);
      const zoom = 1 + 0.035 * p;
      ctx.scale(zoom, zoom);
      ctx.translate(-W / 2, -900);
      lines.forEach((l, i) => {
        const lp = easeOut((p - i * 0.08) / 0.4);
        ctx.save();
        ctx.globalAlpha = lp;
        ctx.fillStyle = titleGrad;
        ctx.fillText(l, 90, 780 + i * 152 + (1 - lp) * 80);
        ctx.restore();
      });
      const grad = ctx.createLinearGradient(90, 0, 90 + 520, 0);
      grad.addColorStop(0, ACCENT);
      grad.addColorStop(1, "#fde68a");
      ctx.fillStyle = grad;
      rr(ctx, 90, 780 + lines.length * 152 + 10, 520 * easeOut(p / 0.5), 18, 9);
      ctx.fill();
      ctx.restore(); // push-in zoom khatam
    }

    // --- BuildBol watermark ---
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(250,250,250,0.75)";
    ctx.font = '700 42px "Space Grotesk", sans-serif';
    ctx.fillText("BuildBol", 60, H - 42);

    // --- karaoke subtitle: sirf text + soft shadow, koi box nahi (premium) ---
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = 18;
    ctx.font = '600 48px "Space Grotesk", sans-serif';
    visibleLines.forEach((line, li) => {
      const lineTotalW = line.reduce((a, w) => a + w.w, 0) + spaceW * (line.length - 1);
      let x = (W - lineTotalW) / 2;
      const y = subBoxY + 68 + li * 68;
      for (const word of line) {
        if (word.globalIdx === curWord) {
          ctx.fillStyle = ACCENT;
        } else if (word.globalIdx < curWord) {
          ctx.fillStyle = "#fafafa";
        } else {
          ctx.fillStyle = "rgba(250,250,250,0.45)";
        }
        ctx.fillText(word.text, x, y);
        x += word.w + spaceW;
      }
    });
    ctx.shadowBlur = 0;

    ctx.restore(); // entrance translate khatam

    // --- scene transition fades: smooth cuts like pro edits ---
    const fadeIn = p < 0.06 ? 1 - p / 0.06 : 0;
    const fadeOut = p > 0.94 ? (p - 0.94) / 0.06 : 0;
    const fadeAlpha = Math.max(fadeIn, fadeOut) * 0.85;
    if (fadeAlpha > 0) {
      ctx.fillStyle = `rgba(0,0,0,${fadeAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }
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
      onUsageChange?.();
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

      let musicBuffer: AudioBuffer | null = null;
      if (musicFile) {
        try {
          musicBuffer = await audioCtx.decodeAudioData(await musicFile.arrayBuffer());
        } catch {
          musicBuffer = null;
        }
      }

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
      if (musicBuffer) {
        const ms = audioCtx.createBufferSource();
        ms.buffer = musicBuffer;
        ms.loop = true;
        const mg = audioCtx.createGain();
        mg.gain.value = 0.12;
        ms.connect(mg);
        mg.connect(audioDest);
        mg.connect(audioCtx.destination);
        ms.start(when);
        ms.stop(when + total + 0.3);
      }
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
      <div className="flex w-72 flex-col items-center gap-3">
        <canvas ref={canvasRef} width={W} height={H} className="h-auto w-64 rounded-lg border border-border" />
        <div className="flex flex-col gap-2 self-stretch">
          <Button onClick={makeVoiceovers} disabled={makingVoice || exporting}>
            {makingVoice ? "Voiceover ban raha…" : "Voiceover banao"}
          </Button>
          <div className="flex gap-2">
            {playing ? (
              <Button className="flex-1" variant="outline" onClick={() => { stopPreview(); drawAt(0); }}>
                Roko
              </Button>
            ) : (
              <Button className="flex-1" variant="outline" onClick={() => playFrom(0)} disabled={!voiceUrls.length || exporting}>
                Preview
              </Button>
            )}
            <Button className="flex-1" onClick={exportReel} disabled={exporting || makingVoice}>
              {exporting ? "Export ho raha…" : "Export karo"}
            </Button>
          </div>
        </div>
        {status && <p className="text-center text-sm text-muted-foreground">{status}</p>}

        <label className="self-start text-sm text-muted-foreground">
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
          <div className="flex gap-2 self-start">
            {shots.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt="" className="h-16 w-10 rounded object-cover" />
            ))}
          </div>
        )}

        <label className="self-start text-sm text-muted-foreground">
          Background music (optional)
          <input
            type="file"
            accept="audio/*"
            className="mt-1 block text-xs"
            onChange={(e) => setMusicFile(e.target.files?.[0] ?? null)}
          />
          <span className="mt-1 block text-xs">
            {musicFile
              ? `${musicFile.name} — export mein halki awaaz mein loop hoga`
              : "Koi bhi mp3/wav chalega · preview mein nahi sunega, sirf exported reel mein"}
          </span>
        </label>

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

      <details className="w-full max-w-sm rounded-md border border-border p-3">
        <summary className="cursor-pointer font-display font-semibold">
          Reel script badlo ({scenes.length} scenes · ~{totalSec.toFixed(1)}s)
        </summary>
        <div className="mt-3 flex flex-col gap-3">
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
      </details>
    </div>
  );
}
