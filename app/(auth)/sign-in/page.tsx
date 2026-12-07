import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { isConfigured } from "@/lib/auth/server";
import { safeNext } from "@/lib/auth/next";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const q = await searchParams;
  return (
    <AuthShell>
      <AuthForm mode="sign-in" next={safeNext(q.next)} configured={isConfigured()} notice={q.error === "confirm" ? "That confirmation link has expired or was already used. Sign in, or sign up again for a new link." : undefined} />
    </AuthShell>
  );
}
