import test from "node:test";
import assert from "node:assert/strict";
import { hideReason, mergeLetterLabels, normalizeKeywords, normalizeSettings } from "../src/rules.js";

test("sponsored and suggestion labels are hidden, ordinary posts are kept", () => {
  assert.equal(hideReason({ labels: ["Sponsored"], text: "Shop the sale" }), "sponsored");
  assert.equal(hideReason({ labels: ["Suggested for you"], text: "A page you might like" }), "suggested");
  assert.equal(hideReason({ labels: ["People you may know"] }), "people");
  assert.equal(hideReason({ labels: ["Groups you might like"] }), "groups");
  assert.equal(hideReason({ labels: ["Ada Lovelace"], text: "Shipped the notes today." }), null);
});

test("obfuscated Sponsored text and ad markers still hide", () => {
  assert.equal(hideReason({
    labels: ["S", "p", "o", "n", "s", "o", "r", "e", "d", "Shop now"],
    text: "Buy trainers",
  }), "sponsored");
  assert.equal(hideReason({
    labels: ["S\u200bp\u200bo\u200bn\u200bs\u200bo\u200br\u200be\u200bd"],
    text: "Sale",
  }), "sponsored");
  assert.equal(hideReason({ labels: ["A brand"], text: "Buy now", ad: true }), "sponsored");
  assert.equal(hideReason({ labels: ["Paid partnership"], text: "Collab" }), "sponsored");
  assert.deepEqual(mergeLetterLabels(["S", "p", "o", "n", "s", "o", "r", "e", "d", "Shop"]), ["Sponsored", "Shop"]);
});

test("Facebook Ad label hides, Ada Lovelace does not", () => {
  assert.equal(hideReason({
    labels: ["Old School RuneScape", "Ad"],
    text: "Someone has to be the master. Will it be you?",
  }), "sponsored");
  assert.equal(hideReason({
    labels: ["Old School RuneScape"],
    text: "Old School RuneScape\nAd\nSomeone has to be the master.",
  }), "sponsored");
  assert.equal(hideReason({ labels: ["Ada Lovelace"], text: "Shipped the notes today." }), null);
  assert.equal(hideReason({
    labels: ["A friend"],
    text: "I saw an ad for trainers yesterday.",
  }), null);
});

test("commerce cards with a domain and Order now hide", () => {
  assert.equal(hideReason({
    labels: ["Fit Litter UK", "Ad", "FITLITTER.CO.UK", "Order now"],
    text: "Less Than £1 A Day",
  }), "sponsored");
  assert.equal(hideReason({
    labels: ["Fit Litter UK", "FITLITTER.CO.UK", "Order now"],
    text: "Less Than £1 A Day",
  }), "sponsored");
  assert.equal(hideReason({
    labels: ["A friend", "Learn more"],
    text: "More about the hike tomorrow.",
  }), null);
});

test("a friend mentioning a sponsor is not treated as an ad", () => {
  assert.equal(hideReason({
    labels: ["Grace Hopper"],
    text: "The conference was sponsored by a local shop.",
  }), null);
});

test("reels hide from a reel link or a reels tray", () => {
  assert.equal(hideReason({ labels: ["A friend"], reel: true, text: "Watch this" }), "reels");
  assert.equal(hideReason({ labels: ["Reels"], text: "" }), "reels");
  assert.equal(hideReason({ labels: ["A friend"], reel: true }, { reels: false }), null);
});

test("keywords match the post text and ignore blank duplicates", () => {
  assert.deepEqual(normalizeKeywords("  Politics \npolitics\n\n  "), ["politics"]);
  assert.equal(hideReason({
    labels: ["A friend"],
    text: "Another post about politics tonight.",
  }, { keywords: ["politics"] }), "keyword");
  assert.equal(normalizeKeywords(["ok", "  ", "x".repeat(81)]).length, 1);
});

test("posts with a Follow or Join button come from accounts you don't follow", () => {
  assert.equal(hideReason({
    labels: ["Joe Adams", "Follow", "18h"],
    text: "Water in England was privatised in 1989",
  }), "strangers");
  assert.equal(hideReason({ labels: ["Local Walks", "Join"] }), "strangers");
  assert.equal(hideReason({ labels: ["Joe Adams", "Follow"] }, { strangers: false }), null);
  assert.equal(hideReason({
    labels: ["Ada Lovelace"],
    text: "Follow the river path to the cafe.",
  }), null);
});

test("listed accounts hide by name, not by a mention in the text", () => {
  const settings = { accounts: ["Big Jay Oakerson"] };
  assert.equal(hideReason({
    labels: ["Big Jay Oakerson", "Yesterday at 07:28"],
    text: "Someone taped a pill bug in their belly button",
  }, settings), "account");
  assert.equal(hideReason({
    labels: ["Ada Lovelace"],
    text: "Saw Big Jay Oakerson live last night.",
  }, settings), null);
});

test("missing settings keep every category on", () => {
  const settings = normalizeSettings(undefined);
  assert.equal(settings.sponsored, true);
  assert.equal(settings.groups, true);
  assert.deepEqual(settings.keywords, []);
  assert.equal(hideReason({ labels: ["Suggested for you"] }, { suggested: false }), null);
});
