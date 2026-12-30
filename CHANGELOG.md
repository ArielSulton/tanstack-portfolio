# Changelog

## v3.0 - 2026-12-30

### Added

- Link-in-bio page at `/links`, with rows managed from the database and a built-in fallback list when the database cannot be reached.
- Admin at `/admin`, signed in by email link and limited to the owner: add, edit, reorder, hide, and delete link rows with thumbnail uploads, manage digital products, and view orders.
- Store: `/ebook` product page, Mayar checkout, a private order page with the download link, order email through Resend, and private file storage on Cloudflare R2. Paid checkout stays off until the payment and email services are configured.
- Supabase Postgres through Drizzle ORM with versioned migrations, and an hourly scheduled function that keeps the database awake and follows up open orders.
- Setup guide in `docs/setup-links-admin.md`, and a spec and plan for a later shared checkout (not built yet).

### Changed

- The site moved to `https://arielsulton.com`, with redirects from the previous addresses.
- The portfolio introduction now reads "Applied Data Science Student" and "AI and Software Engineer".
- Search and social descriptions of the portfolio now say "AI and Software Engineer".
- `/links`, the store, the admin, and the app pages under `/apps` use the compact menu at every width and send Contact to WhatsApp. The portfolio keeps its wide navigation and email contact.
- Only `/links` is always light. Every other page has a theme toggle and follows one saved theme.
- `/links` has its own photograph, a one-line introduction, and a footer with its own social links that keeps the phone layout on wide screens.

### Security

- Moved the `tar` override from 8.0.5 to 8.1.9, clearing 7 advisories in build tooling.
- Pinned `esbuild` to 0.28.1 to clear an advisory from the database tooling.

### Validation

- 233 automated tests cover the pages, admin, store flows, and database stores against an in-process Postgres.
- TypeScript, production client/SSR build, and dependency audit are part of CI.

[Compare v2.1...v3.0](https://github.com/ArielSulton/tanstack-portfolio/compare/v2.1...v3.0)

## v2.1 - 2026-11-07 (updated 2026-12-08)

### Added

- Updated English CV (December 2026) behind the "Download CV" button.
- Simak v0.1.0 downloads for Linux (.deb, .rpm, .AppImage), macOS (.dmg), and Windows (.exe, .msi), with installation instructions and SHA256SUMS. Linux is verified; macOS and Windows are experimental.
- Simak project card and dedicated landing page at `/apps/simak`, with application screenshots in both themes.
- Simak usage instructions, supported-surah and platform limitations, synchronization controls, FAQ, source-code links, MIT license information, data credits, and contribution guidance.

### Changed

- SEVIMA role title is now "Software Engineer Intern".
- Shared animated purple hero wallpaper, centered glass presentation, typography, buttons, and reading surfaces between Simak and the portfolio.
- Navigation supports the standalone app page and returning to the portfolio; theme selection persists between routes.
- Updated the reciter name to Al Sheikh Yasser Al-dosari and removed the Linux desktop-blur limitation section.
- Circular wallpaper favicon with transparent corners.
- Canonical and social URLs use `https://arielsulton.web.id`, with a sitemap covering both public pages and a permanent redirect from the Netlify hostname.

### Security

- Cleared all 27 dependency audit findings: patched `cross-spawn`, `glob`, `minimatch`, and `ws`, and overrode `tar` to 8.0.5 with a Bun patch for `node-pre-gyp`.
- Patched a later low-severity `minimatch` advisory (11.0.10).

### Validation

- 37 automated tests cover content, page metadata, links, release states, and dependency regressions.
- TypeScript, production client/SSR build, and dependency audit are part of CI.
- Desktop/mobile, theme switching, navigation, and reduced-motion behavior were checked in the browser.

Simak remains a pre-release; v0.1.0 installers are now available from its GitHub release. Project case studies are planned for v2.2.

[Compare v2.0...v2.1](https://github.com/ArielSulton/tanstack-portfolio/compare/v2.0...v2.1)
