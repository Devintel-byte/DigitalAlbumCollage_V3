import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Toaster } from "sonner";
import { AdminShell } from "@/components/admin/shell";
import { getCurrentAdmin, isConfigured } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · Keepsake" }, robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isConfigured()) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-3 px-6">
        <h1 className="display-soft text-4xl">Connect Supabase first</h1>
        <p className="text-mute">Add NEXT_PUBLIC_SUPABASE_URL, the publishable key and the server-only secret key to your environment, then restart. The README lists every variable.</p>
      </main>
    );
  }
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/sign-in");
  return (
    <AdminShell email={admin.email}>
      {children}
      <Toaster position="bottom-right" richColors closeButton />
    </AdminShell>
  );
}
