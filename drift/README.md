# Drift

YouTube feed cleanup — sibling to Facebook **Sift**. Hides Shorts, sponsored cards, clutter shelves, Playables, blocked channels, and title/channel phrases **on the page only**. Never unsubscribes, never deletes, never calls YouTube APIs.

## Load in Firefox (temporary)

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on…**
3. Select `drift/manifest.json` from this folder
4. Open [youtube.com](https://www.youtube.com) — home, subscriptions, and related/sidebar cards are scanned
5. Use the toolbar popup for toggles, channel/phrase lists, and live **X of Y cards hidden**

Background uses Firefox MV3 `background.scripts` plus Chrome `service_worker` (same `background.js`, `type: "module"`).

Temporary add-ons unload when Firefox restarts. For a permanent install, sign an unlisted build (same as Sift):

1. Create API credentials at [addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/).
2. From the `apps` folder, copy `.web-ext-credentials.ps1.example` to `.web-ext-credentials.ps1` and put the key and secret there (never in chat).
3. Run `powershell -File .\sign-extensions.ps1` to sign **Sift and Drift**.
4. Drag each new `.xpi` from `sift\dist` and `drift\dist` onto Firefox, then remove any temporary copies in `about:debugging`.

### Refresh an existing local copy (Windows)

If you already keep Drift at `C:\Users\natha\apps\drift`:

```powershell
cd C:\Users\natha\apps
# Optional backup:
# Rename-Item drift drift-backup-1.1.0
tar -xzf path\to\drift-youtube-sift.tgz
# extracts ./drift/ — Reload the temporary add-on in Firefox
```

Then in Firefox: `about:debugging#/runtime/this-firefox` → find Drift → **Reload** (or remove and **Load Temporary Add-on…** again → `C:\Users\natha\apps\drift\manifest.json`).

## Load in Chrome / Edge

1. Open `chrome://extensions` (or `edge://extensions`)
2. Enable **Developer mode**
3. **Load unpacked** → select the `drift/` folder

## What it hides

| Toggle | Default | Behavior |
| --- | --- | --- |
| Shorts | on | Shorts shelves/rows and `/shorts/` cards |
| Promoted | on | Sponsored / promoted badges when detectable |
| Clutter shelves | on | “Breaking news”, “Mixed for you”, “People also watched”, Playables phrases, and similar |
| Hide Playables | on | “YouTube Playables” / “Instant games, no downloads” shelves (any page). Easy on/off; also listed under Clutter + Stronger Home. |
| Stronger Home cleanup | on | **Home only** — extra discovery shelves (Because you watched, Recommended, Explore, news, shopping, …). Independent of Clutter shelves. |
| Subscriptions: hide non‑subs | on | **Subscriptions feed only** — hide cards that are clearly not from subscribed channels when detectable (Subscribe CTA, Recommended / For you interlopes). |
| Home: hide channels I’m not subscribed to | on | **Home only** — hide rich cards whose channel is **not** in a scraped Subscriptions allowlist, plus cards with a clear Subscribe button. Multi-creator / collab cards hide unless **every** listed creator is on the allowlist. Independent of the Subscriptions toggle. |
| Blocked channels | on | Names, one per line (like Sift’s “Hide these pages and people”) |
| Phrases | on | Substring match on title / channel / badge text |

Settings persist in `browser.storage.local`. The Subscriptions allowlist uses a separate key (`driftSubAllowlist`).

### Limits (Home: hide channels I’m not subscribed to)

No YouTube API. Precision-first:

- Visit **Subscriptions** (`/feed/subscriptions`) once — Drift scrapes visible channel names/handles into a local allowlist (auto while you browse that feed, or use **Refresh from this tab** in the popup).
- On Home, cards whose channel is **not** in that allowlist are hidden (case-insensitive).
- Cards with a clear **Subscribe** CTA on Home are hidden even when the allowlist is empty.
- If the allowlist is **empty**, Drift does **not** hide every Home card — only Subscribe-CTA cards — and the popup prompts you to visit Subscriptions.
- Incomplete scrapes (short visits / lazy-loaded rows) can miss channels; scroll Subscriptions and refresh. Layout changes can weaken selectors.

### Limits (Subscriptions: hide non‑subs)

Detection is **precision-first** so the feed is not gutted when YouTube’s DOM is ambiguous:

- Only runs on `/feed/subscriptions` (and sub-paths).
- Hides when a card has a clear **Subscribe** button (not **Subscribed** / Unsubscribe).
- Hides when nearby labels match known non-sub markers (“Recommended”, “For you”, “Suggested”, …).
- If neither signal is present, the card stays visible — Drift does **not** try to infer subscription state from your account or APIs.
- YouTube layout changes can weaken or break markers; if interlopes reappear, turn the toggle off or report new markers.

### Limits (Stronger Home cleanup / Playables)

- Stronger Home only applies on Home-like paths (`/`, `/feed/whats-hot`, `/feed/trending`, `/feed/explore`, …).
- Matches shelf titles against an expanded phrase list; does not hide ordinary video cards by channel alone (use Home non‑subs for that).
- Hide Playables matches shelf titles on any page; phrase list can over-match short labels — turn the toggle off if needed.

## Develop

```bash
cd drift
npm test                 # rule-logic unit tests
npm run demo             # local demo feed at http://127.0.0.1:43147/demo/
npm run web-ext:run      # launch Firefox with the extension
npm run web-ext:build    # zip for distribution
npm run sign             # optional AMO unlisted sign (needs API key/secret)
```

## Demo without installing

Open `demo/index.html` (via any static server, or `npm run demo`) to see rule matching on a fake feed.

## Privacy

- No analytics, no remote code, no account changes
- Runs only on `youtube.com` / `m.youtube.com`
- Your block lists and Subscriptions allowlist stay in local extension storage
