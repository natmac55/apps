/**
 * Node-native tests for Drift rule logic (no browser required).
 * Run: node --test tests/rules.test.js
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchHideReason, matchesPlayablesShelf, summarizeCounts } from "../content/rules.js";
import {
  CLUTTER_SHELF_PHRASES,
  DEFAULT_SETTINGS,
  PLAYABLES_SHELF_PHRASES,
  STRONG_HOME_SHELF_PHRASES,
  channelInAllowlist,
  isAllowlistScrapePath,
  isHomePath,
  isSubscriptionsPath,
  normalizeAllowlist,
  parseLineList,
} from "../shared/defaults.js";

const base = { ...DEFAULT_SETTINGS };

describe("parseLineList", () => {
  it("splits lines, trims, skips blanks and comments", () => {
    assert.deepEqual(parseLineList("Foo\n\n  Bar  \n# skip\nBaz"), [
      "Foo",
      "Bar",
      "Baz",
    ]);
  });
});

describe("path helpers", () => {
  it("detects subscriptions paths", () => {
    assert.equal(isSubscriptionsPath("/feed/subscriptions"), true);
    assert.equal(isSubscriptionsPath("/feed/subscriptions/"), true);
    assert.equal(isSubscriptionsPath("/feed/subscriptions/UC123"), true);
    assert.equal(isSubscriptionsPath("/"), false);
    assert.equal(isSubscriptionsPath("/feed/trending"), false);
  });

  it("allowlist scrape includes All subscriptions channel list", () => {
    assert.equal(isAllowlistScrapePath("/feed/channels"), true);
    assert.equal(isAllowlistScrapePath("/feed/channels/"), true);
    assert.equal(isAllowlistScrapePath("/feed/subscriptions"), true);
    assert.equal(isAllowlistScrapePath("/"), false);
    assert.equal(isSubscriptionsPath("/feed/channels"), false);
  });

  it("detects home-like paths", () => {
    assert.equal(isHomePath("/"), true);
    assert.equal(isHomePath(""), true);
    assert.equal(isHomePath("/feed/whats-hot"), true);
    assert.equal(isHomePath("/feed/trending"), true);
    assert.equal(isHomePath("/feed/explore"), true);
    assert.equal(isHomePath("/feed/subscriptions"), false);
    assert.equal(isHomePath("/watch"), false);
  });
});

describe("Playables shelf phrases", () => {
  it("includes YouTube Playables / Instant games phrases in clutter + strong-home", () => {
    for (const phrase of [
      "youtube playables",
      "instant games, no downloads",
      "instant games",
    ]) {
      assert.ok(
        CLUTTER_SHELF_PHRASES.includes(phrase),
        `clutter missing ${phrase}`
      );
      assert.ok(
        STRONG_HOME_SHELF_PHRASES.includes(phrase),
        `strong-home missing ${phrase}`
      );
      assert.ok(
        PLAYABLES_SHELF_PHRASES.includes(phrase),
        `playables list missing ${phrase}`
      );
    }
    assert.ok(PLAYABLES_SHELF_PHRASES.includes("playables"));
  });

  it("matchesPlayablesShelf detects shelf titles", () => {
    assert.equal(matchesPlayablesShelf("YouTube Playables", ""), true);
    assert.equal(
      matchesPlayablesShelf("Instant games, no downloads", ""),
      true
    );
    assert.equal(matchesPlayablesShelf("Mixed for you", ""), false);
  });
});

describe("channelInAllowlist / normalizeAllowlist", () => {
  it("matches case-insensitively and dedupes", () => {
    const list = normalizeAllowlist([
      "Tech Kitchen",
      "tech kitchen",
      "  Kitten Arcader ",
      "",
      "A",
    ]);
    assert.deepEqual(list, ["Kitten Arcader", "Tech Kitchen"]);
    assert.equal(channelInAllowlist("tech kitchen", list), true);
    assert.equal(channelInAllowlist("TECH KITCHEN", list), true);
    assert.equal(channelInAllowlist("Tolarian Community College", list), false);
    assert.equal(channelInAllowlist("Kitten Arcader", list), true);
  });

  it("collapses @handle with the same display name", () => {
    const list = normalizeAllowlist([
      "@Northernlion",
      "Northernlion",
      "@northernlion",
      "SciManDan",
    ]);
    assert.equal(list.length, 2);
    assert.equal(channelInAllowlist("Northernlion", list), true);
    assert.equal(channelInAllowlist("@northernlion", list), true);
    assert.equal(list.includes("Northernlion"), true);
  });
});

describe("matchHideReason", () => {
  it("returns null when master disabled", () => {
    const reason = matchHideReason(
      { title: "Shorts", channel: "", isShort: true },
      { ...base, enabled: false }
    );
    assert.equal(reason, null);
  });

  it("hides Shorts cards", () => {
    assert.equal(
      matchHideReason(
        { title: "Funny clip", channel: "Memes", isShort: true },
        base
      ),
      "shorts"
    );
  });

  it("hides Shorts shelves by shelf title", () => {
    assert.equal(
      matchHideReason(
        { title: "", channel: "", isShelf: true, shelfTitle: "Shorts" },
        base
      ),
      "shorts"
    );
  });

  it("hides promoted when flagged", () => {
    assert.equal(
      matchHideReason(
        {
          title: "Buy stuff",
          channel: "Brand",
          isPromoted: true,
          badgeText: "Sponsored",
        },
        base
      ),
      "promoted"
    );
  });

  it("hides clutter shelves by known labels", () => {
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Mixed for you",
        },
        base
      ),
      "clutter"
    );
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "People also watched",
        },
        base
      ),
      "clutter"
    );
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Breaking news",
        },
        base
      ),
      "clutter"
    );
  });

  it("hides YouTube Playables shelves via dedicated toggle", () => {
    const settings = {
      ...base,
      hidePlayables: true,
      hideClutterShelves: false,
      hideStrongHomeCleanup: false,
    };
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "YouTube Playables",
          pathname: "/",
        },
        settings
      ),
      "playables"
    );
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Instant games, no downloads",
          pathname: "/watch",
        },
        settings
      ),
      "playables"
    );
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "YouTube Playables",
          pathname: "/",
        },
        { ...settings, hidePlayables: false }
      ),
      null
    );
  });

  it("hides stronger Home shelves independently of clutter toggle", () => {
    const settings = {
      ...base,
      hideClutterShelves: false,
      hideStrongHomeCleanup: true,
      hidePlayables: false,
    };
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Because you watched Tech Kitchen",
          pathname: "/",
        },
        settings
      ),
      "strong-home"
    );
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Recommended",
          pathname: "/feed/whats-hot",
        },
        settings
      ),
      "strong-home"
    );
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Explore",
          pathname: "/",
        },
        settings
      ),
      "strong-home"
    );
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Shopping",
          pathname: "/",
        },
        settings
      ),
      "strong-home"
    );
    // Not on Home → leave alone even with strong cleanup on
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Because you watched X",
          pathname: "/feed/subscriptions",
        },
        settings
      ),
      null
    );
    // Toggle off → leave alone on Home
    assert.equal(
      matchHideReason(
        {
          title: "",
          channel: "",
          isShelf: true,
          shelfTitle: "Recommended",
          pathname: "/",
        },
        { ...settings, hideStrongHomeCleanup: false }
      ),
      null
    );
  });

  it("hides clear non-subs on Subscriptions only (precision)", () => {
    const settings = {
      ...base,
      hideNonSubs: true,
      hideHomeNonSubs: false,
    };
    assert.equal(
      matchHideReason(
        {
          title: "Suggested upload",
          channel: "Random",
          pathname: "/feed/subscriptions",
          hasSubscribeCta: true,
        },
        settings
      ),
      "non-sub"
    );
    assert.equal(
      matchHideReason(
        {
          title: "Algo pick",
          channel: "Noise",
          pathname: "/feed/subscriptions",
          isNonSubInterlope: true,
          nonSubMarkerText: "Recommended",
        },
        settings
      ),
      "non-sub"
    );
    assert.equal(
      matchHideReason(
        {
          title: "Shelf interlope",
          channel: "X",
          pathname: "/feed/subscriptions",
          shelfTitle: "For you",
          isShelf: true,
        },
        settings
      ),
      "non-sub"
    );
    // Uncertain card on subs — stay visible
    assert.equal(
      matchHideReason(
        {
          title: "Normal sub upload",
          channel: "My Sub",
          pathname: "/feed/subscriptions",
          hasSubscribeCta: false,
          isNonSubInterlope: false,
        },
        settings
      ),
      null
    );
    // Same Subscribe CTA on Home — Subs-page rule does not apply
    assert.equal(
      matchHideReason(
        {
          title: "Home card",
          channel: "Someone",
          pathname: "/",
          hasSubscribeCta: true,
        },
        settings
      ),
      null
    );
    // Toggle off
    assert.equal(
      matchHideReason(
        {
          title: "x",
          channel: "y",
          pathname: "/feed/subscriptions",
          hasSubscribeCta: true,
        },
        { ...settings, hideNonSubs: false }
      ),
      null
    );
  });

  it("Home hideHomeNonSubs uses allowlist + Subscribe CTA; empty allowlist is soft", () => {
    const allowlist = ["Tech Kitchen", "Quiet Studio", "@quietstudio"];
    const settings = {
      ...base,
      hideHomeNonSubs: true,
      hideNonSubs: false,
      subscribedAllowlist: allowlist,
    };

    // Multi-creator: hide unless every creator is allowed
    assert.equal(
      matchHideReason(
        {
          title: "Collab stream",
          channel: "Tech Kitchen",
          channels: ["Tech Kitchen", "Random Guest"],
          pathname: "/",
        },
        settings
      ),
      "home-non-sub"
    );
    assert.equal(
      matchHideReason(
        {
          title: "Both subs",
          channel: "Tech Kitchen",
          channels: ["Tech Kitchen", "Quiet Studio"],
          pathname: "/",
        },
        settings
      ),
      null
    );

    // Known non-sub channels from user screenshots
    assert.equal(
      matchHideReason(
        {
          title: "Can you kill Doom starting with NOTHING?",
          channel: "Masilisk",
          pathname: "/",
        },
        settings
      ),
      "home-non-sub"
    );
    assert.equal(
      matchHideReason(
        {
          title: "Flat Earther Demands a Better Opponent",
          channel: "SciManDan",
          pathname: "/",
        },
        settings
      ),
      "home-non-sub"
    );
    assert.equal(
      matchHideReason(
        {
          title: "MTG banned list",
          channel: "Tolarian Community College",
          pathname: "/",
        },
        settings
      ),
      "home-non-sub"
    );
    // @handle in allowlist matches display name / handle
    assert.equal(
      matchHideReason(
        {
          title: "Studio update",
          channel: "Quiet Studio",
          pathname: "/",
        },
        settings
      ),
      null
    );
    assert.equal(
      matchHideReason(
        {
          title: "Arcade night",
          channel: "Kitten Arcader",
          pathname: "/",
        },
        settings
      ),
      "home-non-sub"
    );

    // Subscribed channel stays
    assert.equal(
      matchHideReason(
        {
          title: "Filesystem journaling",
          channel: "Tech Kitchen",
          pathname: "/",
        },
        settings
      ),
      null
    );

    // Subscribe CTA on Home always hidden when toggle on
    assert.equal(
      matchHideReason(
        {
          title: "Try this channel",
          channel: "Mystery",
          pathname: "/",
          hasSubscribeCta: true,
        },
        settings
      ),
      "home-non-sub"
    );

    // Empty allowlist: do NOT hide ordinary cards — only Subscribe CTA
    const empty = { ...settings, subscribedAllowlist: [] };
    assert.equal(
      matchHideReason(
        {
          title: "Algo pick",
          channel: "Tolarian Community College",
          pathname: "/",
        },
        empty
      ),
      null
    );
    assert.equal(
      matchHideReason(
        {
          title: "Try this",
          channel: "Mystery",
          pathname: "/",
          hasSubscribeCta: true,
        },
        empty
      ),
      "home-non-sub"
    );

    // Not on Home
    assert.equal(
      matchHideReason(
        {
          title: "x",
          channel: "Tolarian Community College",
          pathname: "/watch",
        },
        settings
      ),
      null
    );

    // Toggle off
    assert.equal(
      matchHideReason(
        {
          title: "x",
          channel: "Kitten Arcader",
          pathname: "/",
        },
        { ...settings, hideHomeNonSubs: false }
      ),
      null
    );

    // Independent of Subs-page toggle
    assert.equal(
      matchHideReason(
        {
          title: "x",
          channel: "Kitten Arcader",
          pathname: "/",
        },
        { ...settings, hideNonSubs: true }
      ),
      "home-non-sub"
    );
  });

  it("hides blocked channels (case-insensitive)", () => {
    const settings = {
      ...base,
      hideHomeNonSubs: false,
      blockedChannels: "Clickbait Daily\n# ignore\nNoiseTube",
    };
    assert.equal(
      matchHideReason(
        { title: "Watch this", channel: "clickbait daily" },
        settings
      ),
      "blocked-channel"
    );
    assert.equal(
      matchHideReason({ title: "Ok video", channel: "A Cool Channel" }, settings),
      null
    );
  });

  it("hides by phrase in title or channel", () => {
    const settings = {
      ...base,
      hideHomeNonSubs: false,
      phrases: "crypto\nreaction",
    };
    assert.equal(
      matchHideReason(
        { title: "My Crypto Tips", channel: "Finance Bro" },
        settings
      ),
      "phrase"
    );
    assert.equal(
      matchHideReason(
        { title: "Day in the life", channel: "Reaction Central" },
        settings
      ),
      "phrase"
    );
  });

  it("respects per-category toggles", () => {
    assert.equal(
      matchHideReason(
        { title: "x", channel: "y", isShort: true },
        { ...base, hideShorts: false }
      ),
      null
    );
  });

  it("defaults enable new v1.2.0 toggles", () => {
    assert.equal(DEFAULT_SETTINGS.hideStrongHomeCleanup, true);
    assert.equal(DEFAULT_SETTINGS.hideNonSubs, true);
    assert.equal(DEFAULT_SETTINGS.hidePlayables, true);
    assert.equal(DEFAULT_SETTINGS.hideHomeNonSubs, true);
  });
});

describe("summarizeCounts", () => {
  it("aggregates hidden totals", () => {
    const summary = summarizeCounts([
      { reason: "shorts" },
      { reason: null },
      { reason: "phrase" },
      { reason: "shorts" },
      { reason: "non-sub" },
      { reason: "strong-home" },
      { reason: "playables" },
      { reason: "home-non-sub" },
    ]);
    assert.equal(summary.total, 8);
    assert.equal(summary.hidden, 7);
    assert.equal(summary.byReason.shorts, 2);
    assert.equal(summary.byReason.phrase, 1);
    assert.equal(summary.byReason["non-sub"], 1);
    assert.equal(summary.byReason["strong-home"], 1);
    assert.equal(summary.byReason.playables, 1);
    assert.equal(summary.byReason["home-non-sub"], 1);
  });
});
