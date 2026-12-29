# Design: shared checkout for Masa Labs, and Living Pack as GitHub access

Date: 2026-12-28
Status: approved by the owner on 2026-12-28; not built
Builds on: `2026-12-28-links-commerce-design.md` (the store on `feat/links-store`)

## Intent

Masa Labs (masalabs.id) will sell the Living Pack: two paid packages, a workflow pack and a UI kit. A buyer pays and gets read access to a private GitHub repository. Both sites take money under the same Mayar account, so the payment logic stays in one place, this app, and Masa Labs only shows the form.

This is for later. Masa Labs currently lists Living Pack as deferred, and it stays deferred until the owner asks for it back.

## Goals

- A form on Masa Labs starts a Living Pack purchase. Payment, confirmation, the GitHub invitation, retries and order admin happen in this app.
- A paid buyer gets read access to the pack's repository without the owner doing anything by hand.
- A failed or expired invitation can be recovered, by the buyer or by the owner.
- The price is set in one place, this app's admin.

## Non-goals

- Payment code, a Mayar key, a GitHub token or order storage in Masa Labs.
- A general payment API for other sites or other kinds of products.
- Bundles, seats for teams, subscriptions, buyer accounts, sign in with GitHub.
- Automatic refunds or automatic removal of access.
- Selling the Living Pack on arielsulton's own `/ebook` page.
- The Masa Labs consultation payment (`/build`). It is a separate feature.

## Anti-goals

- Repository access without a payment verified with Mayar.
- A buyer who paid and has no way to get access.
- A buyer who can change the code or the settings of a paid repository.
- A secret reaching the browser of either site.
- A change that breaks buying or downloading an ebook.

## Constraints

- Both apps are TanStack Start on Netlify. Data is in this app's Supabase Postgres, through Drizzle.
- Paid repositories must be private and owned by a GitHub **organization**. On a personal account every collaborator can write; only organization repositories can grant read only (`pull`).
- The organization should be on the **Free** plan. On a paid plan each outside collaborator in a private repository takes a paid seat.
- GitHub limits invitations to 50 per repository per 24 hours.
- The invited person has to accept the invitation on GitHub.
- Mayar sends webhooks to one URL per account. That URL is this app.
- Website copy has no em dashes.

## Approaches

- **A. Form on Masa Labs, everything else here (chosen).** Masa Labs asks this app to start the order, server to server. One place for money, one admin. Cost: the buyer leaves masalabs.id, pays on Mayar, and lands on an order page on arielsulton's domain.
- **B. This app only takes payment and tells Masa Labs "paid".** Masa Labs would keep its own orders, invite, retry and verify a signed callback. The buyer stays on Masa Labs branding. About twice the work, and two places to debug a lost order. Rejected.
- **C. Masa Labs links to a product page here, no API.** Least work, but the form would not be on Masa Labs. Rejected because the owner wants the form there.

## Decided by the owner

- The form is on Masa Labs; the rest is in this app.
- Both sell under the same Mayar merchant.
- What the Living Pack buyer gets is GitHub repository access.
- The owner placed the form on `/ai-tools`. In the Masa Labs code that address now redirects (301) to `/use`, so this design reads it as `/use`.

## Design

Everything below is a proposal by the author unless it is listed above.

### Products and orders

- One pack is one product of a new kind, `repo`, pointing at one repository (`owner/name`). Two packs are two products. Created and priced in `/admin/products`; no file upload.
- A repo product can be published only with a repository set and a price above 0, and only if the GitHub token can reach that repository, it is private, and an organization owns it.
- An order for a repo product also records the buyer's GitHub username, a copy of the repository name taken at purchase time, and when the invitation was sent. Changing the product later does not change past orders.
- A new Drizzle migration. Existing migrations are not edited.

### Partner API (this app)

Both endpoints require `Authorization: Bearer <PARTNER_API_KEY>`, compared in constant time, and are meant only for the Masa Labs server. No CORS headers. Only `repo` products are reachable through them.

`GET /api/partner/products/{id}`
- 200 `{ "title": string, "price": number, "available": boolean }`

`POST /api/partner/checkout`
- Body `{ "productId", "name", "email", "mobile", "github" }`
- 200 `{ "payLink": string, "orderUrl": string }`
- 400 `{ "error": string }`, a sentence in Indonesian that can be shown to the buyer
- 401 wrong or missing key; 503 store or GitHub not configured

There is no status endpoint: after paying, the buyer is on this app's order page.

The same rules as the current checkout apply (price from the database, 5 orders per email per hour). Before an invoice is created, the username must exist on GitHub and be a user, not an organization. If GitHub does not answer, no invoice is created.

### After payment

1. The payment is verified with Mayar, as today.
2. The buyer is added to the repository with `pull`. GitHub sends its invitation email. If the buyer already has access, that counts as done.
3. The order email is sent, with the order link and the invitation link `https://github.com/{owner}/{repo}/invitations`. It is sent even if the invitation failed, and then says the invitation is still on its way.

The hourly job retries paid orders that have no invitation yet.

### Order page and admin

- The order page of a repo order shows the GitHub username, whether the invitation was sent, the invitation link, and a "Kirim ulang undangan" button. The button works at most once an hour per order. It removes any pending or expired invitation and invites again.
- The page does not show the repository to someone who has not paid.
- `/admin/orders` shows the username and "undangan belum terkirim", lets the owner correct a mistyped username, and re-invite without the hour limit.
- Ebook orders look and behave as before.

### Masa Labs

- A form on `/use`: name, email, mobile, GitHub username. The username's avatar is shown so the buyer can see it is theirs (the app already has `/gh-avatar/$owner`). A honeypot field, as in this app's checkout.
- The form posts to a Masa Labs server function, which calls the partner API and sends the browser to `payLink`.
- Settings: the API base URL, the key, and the two product ids. Without them the Living Pack section does not show.
- Built in the Masa Labs repository by the agent that works there, from the API section above. It goes live only when the owner restores Living Pack; its `PRODUCT.md` is updated then.

### Settings (this app)

- `PARTNER_API_KEY` (at least 32 characters).
- `GITHUB_TOKEN`: a fine-grained token limited to the organization's pack repositories, with repository administration write access (confirm the exact permission name when creating it).
- Missing either one turns off only repo products and the partner API.

### Updates and refunds

- Updates reach buyers by pushing to the repository.
- A refund is done by hand: refund in Mayar, remove the collaborator on GitHub. Buyers keep any copy they already cloned.

## Owner's part

Needed before the invitation can be tried for real. Code and tests can be written without them, against fakes.

- A GitHub organization on the Free plan.
- One private repository per pack, with its content.
- The `GITHUB_TOKEN`, and the `PARTNER_API_KEY` set in both Netlify sites.

## Order of work

Approving this design does not start the build. It starts when the owner asks, after step 1.

1. The owner sets up Supabase, R2, Mayar sandbox and Resend (`docs/setup-links-admin.md`), and the current store passes a real sandbox purchase. Not done yet.
2. This app: products, orders, invitation, partner API.
3. Masa Labs: the form.
4. One real sandbox purchase from the Masa Labs form through to an accepted invitation, then production.

## Left to the builder

File layout, names of columns and ports, how GitHub is faked in tests, page markup within each site's design, and error wording.
