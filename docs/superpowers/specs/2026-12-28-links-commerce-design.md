# Design: managed link page and digital product store

Date: 2026-12-28
Status: draft, waiting for owner approval

## Intent

The owner shares one link in IG and TikTok bios. That page must be editable without a deploy, and must let visitors buy the owner's own digital products (a self-growth ebook, Excel templates) and download them after paying.

## Goals

- `/links` rows (title, thumbnail, link, order, visibility) are managed from an admin UI.
- The admin uploads product files, sets prices, and publishes products.
- Visitors pay through Mayar.id and get the file, on an order page and by email.
- Everything runs on Netlify with Supabase, Cloudflare R2, and Resend.

## Non-goals

- Cart, coupons, stock, subscriptions, multiple admins, buyer accounts.
- Changes to the portfolio at `/` or to `/apps/simak`.
- Buying or moving to `arielsulton.com` (not bought yet; the domain is a setting).
- Analytics dashboards.

## Anti-goals

- A paid file reachable without a verified payment.
- A buyer who paid and has no way to get the file.
- `/links` going blank because the database is down.

## Constraints

- Netlify Functions: 6 MB buffered request/response ([docs](https://docs.netlify.com/build/functions/configuration/)). Netlify documents 60 seconds for synchronous functions and 30 for scheduled ones, and scheduled functions run only on the published deploy.
- Current stack stays: TanStack Start, React, Tailwind, Bun, Vitest, Biome.
- No secrets in the repo. The owner fills `.env.local` and the Netlify environment.
- Buyer-facing pages are in Indonesian, without em dashes. The portfolio stays in English.

## Approaches

**File delivery** (owner picked A):

| | Approach | Trade-off |
|---|---|---|
| A | Order page and emailed order link | Buyer can return any time. Needs Resend and a verified sending domain. |
| B | Order page only | Less work. A closed tab means contacting the owner. |
| C | Mayar hosted digital products | Least code, but files and prices live in Mayar, not in the owner's admin. |

**Where the code lives** (builder's side, decided):

| | Approach | Trade-off |
|---|---|---|
| 1 | This repo, TanStack Start server functions, `supabase-js` on the server | Picked. One deploy, no database connection pooling to configure. |
| 2 | Same, with Drizzle over Postgres (as in masalabs) | Typed queries, but needs pooler and migration ports set up. |
| 3 | Separate admin app copied from Webnify (Next.js) | Reuses UI, but a second stack and deploy. |

## Phases

1. **Admin and links.** Login, link rows, thumbnails, `/links` reading from the database.
2. **Store.** Products, `/ebook`, checkout, webhook, order page, email.

Phase 1 is usable and deployable alone.

## Data

All tables have row level security on and no public policies. Only the server reads or writes them, with the Supabase secret key.

- `link_rows`: `id`, `title`, `url` (nullable), `thumbnail_key` (nullable), `position`, `visible`, timestamps.
  - `url` must start with `/`, `https://`, or `mailto:`. Empty means the row shows "Segera" and is not clickable.
- `products`: `id`, `kind` (`ebook` or `excel`), `title`, `description`, `price` (integer rupiah), `thumbnail_key`, `file_key`, `file_name`, `file_size`, `published`, timestamps.
  - Publishing needs a file and a price above zero.
  - A product with orders cannot be deleted, only unpublished.
- `orders`: `id`, `product_id`, `buyer_name`, `buyer_email`, `buyer_mobile`, `amount`, `status` (`pending`, `paid`, `expired`), `mayar_invoice_id` (unique), `mayar_link`, `created_at`, `paid_at`, `email_sent_at`.

The migration seeds seven rows, in this order: Free Learn & AI Tools (`https://masalabs.id`), Jasa dan Konsultasi (`https://masalabs.id/build`), Ebook Self-Growth (empty URL until a product is published), Template Excel (`/excel`, hidden), Portfolio (`/`), LinkedIn (`https://linkedin.com/in/arielsulton`), Rekomendasi Shopee (empty URL).

The Excel planner is on hold: its row stays hidden and `/excel` is not built yet. `products.kind` still allows `excel`.

## Pages

- `/links`: rows from the database, Indonesian. The LinkedIn social pill is removed because LinkedIn is a row. The other social pills stay.
  - If Supabase is not configured or fails, the rows in `src/data/links.ts` are shown (the visible ones above).
  - Changes appear within about a minute.
- `/ebook`: published ebooks, each with a buy form (name, email, phone). With none published: "Segera hadir".
- `/order/<token>`: waiting, paid (download button), or expired.
- `/admin`: links, products, orders. Not indexed.

## Admin

- Supabase Auth magic link. Only `ADMIN_EMAIL` gets in; sign-up is disabled. The login reply is the same for any address.
- Every admin server function checks the session itself; writes also check the request origin.
- Links: add, edit, delete, move up and down, hide.
- Products: add, edit, upload or replace file and thumbnail, set price, publish.
- Orders: list with status, recheck payment with Mayar, resend email.

## Files (R2)

One private bucket, no public URL.

- `thumbs/...`: served by `/media/<key>` with long cache headers. That route refuses every other prefix. Keys are new on each upload.
- `files/...`: only through a signed GET that lasts 5 minutes, issued after the order is confirmed paid.
- Uploads go from the admin's browser straight to R2 with a signed PUT, so the bucket needs a CORS rule for the site's origins. The server checks size and type afterwards.
- Limits: thumbnails 1 MB (png, jpg, webp, avif); product files 100 MB (pdf, epub, xlsx, zip).

## Payment

Mayar Headless API v2. `MAYAR_ENV` chooses sandbox (`api.mayar.io`) or production (`api.mayar.id`) explicitly. Invoice fees are paid by the seller ([docs](https://docs.mayar.id/api-reference-v2/invoice/create)).

1. The server reads the price from the database, never from the browser, and saves a `pending` order.
2. It creates an invoice that expires in 24 hours and redirects back to `/order/<token>`. Creating an invoice is never retried automatically.
3. The buyer pays on Mayar.

**One fulfil step**, used by the webhook, the order page, the admin recheck, and the scheduled job:

- Ask Mayar for the invoice. The webhook body is never trusted.
- Require status `paid` and an amount at least equal to the order. A missing amount counts as not paid.
- Move the order from `pending` or `expired` to `paid` in one conditional update. A late payment still wins.
- If Mayar does not report it paid and the order is older than 24 hours, mark it `expired`. If Mayar cannot be reached, change nothing.
- Send the email if not sent yet, with an idempotency key, so repeats send nothing new. A failed email leaves `email_sent_at` empty and is retried.

The webhook ignores unknown invoice ids without calling Mayar, and acknowledges Mayar's `testing` event.

A scheduled function runs every hour and handles a small batch: it keeps the free Supabase project awake, rechecks `pending` orders, and retries `paid` orders whose `email_sent_at` is empty. So neither a lost webhook nor a failed email strands a buyer.

The order token is the order id signed with `ORDER_SECRET`. It is not stored. Anyone holding the link can download. The download is the product's current file, so a corrected file reaches earlier buyers too.

Checkout is public, so it is limited to 5 new orders per email per hour, plus a hidden honeypot field.

## Email

Resend, one automatic message per paid order with the order link. The admin's "resend" sends again even if one was sent, using a new idempotency key. Sending to buyers needs a verified domain. Until `arielsulton.com` exists, verify `arielsulton.web.id` by adding the DNS records Resend shows.

## Environment

`SITE_URL`, `ADMIN_EMAIL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `MAYAR_ENV`, `MAYAR_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `ORDER_SECRET`.

A missing group disables only its feature: without Supabase, `/links` shows the fallback rows and `/admin` is not found; without Mayar or Resend, products show but cannot be bought.

## Testing

- Supabase, R2, Mayar, and Resend sit behind small interfaces; unit tests use in-memory fakes with no network.
- Tests cover: admin access, URL rules, price taken from the server, every refusal in the fulfil step, duplicate webhooks, and that `/media` cannot reach `files/`.
- Real services are checked by a written checklist on a Netlify deploy, with a Mayar sandbox payment.

## Owner's part

Create the Supabase project, R2 bucket, Mayar (sandbox then production) account, and Resend account; fill the environment; set the Mayar webhook URL; write product descriptions, prices, refund terms, and the Shopee link.
