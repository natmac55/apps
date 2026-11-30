/**
 * Classic-script entry for Firefox + Chromium.
 * ES modules are loaded via dynamic import from web_accessible_resources
 * (same pattern as Sift-style loaders).
 */
(async () => {
  try {
    const url = (globalThis.browser || globalThis.chrome).runtime.getURL(
      "content/main.js"
    );
    await import(url);
  } catch (err) {
    console.error("[Drift] failed to load content module", err);
  }
})();
