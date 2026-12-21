import { Plugin, Dialog, Setting, showMessage, fetchPost } from "siyuan";
import type { IProtyle } from "siyuan";
import { createApi, friendlyError, KEYS } from "./composer/index.js";
// @ts-ignore brand.js is plain JavaScript without a declaration file
import { FEATHER_PATH, FEATHER_VIEWBOX } from "./composer/brand.js";
import { openComposer } from "./app";
import { cleanMarkdown, imageRefs, joinBlocks, MAX_FILES } from "./clean";
import type { MediaRef } from "./clean";
import type { Initial } from "./composer/index.js";

// SupaBird for SiYuan: send the current document, the selected blocks or the selected text to SupaBird.
// The only server contacted is api.supabird.io. The API key and the values the composer keeps (draft, networks) live in
// this plugin's storage file (data/storage/petal/siyuan-plugin-supabird/settings) as plain text.

const STORE = "settings";
const PRIVACY_URL = "https://supabird.io/privacy";
const ICON = "iconSupaBird";

type Json = Record<string, unknown>;

function kernel<T = unknown>(url: string, data: Json): Promise<T> {
	return new Promise((resolve, reject) => {
		fetchPost(url, data, (raw) => {
			const res = raw as unknown as { code: number; msg: string; data: T };
			if (res?.code === 0) resolve(res.data);
			else reject(new Error(res?.msg || `SiYuan ${url} failed`));
		});
	});
}

export default class SupaBirdPlugin extends Plugin {
	declare i18n: Record<string, string>;
	private store: Json = {};
	private dialog: Dialog | null = null;
	private mounted: { destroy(): void } | null = null;

	async onload() {
		const saved = await this.loadData(STORE);
		this.store = saved && typeof saved === "object" ? (saved as Json) : {};

		this.addIcons(`<symbol id="${ICON}" viewBox="${FEATHER_VIEWBOX}"><path fill="currentColor" d="${FEATHER_PATH}"/></symbol>`);

		this.addTopBar({
			icon: ICON,
			title: this.i18n.openComposer,
			position: "right",
			callback: () => { void this.openFromActive(); },
		});

		this.addCommand({
			langKey: "send",
			langText: this.i18n.commandSend,
			hotkey: "",
			editorCallback: (protyle: IProtyle) => { void this.openFromProtyle(protyle); },
			callback: () => { void this.openFromActive(); },
		});
		this.addCommand({ langKey: "new", langText: this.i18n.commandNew, hotkey: "", callback: () => { void this.open(null); } });
		this.addCommand({ langKey: "test", langText: this.i18n.commandTest, hotkey: "", callback: () => { void this.testConnection(); } });

		// Block menu (the handle left of a block): the selected blocks, or the block it was opened on.
		this.eventBus.on("click-blockicon", ({ detail }) => {
			detail.menu.addItem({
				icon: ICON,
				label: this.i18n.sendBlocks,
				click: () => { void this.openFromBlocks(detail.blockElements.map((e) => e.getAttribute("data-node-id") ?? "").filter(Boolean)); },
			});
		});
		// Selected text: right-click menu.
		this.eventBus.on("open-menu-content", ({ detail }) => {
			const text = detail.range?.toString().trim();
			if (!text) return;
			detail.menu.addItem({ icon: ICON, label: this.i18n.sendSelection, click: () => { void this.open(this.fromText(text)); } });
		});
		// Document title menu and file tree.
		this.eventBus.on("click-editortitleicon", ({ detail }) => {
			detail.menu.addItem({ icon: ICON, label: this.i18n.sendDocument, click: () => { void this.openFromDoc(detail.protyle.block?.rootID); } });
		});
		this.eventBus.on("open-menu-doctree", ({ detail }) => {
			if (detail.type !== "doc" || detail.items.length !== 1) return;
			const id = detail.items[0].id;
			detail.menu.addItem({ icon: ICON, label: this.i18n.sendDocument, click: () => { void this.openFromDoc(id); } });
		});

		this.initSettings();
	}

