// Unit tests for src/clean.ts (SiYuan markdown to post text). Run: node test/unit.mjs
import { build } from "esbuild";
import { join, resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
const out = join(root, ".cache", "clean.mjs");
await build({ entryPoints: [join(root, "src", "clean.ts")], bundle: true, format: "esm", outfile: out, logLevel: "error" });
const { cleanMarkdown, imageRefs, joinBlocks } = await import(out);
let fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`}`); };

eq("front matter and attribute lines are dropped", cleanMarkdown('---\ntitle: Launch\n---\n\nHello world\n{: id="20261221120000-abcdefg" updated="20261221120000"}\n'), "Hello world");
eq("headings, bold, italic, strike", cleanMarkdown("## Big news\n\nWe **shipped** it and *loved* ~~hated~~ it"), "Big news\n\nWe shipped it and loved hated it");
eq("block reference keeps its text", cleanMarkdown('See ((20261221120000-abcdefg "the roadmap")) now'), "See the roadmap now");
eq("bare block reference is dropped", cleanMarkdown("Look ((20261221120000-abcdefg)) here"), "Look here");
eq("embed block is dropped", cleanMarkdown("Before\n\n{{select * from blocks}}\n\nAfter"), "Before\n\nAfter");
eq("siyuan link keeps label, web link keeps both", cleanMarkdown("[note](siyuan://blocks/20261221120000-abcdefg) and [site](https://supabird.io)"), "note and site https://supabird.io");
eq("images are not in the text", cleanMarkdown("Look ![shot](assets/a-2026.png) here ![x](https://e.test/x.jpg)"), "Look here");
eq("exported title line and front matter are dropped", cleanMarkdown("---\ntitle: Launch\ndate: 2026-12-22T04:51:27+08:00\n---\n\n# Launch\n\nBody text\n", "Launch"), "Body text");
eq("a heading the writer typed with the same text as the title stays once", cleanMarkdown("---\ntitle: Launch\n---\n\n# Launch\n\n# Launch\n\nBody", "Launch"), "Launch\n\nBody");
eq("loose list from the export is one tight list and the zero-width space before a tag goes", cleanMarkdown("Intro\n\n- [ ] one\n\n- two\n\nTag \u200b#build in public#"), "Intro\n\n• one\n• two\n\nTag #buildinpublic");
eq("task and bullet lists", cleanMarkdown("- [ ] one\n- [x] two\n* three"), "• one\n• two\n• three");
eq("tags #a b# become #ab", cleanMarkdown("Shipping #build in public# today"), "Shipping #buildinpublic today");
eq("inline span markup", cleanMarkdown('Text <span data-type="strong">bold</span> and <span data-type="mark">marked</span>'), "Text bold and marked");
eq("quote marks", cleanMarkdown("> a quote"), "a quote");
eq("empty after cleaning", cleanMarkdown('{: id="20261221120000-abcdefg"}'), "");
eq("imageRefs splits remote and workspace assets", imageRefs('![a](assets/x-1.png) ![b](https://e.test/y.jpg) ![c](assets/doc.pdf) ![d](assets/x-1.png)'), [{ kind: "asset", url: "assets/x-1.png" }, { kind: "remote", url: "https://e.test/y.jpg" }]);
eq("joinBlocks", joinBlocks(["one\n", "", " two"]), "one\n\ntwo");
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
