// A local mock of the SupaBird API (https://api.supabird.io/v1), built from the OpenAPI spec (2026-12-05) and the
// samples in builds/_shared/api-samples. Used for every write path (post now, schedule, save a draft, schedule a draft,
// upload, unschedule), so nothing ever touches a real account. Run: node mock-server.mjs [port]
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { addDays, dayKey, zonedToIso } from "../src/composer/util.js";

// The docs' Media page, written out here on its own (not imported from the composer, so the tests check the composer
// against the API's rules rather than against itself). Returns why a network can't take the files, or null.
const MAX_FILES = 20;
const MEDIA_RULES = {
  x: { max: 20, videos: 1, mix: true, gif: true },
  linkedin: { max: 20, videos: 1, mix: false, gif: true },
  threads: { max: 20, videos: 20, mix: true, gif: true },
  bluesky: { max: 4, videos: 1, mix: false, gif: true },
  instagram: { max: 10, videos: 10, mix: true, gif: false, required: true },
  tiktok: { max: 20, videos: 1, mix: false, gif: false, required: true },
};
const NAMES = { x: "X", linkedin: "LinkedIn", threads: "Threads", bluesky: "Bluesky", instagram: "Instagram", tiktok: "TikTok" };
function mediaProblem(network, media) {
  const r = MEDIA_RULES[network];
  if (!r) return null;
  const videos = media.filter((m) => m.kind === "video").length;
  const images = media.length - videos;
  const n = NAMES[network];
  if (r.required && !media.length) return `${n} needs a photo or video.`;
  if (media.length > r.max) return `${n} takes up to ${r.max} files.`;
  if (videos > r.videos) return `${n} allows ${r.videos === 1 ? "one video" : `${r.videos} videos`} per post.`;
  if (!r.mix && videos && images) return `${n} does not support photos and video in the same post.`;
  if (!r.gif && media.some((m) => m.gif)) return `${n} does not take GIFs.`;
  return null;
}
const TIKTOK_PRIVACY = ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"];
function tiktokProblem(t) {
  if (!t || typeof t !== "object") return "TikTok needs tiktok.privacy and tiktok.music_consent. Ask the user for privacy.";
  if (!TIKTOK_PRIVACY.includes(t.privacy)) return "tiktok.privacy must be one of PUBLIC_TO_EVERYONE, MUTUAL_FOLLOW_FRIENDS, FOLLOWER_OF_CREATOR, SELF_ONLY.";
  if (t.music_consent !== true) return "tiktok.music_consent must be true: the user agreed to TikTok's Music Usage Confirmation.";
  if (t.commercial !== undefined && !["none", "your_brand", "branded_content"].includes(t.commercial)) return "tiktok.commercial must be none, your_brand or branded_content.";
  if (t.ai_generated !== undefined && typeof t.ai_generated !== "boolean") return "tiktok.ai_generated must be a boolean.";
  return null;
}

const TZ = "Europe/Berlin";
export const KEYS = { ok: "sb_live_mock_ok", free: "sb_live_mock_free" };

const SET_A = { id: "6af6f28f3d61850002518bfe", name: "mike_dupa", is_default: true, can_post: true, status: "active", paused_reason: null, x_username: "mike_dupa" };
const SET_B = { id: "6af6f28f3d61850002518bff", name: "Studio", is_default: false, can_post: true, status: "active", paused_reason: null, x_username: "studio_hq" };
const social = (network, username, name, extra = {}) => ({ network, account_id: `${network}-${username}`, username, name, needs_reconnect: false, on_for_new_posts: true, api_can_post: true, ...extra });