	onunload() {
		this.close();
	}

	uninstall() {
		void this.removeData(STORE);
	}

	// --- storage the composer uses -------------------------------------------------------------------------------

	private storage = {
		get: async (key: string) => this.store[key] ?? undefined,
		set: async (key: string, value: unknown) => { this.store[key] = value; await this.saveData(STORE, this.store); },
		remove: async (key: string) => { delete this.store[key]; await this.saveData(STORE, this.store); },
	};

	private initSettings() {
		const input = document.createElement("input");
		input.type = "password";
		input.className = "b3-text-field fn__block";
		input.placeholder = "sb_live_...";
		input.autocomplete = "off";
		const test = document.createElement("button");
		test.className = "b3-button b3-button--outline";
		test.textContent = this.i18n.settingTest;
		test.addEventListener("click", () => { void this.testConnection(input.value.trim()); });

		this.setting = new Setting({
			width: "520px",
			confirmCallback: () => { void this.saveKey(input.value.trim()); },
		});
		this.setting.addItem({
			title: this.i18n.settingKey,
			description: this.i18n.settingKeyDesc,
			direction: "row",
			createActionElement: () => { input.value = String(this.store[KEYS.apiKey] ?? ""); return input; },
		});
		this.setting.addItem({ title: this.i18n.settingTest, description: this.i18n.settingTestDesc, actionElement: test });
		const privacy = document.createElement("span");
		privacy.className = "b3-label__text";
		privacy.textContent = this.i18n.settingPrivacyDesc;
		this.setting.addItem({ title: this.i18n.settingPrivacy, direction: "column", actionElement: privacy });
	}

	private async saveKey(key: string) {
		if (key) await this.storage.set(KEYS.apiKey, key);
		else { await this.storage.remove(KEYS.apiKey); await this.storage.remove(KEYS.account); }
	}

	private async testConnection(typed?: string) {
		const key = typed || (this.store[KEYS.apiKey] as string | undefined);
		if (!key) return void showMessage(this.i18n.needKey, 6000, "error");
		try {
			const me = await createApi({ getKey: async () => key }).me();
			await this.storage.set(KEYS.account, me);
			const who = me?.x_username ? `@${me.x_username}` : me?.name;
			showMessage(who ? this.i18n.connected.replace("${who}", who) : this.i18n.connectedPlain, 5000, "info");
		} catch (e) {
			const status = (e as { status?: number }).status;
			showMessage(status === 402 ? this.i18n.planNeeded : friendlyError(e), 8000, "error");
		}
	}

	// --- what to send ---------------------------------------------------------------------------------------------

	/** Title of the document being edited, for the source card when only part of it is sent. */
	private activeDocTitle(): string {
		const input = document.querySelector<HTMLElement>(".layout__wnd--active .protyle:not(.fn__none) .protyle-title__input")
			?? document.querySelector<HTMLElement>(".protyle:not(.fn__none) .protyle-title__input");
		return (input?.textContent ?? "").trim();
	}

	private fromText(text: string, title = this.activeDocTitle()): Initial | null {
		const t = cleanMarkdown(text);
		return t ? { text: t, files: [], mediaUrls: [], source: { title, url: "" } } : null;
	}

	// The active editor's document, or an empty post.
	private async openFromActive() {
		const protyle = document.querySelector<HTMLElement>(".layout__tab--active, .layout__wnd--active .layout-tab-container .protyle:not(.fn__none)");
		const root = protyle?.querySelector<HTMLElement>(".protyle-title")?.getAttribute("data-node-id")
			?? document.querySelector<HTMLElement>(".layout__wnd--active .protyle:not(.fn__none) .protyle-title")?.getAttribute("data-node-id");
		if (!root) { showMessage(this.i18n.openDocFirst, 5000, "info"); return this.open(null); }
		return this.openFromDoc(root);
	}

