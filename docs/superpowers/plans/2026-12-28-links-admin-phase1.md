# Links Admin (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** `/links` rows are read from Supabase and managed at `/admin`, with thumbnails in a private R2 bucket.

**Architecture:** TanStack Start server functions and server routes on Netlify. Supabase and R2 sit behind small ports (`src/server/ports.ts`); logic is pure and tested with in-memory fakes. Pattern follows `masalabs` (`src/server/admin-*.ts`, `supabase.ts`, `r2.ts`).

**Tech Stack:** TanStack Start 1.169, `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.1, `aws4fetch` 1.0.20, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-28-links-commerce-design.md`

## Global Constraints

- No commits unless the owner asks. Work on branch `feat/links-admin`.
- Buyer-facing and admin copy in Indonesian, no em dashes. Portfolio stays English.
- No secrets in the repo; server-only modules are imported dynamically inside handlers so keys never reach the client bundle.
- Netlify: 6 MB request limit, so uploads go browser to R2.
- Thumbnails: 1 MB max; png, jpg, webp, avif.
- `bun run test`, `typecheck`, `build`, `audit` all pass (CI runs them).
- One deviation from the spec: column `link_rows.thumbnail` (not `thumbnail_key`), because it holds a site path, an `icon:` name, or an upload key.

## Review Focus

- Database down or slow: `/links` shows the fallback rows (Task 2).
- A URL typed without scheme (`masalabs.id`) or a `javascript:` URL: refused with a readable message (Task 1).
- A 3 MB photo or a `.svg` as thumbnail: refused, nothing left in the bucket (Task 4).
- Session expired while editing: the admin shows the error instead of looking saved (Task 5).
- A row deleted in another tab, then saved: "tidak ditemukan", not a silent success (Task 4).

---

### Task 1: Row model, fallback rows, migration

**Files:** Create `src/lib/links.ts`, `supabase/migrations/0001_link_rows.sql`, `src/lib/links.test.ts`. Modify `src/data/links.ts`.

**Produces:**
```ts
export type LinkRow = { id: string; title: string; url: string | null; thumbnail: string | null; visible: boolean };
export const ICON_NAMES = ["book-open", "linkedin", "shopping-bag", "file-text", "mail", "link"] as const;
export function isAllowedUrl(url: string): boolean; // "/x", "https://…", "mailto:…"
export function thumbnailSrc(thumbnail: string | null): string | null; // "/…" as is, "thumbs/…" -> "/media/thumbs/…", icon or null -> null
export const UPLOAD_TYPES: Record<string, string>; // mime -> extension
export const MAX_THUMBNAIL_BYTES = 1_048_576;
export const fallbackRows: LinkRow[]; // in src/data/links.ts, the six visible rows
```

- [ ] Test: `isAllowedUrl` true for `/`, `/ebook`, `https://masalabs.id`, `mailto:a@b.co`; false for `masalabs.id`, `//evil.com`, `/\evil.com`, `http://x.com`, `javascript:alert(1)`, `""`.
- [ ] Test: `thumbnailSrc` for each of the four forms.
- [ ] Test: every `fallbackRows` url is `null` or allowed; titles equal the six in the current page test.
- [ ] Run `bunx vitest run src/lib/links.test.ts`: fails on missing module.
- [ ] Implement. Migration: table `link_rows(id uuid primary key default gen_random_uuid(), title text not null check (char_length(title) between 1 and 80), url text, thumbnail text, position int not null, visible boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`; `enable row level security`; `revoke all ... from anon, authenticated`; insert the seven seed rows of the spec (Excel `visible = false`).
- [ ] Apply the migration to a throwaway `postgres:17-alpine` container (create roles `anon`, `authenticated` first). Expected: no error, `select count(*)` = 7.

### Task 2: Env, ports, `/links` from a store

**Files:** Create `src/server/env.ts`, `src/server/ports.ts`, `src/server/public-links.ts`, `src/server/link-fns.ts`, `src/server/public-links.test.ts`. Modify `src/routes/links.tsx`, `src/components/sections/links-page.tsx` and its test.

