import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badge = cva("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", {
  variants: {
    tone: {
      neutral: "bg-paper-2 text-ink-2",
      live: "bg-[#fff1d6] text-[#8a5200]",
      ok: "bg-[#dcf5ea] text-ok",
      warn: "bg-[#fdebd0] text-warn",
      bad: "bg-[#fde0e3] text-bad",
      brand: "bg-cyano-tint text-cyano-deep",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ tone, className, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}
