# Store (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Visitors buy the owner's ebooks at `/ebook` through Mayar and download them after paying; the owner manages products and orders at `/admin`.

**Architecture:** As phase 1: pure flows behind ports, tested with in-memory fakes; thin `fetch` adapters for Mayar, Resend and Supabase. One `fulfil` step is used by the webhook, the order page, the admin recheck and the hourly job.

**Tech Stack:** TanStack Start 1.169, Supabase, R2 (aws4fetch), Mayar Headless API v2, Resend REST (no SDK), WebCrypto HMAC.

**Spec:** `docs/superpowers/specs/2026-12-28-links-commerce-design.md`

## Global Constraints

- Branch `feat/links-store`. No commits unless the owner asks. No push.
- Buyer and admin copy in Indonesian, no em dashes.
- The price is read from the database, never from the browser.
- A paid file is reachable only through a 5 minute signed GET, after the order is `paid`.
- Invoice creation is never retried automatically.
- Mayar: `https://api.mayar.io/hl/v2` (`MAYAR_ENV=sandbox`), `https://api.mayar.id/hl/v2` (`production`); `Authorization: Bearer`; `POST /invoices/create`, `GET /invoices/{id}`; only `status: "paid"` counts.
- Resend: `POST https://api.resend.com/emails` with `Idempotency-Key` (max 256, lasts 24 h).
- Product files at most 100 MB (pdf, epub, xlsx, zip); thumbnails 1 MB.
- Netlify: scheduled functions have 30 s; anything bundled by `netlify/functions` imports no TanStack package.
- `bun run test`, `typecheck`, `build`, `audit` and `biome check src netlify` pass.
- Additions to the spec's data: `orders.checked_at`, so orders that cannot be settled do not starve the hourly batch.

## Review Focus

- Mayar unreachable, slow or answering 429 while a buyer pays: nothing is lost or marked expired, and a later check settles it (Task 2).
- The same webhook delivered twice, or webhook and order page at once: one paid transition, one email (Task 2).
- A made-up or altered order token, or an unpaid order, asking for the download: 404, no signed URL (Task 4).
- A buyer name containing HTML: shown as text in the email (Task 2).
- A product unpublished or repriced after the order was made: the buyer keeps what they paid for at the price they paid (Task 2).

---

### Task 1: Types, env, order token, migration

**Files:** Create `src/lib/shop.ts`, `src/server/order-token.ts`, `supabase/migrations/0002_store.sql`, `src/server/shop-basics.test.ts`. Modify `src/server/env.ts`.

**Produces:**
```ts
export type ProductKind = "ebook" | "excel";
export type Product = { id: string; kind: ProductKind; title: string; description: string; price: number;
  thumbnail: string | null; fileKey: string | null; fileName: string | null; fileSize: number | null; published: boolean };
export type OrderStatus = "pending" | "paid" | "expired";
export type Order = { id: string; productId: string; buyerName: string; buyerEmail: string; buyerMobile: string;
  amount: number; status: OrderStatus; invoiceId: string | null; payLink: string | null;
  createdAt: string; paidAt: string | null; emailSentAt: string | null };
export const FILE_TYPES: Record<"pdf"|"epub"|"xlsx"|"zip", string>; // extension -> mime
export const MAX_FILE_BYTES = 104_857_600; export const MAX_PRICE = 100_000_000;
export const FILE_KEY: RegExp; // files/<uuid>.<ext>
export function formatRupiah(amount: number): string; // "Rp49.000"
// env.ts, added to AppEnv; each group null unless complete and valid
shop: { siteUrl: string; orderSecret: string } | null;   // SITE_URL (no trailing slash), ORDER_SECRET (>= 32 chars)
mayar: { baseUrl: string; apiKey: string } | null;       // MAYAR_ENV sandbox|production, MAYAR_API_KEY
email: { apiKey: string; from: string } | null;          // RESEND_API_KEY, EMAIL_FROM
// order-token.ts
export function signOrder(orderId: string, secret: string): Promise<string>; // "<id>.<base64url hmac>"
export function readOrderToken(token: string, secret: string): Promise<string | null>;
```

