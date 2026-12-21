// Runs the built plugin (dist/) inside a real SiYuan (the b3log/siyuan Docker image, kernel + web UI) driven by headless
// Chromium. SupaBird's API is replaced by the local mock server (test/mock-server.mjs), so nothing real is written.
// Needs the container from test/siyuan-up.sh. Run: npm run build && node test/run-tests.mjs
import { chromium } from "playwright-core";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { KEYS, reset as mockReset, start } from "./mock-server.mjs";

const root = resolve(import.meta.dirname, "..");
const WS = process.env.SIYUAN_WS ?? "/tmp/siyuan-ws";
const SY = process.env.SIYUAN_URL ?? "http://localhost:6806";
const SHOTS = join(root, "test", "screens");
mkdirSync(SHOTS, { recursive: true });
const API_PORT = Number(process.env.API_PORT ?? 4060);
const API = `http://127.0.0.1:${API_PORT}`;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = JSON.parse(readFileSync(join(WS, "conf", "conf.json"), "utf8")).api.token;
const sy = async (p, body) => (await (await fetch(SY + p, { method: "POST", headers: { Authorization: `Token ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) })).json());
const log = async () => (await fetch(`${API}/__log`)).json();
const lastWrite = async (part) => (await log()).filter((e) => e.path.includes(part) && e.method !== "GET").at(-1);

await start(API_PORT);

// --- install the built plugin into the workspace, trust plugins, make a notebook and a document
const dest = join(WS, "data", "plugins", "siyuan-plugin-supabird");
rmSync(dest, { recursive: true, force: true });
rmSync(join(WS, "data", "storage", "petal", "siyuan-plugin-supabird"), { recursive: true, force: true });
cpSync(join(root, "dist"), dest, { recursive: true });
await sy("/api/setting/setBazaar", { trust: true });
await sy("/api/petal/setPetalEnabled", { packageName: "siyuan-plugin-supabird", enabled: true, frontend: "all" });
let nbs = (await sy("/api/notebook/lsNotebooks")).data.notebooks;
let nb = nbs.find((n) => n.name === "Test")?.id;
if (!nb) { nb = (await sy("/api/notebook/createNotebook", { name: "Test" })).data.notebook.id; }
await sy("/api/notebook/openNotebook", { notebook: nb });
for (const d of (await sy("/api/filetree/listDocsByPath", { notebook: nb, path: "/" })).data?.files ?? []) await sy("/api/filetree/removeDocByID", { id: d.id });
// a local picture in the workspace assets folder
const PNG = readFileSync(join(root, "test", "launch-shot.png"));
const fd = new FormData(); fd.append("assetsDirPath", "/assets/"); fd.append("file[]", new Blob([PNG], { type: "image/png" }), "launch-shot.png");
const up = await (await fetch(`${SY}/api/asset/upload`, { method: "POST", headers: { Authorization: `Token ${TOKEN}` }, body: fd })).json();
const assetPath = Object.values(up.data.succMap)[0];
const MD = `# Launch week

We **shipped** the new thing and ((20261221120000-abcdefg "loved it")).

- [ ] one
- two

See [the site](https://supabird.io) #build in public#

![local](${assetPath})

![remote](https://example.test/x.png)`;
const docId = (await sy("/api/filetree/createDocWithMd", { notebook: nb, path: "/Launch week", markdown: MD })).data;
const doc2 = (await sy("/api/filetree/createDocWithMd", { notebook: nb, path: "/Empty doc", markdown: "" })).data;
await wait(1500);

const browser = await chromium.launch({ channel: "chromium", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
await ctx.clock.setFixedTime(new Date("2026-12-03T15:05:00Z"));
// SupaBird's API goes to the mock; its sites are stubbed.
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, x-api-key, content-type", "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS", "access-control-expose-headers": "Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining" };
await ctx.route(/^https:\/\/api\.supabird\.io\/.*/, async (route) => {
	const req = route.request();
	if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
	const headers = { ...req.headers() }; delete headers.host; delete headers["content-length"];
	const res = await fetch(req.url().replace("https://api.supabird.io", API), { method: req.method(), headers, body: ["GET", "HEAD"].includes(req.method()) ? undefined : req.postDataBuffer() });
	const out = {}; res.headers.forEach((v, k) => { if (!/^(content-encoding|transfer-encoding|content-length|connection)$/.test(k)) out[k] = v; });
	await route.fulfill({ status: res.status, headers: { ...out, ...CORS }, body: Buffer.from(await res.arrayBuffer()) });
});
await ctx.route(/^https:\/\/(x\.)?supabird\.io\/.*/, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>stub</title>" }));
await ctx.route("https://example.test/**", (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));

const pageErrors = [];
async function openSiYuan() {
	const page = await ctx.newPage();
	page.on("pageerror", (e) => pageErrors.push(e.message));
	await page.goto(SY + "/");
	const pw = page.locator("#authCode, input[type=password]").first();
	await pw.fill("testcode"); await page.keyboard.press("Enter");
	await page.waitForFunction(() => window.siyuan?.ws?.app?.plugins?.[0]?.commands?.length > 0, null, { timeout: 30000 });
	return page;
}
const shot = async (page, name) => { await wait(400); await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: "disabled" }); };
const sel = (page, q) => page.locator(q);
async function openFile(page, title) {
	const root = page.locator('li[data-type="navigation-root"]').first();
	if (!(await page.locator('li[data-type="navigation-file"]').count())) await root.click();
	await page.locator(`li[data-type="navigation-file"]:has-text("${title}")`).first().evaluate((e) => e.click());
	await page.waitForSelector(`.protyle-title__input`, { timeout: 10000, state: 'attached' });
	await wait(800);
}

// Visual check for the outline icons: every stroke icon in the dialog must compute to fill none and look the same as when
// fill none is forced (SiYuan's CSS once filled them, which drew solid blobs).
async function iconsAreOutlines(page) {
	const info = await page.evaluate(() => [...document.querySelectorAll(".sbs-dialog svg.sb-ico")].filter((e) => e.getClientRects().length).map((e) => ({ cls: e.getAttribute("class"), fill: getComputedStyle(e).fill, stroke: getComputedStyle(e).stroke })));
	const bad = info.filter((i) => i.fill !== "none" || i.stroke === "none");
	const els = page.locator(".sbs-dialog svg.sb-ico");
	const before = []; for (let i = 0; i < await els.count(); i++) if (await els.nth(i).isVisible()) before.push(await els.nth(i).screenshot({ animations: "disabled" }));
	await page.addStyleTag({ content: ".sbs-dialog svg.sb-ico, .sbs-dialog svg.sb-ico * { fill: none !important }" });
	const after = []; for (let i = 0; i < await els.count(); i++) if (await els.nth(i).isVisible()) after.push(await els.nth(i).screenshot({ animations: "disabled" }));
	await page.evaluate(() => document.head.querySelector("style:last-of-type")?.remove());
	const diff = before.filter((b, i) => !b.equals(after[i])).length;
	return { n: info.length, bad: bad.length, diff, detail: JSON.stringify(bad.slice(0, 2)) };
}
const topbar = (page) => page.locator('.toolbar__item[aria-label="SupaBird"]');
const dialog = (page) => page.locator(".sbs-dialog");
const palette = (page, key) => page.evaluate(([k]) => { const p = window.siyuan.ws.app.plugins.find((x) => x.name === "siyuan-plugin-supabird"); return p.commands.find((c) => c.langKey === k).callback?.(); }, [key]);
async function waitCond(page, selector, re, timeout = 8000) {
	const t0 = Date.now();
	for (;;) {
		const t = (await page.locator(selector).first().textContent({ timeout: 2000 }).catch(() => "")) ?? "";
		if (re.test(t)) return;
		if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${selector} ${re}; last: ${t.slice(0, 120)}`);
		await wait(100);
	}
}
const setNet = async (page, name, on) => { const chip = page.locator(`.sb-chip:has-text('${name}')`); if ((await chip.evaluate((e) => e.classList.contains("on"))) !== on) await chip.click(); };

try {
	/* ---- 0. the plugin is loaded in SiYuan */
	await mockReset();
	const page = await openSiYuan();
	const reg = await page.evaluate(() => { const p = window.siyuan.ws.app.plugins.find((x) => x.name === "siyuan-plugin-supabird"); return { cmds: p.commands.map((c) => c.langKey), text: p.commands.map((c) => c.langText), i18n: Object.keys(p.i18n).length, hasSetting: !!p.setting }; });
	check("SiYuan loaded the plugin and it registers 3 commands (send, new, test)", JSON.stringify(reg.cmds) === '["send","new","test"]', JSON.stringify(reg.text));
	check("i18n loaded and a settings panel exists", reg.i18n > 10 && reg.hasSetting);
	await topbar(page).waitFor({ timeout: 8000 }).catch(() => {});
	check("Top bar button is there", (await topbar(page).count()) === 1);

	/* ---- 1. onboarding (no key yet) */
	await openFile(page, "Launch week");
	await topbar(page).click();
	await page.waitForSelector(".sbs-dialog .sb-connect");
	await shot(page, "01-welcome");
	check("The dialog opens with the welcome screen and says SiYuan", /SiYuan/.test(await dialog(page).innerText()));
	await page.click(".sbs-dialog >> text=I already have an account");
	await page.fill(".sbs-dialog .sb-field", KEYS.free);
	await page.click(".sbs-dialog .sb-btn.sb-full");
	await waitCond(page, ".sbs-dialog .sb-msg", /Start your trial to finish/);
	check("402 shows 'Start your trial to finish'", true);
	await page.fill(".sbs-dialog .sb-field", "sb_live_wrong");
	await page.click(".sbs-dialog .sb-btn.sb-full");
	await waitCond(page, ".sbs-dialog .sb-msg", /doesn't work/);
	check("401 says the key doesn't work", true);
	await page.fill(".sbs-dialog .sb-field", KEYS.ok);
	await page.click(".sbs-dialog .sb-btn.sb-full");
	await page.waitForSelector(".sbs-dialog .sb-composer .sb-chip");
	check("A valid key (GET /v1/me) opens the composer", true);
	const stored = JSON.parse(readFileSync(join(WS, "data", "storage", "petal", "siyuan-plugin-supabird", "settings"), "utf8"));
	check("The key is stored in the plugin's storage file; the rejected keys are not", stored.apiKey === KEYS.ok && stored.account?.name === "Alex Rivera");
	for (const n of ["X", "LinkedIn", "Threads"]) await setNet(page, n, true);
	{ const r = await iconsAreOutlines(page); check("Composer icons (Thread, Media, Emoji, Save draft, Schedule, Dashboard...) render as outlines, not filled blobs", r.n >= 6 && r.bad === 0 && r.diff === 0, `${r.n} icons, ${r.bad} filled, ${r.diff} differ from the forced-outline look ${r.detail}`); }
	await shot(page, "02-composer-doc");

	/* ---- 2. whole document -> post */
	const txt = await page.locator('.sbs-dialog [data-part="0"]').inputValue();
	check("Document prefill is cleaned (no #, **, ((ref)), image text; tag and link kept)", txt === "Launch week\n\nWe shipped the new thing and loved it.\n\n• one\n• two\n\nSee the site https://supabird.io #buildinpublic", JSON.stringify(txt));
	check("Local picture and remote picture are attached (2 thumbs)", (await page.locator(".sbs-dialog .sb-thumb").count()) === 2, `${await page.locator(".sbs-dialog .sb-thumb").count()}`);
	check("Source card names the document", /Launch week/.test(await page.locator(".sbs-dialog .sb-src").innerText()));
	for (const n of ["X", "LinkedIn", "Threads"]) await setNet(page, n, true);
	await page.click(".sbs-dialog .sb-sch-main");
	await waitCond(page, ".sbs-dialog", /Scheduled|scheduled/);
	let w = await lastWrite("/v1/posts");
	check("Schedule uses next_slot on POST /v1/posts with the text and networks", w?.body?.next_slot === true && /Launch week/.test(w.body.text ?? w.body.thread?.[0]?.text ?? "") && JSON.stringify(w.body.networks) === '["x","linkedin","threads"]', JSON.stringify(w?.body).slice(0, 160));
	check("The two pictures go as media (upload id and URL)", (w?.body?.media_ids?.length ?? 0) >= 1 && (w?.body?.media_urls?.length ?? 0) === 1, JSON.stringify({ ids: w?.body?.media_ids, urls: w?.body?.media_urls }));
	{ const r = await iconsAreOutlines(page); check("The Scheduled confirmation's check icon renders as an outline", r.n >= 1 && r.bad === 0 && r.diff === 0, `${r.n} icons, ${r.bad} filled, ${r.diff} differ ${r.detail}`); }
	await shot(page, "03-scheduled");
	await page.click(".sbs-dialog >> text=Undo");
	await wait(700);
	const del = (await log()).filter((e) => e.method === "DELETE");
	check("Undo calls DELETE /v1/posts/{id}", del.length === 1, del.map((d) => d.path).join());
	await page.keyboard.press("Escape");
	await page.locator(".sbs-dialog .sb-ic").click().catch(() => {});
	await wait(400);
	check("The close button closes the dialog", (await dialog(page).count()) === 0);

	/* ---- 3. save draft, schedule at a date */
	await palette(page, "send");
	await page.waitForSelector(".sbs-dialog .sb-composer .sb-chip");
	await page.click(".sbs-dialog >> text=Save draft");
	await waitCond(page, ".sbs-dialog h3", /Saved to drafts/);
	w = await lastWrite("/v1/drafts");
	check("Save draft calls POST /v1/drafts with the cleaned text", !!w && /^Launch week\n\nWe shipped/.test(w.body.text ?? ""), JSON.stringify(w?.body).slice(0, 120));
	await shot(page, "04-draft-saved");
	await page.locator(".sbs-dialog .sb-ic").click(); await wait(400);

	await palette(page, "send");
	await page.waitForSelector(".sbs-dialog .sb-composer .sb-chip");
	await page.click(".sbs-dialog .sb-sch-more");
	await page.waitForSelector(".sbs-dialog .sb-pop");
	await shot(page, "05-schedule-menu");
	await page.locator(".sbs-dialog .sb-pop select").selectOption({ index: 2 });
	await page.locator(".sbs-dialog .sb-pop .sb-time").fill("10:30");
	await page.locator(".sbs-dialog .sb-pop .sb-pop-c .sb-ghost").click();
	await waitCond(page, ".sbs-dialog h3", /Scheduled/);
	w = await lastWrite("/v1/posts");
	check("Pick a day and time: scheduled_at is sent (no next_slot)", /^2026-12-05T/.test(w?.body?.scheduled_at ?? "") && !w.body.next_slot, w?.body?.scheduled_at);
	await page.locator(".sbs-dialog >> text=Undo").click(); await wait(500);
	await page.locator(".sbs-dialog .sb-ic").click().catch(() => {}); await wait(400);

	/* ---- 4. selected text and selected blocks */
	await page.keyboard.press("Escape");
	const dbg = await page.evaluate(() => { const prot0 = window.siyuan.layout.centerLayout.children.flatMap(function f(w) { return w.children ? w.children.flatMap(f) : [w]; }).map((t) => t.model?.editor?.protyle).find((pr) => pr && pr.element.offsetParent !== null); const vis = prot0.wysiwyg.element; const el = vis.querySelector('[data-type="NodeParagraph"] [contenteditable]'); const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r);  const p = window.siyuan.ws.app.plugins.find((x) => x.name === "siyuan-plugin-supabird"); const prot = window.siyuan.layout.centerLayout.children.flatMap(function f(w) { return w.children ? w.children.flatMap(f) : [w]; }).map((t) => t.model?.editor?.protyle).find((pr) => pr && pr.element.offsetParent !== null); const info = JSON.stringify({ same: prot.wysiwyg.element === vis, anchorIn: prot.wysiwyg.element.contains(s.anchorNode), coll: s.isCollapsed, sel: s.toString().slice(0, 30) }); p.commands.find((c) => c.langKey === "send").editorCallback(prot); return info; JSON.stringify({ sel: getSelection().toString().slice(0, 40), vis: !!vis, n: document.querySelectorAll('.protyle-wysiwyg').length }); });
	console.log('DBG', dbg);
	await wait(1000);
	await page.waitForSelector(".sbs-dialog .sb-composer .sb-chip");
	const selTxt = await page.locator('.sbs-dialog [data-part="0"]').inputValue();
	check("Selected text (paragraph) becomes the post, not the whole document", /^We shipped the new thing/.test(selTxt) && !/Launch week\n/.test(selTxt), JSON.stringify(selTxt).slice(0, 100));
	check("Source card names the document for a selection too (not blank)", /Launch week/.test(await page.locator(".sbs-dialog .sb-src").innerText()));
	await shot(page, "06-selection");
	await page.locator(".sbs-dialog .sb-ic").click(); await wait(400);

	/* ---- 5. an empty document */
	await openFile(page, "Empty doc");
	await page.evaluate((rid) => { const p = window.siyuan.ws.app.plugins.find((x) => x.name === "siyuan-plugin-supabird"); const prot = window.siyuan.layout.centerLayout.children.flatMap(function f(w) { return w.children ? w.children.flatMap(f) : [w]; }).map((t) => t.model?.editor?.protyle).find((pr) => pr && pr.block?.rootID === rid); return p.commands.find((c) => c.langKey === "send").editorCallback(prot); }, doc2);
	await wait(1000);
	await page.waitForSelector(".sbs-dialog .sb-composer .sb-chip");
	check("An empty document opens an empty composer", (await page.locator('.sbs-dialog [data-part="0"]').inputValue()) === "");
	await page.locator(".sbs-dialog .sb-ic").click(); await wait(400);

	/* ---- 6. settings: key field, test connection */
	await page.evaluate(() => window.siyuan.ws.app.plugins.find((x) => x.name === "siyuan-plugin-supabird").openSetting());
	await page.waitForSelector(".b3-dialog input[placeholder='sb_live_...']");
	await shot(page, "07-settings");
	check("Settings panel has the API key field (masked) and the stored key is in it", (await page.locator(".b3-dialog input[placeholder='sb_live_...']").getAttribute("type")) === "password" && (await page.locator(".b3-dialog input[placeholder='sb_live_...']").inputValue()) === KEYS.ok);
	await page.locator(".b3-dialog button:has-text('Test connection')").click();
	await page.waitForSelector("#message >> text=connected", { timeout: 8000 }).catch(() => {});
	check("Test connection shows the account name", /Alex Rivera/.test(await page.locator("#message").innerText().catch(() => "")));
	await page.keyboard.press("Escape");

	/* ---- 7. a rejected key sends the user back to the connect screen */
	await mockReset({ revoked: true });
	await palette(page, "new");
	await page.waitForSelector(".sbs-dialog .sb-composer, .sbs-dialog .sb-connect");
	await page.locator(".sbs-dialog [data-part='0']").fill("hello").catch(() => {});
	await page.click(".sbs-dialog >> text=Save draft").catch(() => {});
	await wait(1500);
	await shot(page, "08-after-revoke");
	await page.close();
} catch (e) {
	check("test run finished without an unexpected error", false, String(e?.stack ?? e).slice(0, 400));
}

check("No page errors in SiYuan's window", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | ").slice(0, 200));
const own = readFileSync(join(root, "dist", "index.js"), "utf8");
const hosts = [...new Set([...own.matchAll(/https?:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]))].filter((h) => !/^www\.w3\.org$/.test(h));
check("Plugin code contacts no host except supabird.io (and TikTok policy pages as links)", hosts.every((h) => /(^|\.)supabird\.io$|tiktok\.com$/.test(h)), hosts.join(","));
check("Plugin code has no eval, new Function or document.write", !/\beval\(|new Function\(|document\.write\(/.test(own));
await browser.close();
const failed = results.filter((r) => !r.ok);
writeFileSync(join(root, "test", "results.md"), `# Test results\n\nRun in a real SiYuan ${(await sy("/api/system/version")).data} (b3log/siyuan Docker image), SupaBird API replaced by the local mock server.\n\n${results.map((r) => `- ${r.ok ? "PASS" : "FAIL"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`).join("\n")}\n`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
