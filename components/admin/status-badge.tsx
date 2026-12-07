import { Badge } from "@/components/ui/badge";
import type { EventStatus } from "@/lib/database/types";

const MAP: Record<EventStatus, { tone: "live" | "warn" | "neutral" | "ok"; label: string }> = {
  active: { tone: "ok", label: "Live" },
  paused: { tone: "warn", label: "Paused" },
  ended: { tone: "neutral", label: "Ended" },
  archived: { tone: "neutral", label: "Archived" },
  draft: { tone: "neutral", label: "Draft" },
};

export function StatusBadge({ status }: { status: EventStatus }) {
  const s = MAP[status];
  return (
    <Badge tone={s.tone}>
      {status === "active" && <span className="size-1.5 rounded-full bg-ok" style={{ animation: "live-dot 1.6s ease-in-out infinite" }} />}
      {s.label}
    </Badge>
  );
}
