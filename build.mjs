// Bundles src/index.ts to dist/index.js (CommonJS, `siyuan` left external as SiYuan provides it), writes dist/index.css and
// copies the files the bazaar package needs into dist/. package.zip is made from dist/ by package.mjs.
// The shared SupaBird composer (builds/_shared/composer) is copied into src/composer first when this folder sits in the
// integrations monorepo; in the public repo src/composer is already there and stays as it is.
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const shared = join(here, "..", "_shared", "composer");
if (existsSync(shared)) {
	rmSync(join(here, "src", "composer"), { recursive: true, force: true });
	cpSync(shared, join(here, "src", "composer"), { recursive: true, filter: (p) => !/(README\.(md|txt)|fonts)$/.test(p) });
	cpSync(join(here, "src", "composer-types.d.ts"), join(here, "src", "composer", "index.d.ts"));
}

rmSync(join(here, "dist"), { recursive: true, force: true });
mkdirSync(join(here, "dist"), { recursive: true });
await build({
	entryPoints: [join(here, "src", "index.ts")],
	bundle: true,
	minify: true,
	format: "cjs",
	platform: "browser",
	target: "es2020",
	external: ["siyuan"],
	outfile: join(here, "dist", "index.js"),
	logLevel: "info",
});
// Fonts are dropped: the plugin uses the system fonts.
const composerCss = readFileSync(join(here, "src", "composer", "composer.css"), "utf8").replace(/^@font-face.*\n/gm, "");
writeFileSync(join(here, "dist", "index.css"), `${composerCss}\n${readFileSync(join(here, "src", "shell.css"), "utf8")}`);
cpSync(join(here, "src", "i18n"), join(here, "dist", "i18n"), { recursive: true });
for (const f of ["plugin.json", "icon.png", "preview.png", "README.md", "README.zh-CN.md", "LICENSE"]) if (existsSync(join(here, f))) cpSync(join(here, f), join(here, "dist", f));
console.log("built dist/");
