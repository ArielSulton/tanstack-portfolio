# Shared Checkout and Living Pack Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sell read access to a private GitHub repository through this store, startable from Masa Labs by a server-to-server API.

**Architecture:** A repository is a third product kind. The order keeps a copy of the repository and the buyer's username; `fulfil` invites after a verified payment, and the page, the admin and the hourly job can invite again. Two bearer-key server routes let Masa Labs read a price and start an order. Masa Labs itself is built elsewhere from `docs/partner-api.md`.

**Tech Stack:** TanStack Start, Drizzle + postgres.js (Supabase Postgres), Mayar Headless v2, GitHub REST, Resend, Netlify Functions, Vitest, Biome, Bun.

**Spec:** `docs/superpowers/specs/2026-12-28-shared-payment-living-pack-design.md`

## Global Constraints

- **Do not start until the owner asks**, and until one real Mayar sandbox purchase of an ebook has passed (`docs/setup-links-admin.md`).
- No commits and no push unless the owner asks. Each task ends with green checks instead of a commit.
- TDD: every test named here fails first, for the stated reason.
- Do not edit the migrations already in `drizzle/`; add a new one with `bun run db:generate`.
- Files reached by `netlify/functions/keep-alive.mts` import nothing from `@tanstack/*`.
- Never open a `.env*` file except `.env.example`.
- GitHub permission granted is `pull`, never anything else. Header `X-GitHub-Api-Version: 2022-11-28`; a `User-Agent` of `link-shop`.
- A repository is sellable only if it is private and owned by an organization.
- `PARTNER_API_KEY` is at least 32 characters. No CORS headers on partner routes.
- Buyer-facing copy is Indonesian, with no em dashes.
- Ebook checkout, email, order page and download behave as before. All existing tests stay green.

## Review Focus

Each line has its test in the task named.

1. A buyer types `@name` or surrounding spaces as the username: accepted, stored without them (Task 4).
2. The buyer already has access or a pending invitation: inviting still succeeds (Tasks 2 and 6).
3. The GitHub token expires after payment: the email still goes, page views do not hammer GitHub, the hourly job retries (Task 5).
4. A sold product is switched between file and repository kinds: refused, so past buyers keep what they bought (Task 3).
5. The email is retried after the invitation status changed: its content is identical, so Resend does not reject the reused key (Task 5).

## Rulings

- The order email is worded the same whether or not the invitation succeeded. The spec asks it to say the invitation is on its way; one wording does that and keeps Resend's idempotency key valid.
- The spec's publish check (reachable, private) also requires an organization owner, because of the read-only constraint.

## Commands

- One file: `bun run test <path>`
- Whole suite: `bun run test`
- Types (the build regenerates `src/routeTree.gen.ts`): `bun run build && bun run typecheck`
- Lint: `bunx biome check src netlify`

## Files

| File | Change |
|---|---|
| `src/db/schema.ts` | repo columns |
| `drizzle/0002_repo_products.sql` | generated |
| `src/lib/shop.ts` | repo kind, order fields, patterns |
| `src/server/github.ts` | new: GitHub adapter |
| `src/server/partner.ts` | new: partner API handlers |
| `src/server/{shop-ports,shop-store,shop-fakes,env,runtime}.ts` | new port, columns, wiring |
| `src/server/{checkout,fulfil,order-email,shop-public,shop-fns}.ts` | repo orders |
| `src/server/{admin-products,shop-admin-fns}.ts` | repo products, re-invite |
| `src/components/{shop/order-page,admin/products-admin,admin/orders-admin}.tsx` | UI |
| `src/routes/api/partner/{checkout,products.$id}.ts` | new routes |
| `src/routes/order/$token/index.tsx`, `src/routes/admin/orders.tsx` | pass the new actions |
| `docs/partner-api.md` | new: the contract for Masa Labs |

---

### Task 1: Data

**Files:** `src/db/schema.ts`; generated `drizzle/0002_repo_products.sql`; `src/lib/shop.ts`; `src/server/{shop-ports,shop-store,shop-fakes,checkout,admin-products}.ts`; test `src/server/store.test.ts`.

**Interfaces (produces):**

