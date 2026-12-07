"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { api } from "@/lib/admin/api";

export function NewEventDialog({ templates, label = "New event" }: { templates: { id: string; name: string }[]; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [moderate, setModerate] = useState(true);
  const [template, setTemplate] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { event } = await api<{ event: { id: string } }>("/api/admin/events", {
        body: { name, eventDate: date || null, moderationRequired: moderate, duplicateFrom: template || undefined },
      });
      toast.success("Event created");
      setOpen(false);
      router.push(`/admin/events/${event.id}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus />{label}</Button></DialogTrigger>
      <DialogContent title="New event" description="You can change everything later, including the look of the wall.">
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Event name" htmlFor="ev-name"><Input id="ev-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Amara & Tunde's wedding" autoFocus /></Field>
          <Field label="Date" htmlFor="ev-date" hint="Optional. Shown on the guest page."><Input id="ev-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          {templates.length > 0 && (
            <Field label="Start from" htmlFor="ev-template" hint="Copies the look and settings, not the photos.">
              <select id="ev-template" value={template} onChange={(e) => setTemplate(e.target.value)} className="h-10 rounded-control border border-line bg-surface px-3 text-sm">
                <option value="">A fresh event</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          )}
          <SwitchRow label="Approve photos before they appear" hint="Turn off to put every photo straight on the wall." checked={moderate} onCheckedChange={setModerate} />
          <Button type="submit" loading={busy} disabled={name.trim().length < 2}>Create event</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