let state;
export function reset(over = {}) {
  state = {
    now: Date.parse("2026-12-03T15:05:00Z"), // 16:05 in Berlin, so "next free slot" is 21:00 today
    multiSet: false,
    nextRateLimit: 0, // answer the next N requests with 429 + Retry-After: 1
    postMode: "inline", // "inline" | "job"
    failNetwork: null,
    pollsBeforeLive: 1,
    noFreeSlots: false,
    nextPostError: null, // { status, error, message }
    log: [], // every write: { method, path, body }
    posts: new Map(),
    ...over,
  };
  state.scheduled = [
    { id: "p-sched-1", text: "Worth a read if you write online: 7 hooks that keep people reading past line one.", status: "scheduled", kind: "post", scheduled_at: zonedToIso("2026-12-03", "21:00", TZ), created_at: "2026-12-02T10:00:00.000Z", social_set: null, networks: ["x", "linkedin", "bluesky"], media_count: 0 },
    { id: "p-sched-2", text: "Most \"growth hacks\" are just posting every day for a year.", status: "scheduled", kind: "post", scheduled_at: zonedToIso("2026-12-03", "22:30", TZ), created_at: "2026-12-02T10:05:00.000Z", social_set: null, networks: ["x"], media_count: 0 },
    { id: "p-sched-3", text: "Tomorrow morning thought: ship the small thing first.", status: "scheduled", kind: "post", scheduled_at: zonedToIso("2026-12-04", "09:00", TZ), created_at: "2026-12-02T10:10:00.000Z", social_set: null, networks: ["x", "threads"], media_count: 1 },
  ];
  state.published = [
    { id: "p-pub-1", text: "Shipped the new pricing page today. Three things I changed and why.", posted_at: zonedToIso("2026-12-03", "09:00", TZ), created_at: "2026-12-02T08:00:00.000Z", social_set: null, published_urls: [{ network: "x", url: "https://x.com/mike_dupa/status/1", status: "published" }, { network: "threads", url: "https://threads.net/@mike_dupa/post/1", status: "published" }], waiting_for_url: [] },
  ];
  state.drafts = [
    ["The best onboarding email I ever got was two sentences long.", false, "2026-12-02"],
    ["Thread: what 90 days of posting daily did to my inbound leads (1/6)", true, "2026-12-01"],
    ["Your landing page has one job. Most try to do five.", false, "2026-11-29"],
    ["Unpopular opinion: a waitlist is a way to avoid launching.", false, "2026-11-27"],
  ].map(([content, is_thread, d], i) => ({ id: `d-${i + 1}`, content, source: "library", status: "unscheduled", schedulable: true, is_thread, thread_part_count: is_thread ? 6 : 1, media_count: 0, media: [], created_at: `${d}T09:00:00.000Z`, saved_at: `${d}T09:00:00.000Z`, social_set: null }));
  state.saved = Array.from({ length: 12 }, (_, i) => ({ id: `s-${i + 1}`, content: `Saved idea ${i + 1}: a short thought about building in public.`, source: i % 3 ? "ideas_lab" : "rewrite", status: "saved", schedulable: true, is_thread: false, thread_part_count: 1, media_count: 0, created_at: "2026-11-20T09:00:00.000Z", saved_at: "2026-11-20T09:00:00.000Z", social_set: null }));
}
reset();

function socialsForSet(set) {
  if (set.id === SET_B.id) return [social("x", "studio_hq", "Studio HQ"), social("linkedin", "studio-hq", "Studio HQ"), social("threads", "studio_hq", "Studio HQ")];
  return [
    social("x", "mike_dupa", "Mikey Builds"), social("linkedin", "mikey-builds", "Mikey Builds"),
    social("threads", "mike_dupa", "Mikey Builds"), social("bluesky", "mike.bsky.social", "Mikey Builds"),
    social("instagram", "mike_dupa", "Mikey Builds", { needs_reconnect: false }), social("tiktok", "mike_dupa", "Mikey Builds"),
  ];
}
const sets = () => (state.multiSet ? [SET_A, SET_B] : [SET_A]).map((s) => ({ ...s, socials: socialsForSet(s) }));

