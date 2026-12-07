# Keepsake — live photo walls for events

Guests scan a QR code and add photos from their phones. Keepsake arranges them into a live collage on the venue screen. Hosts sign up themselves, approve photos, brand the wall and download the album afterwards.

**Stack:** Next.js 16 (App Router) · Tailwind 4 · Radix UI primitives · Supabase (Postgres + Auth + Realtime) · UploadThing (image storage) · Upstash Redis (cache, rate limits, broadcast; optional).

## Pages

| Route | Who | What |
| --- | --- | --- |
| `/` | everyone | Landing page with a live demo wall |
| `/sign-up`, `/sign-in` | hosts | Email + password (Supabase Auth) |
| `/admin` | hosts | Your events |
| `/admin/events/[id]` | hosts | Photos (moderation), Look (branding + live preview), Featured, Share (QR), Album (export), Settings |
| `/e/[slug]` | guests | Capture page (phone) |
| `/wall/[slug]` | venue screen | Live wall (press **F** for full screen) |
| `/g/[slug]` | anyone with the link | Post-event album (off until the host turns it on) |

## Set up (about 15 minutes)

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in (see below).
3. **Supabase → SQL editor:** run every file in `supabase/migrations` in order (`0001` … `0006`). `0004` adds per-event access control and the upload tables; the app will not work for hosts without it. `0005` adds the guest page background photo, `0006` the adjustable space around the wall logo.
4. **Supabase → Authentication → Providers → Email:** for a quick start turn **Confirm email** off. If you leave it on, Supabase's built-in sender is rate-limited (a few emails per hour), so add your own SMTP under *Authentication → SMTP* before real use. Under *Authentication → URL Configuration* add your site URL and `https://YOUR-DOMAIN/auth/callback` to the redirect list.
5. **Supabase → Database → Replication:** `0002` adds `photos`, `event_branding` to the realtime publication. Confirm they show as enabled.
6. `npm run dev`, open <http://localhost:3000>, sign up, create an event.
7. Optional demo content: sign up first, then `npm run seed` (uses `ADMIN_EMAIL`, or `npm run seed -- you@example.com`). It creates a 24-photo event with no UploadThing needed.

### Environment variables

| Variable | Notes |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Your public URL (used in QR codes). `http://localhost:3000` locally |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project settings → API |
| `SUPABASE_SECRET_KEY` | **Server only.** (`SUPABASE_SERVICE_ROLE_KEY` also works) |
| `UPLOADTHING_TOKEN` | UploadThing dashboard → API keys |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional but recommended: caches event config and enforces upload limits with 2 Redis calls instead of database queries. Without them the app falls back to Postgres. |
| `IP_UPLOADS_PER_HOUR` | Per-network cap per event (default 60) |

## How uploads stay fast on a weak signal

- **Shrink before sending.** The phone decodes the photo, applies its rotation, and encodes a ~1800px WebP (≈150–300 KB) plus a ~640px thumbnail. On 3G it drops to 1400px, on 2G/data-saver to 1100px. Both files go in **one** UploadThing request (one round trip).
- **Saved first, sent second.** Every processed photo is written to IndexedDB before any network call. Closing the tab, dropping signal or running out of battery does not lose it. The queue resumes on page load, on `online`, on tab focus and on a timer.
- **Retries that make sense.** Network errors, stalls (no progress for 25–45 s) and server 5xx retry with exponential backoff (2 s → 60 s, up to 8 tries, then a Retry button). Paused/ended events, limits and oversize files fail immediately with a plain explanation instead of retrying forever.
- **Idempotent.** Each photo has a client-generated id; a retry after a lost response never creates a second photo or double-counts toward the limit.
- **No wasted work on the server.** Event config is cached in memory (4 s) and Redis (60 s, invalidated whenever the host saves). The upload endpoint is pre-warmed when the page is idle to avoid a cold start on the first tap. Rate limits are two Redis commands.
- **Light page.** The capture page uses plain elements (no UI library). Its page-specific JS is ~22 KB gzipped. A service worker (production only, scope `/e/`) caches the app shell so the page opens even with no signal.
- **Camera.** "Take a photo" opens the phone's own camera app (full quality, no HTTPS or permission prompt). "Choose from gallery" accepts several photos at once.
- **Truthful status.** "Your photo has been sent to the wall" / "awaiting approval" appears only after the server confirms the photo exists.

Guest photos are plain `<img>` tags on purpose: `next/image` would spend Vercel's free image-optimization quota.

### Originals

By default only the sharp ~1800px copy is stored (saves UploadThing space). Turn on **Settings → Keep full-size originals** to also upload the original file in the background after the photo is already on the wall.

## Security model

- Row Level Security is on for every table. The browser (anon key) can read **only** approved photos and branding of visible events. Everything else goes through server code with the secret key, which is never imported into client components.
- Hosting is self-serve, so every API route checks **per-event membership** (`event_members`) via one helper, `requireEventAccess`. Owners can do everything for their events; moderators can only approve/reject/remove. Other people's events answer 404.
- `proxy.ts` refreshes the Supabase session and redirects signed-out visitors away from `/admin`.
- All admin input is validated with Zod. Destructive actions (clear photos, delete event) require typing the event name and are written to `admin_actions`.
- Guest tokens and IP hashes are never returned by any API.

## Real-time

The wall subscribes to Supabase Realtime for `photos`, `event_branding` and `events`. Any change triggers a debounced snapshot refetch (so a burst of 50 uploads is one or two requests). It also polls the snapshot every 20 s (5 s if Realtime is down, 60 s if the tab is hidden) and refetches on every reconnect, so it always recovers from Postgres. Server writes additionally publish to the Redis channels `wall:event:{id}:photos|config|features` and bump `wall:event:{id}:version` for any consumer that wants them.

## Customising for a client

Hosts do this in **Look**: upload a logo, set colours, gap, padding, corner radius, animation style and which labels show, with a live preview using the event's own photos. To change the product's own look (landing, admin), edit the tokens at the top of `app/globals.css`.

## Deploying to Vercel (free)

1. Push the repo, import it in Vercel, add the environment variables above.
2. Set `NEXT_PUBLIC_APP_URL` to your Vercel URL (or custom domain) and add it to Supabase's auth redirect list.
3. Uploads are confirmed by UploadThing calling back to `/api/uploadthing`. In production the app pins that callback to `NEXT_PUBLIC_APP_URL`, so set it to your public domain. If Vercel **Deployment Protection** is on for your deployment, make sure the production domain is not protected (protected preview URLs answer UploadThing with 401 and photos would never confirm).
4. Pick the Vercel region closest to your Supabase region.

Free-tier notes: Supabase pauses idle projects after a week; UploadThing and Upstash have monthly caps (check their current limits before a large event); album export runs in the host's browser so Vercel's function limits never apply.

## Local development on a phone

The camera button uses the phone's own camera app, so plain `http://` over Wi-Fi works for uploads. `npm run dev:network` serves HTTPS with a local certificate if you need it (see `.local-https`).

## Commands

`npm run dev` · `npm run build` · `npm test` (layout engine: no overlaps, logo zone clear, determinism, 200 photos at 16:9 / 21:9 / portrait / tablet) · `npm run typecheck` · `npm run seed` · `npm run bootstrap:admin`