```ts
// src/lib/shop.ts
type ProductKind = "ebook" | "excel" | "repo";
Product.repo: string | null;               // "owner/name"
Order.githubUsername: string | null;
Order.repo: string | null;                 // copied from the product at purchase
Order.invitedAt: string | null;
Order.inviteTriedAt: string | null;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.\.?$)[A-Za-z0-9._-]{1,100}$/;
const GITHUB_USERNAME = /^[A-Za-z0-9-]{1,39}$/;
const invitationsUrl = (repo: string) => `https://github.com/${repo}/invitations`;

// src/server/shop-ports.ts
NewOrder gains "githubUsername" | "repo"
OrderStore.markInviteTried(id: string, at: string): Promise<void>
OrderStore.markInvited(id: string, at: string | null): Promise<void>
OrderStore.setGithubUsername(id: string, username: string): Promise<void>
OrderStore.due(kind: "pending" | "unsent" | "uninvited", limit: number)

// src/server/shop-fakes.ts
const PACK_ID = "6b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";
const PACK_REPO = "masalabs/pack";
repoProduct(patch?: Partial<Product>): Product  // kind "repo", title "Workflow Pack", price 49000, no file
```

- [ ] **Step 1: Write the failing tests** in `store.test.ts`, against its PGlite database:
  - `"lists paid repo orders that are not invited"`: of a pending repo order, a paid ebook order, an invited repo order and a paid uninvited repo order, `due("uninvited", 10)` returns only the last.
  - `"writes the invitation columns"`: after `markInvited(id, at)`, `markInviteTried(id, at)` and `setGithubUsername(id, "budi")`, `get(id)` returns those values; `markInvited(id, null)` clears `invitedAt`.
- [ ] **Step 2: Run** `bun run test src/server/store.test.ts`. Expected: FAIL, `markInvited is not a function`.
- [ ] **Step 3: Change `src/db/schema.ts` and generate the migration.** Add `"repo"` to the `products.kind` enum and its check, `products.repo`, the four `orders` columns (`github_username`, `repo`, `invited_at`, `invite_tried_at`), and:

```ts
index("orders_uninvited")
	.on(table.checkedAt)
	.where(sql`status = 'paid' and repo is not null and invited_at is null`),
```

Then `bun --no-env-file x drizzle-kit generate --name=repo_products`.

- [ ] **Step 4: Add the types, store methods and memory versions.** `checkout` inserts `githubUsername: null, repo: null`; `saveProduct` writes `repo: null`; `product()` in the fakes has `repo: null`; `PRODUCT` in `shop-store.ts` gains `repo`; `readOrder` converts the two new timestamps to ISO strings. Add the new `Order` fields as `null` to the `orders-admin.test.tsx` fixture.
- [ ] **Step 5: Run** `bun run test`. Expected: all pass (the tests apply every migration in `drizzle/`).

---

### Task 2: GitHub adapter and settings

**Files:** create `src/server/github.ts`; modify `src/server/{shop-ports,env,runtime,shop-fakes}.ts`, `.env.example`; tests `shop-adapters.test.ts`, `shop-basics.test.ts`, `runtime.test.ts`.

**Interfaces (produces):**

```ts
// shop-ports.ts
interface GitHub {
	/** `false` for no such account or an organization; throws if GitHub did not answer. */
	userExists(username: string): Promise<boolean>;
	repoState(repo: string): Promise<"ok" | "public" | "personal" | "missing">;
	/** Read only. Already having access counts as done. */
	invite(repo: string, username: string): Promise<void>;
	cancelInvitations(repo: string, username: string): Promise<void>;
}
ShopDeps.github: GitHub

// env.ts
AppEnv.github: { token: string } | null;    // GITHUB_TOKEN
AppEnv.partner: { apiKey: string } | null;  // PARTNER_API_KEY, >= 32 chars

// github.ts
createGitHub(env: { token: string }, options?: { fetch?: typeof fetch }): GitHub

// runtime.ts
gitHub(): GitHub | null

