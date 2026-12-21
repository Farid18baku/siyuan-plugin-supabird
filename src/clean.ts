// Turns SiYuan markdown (exported document or block kramdown) into post text. Pure functions, no SiYuan calls,
// so they are unit-tested on their own.

const IMG_EXT = /\.(png|jpe?g|gif|webp)(\?.*)?$/i;

// "---\ntitle: ...\n---" at the top of an exported document.
function stripFrontMatter(md: string): string {
	return md.replace(/^---\n[\s\S]*?\n---\n+/, "");
}

// `title`: an exported document starts with its own title as "# title" after the front matter; that line is not post text.
export function cleanMarkdown(raw: string, title = ""): string {
	let text = stripFrontMatter(raw.replace(/\r\n/g, "\n").replace(/[\u200b-\u200d\ufeff]/g, ""));
	if (title) { const first = `# ${title}`; if (text.startsWith(`${first}\n`)) text = text.slice(first.length + 1); }
	text = text
		.replace(/^\{:[^\n]*\}\s*$/gm, "") // block attributes line: {: id="..." updated="..."}
		.replace(/\{:\s[^}\n]*\}/g, "") // inline attributes
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/^```[\s\S]*?^```\s*$/gm, (m) => m.replace(/^```[^\n]*\n?|\n?```\s*$/g, "")) // keep code, drop fences
		.replace(/^\$\$[\s\S]*?^\$\$\s*$/gm, "") // math blocks
		.replace(/\{\{[\s\S]*?\}\}/g, "") // embeds and SQL blocks
		.replace(/\(\([0-9]{14}-[0-9a-z]{7}\s+(?:"([^"]*)"|'([^']*)')\)\)/g, (_m, a: string, b: string) => a ?? b ?? "") // ((id "text"))
		.replace(/\(\([0-9]{14}-[0-9a-z]{7}\)\)/g, "") // ((id))
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images are attached, not written into the text
		.replace(/<span[^>]*data-type="[^"]*"[^>]*>([\s\S]*?)<\/span>/g, "$1")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/?[a-z][^>]*>/gi, "")
		.replace(/\[([^\]]+)\]\(siyuan:\/\/[^)]*\)/g, "$1") // links to other blocks keep their label
		.replace(/\[([^\]]+)\]\((https?:[^)\s]+)(?:\s+"[^"]*")?\)/g, (_m, label: string, url: string) => (label === url ? url : `${label} ${url}`))
		.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "") // heading marks
		.replace(/^[ \t]{0,3}>[ \t]?/gm, "") // quote marks
		.replace(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/gm, "• ") // task items
		.replace(/^([ \t]*)[-*+][ \t]+/gm, (_m, indent: string) => `${indent}• `)
		.replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, "")
		.replace(/\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?/g, (m) => (/^[\s|:-]*$/.test(m) ? "" : m)) // table rule rows
		.replace(/#([^\s#][^#\n]*[^\s#]|[^\s#])#/g, (_m, tag: string) => `#${tag.replace(/\s+/g, "")}`) // SiYuan #tag# syntax
		.replace(/(\*\*|__|~~|==)(.+?)\1/g, "$2")
		.replace(/(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])/g, "$1")
		.replace(/\\([\\`*_{}\[\]()#+\-.!|~=<>$^])/g, "$1")
		.replace(/(\S)[ \t]{2,}/g, "$1 ")
		.replace(/[ \t]+$/gm, "")
		.replace(/(^[ \t]*•[^\n]*)\n\n(?=[ \t]*•)/gm, "$1\n") // loose list items from the export
		.replace(/\n{3,}/g, "\n\n");
	return text.trim();
}

export interface MediaRef { kind: "remote" | "asset"; url: string }

// Images written as ![alt](https://...) are fetched by address; ![alt](assets/x.png) are files in the workspace.
export function imageRefs(raw: string): MediaRef[] {
	const refs: MediaRef[] = [];
	for (const m of raw.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
		const url = m[1];
		const ref: MediaRef | null = /^https?:\/\//i.test(url) ? { kind: "remote", url }
			: /^assets\/[^?#]+/.test(url) && IMG_EXT.test(url) ? { kind: "asset", url }
			: null;
		if (ref && !refs.some((r) => r.url === ref.url)) refs.push(ref);
	}
	return refs;
}

// Kramdown of several blocks, joined in order, as one markdown text.
export function joinBlocks(parts: string[]): string {
	return parts.map((p) => p.trim()).filter(Boolean).join("\n\n");
}

export const MAX_FILES = 20;
