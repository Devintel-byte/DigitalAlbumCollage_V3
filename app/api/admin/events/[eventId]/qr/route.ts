import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { apiError, requireEventAccess } from "@/lib/auth/server";

export async function GET(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params;
    const access = await requireEventAccess(eventId);
    if (!access.ok) return access.response;
    const origin = new URL(request.url).origin;
    const base = process.env.NODE_ENV === "production" ? process.env.NEXT_PUBLIC_APP_URL ?? origin : origin;
    const guestUrl = new URL(`/e/${access.event.slug}`, base).toString();
    const wallUrl = new URL(`/wall/${access.event.slug}`, base).toString();
    const galleryUrl = new URL(`/g/${access.event.slug}`, base).toString();
    const opts = { margin: 2, color: { dark: "#0b1020", light: "#ffffff" } };
    const [qr, svg] = await Promise.all([
      QRCode.toDataURL(guestUrl, { ...opts, width: 640, errorCorrectionLevel: "M" }),
      QRCode.toString(guestUrl, { ...opts, type: "svg", errorCorrectionLevel: "M" }),
    ]);
    return NextResponse.json({ guestUrl, wallUrl, galleryUrl, qr, svg });
  } catch (error) {
    return apiError(error, "Could not generate the QR code.");
  }
}
