import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Same text on server and client (avoids hydration mismatches from locale/timezone differences). */
export function formatEventDate(isoDate: string) {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
}

/** Absolute URL for the app. Server: NEXT_PUBLIC_APP_URL. Browser: current origin. */
export function appUrl(path = "") {
  const base =
    typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_APP_URL ?? "";
  return `${base.replace(/\/$/, "")}${path}`;
}
