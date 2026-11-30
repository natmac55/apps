# Sift

Hides clutter in your Facebook feed while you browse. Sponsored posts, suggestions, reels, and phrases you type are removed from the page in this browser. Nothing is unfollowed, deleted, or changed on the account.

## Load it in Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **This Firefox**, then **Load Temporary Add-on**.
3. Select `manifest.json` in this `sift` folder.
4. Open Facebook and refresh the feed.

Firefox drops a temporary add-on when it quits, so load it again next time you open the browser. The Sift toolbar button may be behind the puzzle-piece menu until you pin it.

## Install it permanently

Release Firefox only keeps add-ons signed by Mozilla. Signing as unlisted is free and keeps Sift off the public add-on store.

From the parent `apps` folder (signs **Sift and Drift** together):

1. Sign in at [addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/) and generate API credentials.
2. Copy `.web-ext-credentials.ps1.example` to `.web-ext-credentials.ps1` and put the key and secret there (never in chat).
3. Run `powershell -File .\sign-extensions.ps1`
4. Drag the `.xpi` from `sift\dist` onto Firefox and confirm. Remove any temporary Sift in `about:debugging`.

Mozilla rejects a version number it has already signed. Raise `version` in `manifest.json` before signing a new copy, then install the new `.xpi` over the old one. Your switches and phrases are kept.

"Posts from accounts you don't follow" hides any post with a **Follow** or **Join** button beside the name. That is how Facebook marks recommended posts that carry no "Suggested for you" label.

Sponsored detection also covers Facebook's letter-split "Sponsored" labels, zero-width characters, paid partnerships, and `/ads/about` links.

The Sift icon opens the switches. Add one phrase per line to hide posts that mention it. Changes apply to the next scan of the feed.

Facebook renames parts of the page often. Sift matches the short labels it shows, such as "Sponsored" and "Suggested for you", rather than CSS class names.

`demo.html` is a sample feed with the same rules, for checking a change without opening Facebook.
