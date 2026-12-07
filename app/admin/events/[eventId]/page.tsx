import { notFound } from "next/navigation";
import { EventConsole } from "@/components/admin/event-console";
import { getEventForMember } from "@/lib/admin/data";
import { getCurrentAdmin } from "@/lib/auth/server";

export default async function EventPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const admin = await getCurrentAdmin();
  if (!admin) notFound();
  const event = await getEventForMember(eventId, admin.id);
  if (!event) notFound();
  return <EventConsole initialEvent={event} />;
}
