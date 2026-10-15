// Turn a section of HTML into readable text blocks: one per paragraph, and
// one per list (joined with its introductory line when that line ends in
// ":"), so a quote never loses its context.

import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";
import { cleanText } from "./text";

export type TextBlock = { text: string; isList: boolean };

export function blocksFromChildren($: CheerioAPI, children: Element[]): TextBlock[] {
  const blocks: TextBlock[] = [];
  for (const child of children) {
    const tag = child.tagName?.toLowerCase();
    if (tag === "p") {
      const text = cleanText($(child).text());
      if (text) blocks.push({ text, isList: false });
    } else if (tag === "ul" || tag === "ol") {
      const items = $(child)
        .children("li")
        .toArray()
        .map((item) => cleanText($(item).text()))
        .filter(Boolean);
      if (!items.length) continue;
      const previous = blocks.at(-1);
      if (previous && !previous.isList && previous.text.endsWith(":")) {
        blocks.pop();
        blocks.push({ text: `${previous.text}\n${items.map((item) => `• ${item}`).join("\n")}`, isList: true });
      } else {
        blocks.push({ text: items.map((item) => `• ${item}`).join("\n"), isList: true });
      }
    }
  }
  return blocks;
}

// Remove footnote markers, edit links and other non-content markup.
export function stripNoise($: CheerioAPI) {
  $("sup.reference, .mw-editsection, style, .noprint, .mw-empty-elt, figure, table, .mw-ref").remove();
}