	// Selected blocks first, then selected text, else the whole document.
	private async openFromProtyle(protyle: IProtyle) {
		const wysiwyg = protyle.wysiwyg?.element as HTMLElement | undefined;
		const ids = [...(wysiwyg?.querySelectorAll<HTMLElement>(".protyle-wysiwyg--select") ?? [])].map((e) => e.getAttribute("data-node-id") ?? "").filter(Boolean);
		if (ids.length) return this.openFromBlocks(ids);
		const sel = window.getSelection();
		if (sel && !sel.isCollapsed && wysiwyg && sel.anchorNode && wysiwyg.contains(sel.anchorNode)) {
			const text = sel.toString().trim();
			if (text) return this.open(this.fromText(text));
		}
		return this.openFromDoc(protyle.block?.rootID);
	}

	private async openFromDoc(id?: string) {
		if (!id) { showMessage(this.i18n.openDocFirst, 5000, "info"); return this.open(null); }
		try {
			const { hPath, content } = await kernel<{ hPath: string; content: string }>("/api/export/exportMdContent", { id });
			const title = (hPath ?? "").split("/").filter(Boolean).pop() ?? "";
			return this.open(await this.initial(content, title));
		} catch {
			showMessage(this.i18n.readFailed, 6000, "error");
			return this.open(null);
		}
	}

	private async openFromBlocks(ids: string[]) {
		try {
			const parts = await Promise.all(ids.map((id) => kernel<{ kramdown: string }>("/api/block/getBlockKramdown", { id }).then((r) => r.kramdown)));
			const init = await this.initial(joinBlocks(parts), "");
			if (init) init.source = { title: this.activeDocTitle(), url: "" };
			return this.open(init);
		} catch {
			showMessage(this.i18n.readFailed, 6000, "error");
			return this.open(null);
		}
	}

	private async initial(markdown: string, title: string): Promise<Initial | null> {
		const text = cleanMarkdown(markdown, title);
		const refs = imageRefs(markdown).slice(0, MAX_FILES);
		const mediaUrls = refs.filter((r) => r.kind === "remote").map((r) => r.url);
		const files = (await Promise.all(refs.filter((r) => r.kind === "asset").map((r) => this.assetFile(r)))).filter((f): f is File => !!f);
		if (!text && !mediaUrls.length && !files.length) { showMessage(this.i18n.nothingToSend, 5000, "info"); return null; }
		return { text, files, mediaUrls, source: { title, url: "" } };
	}

	// A picture stored in the workspace's assets folder, read from the kernel's own address.
	private async assetFile(ref: MediaRef): Promise<File | null> {
		try {
			const res = await fetch(`/${ref.url.split("/").map(encodeURIComponent).join("/")}`);
			if (!res.ok) return null;
			const blob = await res.blob();
			if (!blob.type.startsWith("image/")) return null;
			return new File([blob], ref.url.split("/").pop() ?? "image", { type: blob.type });
		} catch {
			return null;
		}
	}

	// --- the dialog ---------------------------------------------------------------------------------------------

	private close() {
		this.mounted?.destroy();
		this.mounted = null;
		const d = this.dialog;
		this.dialog = null;
		d?.destroy();
	}

	private open(initial: Initial | null) {
		this.close();
		const dark = (window as unknown as { siyuan?: { config?: { appearance?: { mode?: number } } } }).siyuan?.config?.appearance?.mode === 1;
		const dialog = new Dialog({
			title: "SupaBird",
			content: '<div class="sbs-host"></div>',
			width: "min(460px, 96vw)",
			height: "min(700px, 92vh)",
			destroyCallback: () => { this.mounted?.destroy(); this.mounted = null; this.dialog = null; },
		});
		dialog.element.classList.add("sbs-dialog");
		this.dialog = dialog;
		const host = dialog.element.querySelector<HTMLElement>(".sbs-host");
		if (!host) return;
		this.mounted = openComposer(host, {
			storage: this.storage,
			openUrl: (url) => { window.open(url, "_blank", "noopener"); },
			close: () => this.close(),
			dark,
			welcomeText: this.i18n.welcomeText,
		}, initial);
	}
}

export { PRIVACY_URL };
