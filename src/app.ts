import { createApi, assertAdapter, mountOnboarding, mountComposerFlow, KEYS, APP_URL, SITE_URL, ui } from "./composer/index.js";
import type { Initial, Storage } from "./composer/index.js";

// The SupaBird composer inside a SiYuan dialog. Nothing here knows about SiYuan: index.ts hands in storage,
// a way to open links and what to prefill, so tests can run it with stand-ins.

export interface Deps {
	storage: Storage;
	openUrl(url: string): void;
	close(): void;
	dark: boolean;
	welcomeText: string;
	baseUrl?: string;
}

export { KEYS, APP_URL, SITE_URL };

export function openComposer(host: HTMLElement, deps: Deps, initial: Initial | null): { destroy(): void } {
	let flow: { destroy(): void } | null = null;
	const adapter = assertAdapter({
		id: "siyuan",
		hostWord: "plugin",
		capabilities: { video: false }, // SupaBird's video storage only allows uploads from x.supabird.io
		storage: deps.storage,
		openUrl: deps.openUrl,
	});
	const api = createApi({ getKey: () => adapter.storage.get(KEYS.apiKey), baseUrl: deps.baseUrl });
	const { h, icon, feather } = ui;

	const root = h("div", { class: `sb-root ${deps.dark ? "t-framer" : "t-sb"} sbs-root` });
	host.replaceChildren(root);

	const show = async (notice?: string) => {
		flow?.destroy();
		flow = null;
		root.replaceChildren();
		if (!(await adapter.storage.get(KEYS.apiKey))) {
			mountOnboarding(root, { api, adapter, notice, welcomeText: deps.welcomeText, onConnected: () => { void show(); } });
			return;
		}
		const bar = h("div", { class: "sb-bar" },
			feather("sb-logo"), h("span", { class: "sb-wm", text: "supabird" }),
			h("div", { class: "sb-r" },
				h("button", { class: "sb-pill", onclick: () => adapter.openUrl(APP_URL) }, "Dashboard ", icon("external", "sb-ico sb-ico-s")),
				h("button", { class: "sb-ic", "aria-label": "Close", onclick: () => deps.close() }, "✕")));
		const panel = h("div", { class: "sb-panel" });
		root.replaceChildren(bar, panel);
		flow = mountComposerFlow(panel, {
			api, adapter, initial,
			onUnauthorized: async () => {
				await adapter.storage.remove(KEYS.apiKey);
				await adapter.storage.remove(KEYS.account);
				await show("This key no longer works. Connect again with a new key.");
			},
		});
	};
	void show();
	return { destroy: () => { flow?.destroy(); host.replaceChildren(); } };
}
