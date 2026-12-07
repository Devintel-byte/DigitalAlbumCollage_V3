/** Browser-side helper for the admin API. Throws an Error whose message is safe to show in a toast. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new Error("You appear to be offline. Check your connection and try again.");
  }
  if (res.status === 401) {
    window.location.href = `/sign-in?next=${encodeURIComponent(window.location.pathname)}`;
    throw new Error("Your session has ended. Sign in again.");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Try again.");
  return json;
}

export interface AdminPhoto {
  id: string;
  event_id: string;
  guest_name: string | null;
  guest_table: string | null;
  original_url: string | null;
  display_url: string;
  thumbnail_url: string | null;
  width: number;
  height: number;
  orientation: "portrait" | "landscape" | "square";
  status: "pending" | "approved" | "rejected" | "removed";
  flag: "duplicate" | "inappropriate" | null;
  featured: boolean;
  feature_slot: number | null;
  approved_at: string | null;
  created_at: string;
}

export type PhotoAction = "approve" | "reject" | "remove" | "restore" | "feature" | "unfeature" | "flag" | "unflag";
