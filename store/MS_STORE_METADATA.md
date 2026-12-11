# BookPress — Microsoft Store Metadata (EN)

> All user-visible store copy is English. Product name: **BookPress**. Publisher: **LxStudio**.

## Identity

| Field | Value |
|---|---|
| Product name | BookPress — Manuscript to EPUB / KDP publishing workbench |
| Publisher | LxStudio |
| Category | Productivity |
| Age rating | Everyone (E) — no adult content, no data collection beyond local processing |
| Primary language | English (United States) |
| Price tier | Free with optional one-time Pro upgrade ($24 one-time) via Paddle (out-of-band) |

## PWABuilder inputs

| Field | Value |
|---|---|
| App URL | https://lm203688.github.io/bookpress-lx/ |
| Web manifest URL | https://lm203688.github.io/bookpress-lx/manifest.webmanifest |
| Package name | com.lxstudio.bookpress |
| Publisher display name | LxStudio |
| Support URL | https://lm203688.github.io/bookpress-lx/ |

## Short description (45 chars, limit 100)

> Manuscript to EPUB / KDP publishing workbench

## Long description

Edit a manuscript locally, polish chapters with your own Gemini key, build an EPUB 3 package, and run a KDP pre-flight check. No servers, no accounts, no telemetry.

**Everything is stored on your device.** No servers, no accounts, no telemetry. AI features use your own key (Google Gemini); requests go directly from your app to that provider — we are not in the middle.

**Free** — no account, no sign-up:
- Manual editing + EPUB export (up to 1/month) + AI polish (up to 20/month)
- up to 20 AI polish requests per month

**Pro (one-time, via Paddle)**: Everything in Free, no monthly limits ($24 once).

**FAQ**

- **Where is my manuscript stored?** On your device in IndexedDB. Nothing is uploaded.
- **Does it use AI?** Yes — chapter polish suggestions with your own Gemini key. Requests go directly from your browser to Google; we are not in the middle.
- **Does it make a real EPUB?** Yes — a valid EPUB 3 package (TOC, styles, metadata) is built locally in your browser and downloadable.
- **What does Pro cost?** $24 one-time, no subscription.

## Keywords (8)

epub, ebook, publishing, kdp, manuscript, author, local, privacy

## Screenshots (1920×1080, English captions — CAPTURE ON A REAL DEVICE BEFORE SUBMITTING)

| File | Caption |
|---|---|
| `screenshots/01-shot1.png` | Edit a manuscript locally: title, author, chapters in Markdown/plain text |
| `screenshots/02-shot2.png` | AI polish suggestions per chapter with your own Gemini key (mark, not rewrite) |
| `screenshots/03-shot3.png` | EPUB 3 export built locally in your browser (TOC + styles + metadata) |
| `screenshots/04-shot4.png` | KDP pre-flight check: chapters, word count, metadata |
| `screenshots/05-shot5.png` | IndexedDB local storage — your manuscript stays local by default |

## Icons

- 44×44 (store), 50×50, 120×120, 192×192, 512×512 (repo `icons/`, all generated at assembly).
- Design: product icon glyph, no text.

## Legal / privacy URLs (live)

- Privacy policy: https://lm203688.github.io/bookpress-lx/pages/privacy.html
- Terms of service: https://lm203688.github.io/bookpress-lx/pages/terms.html
- Refund policy: https://lm203688.github.io/bookpress-lx/pages/refund.html

## Release notes

v1.0.0 initial release.

## Open item — out-of-band Paddle (O3)

The Pro upgrade is purchased through **Paddle** (out-of-band checkout), not Microsoft IAP. This path is validated live on PicPress Pro and TextLoom (both MSIX + out-of-band Paddle). If certification flags in-app payments, submit the free-tier store build and keep the PWA (with Paddle Pro) as the full version.
