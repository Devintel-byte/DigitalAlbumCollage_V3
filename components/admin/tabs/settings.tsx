"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Archive, Copy, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { api } from "@/lib/admin/api";
import type { ConsoleEvent } from "../event-console";

function ConfirmDanger({ trigger, title, body, name, action, cta }: { trigger: React.ReactNode; title: string; body: string; name: string; action: () => Promise<void>; cta: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog onOpenChange={() => setText("")}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={body}>
        <Field label={`Type “${name}” to confirm`} htmlFor="confirm-name"><Input id="confirm-name" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button variant="danger" loading={busy} disabled={text !== name} onClick={async () => { setBusy(true); try { await action(); } finally { setBusy(false); } }}>{cta}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SettingsTab({ event, onChange }: { event: ConsoleEvent; onChange: (p: Partial<ConsoleEvent>) => void }) {
  const router = useRouter();
  const [name, setName] = useState(event.name);
  const [date, setDate] = useState(event.event_date ?? "");
  const [maxPer, setMaxPer] = useState(event.max_photos_per_guest);
  const [maxMb, setMaxMb] = useState(event.max_file_mb);
  const [members, setMembers] = useState<{ adminId: string; email: string; role: string }[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const patch = useCallback(async (body: Record<string, unknown>, ok = "Saved") => {
    setBusy(true);
    try {
      await api(`/api/admin/events/${event.id}`, { method: "PATCH", body });
      onChange(body as Partial<ConsoleEvent>);
      toast.success(ok);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }, [event.id, onChange]);

  const loadMembers = useCallback(() => api<{ members: typeof members }>(`/api/admin/events/${event.id}/members`).then((r) => setMembers(r.members)).catch(() => undefined), [event.id]);
  useEffect(() => { void loadMembers(); }, [loadMembers]);

  const addMember = async () => {
    try {
      await api(`/api/admin/events/${event.id}/members`, { body: { email } });
      setEmail("");
      toast.success("Moderator added");
      void loadMembers();
    } catch (e) { toast.error((e as Error).message); }
  };

  const duplicate = async () => {
    try {
      const { event: copy } = await api<{ event: { id: string } }>("/api/admin/events", { body: { name: `${event.name} (copy)`, eventDate: null, moderationRequired: event.moderation_required, duplicateFrom: event.id } });
      toast.success("Copied. Photos weren't included.");
      router.push(`/admin/events/${copy.id}`);
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="grid content-start gap-6">
        <Card>
          <CardHeader><CardTitle>Event details</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <Field label="Name" htmlFor="s-name"><Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></Field>
            <Field label="Date" htmlFor="s-date"><Input id="s-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Button className="w-fit" loading={busy} disabled={(name === event.name && date === (event.event_date ?? "")) || name.trim().length < 2} onClick={() => patch({ name: name.trim(), event_date: date || null })}>Save details</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Uploads</CardTitle><CardDescription>These apply to guests straight away.</CardDescription></CardHeader>
          <CardContent className="grid gap-3">
            <div className="divide-y divide-line">
              <SwitchRow label="Approve photos before they appear" hint="Off puts every photo straight on the wall." checked={event.moderation_required} onCheckedChange={(v) => void patch({ moderation_required: v })} />
              <SwitchRow label="Keep full-size originals" hint="Off saves storage: the sharp 1800px copy is kept." checked={event.keep_originals} onCheckedChange={(v) => void patch({ keep_originals: v })} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Photos per guest" htmlFor="s-per"><Input id="s-per" type="number" min={1} max={500} value={maxPer} onChange={(e) => setMaxPer(Number(e.target.value))} /></Field>
              <Field label="Largest file (MB)" htmlFor="s-mb"><Input id="s-mb" type="number" min={1} max={64} value={maxMb} onChange={(e) => setMaxMb(Number(e.target.value))} /></Field>
            </div>
            <Button className="w-fit" loading={busy} disabled={maxPer === event.max_photos_per_guest && maxMb === event.max_file_mb} onClick={() => patch({ max_photos_per_guest: maxPer, max_file_mb: maxMb })}>Save limits</Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid content-start gap-6">
        <Card>
          <CardHeader><CardTitle>Moderators</CardTitle><CardDescription>They can approve, reject and remove photos. They can&apos;t change the look, settings or export.</CardDescription></CardHeader>
          <CardContent className="grid gap-3">
            <ul className="divide-y divide-line text-sm">
              {members.map((m) => (
                <li key={m.adminId} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate">{m.email}</span>
                  {m.role === "owner" ? <span className="text-xs text-mute">Owner</span> : (
                    <Button size="icon" variant="ghost" aria-label={`Remove ${m.email}`} onClick={async () => { try { await api(`/api/admin/events/${event.id}/members`, { method: "DELETE", body: { adminId: m.adminId } }); void loadMembers(); } catch (e) { toast.error((e as Error).message); } }}><X /></Button>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their Keepsake account email" aria-label="Moderator email" />
              <Button variant="outline" disabled={!email.includes("@")} onClick={addMember}><UserPlus />Add</Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Event lifecycle</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={duplicate}><Copy />Use as a template</Button>
            {event.status === "ended" || event.status === "archived"
              ? <Button variant="outline" onClick={() => void patch({ status: "active" }, "Event reopened")}>Reopen event</Button>
              : null}
            {event.status !== "archived" && <Button variant="outline" onClick={() => void patch({ status: "archived" }, "Archived")}><Archive />Archive</Button>}
          </CardContent>
        </Card>

        <Card className="border-bad/30">
          <CardHeader><CardTitle className="text-bad">Danger zone</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <ConfirmDanger
              name={event.name} title="Clear every photo?" cta="Clear photos"
              body="This permanently deletes all photos and their files for this event. The event, its look and its QR code stay."
              trigger={<Button variant="outline" className="w-fit text-bad"><Trash2 />Clear all photos</Button>}
              action={async () => {
                try { const r = await api<{ removedCount: number; storageCleanupWarning: boolean }>(`/api/admin/events/${event.id}/clear`, { body: { confirmation: event.name } }); toast.success(`${r.removedCount} photos cleared${r.storageCleanupWarning ? ". Some stored files may need deleting in UploadThing." : ""}`); router.refresh(); } catch (e) { toast.error((e as Error).message); }
              }}
            />
            <ConfirmDanger
              name={event.name} title="Delete this event?" cta="Delete event"
              body="This permanently deletes the event, its photos and its album page. The QR code will stop working."
              trigger={<Button variant="danger" className="w-fit"><Trash2 />Delete event</Button>}
              action={async () => {
                try { await api(`/api/admin/events/${event.id}`, { method: "DELETE", body: { confirmation: event.name } }); toast.success("Event deleted"); router.replace("/admin"); router.refresh(); } catch (e) { toast.error((e as Error).message); }
              }}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