**Produces:**
```ts
export type AppEnv = { supabase: { url: string; publishableKey: string; secretKey: string; adminEmail: string } | null;
                       r2: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string } | null };
export function readEnv(source: Record<string, string | undefined>): AppEnv; // a group is null unless every variable is set
export interface LinkStore { list(): Promise<LinkRow[]>; insert(row: Omit<LinkRow,"id">, position: number): Promise<void>;
  update(id: string, patch: Partial<Omit<LinkRow,"id">> & { position?: number }): Promise<boolean>; remove(id: string): Promise<boolean> }
export interface FileStore { uploadUrl(key: string, contentType: string): Promise<string>; head(key: string): Promise<{ size: number; type: string } | null>;
  read(key: string): Promise<Response>; remove(key: string): Promise<void> }
export interface AuthPort { currentUserEmail(): Promise<string | null>; sendLoginLink(email: string, redirectTo: string): Promise<void>;
  exchangeCode(code: string): Promise<void>; signOut(): Promise<void> }
export async function publicRows(store: LinkStore | null): Promise<LinkRow[]>;
export const getPublicLinksFn; // GET server fn
export function LinksPage({ rows = fallbackRows }: { rows?: LinkRow[] });
```

- [ ] Test `publicRows`: `null` store gives `fallbackRows`; a throwing store gives `fallbackRows`; hidden rows are left out; an empty list stays empty.
- [ ] Test `readEnv`: one missing variable gives `null` for that group only.
- [ ] Test page: a row with `url: null` is not a link and shows "Segera"; `https:` rows open in a new tab, `/` rows do not.
- [ ] Run tests: fail. Implement. `ADMIN_EMAIL` belongs to the supabase group. Route: `loader: () => getPublicLinksFn()`; the loader also falls back on error. Run: pass.

### Task 3: Supabase and R2 adapters, `/media`

**Files:** Create `src/server/supabase.ts`, `src/server/r2.ts`, `src/server/media.ts`, `src/routes/media/$.ts`, `src/server/adapters.test.ts`. Modify `package.json`, `bun.lock`.

**Consumes:** Task 2 ports and env.

**Produces:** `createAuthPort(env, options?)`, `createLinkStore(env, options?)`, `createFileStore(env, options?)` (`options.fetch` replaces the network), `serveMedia(key: string, files: FileStore | null): Promise<Response>`.

- [ ] `bun add @supabase/ssr@0.12.7 @supabase/supabase-js@2.120.1 aws4fetch@1.0.20`, then `bun run audit`: no findings.
- [ ] Test `serveMedia`: 404 for `files/a.pdf`, `thumbs/../files/a.pdf`, `thumbs/x.svg`, a missing object, and `files === null`, without calling `read` for a bad key; 200 for `thumbs/<uuid>.webp` with `Content-Type: image/webp` (from the extension), `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable`.
- [ ] Test `createFileStore.uploadUrl`: host `<account>.r2.cloudflarestorage.com`, path `/<bucket>/thumbs/…`, has `X-Amz-Signature`, `X-Amz-Expires=300`, signed headers include `content-type`, secret key absent.
- [ ] Test `createLinkStore` with a fake fetch: `list` orders by `position` and maps columns; `update` of an unknown id returns `false`; an HTTP error throws.
- [ ] Run: fail. Implement. Supabase requests time out after 3 s; Realtime disabled as in masalabs. Run: pass.

### Task 4: Admin service, auth, server functions

**Files:** Create `src/server/admin-links.ts`, `src/server/admin-auth.ts`, `src/server/auth-flow.ts`, `src/server/auth-fns.ts`, `src/server/admin-fns.ts`, `src/server/runtime.ts`, `src/server/admin.test.ts`.

**Consumes:** Tasks 1 to 3.