- [ ] Test `readEnv`: unknown `MAYAR_ENV` gives `mayar: null`; a short secret gives `shop: null`; trailing slash removed.
- [ ] Test token: round trip; altered id, altered signature, other secret, no dot, empty string give `null`.
- [ ] Test `formatRupiah(49000) === "Rp49.000"`.
- [ ] Run: fail. Implement. Run: pass.
- [ ] Migration: `products` and `orders` as in the spec (`thumbnail` text; `orders.product_id` references `products` `on delete restrict`; `mayar_invoice_id` unique; `status` checked; `checked_at timestamptz`), RLS on, `anon`/`authenticated` revoked. Apply 0001 and 0002 to a throwaway `postgres:17-alpine`; expected: no error, deleting a product with an order fails.

### Task 2: Checkout, fulfil, sweep, email

**Files:** Create `src/server/shop-ports.ts`, `src/server/shop-fakes.ts`, `src/server/checkout.ts`, `src/server/fulfil.ts`, `src/server/order-email.ts`, `src/server/flows.test.ts`.

**Consumes:** Task 1.

**Produces:**
```ts
export type NewProduct = Omit<Product, "id">;
export interface ProductStore { list(): Promise<Product[]>; get(id: string): Promise<Product | null>;
  insert(product: NewProduct): Promise<void>; update(id: string, patch: Partial<NewProduct>): Promise<boolean>;
  remove(id: string): Promise<"removed" | "missing" | "has-orders"> }
export type NewOrder = Pick<Order, "productId"|"buyerName"|"buyerEmail"|"buyerMobile"|"amount">;
export interface OrderStore { insert(order: NewOrder): Promise<Order>; get(id: string): Promise<Order | null>;
  findByInvoice(ids: string[]): Promise<Order | null>; setInvoice(id: string, invoiceId: string, payLink: string): Promise<void>;
  markPaid(id: string, at: string): Promise<boolean>;   // only from pending or expired
  markExpired(id: string): Promise<boolean>;            // only from pending
  markChecked(id: string, at: string): Promise<void>; markEmailSent(id: string, at: string): Promise<void>;
  countSince(email: string, since: string): Promise<number>;
  due(kind: "pending" | "unsent", limit: number): Promise<Order[]>; // least recently checked first
  latest(limit: number): Promise<Order[]> }
export interface Payments { createInvoice(input: { name: string; email: string; mobile: string; description: string;
    amount: number; redirectUrl: string; expiredAt: string }): Promise<{ id: string; link: string }>;
  getInvoice(id: string): Promise<{ status: string; amount: number | null }> }
export interface Mailer { send(mail: { to: string; subject: string; html: string; text: string; idempotencyKey: string }): Promise<void> }
export type ShopDeps = { products: ProductStore; orders: OrderStore; payments: Payments; mailer: Mailer;
  siteUrl: string; orderSecret: string; now: () => Date };

export class CheckoutError extends Error {}           // message shown to the buyer
export function parseCheckout(data: unknown): { productId: string; name: string; email: string; mobile: string; website: string };
export function checkout(input, deps: ShopDeps): Promise<{ payLink: string; token: string }>;
export function fulfil(order: Order, deps: ShopDeps): Promise<{ order: Order; reached: boolean }>; // reached=false: Mayar did not answer
export function sendOrderEmail(order: Order, deps: ShopDeps, idempotencyKey: string): Promise<void>;
export function sweep(deps: ShopDeps, options?: { limit?: number; budgetMs?: number }): Promise<number>; // orders looked at
```

