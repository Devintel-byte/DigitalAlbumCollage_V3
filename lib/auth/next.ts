/** Only same-site relative paths may be used as a post-login destination (no open redirects). */
export function safeNext(value: string | undefined | null, fallback = "/admin") {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}
