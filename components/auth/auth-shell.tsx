import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { HeroWall } from "@/components/marketing/hero-wall";

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" aria-label="Keepsake home" className="w-fit"><Wordmark /></Link>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">{children}</main>
      </div>
      <aside className="relative hidden bg-ink lg:block" aria-hidden>
        <HeroWall className="absolute inset-0 opacity-90" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/90 to-transparent p-10 pt-24">
          <p className="display-soft max-w-sm text-3xl text-white">Photos arrive from every table. The wall makes room.</p>
        </div>
      </aside>
    </div>
  );
}