// shop-fakes.ts: fakeShop().deps.github is all vi.fn: userExists → true, repoState → "ok"
```

- [ ] **Step 1: Write the failing tests.**

In `shop-adapters.test.ts` (`describe("createGitHub")`, with a fetch that replays a list of `[status, body]`):
  - `"invites with read access only"`: `invite("o/r", "budi")` sends `PUT https://api.github.com/repos/o/r/collaborators/budi`, body `{"permission":"pull"}`, headers `Authorization: Bearer gh-secret`, `X-GitHub-Api-Version: 2022-11-28`, `User-Agent: link-shop`. Both 201 and 204 resolve; 403 and 422 reject with the status in the message and without `gh-secret`.
  - `"knows a user from an organization"`: `GET /users/budi` → `{type:"User"}` true; `{type:"Organization"}` false; 404 false; 500 rejects.
  - `"only calls a private organization repo ok"`: `{private:true, owner:{type:"Organization"}}` → `"ok"`; `private:false` → `"public"`; `owner.type "User"` → `"personal"`; 404 → `"missing"`; 500 rejects.
  - `"cancels only that user's invitations"`: page 1 returns 100 invitations of others, page 2 returns `[{id:7, invitee:{login:"Budi"}}]`; `cancelInvitations("o/r", "budi")` sends exactly one `DELETE /repos/o/r/invitations/7`. Listing uses `?per_page=100&page=N`, stops on a short page or after 10 pages.

In `shop-basics.test.ts`: `"reads GitHub and partner settings"`: `GITHUB_TOKEN` gives `github`; a 31-character `PARTNER_API_KEY` gives `partner: null`, 32 gives it.

In `runtime.test.ts`: in `"cannot sell, but can still open orders"` also stub `GITHUB_TOKEN` empty and expect `deps?.github.invite("o/r", "u")` to reject.

- [ ] **Step 2: Run** `bun run test src/server/shop-adapters.test.ts src/server/shop-basics.test.ts src/server/runtime.test.ts`. Expected: FAIL, cannot resolve `./github`.
- [ ] **Step 3: Implement.** Follow `mayar.ts`: `AbortSignal.timeout(5000)`, no retries, errors carry only the status. `repo` is used in the path as is (callers validate with `REPO`); `username` is `encodeURIComponent`-ed. `orderDeps()` uses the `unset("GitHub")` pattern. Add `GITHUB_TOKEN=` and `PARTNER_API_KEY=` to `.env.example` with one comment line each.
- [ ] **Step 4: Run** the same three files, then `bun run test`. Expected: all pass.

---

### Task 3: Repo products in the admin

**Files:** `src/server/{admin-products,shop-admin-fns}.ts`, `src/components/admin/products-admin.tsx`; tests `admin-products.test.ts`, `products-admin.test.tsx`.

**Interfaces:**
- Consumes: `GitHub.repoState`, `gitHub()`, `REPO`.
- Produces: `ProductInput.repo: string | null`; `saveProduct(input, products, files, github: GitHub | null = null)`.

- [ ] **Step 1: Write the failing tests.** Add `repo: null` to the existing `input()` fixture.

In `admin-products.test.ts`:
  - `"publishes a repo product without a file"`: kind `"repo"`, repo `" masalabs/pack "`, price 49000 → stored `repo: "masalabs/pack"`, `fileKey: null`, `published: true`.
  - `"refuses a repo that is not sellable"`, each with the stored list unchanged:

| Input | Message |
|---|---|
| repo `""`, `"pack"`, `"o/.."` | `Repo harus berbentuk pemilik/nama.` |
| published, `github` is `null` | `GitHub belum dikonfigurasi.` |
| `repoState` → `"missing"` | `Repo tidak ditemukan atau token tidak punya akses.` |
| `repoState` → `"public"` | `Repo masih publik. Jadikan private dulu.` |
| `repoState` → `"personal"` | `Repo harus milik organisasi GitHub, supaya pembeli hanya bisa membaca.` |
| `repoState` rejects | `GitHub tidak menjawab. Coba lagi sebentar lagi.` |

  - `"saves a draft repo product without asking GitHub"`.
  - `"never turns a file product into a repo product, or back"`: both directions reject with `Jenis repo tidak bisa diubah. Buat produk baru.`
  - Extend the `parseProductInput` test: `repo: 5` throws `Data tidak valid.`; `kind: "repo"` parses.

In `products-admin.test.tsx`: `"asks for a repository instead of a file"`: in the add form, choose kind `repo`; the `File produk` field disappears, `Repo (pemilik/nama)` appears; saving calls `save` with `{ kind: "repo", repo: "masalabs/pack", file: null }`.

