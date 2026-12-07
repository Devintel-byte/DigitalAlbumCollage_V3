"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ExternalLink, Pause, Play, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/admin/api";
import { formatEventDate } from "@/lib/utils";
import type { MemoryEvent } from "@/lib/database/types";
import { StatusBadge } from "./status-badge";
import { ModerationTab } from "./tabs/moderation";
import { BrandingTab } from "./tabs/branding";
import { FeaturedTab } from "./tabs/featured";
import { ShareTab } from "./tabs/share";
import { AlbumTab } from "./tabs/album";
import { SettingsTab } from "./tabs/settings";

export type ConsoleEvent = MemoryEvent & { my_role: "owner" | "moderator" };

export function EventConsole({ initialEvent }: { initialEvent: ConsoleEvent }) {
  const [event, setEvent] = useState(initialEvent);
  const owner = event.my_role === "owner";
  const [busy, setBusy] = useState(false);

  const merge = (patch: Partial<ConsoleEvent>) => setEvent((e) => ({ ...e, ...patch }));

  const setStatus = async (status: "active" | "paused" | "ended") => {
    setBusy(true);
    try {
      await api(`/api/admin/events/${event.id}`, { method: "PATCH", body: { status } });
      merge({ status, uploads_enabled: status === "active" });
      toast.success(status === "active" ? "Uploads resumed" : status === "paused" ? "Uploads paused" : "Event ended");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const closed = event.status === "ended" || event.status === "archived";

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm font-medium text-mute hover:text-ink"><ArrowLeft className="size-4" />All events</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="display-soft text-3xl sm:text-5xl">{event.name}</h1>
              <StatusBadge status={event.status} />
            </div>
            <p className="mt-1 text-sm text-mute">
              {event.event_date ? formatEventDate(event.event_date) : "No date set"}
              {!owner && " · You can moderate this event"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline"><a href={`/wall/${event.slug}`} target="_blank" rel="noreferrer"><ExternalLink />Open wall</a></Button>
            {owner && !closed && (event.status === "active"
              ? <Button variant="outline" loading={busy} onClick={() => setStatus("paused")}><Pause />Pause uploads</Button>
              : <Button loading={busy} onClick={() => setStatus("active")}><Play />Resume uploads</Button>)}
            {owner && event.status !== "ended" && event.status !== "archived" && (
              <Dialog>
                <DialogTrigger asChild><Button variant="ghost"><Square />End event</Button></DialogTrigger>
                <DialogContent title="End this event?" description="Guests will no longer be able to add photos. The wall and your album stay available, and you can reopen the event later in Settings.">
                  <div className="flex justify-end gap-2">
                    <DialogClose asChild><Button variant="outline">Keep it open</Button></DialogClose>
                    <DialogClose asChild><Button variant="danger" onClick={() => setStatus("ended")}>End event</Button></DialogClose>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </div>
      </div>

      <Tabs defaultValue="moderation">
        <TabsList aria-label="Event sections">
          <TabsTrigger value="moderation">Photos</TabsTrigger>
          {owner && <TabsTrigger value="look">Look</TabsTrigger>}
          {owner && <TabsTrigger value="featured">Featured</TabsTrigger>}
          <TabsTrigger value="share">Share</TabsTrigger>
          {owner && <TabsTrigger value="album">Album</TabsTrigger>}
          {owner && <TabsTrigger value="settings">Settings</TabsTrigger>}
        </TabsList>
        <div className="pt-6">
          <TabsContent value="moderation"><ModerationTab event={event} /></TabsContent>
          {owner && <TabsContent value="look"><BrandingTab event={event} onSaved={(branding) => merge({ branding })} /></TabsContent>}
          {owner && <TabsContent value="featured"><FeaturedTab event={event} onChange={merge} /></TabsContent>}
          <TabsContent value="share"><ShareTab event={event} /></TabsContent>
          {owner && <TabsContent value="album"><AlbumTab event={event} onChange={merge} /></TabsContent>}
          {owner && <TabsContent value="settings"><SettingsTab event={event} onChange={merge} /></TabsContent>}
        </div>
      </Tabs>
    </div>
  );
}
