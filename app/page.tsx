import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-4xl font-bold">BuildBol</h1>
      <p className="max-w-md text-muted-foreground">
        Apna build bolo — din ke commits aur ek chhote voice note se
        ready-to-publish post aur reel.
      </p>
      <Button>Start building</Button>
    </main>
  );
}