- [ ] **Step 2: Run** both files. Expected: FAIL, `Data tidak valid.` for kind `repo`.
- [ ] **Step 3: Implement.** A repo product stores `fileKey`, `fileName`, `fileSize` as `null`; other kinds store `repo: null`. The publish rule splits: repo needs price above 0 and `repoState === "ok"`; files keep the current rule. The kind option reads `Akses repo GitHub`. `saveProductFn` passes `gitHub()`.
- [ ] **Step 4: Run** `bun run test`. Expected: all pass.

---

### Task 4: Checkout for repo products

**Files:** `src/server/checkout.ts`; test `flows.test.ts`.

**Interfaces:**
- Produces: `CheckoutInput.github: string`; `checkout(input, deps, kinds: readonly ProductKind[] = ["ebook", "excel"]): Promise<{ payLink: string; token: string }>`.

- [ ] **Step 1: Write the failing tests** (`describe("checkout of a repo")`, shop `fakeShop([repoProduct()])`, `pack = { ...buyer, productId: PACK_ID, github: " @budi-dev " }`):
  - `"records the username and the repository"`: order has `githubUsername: "budi-dev"`, `repo: PACK_REPO`; `userExists` called with `"budi-dev"`.
  - `"refuses a username before any order or invoice"`: `github` of `""` and `"https://github.com/budi"` → `Username GitHub tidak valid.`; `userExists` false → `Username GitHub tidak ditemukan.`; rejects → `GitHub tidak menjawab. Coba lagi sebentar lagi.` In all four `orders.all` is empty and `createInvoice` not called.
  - `"sells each kind only through its own door"`: `checkout(pack, deps)` → `Produk tidak tersedia.`; `checkout(buyer, fakeShop().deps, ["repo"])` → `Produk tidak tersedia.`
  - `"needs a repository to be for sale"`: `repoProduct({ repo: null })` → `Produk tidak tersedia.`
- [ ] **Step 2: Run** `bun run test src/server/flows.test.ts`. Expected: FAIL, `Produk tidak tersedia.` for the first.
- [ ] **Step 3: Implement.** `parseCheckout` reads `github`. Sellable means published, price above 0, kind in `kinds`, and `repo` for repo products or `fileKey` for others. Username: trim, drop one leading `@`, match `GITHUB_USERNAME`, then `userExists`, after the hourly limit and before the order insert.
- [ ] **Step 4: Run** `bun run test`. Expected: all pass.

---

### Task 5: Invitation after payment

**Files:** `src/server/{fulfil,order-email}.ts`; tests `flows.test.ts`, `keep-alive.test.ts`.

**Interfaces:**
- Produces: `invite(order: Order, deps: ShopDeps): Promise<{ order: Order; sent: boolean }>` (never throws for a GitHub failure; records `inviteTriedAt` first, `invitedAt` on success); `orderEmail({ name, title, amount, url, repo?: { username: string; invitationsUrl: string } })`.

- [ ] **Step 1: Write the failing tests** in `flows.test.ts` (`describe("a paid repo order")`):
  - `"invites once and emails the link"`: paid → `invite` called with `(PACK_REPO, "budi-dev")`; `invitedAt` set; the mail text contains `@budi-dev`, `https://github.com/masalabs/pack/invitations` and the order URL, and not `Unduh`. A second `fulfil` calls neither again.
  - `"does not invite before payment"`.
  - `"emails even when the invitation fails, then leaves GitHub alone for ten minutes"`: `invite` rejects → `emailSentAt` set, `invitedAt` null; a second `fulfil` at once does not call `invite`; after `later(0.2)` it does.
  - `"words the email the same whether the invitation worked"`: the `html` and `text` sent in the success and failure shops are equal.
  - `"is retried by the hourly job"`: paid, emailed, not invited; `later(1)`; `sweep` invites it.
  - `"is taken once by a sweep that finds it on two lists"`: not invited and not emailed; one `sweep` returns 1 and sends one mail.

In `keep-alive.test.ts`: the expected tables become `["link_rows", "orders", "orders", "orders"]`.

- [ ] **Step 2: Run** `bun run test src/server/flows.test.ts src/server/keep-alive.test.ts`. Expected: FAIL, `invite` not called.
- [ ] **Step 3: Implement.** In `fulfil`, before the email: paid, `repo`, no `invitedAt`, and `inviteTriedAt` absent or at least 10 minutes old → `invite`. `sweep` adds `due("uninvited", limit)` and drops repeated ids. `sendOrderEmail` passes `repo` when the order has one. Repo email body: the payment line, then `Akses repo untuk akun GitHub @{username} dikirim sebagai undangan dari GitHub. Terima di:` with the invitations link, then `Status undangan dan tombol kirim ulang ada di:` with the order link, then `Simpan email ini. Ada masalah? DM Instagram @hey.sulton.`
- [ ] **Step 4: Run** `bun run test`. Expected: all pass.

