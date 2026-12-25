# BuildBol — PRD

Ayush · Sarvam Year-End Hackathon, Post More Online track · 25 Dec 2026

## Team

- Ayush
- Dibakar

## Problem and goal

Builders rarely post about their work because turning commits into a good post takes time. BuildBol ("apna build bolo") turns a day’s commits and a short Hinglish voice note into ready-to-publish posts and a 30-second vertical video.

**Goal:** a user goes from repo link to a finished post and reel in under 3 minutes.

**User:** a solo builder or small team building in public.

## User flow

1. Paste a public GitHub repo link and pick a day.
2. Record a voice note (under 30 seconds) and optionally add up to 3 screenshots.
3. Check the transcript and fix any mistakes.
4. Get three hooks, then an X post and a LinkedIn post for the chosen hook.
5. Edit the reel script, generate the voiceover, preview and download.

## Features

| Priority | Feature | Done when |
| --- | --- | --- |
| P0 | Commit fetch | Messages, files changed and line counts load for the chosen day in IST |
| P0 | Voice note | Audio is transcribed and the text is editable |
| P0 | Post generation | 3 hooks, an X post within 280 characters and a LinkedIn post, using only facts from the commits and note |
| P0 | Reel | 1080x1920, about 30 seconds, captions, commit stats, screenshots and voiceover |
| P1 | Language switch | Hinglish, Hindi or English output |
| P1 | Journey view | Day 1 to Day 5 entries combined into a final recap post |

**Out of scope:** auto-posting, login, private repos, templates marketplace, analytics.

## Tech stack

| Layer | Choice |
| --- | --- |
| App | Next.js App Router, TypeScript, Bun |
| UI | Tailwind CSS, shadcn/ui (New York, dark), Zustand |
| Speech to text | Sarvam Saaras (saaras:v4) |
| Writing | Sarvam 105B (sarvam-105b) |
| Voiceover | Sarvam Bulbul (bulbul:v4-flash) |
| Data | GitHub REST API; MongoDB with Mongoose only for the P1 journey view |
| Video | Canvas, Web Audio and MediaRecorder in the browser |
| Validation | Zod |
| Hosting | Vercel |

Video is rendered in the browser, so no render server is needed. Export format depends on the browser: record MP4 where supported, and test this on day 1.

## Architecture

```
repo/
  app/          pages and thin API routes
  components/   UI and reel canvas
  server/       github, sarvam, prompts, schemas
```

| Route | Input | Output |
| --- | --- | --- |
| POST /api/commits | repo URL, date | commit summary |
| POST /api/transcribe | audio file | transcript |
| POST /api/generate | summary, transcript, language | hooks, posts, reel scenes (JSON) |
| POST /api/voice | scene text, language | audio |

Each reel scene is `{ caption, voiceText, visual: "stat" | "screenshot" | "title", durationMs }`. Scene length follows the actual audio length.

## Quality, security and limits

- Sarvam and GitHub keys stay on the server. The repo is public, so commit only `.env.example`.
- Rate limit each route by IP to protect the hackathon credits.
- Validate the model’s JSON with Zod and retry once on failure.
- Sarvam 105B reasons by default and reasoning uses output tokens, so set a generous max\_tokens or turn reasoning off.
- Treat commit messages as data in prompts, not as instructions.
- GitHub allows few unauthenticated requests, so use a server token and cache results.

## Roadmap

Each day ends with a working deploy, a commit and a leaderboard update. Send updates before midnight; there are no reviews from 12 AM to 8 AM IST.

### 25 Dec: foundation

| When | Task | Done when |
| --- | --- | --- |
| Morning | Register on Luma, join Discord, create the Sarvam API key, ask the track question | Key works |
| Afternoon | Public repo, Next.js setup, env example, first Vercel deploy | Live link opens |
| Evening | Commit fetch route and repo input screen | Today’s commits show |
| Night | Test canvas plus audio export on desktop and phone | A 5-second clip downloads |

### 26 Dec: voice to post

| When | Task | Done when |
| --- | --- | --- |
| Morning | Voice recorder and Saaras transcription | Transcript is editable |
| Afternoon | Sarvam 105B prompts for hooks, posts and reel scenes, with Zod checks | Valid JSON comes back |
| Evening | Post screen with copy buttons | One full post from real commits |
| Night | First social post, made with BuildBol | Link added on the hackathon site |

### 27 Dec: reel

| When | Task | Done when |
| --- | --- | --- |
| Morning | Three canvas scenes: title, commit stats, screenshot | Preview plays |
| Afternoon | Bulbul voiceover and caption timing | Audio and captions match |
| Evening | Export and download | A 30-second reel saves |
| Night | Make a reel of days 1 to 3 and fix what looks weak | Reel is good enough to post |

### 28 Dec: finish

| When | Task | Done when |
| --- | --- | --- |
| Morning | Loading and error states, rate limits, mobile layout | Full flow works on a phone |
| Afternoon | Language switch, then journey view if time remains | P0 still works |
| Evening | Ask 3 people to try it and fix the top problems | No blocker left |
| Night | Feature freeze and Sarvam product feedback form | Feedback sent |

### 29 Dec: ship and submit

| When | Task | Done when |
| --- | --- | --- |
| Morning | Bug fixes only and README with setup and Sarvam usage | A fresh clone runs |
| Afternoon | Record the demo video | Video link works |
| Evening | Final recap reel and second social post | Both posts submitted |
| By 10 PM | Final submission as announced on Discord | Confirmation saved |

### After 30 Dec

Winners are announced on Discord and by email. Keep the live link working until then.

## Success criteria

- The full flow works on the live link without a login.
- All three Sarvam products are visible in the public code.
- Both hackathon posts are made with the tool and tag @SarvamAI and @SarvamForDevs.

## Open questions

- Does the Post More Online track judge only the social post, or the project too? Confirm on Discord.
- How are final submissions made? Details are due on Discord before 30 Dec.
