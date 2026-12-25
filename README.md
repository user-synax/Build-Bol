<div align="center">

# BuildBol

### Apna build bolo.

**GitHub commits + ek chhota voice note → ready-to-publish posts aur 30-second reel.**

Repo link paste karo, din choose karo, apni awaaz mein batao aaj kya banaya — BuildBol tumhare commits aur voice note se X aur LinkedIn posts, plus ek vertical reel, teeno bana deta hai. Poora flow 3 minute se kam mein.

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square)
![Sarvam AI](https://img.shields.io/badge/Sarvam%20AI-Saaras%20%7C%20105B%20%7C%20Bulbul-orange?style=flat-square)
![Bun](https://img.shields.io/badge/Bun-1.4-pink?style=flat-square)

*Sarvam Year-End Hackathon · Post More Online track · Dec 2026*

</div>

---

## Problem

Builders roz code karte hain, lekin "aaj kya banaya" ko achhe post mein badalna mushkil lagta hai — time lagta hai, shabd nahi milte, aur post reh jata hai. BuildBol wahi gap bhar deta hai: tumhare din ke commits aur 30-second voice note se hi post aur reel taiyaar.

## Features

- **Commit fetch (IST)** — public repo URL + date dalo, us din ke commits files aur line-counts ke saath milte hain
- **Voice note, teen tareekon se** — mic se record karo, audio file upload karo, ya bina mic ke commits se khud text banao (phir edit kar lo)
- **Transcription (Sarvam Saaras)** — `codemix` mode Hinglish ke liye, `BuildBol` jaise proper nouns sahi sunne ke liye keyterms ke saath
- **Post generation (Sarvam 105B)** — 3 hooks, X post (280 characters ke andar), LinkedIn post, aur reel scenes — sab sirf tumhare diye facts se, kuch invent nahi hota. Output Zod se validate hota hai, fail ho to ek baar retry
- **Reel (1080×1920)** — title/stat/screenshot scenes, Bulbul voiceover, karaoke-style captions jo awaaz ke saath sync hote hain, browser mein hi export (MP4 jahan supported, warna WebM)
- **3 languages** — Hinglish, Hindi, English output

## How it works

1. **Repo aur date** — public GitHub link paste karo, din choose karo
2. **Awaaz** — 30-sec voice note record/upload karo, ya commits se text auto-banao
3. **Posts** — transcript check/edit karo, language chuno, 3 hooks + X + LinkedIn posts milte hain (copy buttons ke saath)
4. **Reel** — script edit karo, Bulbul voiceover suno, preview dekho, export karke download karo

Koi login nahi. Poora flow ek hi page par step-by-step chalta hai.

## Tech stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router), TypeScript, Bun |
| UI | Tailwind CSS v4, shadcn/ui, Geist/Inter/Space Grotesk fonts |
| Speech-to-text | Sarvam Saaras (`saaras:v4`, codemix mode) |
| Writing | Sarvam 105B (`sarvam-105b`) |
| Voiceover | Sarvam Bulbul (`bulbul:v4-flash`, `sunny_hi_reels` persona) |
| Data | GitHub REST API; MongoDB (Mongoose) — journey entries ke liye |
| Video | Canvas + Web Audio + MediaRecorder (browser mein hi, koi render server nahi) |
| Validation | Zod |

## Sarvam usage

Teeno Sarvam products server-side (`server/sarvam.ts`) se use hote hain — API key kabhi client ko nahi jati.

| Product | Endpoint | Kahan use hota hai |
| --- | --- | --- |
| Saaras v4 | `POST /speech-to-text` | Voice note → transcript (codemix, keyterms) |
| Sarvam 105B | `POST /v2/chat/completions` | Hooks, X/LinkedIn posts, reel scenes (JSON, Zod-validated) |
| Bulbul v4-flash | `POST /text-to-speech` | Reel voiceover (codemix script mein taaki pronunciation sahi aaye) |

Docs: [docs.sarvam.ai](https://docs.sarvam.ai)

## Quick start

**Prerequisites:** [Bun](https://bun.sh) (ya Node 18+), Sarvam API key, GitHub token (optional lekin recommended).

```bash
git clone https://github.com/<your-username>/buildbol.git
cd buildbol
bun install
cp .env.example .env.local
```

`.env.local` mein keys bharo:

| Variable | Kahan se milegi |
| --- | --- |
| `SARVAM_API_KEY` | Sarvam dashboard se API key |
| `GITHUB_TOKEN` | GitHub → Settings → Developer settings → Fine-grained tokens → **Public repositories (read-only)** + `Contents: Read-only`. Bina token ke bhi chalega, lekin rate limit 60/hr ho jayega (token ke saath 5,000/hr) |
| `MONGODB_URI` | Local ke liye `mongodb://localhost:27017/buildbol`. Deploy par MongoDB Atlas ki SRV string yahan daalna |

```bash
bun run dev
```

Browser mein [http://localhost:3000](http://localhost:3000) kholo — bas, flow shuru.

> Keys sirf `.env.local` mein rehti hain (gitignored). Repo mein sirf `.env.example` commit hota hai.

## Project structure

```
app/
  page.tsx            Landing page
  studio/page.tsx     Studio wizard UI (Repo → Awaaz → Posts → Reel)
  api/
    commits/route.ts   Day-wise commit fetch (IST)
    transcribe/route.ts  Saaras transcription
    generate/route.ts  105B se hooks, posts, scenes
    voice/route.ts     Bulbul voiceover
    journey/route.ts   MongoDB mein journey entries (save/list/delete)
    health/route.ts    Deploy env check (Sarvam/GitHub/Mongo status)
components/
  ReelPlayer.tsx       Canvas reel preview + export
  ui/                  shadcn components
server/
  github.ts            GitHub REST client + IST day logic
  sarvam.ts            Saaras / 105B / Bulbul wrappers
  prompts.ts           Post-generation prompts
  schemas.ts           Zod schemas
  ratelimit.ts         Per-IP in-memory rate limiting
```

## Notes

- **Video format browser par depend karta hai:** jahan MediaRecorder MP4 support karta hai wahan MP4 milega, warna WebM. Dono hi seedha download ho jate hain.
- Saaras REST API 30-second clips leta hai — recorder aur upload dono mein yahi limit enforce hoti hai.
- Har API route per-IP rate-limited hai taaki hackathon credits surakshit rahen.

## Status

- [x] P0 — Commit fetch, voice note, post generation, reel export
- [x] P0 — Teenon Sarvam products integrated
- [x] P1 — Journey view (Day 1–5 combined recap, MongoDB mein save)
- [ ] Live demo link

## Team

**Ayush & Dibakar** — Sarvam Year-End Hackathon, Post More Online track.

*Apna build bolo. Roz.*
