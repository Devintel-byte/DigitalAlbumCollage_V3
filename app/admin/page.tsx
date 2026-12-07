import Link from "next/link";
import { CalendarDays, Clock, ImageIcon } from "lucide-react";
import { NewEventDialog } from "@/components/admin/new-event-dialog";
import { StatusBadge } from "@/components/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import { getCurrentAdmin } from "@/lib/auth/server";
import { listEventSummaries } from "@/lib/admin/data";

export default async function AdminHome() {
  const admin = await getCurrentAdmin();
  const events = admin ? await listEventSummaries(admin.id) : [];
  const owned = events.filter((e) => e.my_role === "owner").map((e) => ({ id: e.id, name: e.name }));

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display-soft text-4xl sm:text-5xl">Your events</h1>
          <p className="mt-1 text-mute">{events.length ? "Open an event to moderate photos, change the look or share the QR code." : "Create an event to get your QR code and live wall."}</p>
        </div>
        <NewEventDialog templates={owned} />
      </div>

      {events.length === 0 ? (
        <div className="grid place-items-center gap-3 rounded-panel border border-dashed border-line bg-surface px-6 py-16 text-center">
          <ImageIcon className="size-8 text-mute" />
          <h2 className="text-lg font-semibold">No events yet</h2>
          <p className="max-w-sm text-sm text-mute">An event gives you a guest link, a QR code and a wall URL. It takes under a minute to set up.</p>
          <NewEventDialog templates={[]} label="Create your first event" />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/admin/events/${e.id}`} className="group flex h-full flex-col gap-4 rounded-panel border border-line bg-surface p-5 shadow-lift transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-22px_rgb(11_16_32/0.35)]">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="display-soft text-2xl group-hover:text-cyano-deep">{e.name}</h2>
                  <StatusBadge status={e.status} />
                </div>
                <p className="flex items-center gap-1.5 text-sm text-mute">
                  <CalendarDays className="size-4" />
                  {e.event_date ? new Date(`${e.event_date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" }) : "No date set"}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  <Badge tone="neutral"><ImageIcon className="size-3.5" />{e.approved} on the wall</Badge>
                  {e.pending > 0 && <Badge tone="live"><Clock className="size-3.5" />{e.pending} waiting</Badge>}
                  {e.my_role === "moderator" && <Badge tone="brand">Moderator</Badge>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
