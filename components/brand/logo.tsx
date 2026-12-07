import { cn } from "@/lib/utils";

/** Keepsake mark: a tiny mosaic with the centre left open, the same rule the wall follows. */
export function LogoMark({ className, tone = "ink" }: { className?: string; tone?: "ink" | "light" }) {
  const main = tone === "ink" ? "#0b1020" : "#ffffff";
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} role="img" aria-label="Keepsake">
      <rect x="1" y="1" width="13" height="19" rx="3.5" fill={main} />
      <rect x="16" y="1" width="15" height="9" rx="3.5" fill="#2b4bff" />
      <rect x="16" y="12" width="6" height="8" rx="2.5" fill={main} opacity="0.55" />
      <rect x="24" y="12" width="7" height="19" rx="3.5" fill={main} />
      <rect x="1" y="22" width="21" height="9" rx="3.5" fill="#ffb21e" />
    </svg>
  );
}

export function Wordmark({ className, tone = "ink" }: { className?: string; tone?: "ink" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark tone={tone} />
      <span className="display-soft text-[1.35rem]" style={{ color: tone === "ink" ? "var(--color-ink)" : "#fff" }}>Keepsake</span>
    </span>
  );
}
