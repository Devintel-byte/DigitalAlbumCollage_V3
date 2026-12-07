import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { HeroWall } from "@/components/marketing/hero-wall";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const reliability = [
  { title: "Small on the phone, fast on the network", body: "Photos are resized before they leave the phone, so a typical one is about 150 KB instead of 5 MB. On a weak signal they shrink further." },
  { title: "A dropped signal never loses a photo", body: "Every photo is saved on the guest's phone first and sends itself when the connection is back, even if they close the tab." },
  { title: "The wall repairs itself", body: "If the venue Wi-Fi drops, the screen keeps showing what it has, reconnects on its own and catches up from the database." },
  { title: "Nothing for guests to install", body: "They scan, tap Take a photo, and they're done. No app, no account, no password." },
];

const surfaces = [
  { who: "Guests", what: "Scan the code on the table. Take a photo or choose one from the gallery, with a name if they like. They see exactly where their photo is." },
  { who: "You", what: "Approve photos before they appear, or let them straight through. Pin a great shot big on the wall, remove one in a tap, and change the look while the wall is live." },
  { who: "The room", what: "A full-screen collage that rearranges as photos arrive. Your logo sits dead centre and nothing ever covers it." },
];

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" aria-label="Keepsake home"><Wordmark /></Link>
        <nav aria-label="Main" className="flex items-center gap-1.5">
          <a href="#how" className="hidden rounded-control px-3 py-2 text-sm font-medium text-mute hover:text-ink sm:block">How it works</a>
          <a href="#signal" className="hidden rounded-control px-3 py-2 text-sm font-medium text-mute hover:text-ink sm:block">Bad Wi-Fi</a>
          <Link href="/sign-in" className={cn(buttonVariants({ variant: "ghost" }))}>Sign in</Link>
          <Link href="/sign-up" className={cn(buttonVariants({ variant: "ink" }))}>Start free</Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto w-full max-w-7xl px-5 pb-16 pt-8 sm:px-8 sm:pb-24 sm:pt-14">
          <h1 className="display max-w-5xl text-[clamp(3.2rem,9.5vw,8.5rem)]">
            Every phone in the room, one wall.
          </h1>
          <div className="mt-8 flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
            <p className="max-w-xl text-lg leading-relaxed text-mute">
              Guests scan a code and add photos. Keepsake arranges them into a live collage on your venue screen, and you decide what goes up.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/sign-up" className={cn(buttonVariants({ size: "lg" }))}>Create your wall</Link>
              <Link href="/sign-in" className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>Sign in</Link>
            </div>
          </div>

          <div className="relative mt-12 aspect-[4/3] overflow-hidden rounded-[1.75rem] border border-ink/10 shadow-[0_40px_90px_-40px_rgb(11_16_32/0.55)] sm:aspect-[16/10]">
            <HeroWall className="absolute inset-0" />
            <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur">
              <span className="size-2 rounded-full bg-tungsten" style={{ animation: "live-dot 1.6s ease-in-out infinite" }} />
              Live wall, running now
            </div>
          </div>
        </section>

        <section id="how" className="border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1fr_2fr]">
            <h2 className="display-soft text-4xl sm:text-5xl">Three screens, one flow.</h2>
            <dl className="grid gap-x-10 gap-y-9 sm:grid-cols-3">
              {surfaces.map((s) => (
                <div key={s.who} className="border-t-2 border-ink pt-4">
                  <dt className="text-lg font-bold tracking-tight">{s.who}</dt>
                  <dd className="mt-2 text-[0.95rem] leading-relaxed text-mute">{s.what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="signal" className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-[5fr_6fr]">
            <div>
              <h2 className="display-soft text-4xl sm:text-5xl">Built for venues with bad Wi-Fi and good parties.</h2>
              <p className="mt-5 max-w-md leading-relaxed text-mute">
                Ballrooms, tents and conference halls are where signals fail. Keepsake treats a weak connection as normal, not as an error.
              </p>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {reliability.map((r) => (
                <li key={r.title} className="grid gap-1 py-5">
                  <h3 className="font-semibold tracking-tight">{r.title}</h3>
                  <p className="text-[0.95rem] leading-relaxed text-mute">{r.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-ink text-paper">
          <div className="mx-auto flex w-full max-w-7xl flex-col items-start gap-6 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="display-soft text-4xl sm:text-5xl">Your colours. Your logo. Dead centre.</h2>
              <p className="mt-3 max-w-lg text-paper/70">Set the look in minutes and watch the wall change as you edit. Then print the QR code and put it on the tables.</p>
            </div>
            <Link href="/sign-up" className={cn(buttonVariants({ size: "lg" }), "bg-tungsten text-ink hover:bg-[#ffc24a]")}>Create your wall</Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-mute sm:px-8">
        <Wordmark className="scale-90 opacity-80" />
        <p>Made for moments worth keeping.</p>
      </footer>
    </div>
  );
}
