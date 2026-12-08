# Changelog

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