---

### Task 6: Order page

**Files:** `src/server/{shop-public,shop-fns}.ts`, `src/components/shop/order-page.tsx`, `src/routes/order/$token/index.tsx`; tests `shop-public.test.ts`, `shop-pages.test.tsx`.

**Interfaces:**

```ts
OrderView.isRepo: boolean
OrderView.github: { username: string; invited: boolean; invitationsUrl: string } | null  // only when paid
resendInvite(token: string, deps: ShopDeps): Promise<{ ok: true } | { error: string }>  // shop-public.ts
resendInviteFn  // shop-fns.ts, POST, token string
OrderPage props gain resend: () => Promise<{ ok: true } | { error: string }>
```

- [ ] **Step 1: Write the failing tests.**

In `shop-public.test.ts`:
  - `"shows the repository only after payment"`: unpaid `github: null`, `isRepo: true`; paid gives `{ username: "budi-dev", invited: true, invitationsUrl }`.
  - `"invites again at most once an hour"`: within the hour → `Undangan baru bisa dikirim ulang satu jam sekali.`; after `later(1.1)` → `{ ok: true }`, with `cancelInvitations` called before `invite`.
  - `"says so when it cannot invite, and leaves it for the hourly job"`: `invite` rejects → `{ error: "Undangan belum bisa dikirim. Coba lagi nanti atau DM Instagram @hey.sulton." }` and `invitedAt` null.
  - `"invites nothing for an unpaid, ebook or forged order"`: each `{ error: "Pesanan tidak ditemukan." }`, GitHub never called.

In `shop-pages.test.tsx`: add `isRepo: false, github: null` to existing views.
  - `"shows the invitation instead of a download"`: username, `Undangan terkirim`, a link to `invitationsUrl`, no `Unduh file`; with `invited: false`, `Undangan belum terkirim`.
  - `"sends the invitation again and reports the answer"`: click `Kirim ulang undangan` → `resend` called; `Undangan dikirim.` on ok, the error text on error.
  - `"does not point a repo buyer to the ebook page"`.

- [ ] **Step 2: Run** both files. Expected: FAIL, `resendInvite is not a function`.
- [ ] **Step 3: Implement.** `resendInvite`: throttle on `inviteTriedAt`, then `markInvited(id, null)`, `markInviteTried`, `cancelInvitations`, `invite`. A failed cancel gives the same error message. The route passes `resend` and calls `router.invalidate()` after it. `resendInviteFn` returns `{ error: "Belum tersedia." }` without `orderDeps()`.
- [ ] **Step 4: Run** `bun run test`. Expected: all pass.

---

### Task 7: Admin orders

**Files:** `src/server/{admin-products,shop-admin-fns}.ts`, `src/components/admin/orders-admin.tsx`, `src/routes/admin/orders.tsx`; tests `admin-products.test.ts`, `orders-admin.test.tsx`.

**Interfaces:** `reinvite(id: string, username: string | null, deps: ShopDeps): Promise<void>`; `reinviteFn` (admin command, `{ id, username }`); `OrdersActions.reinvite(id: string, username: string): Promise<void>`.

- [ ] **Step 1: Write the failing tests.**

In `admin-products.test.ts`:
  - `"invites again without waiting an hour"`.
  - `"corrects the username and cancels the old invitation"`: `cancelInvitations` called for both the old and new names; the order stores `"budi2"`; `invite` called with `"budi2"`.
  - `"refuses a username that does not exist"`: `Username GitHub tidak ditemukan.`, order unchanged.
  - `"only for paid repo orders"`: `Undangan hanya untuk pesanan repo yang sudah dibayar.`
  - `"reports a failed invitation"`: `Undangan gagal dikirim. Periksa token GitHub.`

In `orders-admin.test.tsx`:
  - `"shows the invitation state and re-invites with the typed username"`: paid repo row shows `Undangan belum terkirim`; change `Username GitHub` to `budi2`, click `Undang ulang` → `reinvite(id, "budi2")`; an ebook row has neither.

