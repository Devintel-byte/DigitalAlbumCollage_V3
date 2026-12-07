import { NextResponse } from "next/server";
import { apiError, logAdminAction, requireEventAccess } from "@/lib/auth/server";
import { getSupabaseAdmin } from "@/lib/database/server";
import { publishWallEvent } from "@/lib/redis/client";
import { photoActionSchema, readJson } from "@/lib/validation/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ eventId: string }> };
const STATUSES = ["pending", "approved", "rejected", "removed"];
const ORIENTATIONS = ["portrait", "landscape", "square"];
// Never expose guest_token / guest_ip_hash to the browser, not even to hosts.
const COLUMNS =
  "id, event_id, client_photo_id, guest_name, guest_table, original_url, display_url, thumbnail_url, width, height, orientation, status, flag, featured, feature_slot, approved_at, created_at";

export async function GET(request: Request, { params }: Ctx) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId);
    if (!access.ok) return access.response;
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

    const q = new URL(request.url).searchParams;
    const status = q.get("status");
    const orientation = q.get("orientation");
    const search = q.get("q")?.trim().replace(/[%,()]/g, "");
    const since = q.get("since");
    const until = q.get("until");
    const limit = Math.min(300, Math.max(1, Number(q.get("limit") ?? 120) || 120));

    let query = supabase.from("photos").select(COLUMNS, { count: "exact" }).eq("event_id", eventId).order("created_at", { ascending: false }).limit(limit);
    if (status && STATUSES.includes(status)) query = query.eq("status", status);
    if (orientation && ORIENTATIONS.includes(orientation)) query = query.eq("orientation", orientation);
    if (search) query = query.or(`guest_name.ilike.%${search}%,guest_table.ilike.%${search}%`);
    if (since && !Number.isNaN(Date.parse(since))) query = query.gte("created_at", since);
    if (until && !Number.isNaN(Date.parse(until))) query = query.lte("created_at", until);
    // Photos whose display file hasn't landed yet aren't moderatable.
    query = query.not("display_url", "is", null);

    const { data, count, error } = await query;
    if (error) throw error;

    const { data: counts } = await supabase.from("photos").select("status").eq("event_id", eventId).not("display_url", "is", null);
    const tally = { pending: 0, approved: 0, rejected: 0, removed: 0 } as Record<string, number>;
    for (const r of counts ?? []) tally[r.status] = (tally[r.status] ?? 0) + 1;

    return NextResponse.json({ photos: data ?? [], total: count ?? 0, counts: tally }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error, "Could not load photos.");
  }
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId);
    if (!access.ok) return access.response;
    const input = await readJson(request, photoActionSchema);
    if (!input.ok) return input.response;
    const { action, photoIds, slot, flag } = input.data;
    if ((action === "feature" || action === "unfeature") && access.role !== "owner") {
      return NextResponse.json({ error: "Only the event owner can feature photos." }, { status: 403 });
    }
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

    const base = (patch: Record<string, unknown>, fromStatuses?: string[]) => {
      let q = supabase.from("photos").update(patch).eq("event_id", eventId).in("id", photoIds);
      if (fromStatuses) q = q.in("status", fromStatuses);
      return q.select(COLUMNS);
    };
    const freeSlots = async (ids: string[]) => {
      await supabase.from("feature_slots").update({ active: false, photo_id: null }).eq("event_id", eventId).in("photo_id", ids);
      await publishWallEvent(eventId, "photo.unfeatured", { photoIds: ids });
    };

    let changed: Record<string, unknown>[] = [];
    switch (action) {
      case "approve": {
        const { data, error } = await base({ status: "approved", approved_at: new Date().toISOString() }, ["pending", "rejected", "removed"]).not("display_url", "is", null);
        if (error) throw error;
        changed = data ?? [];
        for (const p of changed) await publishWallEvent(eventId, "photo.approved", p);
        break;
      }
      case "reject": {
        const { data, error } = await base({ status: "rejected", featured: false, feature_slot: null }, ["pending", "approved"]);
        if (error) throw error;
        changed = data ?? [];
        await freeSlots(photoIds);
        for (const p of changed) await publishWallEvent(eventId, "photo.rejected", { id: p.id });
        break;
      }
      case "remove": {
        const { data, error } = await base({ status: "removed", featured: false, feature_slot: null }, ["approved", "pending"]);
        if (error) throw error;
        changed = data ?? [];
        await freeSlots(photoIds);
        for (const p of changed) await publishWallEvent(eventId, "photo.removed", { id: p.id });
        break;
      }
      case "restore": {
        // Removed photos go straight back on the wall; rejected photos return to the review queue.
        const a = await base({ status: "approved", approved_at: new Date().toISOString() }, ["removed"]).not("display_url", "is", null);
        if (a.error) throw a.error;
        const b = await base({ status: "pending" }, ["rejected"]);
        if (b.error) throw b.error;
        changed = [...(a.data ?? []), ...(b.data ?? [])];
        for (const p of a.data ?? []) await publishWallEvent(eventId, "photo.approved", p);
        break;
      }
      case "flag":
      case "unflag": {
        const { data, error } = await base({ flag: action === "flag" ? flag ?? "inappropriate" : null });
        if (error) throw error;
        changed = data ?? [];
        break;
      }
      case "feature": {
        const id = photoIds[0];
        const chosen = slot ?? 1;
        const { data: ev, error: evError } = await supabase.from("events").select("feature_slot_count, feature_duration_s").eq("id", eventId).single();
        if (evError) throw evError;
        if (chosen > ev.feature_slot_count) return NextResponse.json({ error: "That feature slot isn't enabled for this event." }, { status: 400 });
        const { data: photo, error: pErr } = await supabase.from("photos").select("id, status").eq("id", id).eq("event_id", eventId).maybeSingle();
        if (pErr) throw pErr;
        if (!photo) return NextResponse.json({ error: "Photo not found." }, { status: 404 });
        if (photo.status !== "approved") return NextResponse.json({ error: "Only approved photos can be featured." }, { status: 409 });

        const { data: previous } = await supabase.from("feature_slots").select("photo_id").eq("event_id", eventId).eq("slot_number", chosen).maybeSingle();
        if (previous?.photo_id) await supabase.from("photos").update({ featured: false, feature_slot: null }).eq("id", previous.photo_id);
        await supabase.from("feature_slots").update({ active: false, photo_id: null }).eq("event_id", eventId).eq("photo_id", id);
        const { error: slotError } = await supabase.from("feature_slots").upsert(
          {
            event_id: eventId,
            slot_number: chosen,
            photo_id: id,
            active: true,
            started_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + ev.feature_duration_s * 1000).toISOString(),
          },
          { onConflict: "event_id,slot_number" },
        );
        if (slotError) throw slotError;
        const { data, error } = await supabase.from("photos").update({ featured: true, feature_slot: chosen }).eq("id", id).select(COLUMNS);
        if (error) throw error;
        changed = data ?? [];
        await publishWallEvent(eventId, "photo.featured", { id, slot: chosen, durationS: ev.feature_duration_s });
        break;
      }
      case "unfeature": {
        await supabase.from("feature_slots").update({ active: false, photo_id: null }).eq("event_id", eventId).in("photo_id", photoIds);
        const { data, error } = await base({ featured: false, feature_slot: null });
        if (error) throw error;
        changed = data ?? [];
        await publishWallEvent(eventId, "photo.unfeatured", { photoIds });
        break;
      }
    }

    await logAdminAction(access.admin.id, eventId, `photo.${action}`, { count: changed.length, photoIds: photoIds.slice(0, 20) });
    return NextResponse.json({ photos: changed });
  } catch (error) {
    return apiError(error, "Could not update the photo.");
  }
}
