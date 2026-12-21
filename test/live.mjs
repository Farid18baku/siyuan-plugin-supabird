// Live check with the real SupaBird API and the test account's key (never printed, never screenshotted): inside the real
// SiYuan, connect with the key (GET /v1/me, social sets, posting slots) and SAVE ONE DRAFT. Never schedules or posts.
// Needs the SiYuan container and a built dist/ (run test/run-tests.mjs once first so the plugin is installed).
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
const WS = process.env.SIYUAN_WS ?? "/tmp/siyuan-ws";
const key = readFileSync(join(root, "..", "_shared", "secrets", "supabird-test-api-key.txt"), "utf8").trim();
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(join(WS, "data", "storage", "petal", "siyuan-plugin-supabird"), { recursive: true, force: true });
const stamp = `SiYuan plugin live check ${new Date().toISOString().slice(0, 16)} - draft only, ignore`;
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
try {
	await page.goto("http://localhost:6806/");
	await page.locator("#authCode, input[type=password]").first().fill("testcode"); await page.keyboard.press("Enter");
	await page.waitForFunction(() => window.siyuan?.ws?.app?.plugins?.[0]?.commands?.length > 0, null, { timeout: 30000 });
	await page.evaluate(() => window.siyuan.ws.app.plugins[0].commands.find((c) => c.langKey === "new").callback());
	await page.waitForSelector(".sbs-dialog .sb-connect");
	await page.click(".sbs-dialog >> text=I already have an account");
	await page.fill(".sbs-dialog .sb-field", key);
	await page.click(".sbs-dialog .sb-btn.sb-full");
	await page.waitForSelector(".sbs-dialog .sb-composer .sb-chip", { timeout: 20000 });
	check("Real key accepted: GET /v1/me opens the composer", true);
	check("Composer shows the real account and a free posting slot", /@\w+/.test(await page.locator(".sbs-dialog .sb-composer").innerText()), (await page.locator(".sbs-dialog .sb-composer").innerText()).match(/Next free slot:[^\n]*/)?.[0] ?? "no slot text");
	await page.locator('.sbs-dialog [data-part="0"]').fill(stamp);
	await page.click(".sbs-dialog >> text=Save draft");
	await page.waitForSelector(".sbs-dialog h3:has-text('Saved to drafts')", { timeout: 20000 });
	check("Save draft (POST /v1/drafts) answers and the result says 'Saved to drafts'", true);
	const res = await (await fetch("https://api.supabird.io/v1/drafts?limit=10", { headers: { Authorization: `Bearer ${key}` } })).json();
	check("The draft is listed by GET /v1/drafts", (res.data ?? []).some((d) => (d.content ?? "").includes("SiYuan plugin live check")));
	const sched = await (await fetch("https://api.supabird.io/v1/posts/scheduled?limit=20", { headers: { Authorization: `Bearer ${key}` } })).json();
	check("Nothing from this test is in GET /v1/posts/scheduled", !(sched.data ?? []).some((p) => (p.text ?? "").includes("SiYuan plugin live check")));
} catch (e) {
	check("live run finished without an unexpected error", false, String(e?.message ?? e).replace(key, "***").slice(0, 200));
}
rmSync(join(WS, "data", "storage", "petal", "siyuan-plugin-supabird"), { recursive: true, force: true }); // the key does not stay in the workspace
await browser.close();
writeFileSync(join(root, "test", "live-results.md"), `# Live results\n\nReal https://api.supabird.io with the test account's key (not stored here), inside SiYuan 3.9.0. One draft saved ("${stamp}"); nothing scheduled or posted. The API has no draft delete, so the draft stays in the account's Drafts.\n\n${results.map((r) => `- ${r.ok ? "PASS" : "FAIL"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`).join("\n")}\n`);
process.exit(results.some((r) => !r.ok) ? 1 : 0);
