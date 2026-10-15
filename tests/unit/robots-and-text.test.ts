import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedByRobots } from "@/lib/scraper/robots";
import {
  contentHash,
  foldText,
  normalizeUrl,
  splitSentences,
  stripWikitext,
  truncateAtSentence,
} from "@/lib/scraper/text";

// The relevant part of the real en.wikivoyage.org/robots.txt.
const WIKIMEDIA_ROBOTS = `
# comment
User-agent: *
Allow: /w/api.php?action=mobileview&
Allow: /w/load.php?
Allow: /api/rest_v1/?doc
Disallow: /w/
Disallow: /api/
Disallow: /wiki/Special:
`;

describe("robots.txt rules (RFC 9309)", () => {
  test("article pages are allowed, API paths are not", () => {
    assert.equal(isAllowedByRobots(WIKIMEDIA_ROBOTS, "LocaliTea", "/wiki/Mongolia"), true);
    assert.equal(isAllowedByRobots(WIKIMEDIA_ROBOTS, "LocaliTea", "/wiki/S%C3%A3o_Paulo/Paulista"), true);
    assert.equal(isAllowedByRobots(WIKIMEDIA_ROBOTS, "LocaliTea", "/w/api.php?action=parse&page=Mongolia"), false);
    assert.equal(isAllowedByRobots(WIKIMEDIA_ROBOTS, "LocaliTea", "/api/rest_v1/page/html/Mongolia"), false);
    assert.equal(isAllowedByRobots(WIKIMEDIA_ROBOTS, "LocaliTea", "/wiki/Special:Search"), false);
  });

  test("the longest matching rule wins", () => {
    assert.equal(isAllowedByRobots(WIKIMEDIA_ROBOTS, "LocaliTea", "/w/api.php?action=mobileview&page=X"), true);
  });

  test("a group for our product token replaces the * group", () => {
    const robots = "User-agent: *\nDisallow: /\n\nUser-agent: LocaliTea\nAllow: /wiki/\nDisallow: /";
    assert.equal(isAllowedByRobots(robots, "LocaliTea/0.1", "/wiki/Brazil"), true);
    assert.equal(isAllowedByRobots(robots, "LocaliTea/0.1", "/other"), false);
    assert.equal(isAllowedByRobots(robots, "SomeOtherBot", "/wiki/Brazil"), false);
  });

  test("wildcards, end anchors and ties", () => {
    const robots = "User-agent: *\nDisallow: /*.json$\nDisallow: /page\nAllow: /page";
    assert.equal(isAllowedByRobots(robots, "LocaliTea", "/data/file.json"), false);
    assert.equal(isAllowedByRobots(robots, "LocaliTea", "/data/file.json?x=1"), true);
    assert.equal(isAllowedByRobots(robots, "LocaliTea", "/page"), true, "Allow wins a tie");
  });

  test("an empty Disallow and a missing file allow everything", () => {
    assert.equal(isAllowedByRobots("User-agent: *\nDisallow:", "LocaliTea", "/anything"), true);
    assert.equal(isAllowedByRobots("", "LocaliTea", "/anything"), true);
  });
});

describe("text helpers", () => {
  test("sentences are not split after abbreviations", () => {
    assert.deepEqual(splitSentences("Fines are about Fr. 40 to 300. Be punctual! E.g. arrive early."), [
      "Fines are about Fr. 40 to 300.",
      "Be punctual!",
      "E.g. arrive early.",
    ]);
  });

  test("long text is shortened at a sentence boundary", () => {
    const { text, truncated } = truncateAtSentence("One sentence here. Two sentences here. Three.", 40);
    assert.equal(text, "One sentence here. Two sentences here.");
    assert.equal(truncated, true);
  });

  test("only absolute http(s) URLs are kept", () => {
    assert.equal(normalizeUrl("www.example.ch"), "https://www.example.ch/");
    assert.equal(normalizeUrl("https://roc.mn/"), "https://roc.mn/");
    assert.equal(normalizeUrl("javascript:alert(1)"), null);
    assert.equal(normalizeUrl("example.com"), null);
    assert.equal(normalizeUrl(""), null);
  });

  test("wikitext markup and HTML entities are removed", () => {
    assert.equal(stripWikitext("'''Fr.&nbsp;1-20''' at [[Geneva|the lake]]"), "Fr. 1-20 at the lake");
  });

  test("folding and hashing ignore case, accents and spacing", () => {
    assert.equal(foldText("Café du Gros-Chêne"), "cafe du gros chene");
    assert.equal(contentHash("Be  punctual."), contentHash("be punctual."));
  });
});