**Produces:**
```ts
export type LinkInput = { id?: string; title: string; url: string | null; thumbnail: string | null; visible: boolean };
export class AdminInputError extends Error {}
export function saveLink(input: LinkInput, store: LinkStore, files: FileStore | null): Promise<void>;
export function deleteLink(id: string, store, files): Promise<void>;
export function moveLink(id: string, direction: "up" | "down", store): Promise<void>;
export function prepareUpload(file: { type: string; size: number }, files: FileStore | null, newId: () => string): Promise<{ key: string; uploadUrl: string }>;
export const adminMiddleware; export function assertAdmin(input): Promise<{ email: string }>;
// server fns: sendLoginLinkFn, completeLoginFn, getAdminSessionFn, logoutFn,
//             listLinksFn, saveLinkFn, deleteLinkFn, moveLinkFn, prepareUploadFn
```

- [ ] Test `saveLink`: trims title; refuses empty title, disallowed url, thumbnail that is not a `/` path, known `icon:`, or `thumbs/<uuid>.<ext>`; empty url becomes `null`; new row goes last; unknown id gives "Baris tidak ditemukan."; an uploaded key that is missing, over 1 MB or of another type is refused and removed; replacing a `thumbs/` thumbnail removes the old one.
- [ ] Test `deleteLink` removes the row's upload; `moveLink` swaps neighbours and does nothing at the ends.
- [ ] Test `prepareUpload`: refuses `image/svg+xml`, size 0 and over 1 MB, and `files === null`; key is `thumbs/<id>.<ext>`.
- [ ] Test `assertAdmin`: POST with foreign or missing origin 403; no session 401; other email 403; admin email in other case passes.
- [ ] Test login flow: link sent only for the admin address, to the configured address; other addresses use the decoy; both reply `{ ok: true }`; callback for a non-admin session signs out.
- [ ] Test that every export of `admin-fns.ts` carries `adminMiddleware` (source has no bare `createServerFn(` outside the two factories).
- [ ] Run: fail. Implement. Run: pass.

### Task 5: Admin pages

**Files:** Create `src/routes/admin/route.tsx`, `login.tsx`, `callback.tsx`, `index.tsx`, `src/components/admin/links-admin.tsx`, `src/components/admin/links-admin.test.tsx`. Modify `src/styles.css`.

**Produces:**
```ts
export type LinksActions = { save(input: LinkInput): Promise<void>; remove(id: string): Promise<void>;
  move(id: string, direction: "up" | "down"): Promise<void>; upload(file: File): Promise<string>; logout(): Promise<void> };
export function LinksAdmin({ rows, actions }: { rows: LinkRow[]; actions: LinksActions });
```

- [ ] Test: each row is editable with title, URL, thumbnail (file or icon), visible; save calls `actions.save` with those values; delete asks for a second click before `remove`; a rejected `save` shows its message with `role="alert"` and keeps the typed values; a file over 1 MB is refused without calling `upload`.
- [ ] Run: fail. Implement. `/admin` routes add `robots: noindex, nofollow`; `/admin/` loader redirects to `/admin/login` without a session, and the login page says so when Supabase is not configured. Run: pass.

### Task 6: Keep-alive, setup notes, verification

**Files:** Create `netlify/functions/keep-alive.mts`, `.env.example`, `docs/setup-links-admin.md`. Modify `DESIGN.md`, `.gitignore` (keep `.env.example` tracked; ignore `.env.local`, already covered by `*.local`).

- [ ] Keep-alive: `schedule: "@hourly"`, one `store.list()`, does nothing without Supabase env.
- [ ] Setup doc: create Supabase project, run the migration, create the admin user, disable sign-ups, allow redirect URL `<site>/admin/callback`; create R2 bucket, API token, CORS rule (`PUT`, header `content-type`, origins site and `http://localhost:3000`); variables; manual checklist.
- [ ] `bun run test && bun run typecheck && bunx biome check src netlify && bun run build && bun run audit`: all pass.
- [ ] Built client contains no `SUPABASE_SECRET_KEY`, `service_role` or `R2_SECRET` strings.
- [ ] Without env: `/links` shows fallback rows, `/admin` shows the not-configured notice, `/media/thumbs/x.webp` is 404.