function slotDays(date, days) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(date, i);
    const slots = ["09:00", "15:00", "21:00"].map((t) => {
      const at = zonedToIso(d, t, TZ);
      const filled = state.scheduled.find((p) => p.scheduled_at === at);
      let status = new Date(at).getTime() <= state.now ? "past" : "free";
      if (state.noFreeSlots && status === "free") status = "past";
      if (filled || (status === "past" && state.published.some((p) => p.posted_at === at))) status = status === "past" ? "past" : "filled";
      return { id: `${new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }).toLowerCase()}-${t.replace(":", "")}`, local_time: t, at, status, tag: { name: "random", color: "#C0C0C0" }, post: null };
    });
    out.push({ date: d, weekday: "x", slots });
  }
  return out;
}

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(body));
};
const err = (res, status, error, message, headers) => json(res, status, { error, message }, headers);

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, X-API-Key, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Expose-Headers", "Retry-After");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  const url = new URL(req.url, "http://x");
  const path = url.pathname;

  // test controls
  if (path === "/__reset") { reset(JSON.parse((await readBody(req)).toString() || "{}")); return json(res, 200, { ok: true }); }
  if (path === "/__log") return json(res, 200, state.log);

  // video flow (as the live API does it): /upload/{id}/video-url -> signed PUT link -> multipart POST with video_r2_key
  if (path.startsWith("/upload/") && path.endsWith("/video-url") && req.method === "POST") {
    const b = JSON.parse((await readBody(req)).toString() || "{}");
    const id = path.split("/")[2];
    state.log.push({ method: "POST", path, body: { ...b, auth: req.headers.authorization ? "sent" : "none" } });
    const n = (state.videoKeys ??= new Map()).size + 1;
    const k = `users/u/videos/${n}_${b.filename}`;
    state.videoKeys.set(k, { name: b.filename, type: b.mimeType, upload: id });
    return json(res, 200, { success: true, multipart: false, uploadUrl: `http://${req.headers.host}/__store/${n}`, method: "PUT", expiresIn: 900, headers: { "Content-Type": b.mimeType }, r2_key: k });
  }
  if (path.startsWith("/__store/") && req.method === "PUT") {
    const body = await readBody(req);
    state.log.push({ method: "PUT", path, body: { bytes: body.length, auth: req.headers.authorization ? "sent" : "none" } });
    return res.writeHead(200).end();
  }

  // upload target (what upload_url points to)
  if (path.startsWith("/upload/")) {
    const body = await readBody(req);
    const text = body.toString("latin1");
    const images = (text.match(/name="images"/g) ?? []).length;
    const videoKeys = [...text.matchAll(/name="video_r2_key"\r\n\r\n([^\r]*)\r\n/g)].map((m) => m[1]);
    const videos = videoKeys.length;
    const files = [
      ...[...text.matchAll(/name="images"; filename="([^"]*)"\r\nContent-Type: ([^\r]*)\r\n\r\n/g)].map((m) => ({ name: m[1], type: m[2] })),
      ...videoKeys.map((k) => ({ name: state.videoKeys?.get(k)?.name ?? "video.mp4", type: state.videoKeys?.get(k)?.type ?? "video/mp4" })),
    ];
    state.log.push({ method: req.method, path, body: { images, videos, files, bytes: body.length, auth: req.headers.authorization ? "sent" : "none" } });
    const m = state.media?.get(path.split("/")[2]);
    if (!m) return err(res, 404, "not_found", "No upload with that id.");
    if (images + videos > MAX_FILES) return err(res, 400, "invalid_request", `An upload holds up to ${MAX_FILES} files.`);
    if (files.filter((f) => f.type.startsWith("video/")).length > 1) return err(res, 400, "invalid_request", "An upload holds at most one video.");
    Object.assign(m, {
      status: "ready", upload_url: null, image_count: files.length, video_count: files.filter((f) => f.type.startsWith("video/")).length,
      media: files.map((f) => ({ kind: f.type.startsWith("video/") ? "video" : "image", preview_url: null, filename: f.name, duration: null, type: f.type })),
    });
    delete m.max_images;
    return json(res, 200, { ok: true });
  }

  if (!path.startsWith("/v1/")) return err(res, 404, "not_found", "Not found");
  const auth = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (!auth) return err(res, 401, "missing_credentials", "Send your API key as Authorization: Bearer sb_live_...");
  if (auth !== KEYS.ok && auth !== KEYS.free) return err(res, 401, "invalid_api_key", "This API key is not valid.");
  if (auth === KEYS.free) return err(res, 402, "plan_required", "The SupaBird API needs a Pro or trial account. Start a trial or upgrade to Pro in SupaBird.");
  if (state.nextRateLimit > 0) { state.nextRateLimit--; return err(res, 429, "rate_limited", "Too many requests. Try again in 1s.", { "Retry-After": "1" }); }

  const body = req.method === "POST" || req.method === "PATCH" ? JSON.parse((await readBody(req)).toString() || "{}") : null;
  if (req.method !== "GET") state.log.push({ method: req.method, path, body });
  const q = url.searchParams;
  const origin = `http://${req.headers.host}`;

  if (path === "/v1/me" && req.method === "GET") return json(res, 200, { name: "Mikey Builds", x_username: "mike_dupa", plan: "pro", handles: [], social_sets_count: sets().length, auth: { type: "api_key" } });
  if (path === "/v1/social-sets") return json(res, 200, { data: sets() });
  if (path === "/v1/socials") {
    const set = sets().find((s) => s.id === q.get("social_set")) ?? sets()[0];
    return json(res, 200, { social_sets: sets(), x: { id: "x", label: "X (Twitter)", connected: true, ready: true, character_limit: 280 }, networks: set.socials.filter((s) => s.network !== "x").map((s) => ({ id: s.network, label: s.network, connected: true, ready: true, character_limit: { linkedin: 3000, threads: 500, bluesky: 300, instagram: 2200, tiktok: 2200 }[s.network] })) });
  }
  if (path === "/v1/posting-slots") {
    const date = q.get("date") ?? dayKey(new Date(state.now), TZ);
    return json(res, 200, { timezone: TZ, social_set: null, weekly: [], days: slotDays(date, Number(q.get("days") ?? 1)) });
  }
  if (path === "/v1/posts/scheduled") return json(res, 200, { data: state.scheduled, has_more: false, next_cursor: null });
  if (path === "/v1/posts/published") return json(res, 200, { data: state.published, has_more: false, next_cursor: null });
  const page = (list) => { const n = Number(q.get("limit") ?? 20); const start = Number(q.get("cursor") ?? 0); const data = list.slice(start, start + n); const more = start + n < list.length; return { data, has_more: more, next_cursor: more ? String(start + n) : null }; };
  if (path === "/v1/drafts" && req.method === "GET") return json(res, 200, page(state.drafts));
  if (path === "/v1/saved-posts") return json(res, 200, page(state.saved));

  // Files of a post or draft, uploads first then URLs: [{ kind, gif }], or an error answer.
  const filesOf = (b) => {
    const out = [];
    for (const id of b.media_ids ?? []) {
      const m = state.media?.get(id);
      if (!m) return { error: [404, "media_not_found", "No image upload with that id."] };
      if (m.status !== "ready") return { error: [422, "request_failed", "That upload has no files yet."] };
      out.push(...m.media.map((f) => ({ kind: f.kind, gif: f.type === "image/gif" })));
    }
    for (const u of b.media_urls ?? []) out.push({ kind: "image", gif: /\.gif(\?|$)/i.test(u) });
    if (out.length > MAX_FILES) return { error: [422, "media_too_many", "A post can include at most 20 attachments."] };
    return { files: out };
  };
  const NETS = ["x", "linkedin", "threads", "bluesky", "instagram", "tiktok"];
  const netsOf = (list) => (list?.includes("all") ? NETS : list ?? ["x"]);
  const badNet = (list) => (list ?? []).find((n) => n !== "all" && !NETS.includes(n));
  // X must take the files (else 422 for the whole call); any other network that can't is skipped.
  const crossPost = (networks, files) => {
    const x = networks.includes("x") ? mediaProblem("x", files) : null;
    if (x) return { error: { error: "media_not_supported", message: `${x} Send media that fits, or leave x out of networks.`, networks: [{ network: "x", message: x }] } };
    const skipped = networks.filter((n) => n !== "x").map((n) => ({ network: n, reason: mediaProblem(n, files) })).filter((s) => s.reason);
    const posting = networks.filter((n) => !skipped.some((s) => s.network === n));
    const others = networks.filter((n) => n !== "x");
    const cross_post = others.length ? { requested: others, posted: posting.filter((n) => n !== "x").map((network) => ({ network, success: true, status: "scheduled", pending: true, url: null, platform_post_id: null, warnings: [] })), skipped, warnings: [] } : undefined;
    return { posting, cross_post };
  };

  const timingOf = (b) => {
    const timings = ["scheduled_at", "post_now", "next_slot"].filter((k) => b[k]);
    if (timings.length !== 1) return { error: [400, "invalid_request", "Pass exactly one of scheduled_at, post_now: true or next_slot: true."] };
    return b.post_now ? { mode: "now" } : b.next_slot ? { mode: "next_slot" } : { mode: "at", iso: b.scheduled_at };
  };
  // Creates the post (POST /v1/posts) or schedules a draft (status 200, its own id). Answers and returns true when it worked.
  const publish = ({ text, networks, files, tiktok, timing, status, id = `p-new-${state.log.length}` }) => {
    if (networks.includes("tiktok")) {
      const why = tiktokProblem(tiktok);
      if (why) { err(res, 400, "invalid_request", why); return false; }
    }
    const cp = crossPost(networks, files);
    if (cp.error) { json(res, 422, cp.error); return false; }
    let scheduled_at = null;
    if (timing.mode === "next_slot") {
      const free = slotDays(dayKey(new Date(state.now), TZ), 8).flatMap((d) => d.slots).find((s) => s.status === "free");
      if (!free) { err(res, 409, "no_free_slot", "No free posting slot in the next 8 days. Pass scheduled_at, or add a slot."); return false; }
      scheduled_at = free.at;
    } else if (timing.mode === "at") scheduled_at = timing.iso;
    const post = { id, networks: cp.posting, status: timing.mode === "now" ? "posted" : "scheduled", scheduled_at, text, tiktok };
    state.posts.set(id, post);
    if (timing.mode !== "now") state.scheduled.push({ id, text, status: "scheduled", kind: "post", scheduled_at, created_at: new Date(state.now).toISOString(), social_set: null, networks: cp.posting, media_count: files.length });
    const one = { id, social_set: { id: SET_A.id, name: SET_A.name }, status: "scheduled", scheduled_at, post_to_x: networks.includes("x"), ...(cp.cross_post ? { cross_post: cp.cross_post } : {}), published_urls: [] };
    const full = status === 201 ? { ...one, posts: [{ ...one }] } : one;
    if (state.postMode === "job") { state.jobs ??= new Map(); const jid = `j-${state.jobs.size + 1}`; state.jobs.set(jid, { polls: 0, result: full, status }); json(res, 202, { job_id: jid, status: "running" }); return true; }
    json(res, status, full);
    return true;
  };

  if (path === "/v1/drafts" && req.method === "POST") {
    if (!body.text && !body.thread) return err(res, 400, "invalid_request", "Send text or thread.");
    if (["scheduled_at", "post_now", "next_slot"].some((k) => k in body)) return err(res, 400, "invalid_request", "Drafts aren't scheduled, so scheduled_at isn't accepted. Save the draft, then schedule it with POST /v1/posts/{id}/schedule.");
    if ("tiktok" in body) return err(res, 400, "invalid_request", "tiktok isn't accepted on a draft. Pass it when you schedule the draft.");
    if (badNet(body.networks)) return err(res, 400, "invalid_request", `Unknown network ${badNet(body.networks)}.`);
    const f = filesOf(body);
    if (f.error) return err(res, ...f.error);
    const networks = netsOf(body.networks);
    const warnings = networks.map((n) => ({ network: n, message: mediaProblem(n, f.files) })).filter((w) => w.message);
    const d = { id: `d-new-${state.drafts.length + 1}`, content: body.text ?? body.thread[0], source: "library", status: "unscheduled", schedulable: true, is_thread: !!body.thread, thread_part_count: body.thread?.length ?? 1, media_count: f.files.length, media: [], created_at: new Date(state.now).toISOString(), saved_at: null, bookmarked_at: new Date(state.now).toISOString(), social_set: null };
    state.drafts.unshift(d);
    state.draftData ??= new Map();
    state.draftData.set(d.id, { networks, files: f.files, text: d.content });
    return json(res, 201, warnings.length ? { ...d, warnings } : d);
  }

  if (path === "/v1/media" && req.method === "POST") {
    if (!["image", "video"].includes(body.type)) return err(res, 400, "invalid_request", "type must be image or video.");
    if (body.content_type && !body.content_type.startsWith(`${body.type}/`)) return err(res, 400, "invalid_request", "content_type doesn't match type.");
    state.media ??= new Map();
    const id = `m-${state.media.size + 1}`;
    const m = { id, status: "pending", upload_url: `${origin}/upload/${id}`, expires_at: new Date(state.now + 7200000).toISOString(), max_images: MAX_FILES, type: body.type };
    state.media.set(id, m);
    return json(res, 201, m);
  }
  const media = path.match(/^\/v1\/media\/([^/]+)$/);
  if (media) { const m = state.media?.get(media[1]); return m ? json(res, 200, m) : err(res, 404, "not_found", "No upload with that id."); }

  if (path === "/v1/posts" && req.method === "POST") {
    if (state.nextPostError) { const e = state.nextPostError; state.nextPostError = null; return err(res, e.status, e.error, e.message); }
    if (!body.text && !body.thread) return err(res, 400, "invalid_request", "Missing text.");
    if (state.multiSet && !body.social_set) return err(res, 409, "social_set_required", "This account has several social sets. Pass social_set.");
    const timing = timingOf(body);
    if (timing.error) return err(res, ...timing.error);
    if (badNet(body.networks)) return err(res, 400, "invalid_request", `Unknown network ${badNet(body.networks)}.`);
    const f = filesOf(body);
    if (f.error) return err(res, ...f.error);
    return publish({ text: body.text ?? body.thread?.[0], networks: netsOf(body.networks), files: f.files, tiktok: body.tiktok, timing, status: 201 });
  }

  // Schedule a draft or saved post as it is.
  const sched = path.match(/^\/v1\/posts\/([^/]+)\/schedule$/);
  if (sched && req.method === "POST") {
    for (const k of ["text", "thread", "media_ids", "media_urls", "social_set"]) if (k in body) return err(res, 400, "invalid_request", `${k} can't be changed when scheduling a draft. Edit it in SupaBird or send a new post.`);
    const i = state.drafts.findIndex((d) => d.id === sched[1]);
    if (i < 0) {
      if (state.scheduled.some((p) => p.id === sched[1])) return err(res, 409, "already_scheduled", "This post is already scheduled. To change the time, call DELETE /v1/posts/{id} first and then schedule it again.");
      return err(res, 404, "not_found", "No post with that id.");
    }
    const timing = timingOf(body);
    if (timing.error) return err(res, ...timing.error);
    if (badNet(body.networks)) return err(res, 400, "invalid_request", `Unknown network ${badNet(body.networks)}.`);
    const saved = state.draftData?.get(sched[1]) ?? { networks: ["x"], files: [], text: state.drafts[i].content };
    if (publish({ text: saved.text, networks: body.networks ? netsOf(body.networks) : saved.networks, files: saved.files, tiktok: body.tiktok, timing, status: 200, id: sched[1] })) state.drafts.splice(i, 1);
    return;
  }
  const job = path.match(/^\/v1\/jobs\/([^/]+)$/);
  if (job) {
    const j = state.jobs?.get(job[1]);
    if (!j) return err(res, 404, "not_found", "No such job.");
    j.polls++;
    return json(res, 200, j.polls < 2 ? { id: job[1], status: "running", type: "posts.create" } : { id: job[1], status: "completed", type: "posts.create", result: j.result, http_status: j.status ?? 201 });
  }
  const one = path.match(/^\/v1\/posts\/([^/]+)$/);
  if (one && req.method === "GET") {
    const p = state.posts.get(one[1]) ?? state.scheduled.find((x) => x.id === one[1]);
    if (!p) return err(res, 404, "not_found", "No post with that id.");
    state.polls ??= {};
    state.polls[one[1]] = (state.polls[one[1]] ?? 0) + 1;
    const n = state.polls[one[1]];
    const real = p.networks.map((network) => {
      if (p.status === "scheduled") return { network, status: "scheduled", url: null, error: null, message: "Still scheduled." };
      if (n <= state.pollsBeforeLive) return { network, status: "publishing", url: null, error: null, message: "Publishing." };
      if (network === state.failNetwork) return { network, status: "failed", url: null, error: "Bluesky refused the post: image too large.", message: null };
      return { network, status: "published", url: `https://example.test/${network}/${p.id}`, error: null, message: null };
    });
    return json(res, 200, { id: p.id, text: p.text, status: p.status, scheduled_at: p.scheduled_at, urls: real, published_urls: real.filter((u) => u.url), waiting_for_url: real.filter((u) => !u.url && u.status !== "failed").map((u) => u.network) });
  }
  if (one && req.method === "DELETE") {
    const i = state.scheduled.findIndex((x) => x.id === one[1]);
    if (i < 0) return err(res, 404, "not_found", "No post with that id.");
    const [p] = state.scheduled.splice(i, 1);
    state.drafts.unshift({ id: `d-from-${p.id}`, content: p.text, source: "library", status: "unscheduled", schedulable: true, is_thread: false, thread_part_count: 1, media_count: 0, media: [], created_at: new Date(state.now).toISOString(), saved_at: new Date(state.now).toISOString(), social_set: null });
    return json(res, 200, { id: p.id, kind: "post", status: "unscheduled", previous_scheduled_at: p.scheduled_at, message: "Post unscheduled. It was moved to Drafts and will not publish." });
  }
  return err(res, 404, "not_found", `No mock for ${req.method} ${path}`);
});

export function start(port = 0) {
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await start(Number(process.argv[2] ?? 4010));
  console.log(`SupaBird mock API on http://127.0.0.1:${s.address().port}`);
}
