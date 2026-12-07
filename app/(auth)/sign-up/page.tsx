import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { isConfigured } from "@/lib/auth/server";
import { safeNext } from "@/lib/auth/next";

export const metadata: Metadata = { title: "Create your account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const q = await searchParams;
  return (
    <AuthShell>
      <AuthForm mode="sign-up" next={safeNext(q.next)} configured={isConfigured()} />
    </AuthShell>
  );
}
