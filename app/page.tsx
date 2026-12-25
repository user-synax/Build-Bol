import Link from "next/link";

const primaryCta =
  "inline-flex h-12 items-center justify-center rounded-md bg-foreground px-7 text-base font-medium text-background transition-colors hover:bg-foreground/85";
const secondaryCta =
  "inline-flex h-12 items-center justify-center rounded-md border border-border px-7 text-base font-medium transition-colors hover:bg-accent";

const HOW = [
  {
    n: "01",
    title: "Repo link dalo",
    desc: "Public GitHub repo aur date choose karo. Us din ke commits, files aur line-counts khud mil jayenge.",
  },
  {
    n: "02",
    title: "Apni awaaz mein batao",
    desc: "30-sec voice note record karo, file upload karo — ya bina mic ke commits se text auto-banao.",
  },
  {
    n: "03",
    title: "Posts taiyaar",
    desc: "3 hooks, X post (280 characters ke andar) aur LinkedIn post — sab tumhare facts se, ek click mein copy karo.",
  },
  {
    n: "04",
    title: "Reel download karo",
    desc: "Bulbul voiceover, karaoke captions aur animated stats ke saath 30+ second ki vertical reel. Export ready.",
  },
];

const SARVAM = [
  {
    name: "Saaras",
    model: "saaras:v4",
    desc: "Voice note ko text mein badalta hai — Hinglish samajhta hai, BuildBol jaise naam sahi sunta hai.",
  },
  {
    name: "Sarvam 105B",
    model: "sarvam-105b",
    desc: "Commits aur transcript se hooks, posts aur reel script likhta hai. Sirf tumhare diye facts, kuch invent nahi.",
  },
  {
    name: "Bulbul",
    model: "bulbul:v4-flash",
    desc: "Reel ki voiceover — codemix script par sahi pronunciation, natural pace, reel-specific voice ke saath.",
  },
];

export default function LandingPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 sm:px-6">
      {/* Nav */}
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5">
          <span className="rounded-lg bg-foreground px-2.5 py-1 font-display text-lg font-bold text-background">
            B
          </span>
          <span className="font-display text-xl font-bold tracking-tight">BuildBol</span>
        </div>
        <nav className="flex items-center gap-5 text-sm text-muted-foreground">
          <a href="#how" className="hidden transition-colors hover:text-foreground sm:block">
            Kaise kaam karta hai
          </a>
          <a href="#sarvam" className="hidden transition-colors hover:text-foreground sm:block">
            Sarvam AI
          </a>
          <Link
            href="/studio"
            className="inline-flex h-9 items-center rounded-md bg-foreground px-4 font-medium text-background transition-colors hover:bg-foreground/85"
          >
            App kholo →
          </Link>
        </nav>
      </header>

      {/* Hero */}
      <section className="flex flex-col items-center gap-6 py-20 text-center sm:py-28">
        <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
          Sarvam Year-End Hackathon · Post More Online
        </p>
        <h1 className="max-w-3xl font-display text-5xl leading-[1.05] font-bold tracking-tight sm:text-7xl">
          Apna <span className="text-amber-400">build</span> bolo.
          <br />
          Post ho jayega.
        </h1>
        <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
          Din ke GitHub commits aur ek chhota voice note dalo — BuildBol ready-to-publish
          X aur LinkedIn posts, plus ek vertical reel bana dega. Teen minute se kam mein.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/studio" className={primaryCta}>
            Abhi banao →
          </Link>
          <a href="#how" className={secondaryCta}>
            Kaise kaam karta hai
          </a>
        </div>
        <p className="font-mono text-xs text-muted-foreground">
          No login · Public repo chahiye bas · Mic nahi hai to commits se text auto
        </p>
      </section>

      {/* Studio preview (static mock) */}
      <section className="mx-auto w-full max-w-3xl rounded-2xl border border-border bg-card/40 p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <p className="font-mono text-xs text-muted-foreground">buildbol · studio preview</p>
          <p className="font-mono text-xs text-muted-foreground">Step 3/4 · Posts</p>
        </div>
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border border-border px-3 py-1 text-foreground">
            ✓ Repo · campus-zen
          </span>
          <span className="rounded-full border border-border px-3 py-1 text-foreground">
            ✓ Awaaz · transcript ready
          </span>
          <span className="rounded-full bg-foreground px-3 py-1 font-medium text-background">
            3 · Posts
          </span>
          <span className="rounded-full border border-border px-3 py-1 text-muted-foreground">
            4 · Reel
          </span>
        </div>
        <div className="rounded-xl border border-border p-4">
          <p className="mb-2 text-sm font-medium">X post · 204/280</p>
          <p className="text-sm text-muted-foreground">
            Aaj maine campus-zen landing page par naye sections add kiye hain. Colleges, Grow,
            Safety aur FAQ sections banaye hain. Features section bhi update kiya — kaafi bada
            UI rework hua aaj. #webdev #landingpage
          </p>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 font-mono text-xs text-muted-foreground">
          <span className="rounded-md border border-border px-2.5 py-1">6 files changed</span>
          <span className="rounded-md border border-border px-2.5 py-1">+542 −108 lines</span>
          <span className="rounded-md border border-border px-2.5 py-1">~35 sec reel</span>
          <span className="rounded-md border border-border px-2.5 py-1">Hinglish</span>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-10 py-24">
        <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Chaar steps. Bas.
        </h2>
        <p className="mt-2 max-w-lg text-muted-foreground">
          Dashboard tumhe har step par batata hai abhi kya karna hai — sochna nahi padta.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HOW.map((s) => (
            <div key={s.n} className="rounded-2xl border border-border p-5">
              <p className="font-display text-2xl font-bold text-zinc-600">{s.n}</p>
              <h3 className="mt-3 font-medium">{s.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Sarvam */}
      <section id="sarvam" className="scroll-mt-10 border-t border-border py-24">
        <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
          Powered by Sarvam AI
        </p>
        <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Teeno Sarvam products, ek flow mein.
        </h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {SARVAM.map((s) => (
            <div key={s.name} className="rounded-2xl border border-border p-6">
              <h3 className="font-display text-xl font-bold">{s.name}</h3>
              <p className="mt-1 font-mono text-xs text-amber-400">{s.model}</p>
              <p className="mt-3 text-sm text-muted-foreground">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-border py-24 text-center">
        <h2 className="mx-auto max-w-xl font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Aaj ka build, aaj hi post karo.
        </h2>
        <p className="mx-auto mt-3 max-w-md text-muted-foreground">
          Repo link dalo, ek minute mein posts aur reel taiyaar. Build karna tumhara kaam,
          bolna hamara.
        </p>
        <Link href="/studio" className={primaryCta + " mt-8"}>
          Studio kholo →
        </Link>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-8 text-xs text-muted-foreground">
        <p>BuildBol — Apna build bolo.</p>
        <p>Ayush &amp; Dibakar · Sarvam Year-End Hackathon 2026</p>
      </footer>
    </main>
  );
}
