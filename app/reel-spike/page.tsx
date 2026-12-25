"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

const W = 1080;
const H = 1920;
const DURATION_MS = 5000;
const MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

function drawFrame(ctx: CanvasRenderingContext2D, t: number) {
  const p = Math.min(t / DURATION_MS, 1);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#0a0a0a");
  grad.addColorStop(1, "#1c1c22");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#fafafa";
  ctx.textAlign = "center";
  ctx.font = '700 140px "Space Grotesk", sans-serif';
  ctx.fillText("BuildBol", W / 2, 700);

  ctx.font = '500 64px "Space Grotesk", sans-serif';
  ctx.fillStyle = "#a1a1aa";
  ctx.fillText("commits → post → reel", W / 2, 820);

  ctx.font = '700 96px "Geist Mono", monospace';
  ctx.fillStyle = "#fafafa";
  ctx.fillText(`Day 1 · ${Math.round(p * 100)}%`, W / 2, 1150);

  // progress bar
  ctx.fillStyle = "#27272a";
  ctx.fillRect(140, 1250, W - 280, 24);
  ctx.fillStyle = "#fafafa";
  ctx.fillRect(140, 1250, (W - 280) * p, 24);
}

export default function ReelSpikePage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [supported, setSupported] = useState<string[]>([]);
  const [status, setStatus] = useState("Ready");
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [clipInfo, setClipInfo] = useState("");

  useEffect(() => {
    if (typeof MediaRecorder === "undefined") {
      setSupported(["MediaRecorder: NOT AVAILABLE"]);
      return;
    }
    setSupported(
      MIME_CANDIDATES.filter((m) => MediaRecorder.isTypeSupported(m)).map((m) => m.split(";")[0])
    );
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawFrame(ctx, 0);
  }, []);

  async function record() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setClipUrl(null);
    setClipInfo("");
    setStatus("Recording…");

    try {
      const mime = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("Is browser mein koi supported video format nahi mila");

      const audioCtx = new AudioContext();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      gain.gain.value = 0.08;
      osc.frequency.value = 440;
      const audioDest = audioCtx.createMediaStreamDestination();
      osc.connect(gain).connect(audioDest);
      osc.start();

      const canvasStream = canvas.captureStream(30);
      const stream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);

      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context nahi mila");
      const start = performance.now();
      const tick = () => {
        const elapsed = performance.now() - start;
        drawFrame(ctx, elapsed);
        if (elapsed < DURATION_MS) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);

      recorder.start(200);
      await new Promise((r) => setTimeout(r, DURATION_MS));
      recorder.stop();
      osc.stop();
      await audioCtx.close();

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        setClipUrl(url);
        setClipInfo(`${mime.split(";")[0]} · ${(blob.size / 1024).toFixed(0)} KB`);
        setStatus("Done — neeche clip dekho / download karo");
      };
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Recording fail ho gayi");
    }
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-4 p-6">
      <h1 className="font-display text-2xl font-bold">Reel export spike</h1>
      <p className="font-mono text-xs text-muted-foreground">
        Supported: {supported.length ? [...new Set(supported)].join(", ") : "checking…"}
      </p>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="h-auto w-64 rounded-lg border border-border"
      />

      <Button onClick={record}>Record 5-sec clip</Button>
      <p className="text-sm text-muted-foreground">{status}</p>

      {clipUrl && (
        <div className="flex flex-col items-center gap-2">
          <video src={clipUrl} controls className="w-64 rounded-lg border border-border" />
          <a
            href={clipUrl}
            download={`buildbol-spike.${clipInfo.startsWith("video/mp4") ? "mp4" : "webm"}`}
            className="text-sm underline"
          >
            Download clip ({clipInfo})
          </a>
        </div>
      )}
    </main>
  );
}
