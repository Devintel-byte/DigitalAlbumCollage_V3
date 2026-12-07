"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/auth/browser";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

type Mode = "sign-in" | "sign-up";

export function AuthForm({ mode, next, notice, configured }: { mode: Mode; next: string; notice?: string; configured: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(notice ?? "");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const signUp = mode === "sign-up";

  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const supabase = getSupabaseBrowser();
    if (!supabase || !configured) {
      setError("This app isn't connected to Supabase yet. Add the Supabase keys to the environment and restart.");
      return;
    }
    setBusy(true);
    try {
      if (signUp) {
        const { data, error: err } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectTo() } });
        if (err) throw err;
        if (data.session) { router.replace(next); router.refresh(); return; }
        // With email confirmation on, an existing address comes back with no identities.
        if (data.user && data.user.identities?.length === 0) {
          setError("An account with this email already exists. Sign in instead.");
          return;
        }
        setSent(true);
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (err) throw err;
        router.replace(next);
        router.refresh();
      }
    } catch (err) {
      const code = (err as { code?: string }).code;
      const message = (err as Error).message;
      setError(
        code === "invalid_credentials" ? "That email and password don't match."
        : code === "email_not_confirmed" ? "Confirm your email first. We sent you a link when you signed up."
        : code === "weak_password" ? "Choose a longer password (at least 8 characters)."
        : code === "over_email_send_rate_limit" || /rate limit/i.test(message) ? "Too many emails sent. Wait a few minutes and try again."
        : message,
      );
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    const { error: err } = await supabase.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: redirectTo() } });
    if (err) setError(err.message);
    else setResent(true);
  };

  if (sent) {
    return (
      <div className="grid gap-4" role="status">
        <span className="grid size-12 place-items-center rounded-full bg-cyano-tint text-cyano-deep"><MailCheck className="size-6" /></span>
        <h1 className="display-soft text-4xl">Check your inbox</h1>
        <p className="text-mute">We sent a confirmation link to <strong className="text-ink">{email}</strong>. Open it on this device to finish creating your account.</p>
        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={resend} disabled={resent}>{resent ? "Link sent again" : "Send the link again"}</Button>
          <button className="text-sm font-medium text-cyano-deep hover:underline" onClick={() => setSent(false)}>Use another email</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <div>
        <h1 className="display-soft text-4xl sm:text-5xl">{signUp ? "Create your wall" : "Welcome back"}</h1>
        <p className="mt-2 text-mute">{signUp ? "Make an account to set up events, branding and moderation." : "Sign in to manage your events."}</p>
      </div>
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
      </Field>
      <Field label="Password" htmlFor="password" hint={signUp ? "At least 8 characters." : undefined}>
        <Input id="password" type="password" autoComplete={signUp ? "new-password" : "current-password"} required minLength={signUp ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && <p role="alert" className="rounded-control bg-[#fde0e3] px-3 py-2 text-sm text-bad">{error}</p>}
      <Button type="submit" size="lg" loading={busy} disabled={!email || !password}>{signUp ? "Create account" : "Sign in"}</Button>
      <p className="text-sm text-mute">
        {signUp ? "Already have an account? " : "New to Keepsake? "}
        <Link href={`${signUp ? "/sign-in" : "/sign-up"}${next !== "/admin" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-cyano-deep hover:underline">
          {signUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