- [ ] Test `checkout`: amount comes from the product; unpublished, fileless, free or unknown product refused; honeypot filled, bad name/email/mobile refused; sixth order for one email (any letter case) within an hour refused; invoice gets `redirectUrl = <siteUrl>/order/<token>` and expiry 24 h ahead; `createInvoice` throwing calls it once, leaves the order `expired`, and gives a readable message.
- [ ] Test `fulfil`: paid with enough amount marks paid and emails once; not paid, short or missing amount changes no status (before 24 h) and sends nothing; unpaid after 24 h becomes expired; a late payment on an expired order becomes paid; Mayar throwing changes nothing and gives `reached: false`; twice in a row or in parallel sends with the same key `order-<id>` and marks paid once; a failed email leaves `emailSentAt` null and the next run sends it; product unpublished or repriced still emails the buyer.
- [ ] Test the email: contains the order link; a name with `<script>` appears escaped in `html`; no em dash.
- [ ] Test `sweep`: handles pending then unsent, records `checked_at`, stops at the time budget, one failing order does not stop the rest.
- [ ] Run: fail. Implement. Run: pass.

### Task 3: Adapters

**Files:** Create `src/server/mayar.ts`, `src/server/resend.ts`, `src/server/shop-store.ts`, `src/server/shop-adapters.test.ts`. Modify `src/server/r2.ts`, `src/server/ports.ts` (`FileStore.downloadUrl(key: string, fileName: string): Promise<string>`), `src/server/fakes.ts`, `src/server/supabase-shared.ts`, `src/server/link-store.ts`, `src/server/runtime.ts`.

**Produces:** `createPayments(env.mayar, options?)`, `createMailer(env.email, options?)`, `createProductStore(env.supabase, options?)`, `createOrderStore(env.supabase, options?)`; `runtime.shopDeps(): ShopDeps | null` (needs supabase, shop, mayar, email).

- [ ] Test Mayar: create posts to `<base>/invoices/create` with bearer key, `items: [{quantity: 1, rate: amount, description}]`, returns `{id, link}`; non-2xx or a reply without id and link throws; 429 is not retried; get returns `{status, amount}`, `amount: null` when absent; errors carry no key.
- [ ] Test Resend: body, bearer, `Idempotency-Key`; non-2xx throws.
- [ ] Test stores with a fake fetch: `markPaid` filters `status=in.(pending,expired)` and `markExpired` `status=eq.pending`, both `false` on no match; `countSince` filters lowercased email and time; `due("pending")` orders by `checked_at` nulls first; product delete with foreign key error gives `has-orders`; column names map to the types.
- [ ] Test `downloadUrl`: signed GET, `X-Amz-Expires=300`, `response-content-disposition` is an attachment with the file name, no secret.
- [ ] Run: fail. Implement. Run: pass.

### Task 4: Buyer pages and webhook

**Files:** Create `src/server/shop-fns.ts`, `src/server/shop-public.ts`, `src/server/webhook.ts`, `src/routes/ebook.tsx`, `src/routes/order/$token/index.tsx`, `src/routes/order/$token/download.ts`, `src/routes/api/mayar-webhook.ts`, `src/components/shop/ebook-page.tsx`, `src/components/shop/order-page.tsx`, `src/server/shop-public.test.ts`, `src/components/shop/shop-pages.test.tsx`. Modify `src/styles.css`, `public/sitemap.xml`.

**Produces:**
```ts
export type ShopItem = Pick<Product, "id"|"title"|"description"|"price"|"thumbnail">;
export function listShop(products: ProductStore | null, buyable: boolean): Promise<{ items: ShopItem[]; buyable: boolean }>;
export type OrderView = { status: OrderStatus; productTitle: string; amount: number; payLink: string | null };
export function viewOrder(token: string, deps: ShopDeps): Promise<OrderView | null>;   // runs fulfil unless already settled
export function downloadOrder(token: string, deps: ShopDeps, files: FileStore): Promise<Response>; // 302 or 404
export function handleWebhook(body: unknown, deps: ShopDeps): Promise<Response>;
```

