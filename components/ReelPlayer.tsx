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
// Har scene ka apna color theme — video boring ek-rang ka nahi lagta
const PALETTES = [
  { a: "#fbbf24", b: "#f472b6", rgbA: "251,191,36", rgbB: "244,114,182" },
  { a: "#a78bfa", b: "#22d3ee", rgbA: "167,139,250", rgbB: "34,211,238" },
  { a: "#4ade80", b: "#facc15", rgbA: "74,222,128", rgbB: "250,204,21" },
  { a: "#fb923c", b: "#f472b6", rgbA: "251,146,60", rgbB: "244,114,182" },
  { a: "#38bdf8", b: "#a78bfa", rgbA: "56,189,248", rgbB: "167,139,250" },
];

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
    const pal = PALETTES[idx % PALETTES.length];

    // --- background: dark + moving accent glows ---
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, W, H);
    const glow = (x: number, y: number, r: number, color: string) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    glow(240 + Math.sin(elapsedSec * 0.6) * 60, 420, 520, `rgba(${pal.rgbA},0.22)`);
    glow(860, 1450 + Math.cos(elapsedSec * 0.45) * 70, 560, `rgba(${pal.rgbB},0.16)`);

    // subtle dot grid texture
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    for (let gx = 60; gx < W; gx += 72) {
      for (let gy = 120; gy < H; gy += 72) {
        ctx.beginPath();
        ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // floating particles — hawa mein halka movement, video zinda lagti hai
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 26; i++) {
      const prog = (i * 173 + elapsedSec * (36 + (i % 5) * 14)) % (H + 120);
      const yy = H - prog + 60;
      const xx = 60 + ((i * 397) % (W - 120)) + Math.sin(elapsedSec * 1.3 + i) * 18;
      ctx.globalAlpha = 0.10 + 0.28 * Math.abs(Math.sin(elapsedSec * 1.5 + i * 1.7));
      ctx.beginPath();
      ctx.arc(xx, yy, 2 + (i % 3) * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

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
        const segGrad = ctx.createLinearGradient(x, 0, x + segW, 0);
        segGrad.addColorStop(0, pal.a);
        segGrad.addColorStop(1, pal.b);
        ctx.fillStyle = segGrad;
        rr(ctx, x, barY, segW * fill, 10, 5);
        ctx.fill();
      }
    });

    // --- ghost scene number ---
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.font = '700 380px "Space Grotesk", sans-serif';
    ctx.fillText(String(idx + 1).padStart(2, "0"), W - 30, 480);
    ctx.textAlign = "left";

    // --- scene entrance motion: content halke se settle hota hai ---
    ctx.save();
    ctx.translate(0, local < 0.6 ? (1 - easeOut(local / 0.6)) * 46 : 0);

    // --- scene type pill (top-left, bars ke neeche) ---
    ctx.font = '600 30px "Geist Mono", monospace';
    const pillText = scene.visual === "stat" ? "STATS" : scene.visual.toUpperCase();
    const pillW = ctx.measureText(pillText).width + 44;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    rr(ctx, 60, 84, pillW, 52, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1.5;
    rr(ctx, 60, 84, pillW, 52, 26);
    ctx.stroke();
    ctx.fillStyle = "#e4e4e7";
    ctx.fillText(pillText, 82, 120);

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
      shotGrad.addColorStop(1, pal.a);
      ctx.fillStyle = shotGrad;
      ctx.font = '700 78px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 180).slice(0, 2);
      lines.forEach((l, i) => ctx.fillText(l, 90, subBoxY - 70 - (lines.length - 1 - i) * 96));
     } else if (scene.visual === "stat") {
      const capGrad = ctx.createLinearGradient(90, 0, W - 90, 0);
      capGrad.addColorStop(0, "#fafafa");
      capGrad.addColorStop(1, pal.a);
      ctx.fillStyle = capGrad;
      ctx.font = '700 80px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 180).slice(0, 2);
      lines.forEach((l, i) => {
        const lp = easeOut((p - i * 0.1) / 0.5);
        ctx.globalAlpha = lp;
        ctx.fillText(l, 90, 250 + i * 100 + (1 - lp) * 50);
      });
      ctx.globalAlpha = 1;

      const stats: [number, string, string, string][] = [
        [totals.commits, "commits", "", "#fafafa"],
        [totals.filesChanged, "files changed", "", "#fafafa"],
        [totals.additions, "lines added", "+", "#4ade80"],
        [totals.deletions, "lines removed", "−", "#f87171"],
      ];
      const cardW = 430;
      const cardH = 300;
      const gapX = 40;
      const startX = (W - (cardW * 2 + gapX)) / 2;
      const startY = 520;
      stats.forEach(([value, label, prefix, color], i) => {
        const cx = startX + (i % 2) * (cardW + gapX);
        const cy = startY + Math.floor(i / 2) * (cardH + 44);
        const lp = easeOut((p - i * 0.12) / 0.55);
        ctx.save();
        ctx.globalAlpha = lp;
        ctx.translate(0, (1 - lp) * 60);
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        rr(ctx, cx, cy, cardW, cardH, 36);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.14)";
        ctx.lineWidth = 2;
        rr(ctx, cx, cy, cardW, cardH, 36);
        ctx.stroke();
        const shown = Math.round(value * easeOut((p - i * 0.12) / 0.7));
        const valGrad = ctx.createLinearGradient(cx, 0, cx + cardW, 0);
        valGrad.addColorStop(0, color);
        valGrad.addColorStop(1, "#fafafa");
        ctx.fillStyle = valGrad;
        ctx.font = '700 92px "Geist Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText(`${prefix}${shown.toLocaleString("en-IN")}`, cx + cardW / 2, cy + 155);
        ctx.fillStyle = "#a1a1aa";
        ctx.font = '500 40px "Space Grotesk", sans-serif';
        ctx.fillText(label, cx + cardW / 2, cy + 225);
        ctx.textAlign = "left";
        ctx.restore();
      });
    } else {
      // title scene: kinetic staggered lines + gradient text + animated accent bar
      ctx.font = '700 124px "Space Grotesk", sans-serif';
      const lines = wrapText(ctx, scene.caption, W - 180).slice(0, 4);
      const titleGrad = ctx.createLinearGradient(90, 0, W - 90, 0);
      titleGrad.addColorStop(0, "#fafafa");
      titleGrad.addColorStop(0.6, pal.a);
      titleGrad.addColorStop(1, pal.b);
      // title ke peeche expand hote rings — depth aur energy
      ctx.save();
      ctx.strokeStyle = `rgba(${pal.rgbB},1)`;
      ctx.lineWidth = 3;
      [270, 380, 500].forEach((r, ri) => {
        ctx.globalAlpha = 0.35 * easeOut(p / (0.5 + ri * 0.18));
        ctx.beginPath();
        ctx.arc(W / 2, 900, r * (0.82 + 0.18 * easeOut(p)), 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
      lines.forEach((l, i) => {
        const lp = easeOut((p - i * 0.14) / 0.45);
        ctx.save();
        ctx.globalAlpha = lp;
        ctx.fillStyle = titleGrad;
        ctx.fillText(l, 90, 780 + i * 152 + (1 - lp) * 80);
        ctx.restore();
      });
      const grad = ctx.createLinearGradient(90, 0, 90 + 520, 0);
      grad.addColorStop(0, pal.a);
      grad.addColorStop(1, pal.b);
      ctx.fillStyle = grad;
      rr(ctx, 90, 780 + lines.length * 152 + 10, 520 * easeOut(p / 0.7), 18, 9);
      ctx.fill();
    }

    // --- BuildBol watermark ---
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(250,250,250,0.75)";
    ctx.font = '700 42px "Space Grotesk", sans-serif';
    ctx.fillText("BuildBol", 60, H - 42);
    // decorative equalizer bars (bottom-right) — music energy feel
    for (let i = 0; i < 5; i++) {
      const bh = 14 + Math.abs(Math.sin(elapsedSec * 3 + i * 1.3)) * 44;
      ctx.fillStyle = `rgba(${pal.rgbA},0.85)`;
      rr(ctx, W - 215 + i * 36, H - 42 - bh, 18, bh, 6);
      ctx.fill();
    }

    // --- karaoke subtitle: current word highlight hota hai ---
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    rr(ctx, 60, subBoxY, W - 120, subBoxH, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    rr(ctx, 60, subBoxY, W - 120, subBoxH, 28);
    ctx.stroke();
    ctx.font = '600 48px "Space Grotesk", sans-serif';
    visibleLines.forEach((line, li) => {
      const lineTotalW = line.reduce((a, w) => a + w.w, 0) + spaceW * (line.length - 1);
      let x = (W - lineTotalW) / 2;
      const y = subBoxY + 68 + li * 68;
      for (const word of line) {
        if (word.globalIdx === curWord) {
          ctx.fillStyle = pal.a;
        } else if (word.globalIdx < curWord) {
          ctx.fillStyle = "#fafafa";
        } else {
          ctx.fillStyle = "rgba(250,250,250,0.45)";
        }
        ctx.fillText(word.text, x, y);
        x += word.w + spaceW;
      }
    });

    ctx.restore(); // entrance translate khatam

    // --- scene transition fades: smooth cuts like pro edits ---
    const fadeIn = p < 0.1 ? 1 - p / 0.1 : 0;
    const fadeOut = p > 0.9 ? (p - 0.9) / 0.1 : 0;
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
