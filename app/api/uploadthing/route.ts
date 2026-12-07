import { createRouteHandler } from "uploadthing/next";
import { ourFileRouter } from "@/lib/uploadthing/core";

// In production UploadThing must call back to the public URL (not a per-deployment preview URL
// that Vercel's deployment protection would answer with 401).
const appUrl = process.env.NEXT_PUBLIC_APP_URL;
const callbackUrl = process.env.NODE_ENV === "production" && appUrl && !appUrl.includes("localhost")
  ? `${appUrl.replace(/\/$/, "")}/api/uploadthing`
  : undefined;

export const { GET, POST } = createRouteHandler({
  router: ourFileRouter,
  config: callbackUrl ? { callbackUrl } : undefined,
});