- [ ] Test `listShop`: published ebooks only, without file fields; no store or a failing store gives `[]`.
- [ ] Test `viewOrder`/`downloadOrder`: bad token or unknown order gives `null`/404; unpaid gives 404 and no signed URL; paid gives 302 to the current file with `Cache-Control: no-store`; view leaves out buyer details.
- [ ] Test `handleWebhook`: `testing` or unknown ids give 200 without calling Mayar; id found in `data.productId` fulfils; Mayar unreachable gives 503; a body claiming `paid` while Mayar says unpaid changes nothing.
- [ ] Test pages: empty shop shows "Segera hadir"; not buyable shows the product without a form; the form submits name, email, phone and the hidden honeypot and shows an error with `role="alert"`; order page shows the three states, download only when paid.
- [ ] Run: fail. Implement. `/order` pages: `noindex`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`; while pending, recheck every 10 s at most 12 times. Run: pass.

### Task 5: Admin products and orders

**Files:** Create `src/server/admin-products.ts`, `src/server/shop-admin-fns.ts`, `src/routes/admin/products.tsx`, `src/routes/admin/orders.tsx`, `src/components/admin/products-admin.tsx`, `src/components/admin/orders-admin.tsx`, tests beside them. Modify `src/server/admin-fns.ts` (export the two factories to `shop-admin-fns.ts` through `src/server/admin-fn-base.ts`), `src/routes/admin/route.tsx` (nav).

**Produces:**
```ts
export type ProductInput = { id?: string; kind: ProductKind; title: string; description: string; price: number;
  thumbnail: string | null; file: { key: string; name: string } | null; published: boolean }; // file null: keep
export function saveProduct(input, products: ProductStore, files: FileStore | null): Promise<void>;
export function deleteProduct(id, products, files): Promise<void>;
export function prepareFileUpload(file: { name: string; size: number }, files: FileStore | null, newId: () => string):
  Promise<{ key: string; uploadUrl: string; contentType: string }>;
export function recheckOrder(id: string, deps: ShopDeps): Promise<void>;
export function resendEmail(id: string, deps: ShopDeps): Promise<void>; // paid only, key order-<id>-<ms>
```

- [ ] Test `saveProduct`: title 1 to 120, description at most 2000, price integer 0 to MAX_PRICE; publishing needs a file and a price above 0; an upload that is missing, too big, or of another type is refused and removed; replacing a file or thumbnail removes the old object; unknown id gives "Produk tidak ditemukan.".
- [ ] Test `deleteProduct`: with orders it says to unpublish instead and keeps the objects.
- [ ] Test `prepareFileUpload`: refuses other extensions, size 0, over 100 MB.
- [ ] Test every server function in both admin modules starts from `adminQuery` or `adminCommand`.
- [ ] Test pages: add and edit a product (price, publish, file upload with progress text), delete on second click; orders list shows status and offers recheck for unsettled and resend for paid.
- [ ] Run: fail. Implement. Run: pass.

### Task 6: Hourly job, setup notes, verification

**Files:** Modify `netlify/functions/keep-alive.mts`, `src/server/keep-alive.test.ts`, `.env.example`, `docs/setup-links-admin.md`, `DESIGN.md`.

- [ ] Test: the hourly function reads the database, then runs `sweep` when the shop is configured; the TanStack import guard still passes.
- [ ] Setup doc: migration 0002, Mayar sandbox then production keys (Read and Write), webhook URL `<site>/api/mayar-webhook` on the custom domain (the netlify.app redirect would drop a POST), Resend domain and `EMAIL_FROM`, `ORDER_SECRET`, sandbox checklist.
- [ ] `test`, `typecheck`, `biome`, `build`, `audit`, function bundle with esbuild, no secret names in `dist/client`.
- [ ] Browser run against local fakes of Supabase, Mayar, Resend and R2: create and publish a product, buy it, pay in the fake, download; webhook twice.