- [ ] **Step 2: Run** both files. Expected: FAIL, `reinvite is not a function`.
- [ ] **Step 3: Implement.** `username` null or unchanged keeps the stored one; a new one gets the same trim, `@`, pattern and `userExists` checks as checkout (export that helper from `checkout.ts`). No hour limit. Changing the username does not remove access an old account already accepted: say so under the field, `Akun lama yang sudah menerima harus dihapus manual di GitHub.`
- [ ] **Step 4: Run** `bun run test`. Expected: all pass.

---

### Task 8: Partner API

**Files:** create `src/server/partner.ts`, `src/routes/api/partner/checkout.ts`, `src/routes/api/partner/products.$id.ts`; test `src/server/partner.test.ts`.

**Interfaces:**

```ts
type Partner = { apiKey: string | null; deps: ShopDeps | null };
partnerProduct(request: Request, id: string, partner: Partner): Promise<Response>
partnerCheckout(request: Request, partner: Partner): Promise<Response>
```

Routes build `Partner` from `appEnv().partner?.apiKey` and `appEnv().github ? shopDeps() : null`.

- [ ] **Step 1: Write the failing tests** in `partner.test.ts`:
  - `"needs its key"`: no `apiKey` → 503; missing, wrong or non-Bearer header → 401; right key without `deps` → 503. Nothing is read or created.
  - `"tells the price of a pack"`: 200 `{ title: "Workflow Pack", price: 49000, available: true }`; unpublished → `available: false`; an ebook id or unknown id → 404.
  - `"starts an order"`: 200 `{ payLink: "https://pay.test/1", orderUrl }` where `orderUrl` starts with `https://site.test/order/`.
  - `"answers a bad request in words"`: not JSON → 400 `{ error: "Data tidak valid." }`; unknown username → 400 `{ error: "Username GitHub tidak ditemukan." }`; an ebook id → 400; `website: "x"` in the body is ignored.
  - `"hides an unexpected failure"`: store throws → 500 `{ error: "Terjadi kesalahan. Coba lagi." }`.
  - `"never caches and never opens CORS"`: every response has `Cache-Control: no-store` and no `Access-Control-Allow-Origin`.
- [ ] **Step 2: Run** `bun run test src/server/partner.test.ts`. Expected: FAIL, cannot resolve `./partner`.
- [ ] **Step 3: Implement.** Order of checks: configured key (503), bearer (401), deps (503). Compare SHA-256 digests of the given and expected key byte by byte with no early exit. Checkout calls `checkout(parseCheckout({ ...body, website: "" }), deps, ["repo"])`. Routes import server modules inside the handler, like `api/mayar-webhook.ts`.
- [ ] **Step 4: Run** `bun run test && bun run build && bun run typecheck`. Expected: all pass, and `/api/partner/checkout` is in `src/routeTree.gen.ts`.

---

### Task 9: Documents and final check

**Files:** create `docs/partner-api.md`; modify `docs/setup-links-admin.md`.

- [ ] **Step 1: Write `docs/partner-api.md`** for the Masa Labs agent: the two endpoints with every status and body from Task 8; the key stays in a server function; product ids come from `/admin/products`; the form has name, email, mobile, GitHub username with its avatar (`/gh-avatar/$owner`) and a honeypot; send the browser to `payLink`; the section hides without its settings; the form lives on `/use`; update that repo's `PRODUCT.md` when the owner restores Living Pack.
- [ ] **Step 2: Add setup sections** to `docs/setup-links-admin.md`: create a Free organization and one private repo per pack; a fine-grained token limited to those repos with repository administration write access (record the exact permission name shown); `GITHUB_TOKEN`, `PARTNER_API_KEY` (`openssl rand -base64 48`) in Netlify; `bun run db:migrate`. Manual checklist: publish a pack; buy it in sandbox with a second GitHub account; accept the invitation; that account can clone and cannot push; `Kirim ulang undangan`; an ebook purchase still works.
- [ ] **Step 3: Run** `bun run test && bun run build && bun run typecheck && bunx biome check src netlify && bun audit`. Expected: all pass, no vulnerabilities.
- [ ] **Step 4: Check the bundle** has no secret names: `grep -rE "GITHUB_TOKEN|PARTNER_API_KEY|MAYAR_API_KEY" dist/client`. Expected: no output.
