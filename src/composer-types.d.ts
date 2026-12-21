// Types for the shared composer (plain JavaScript). Copied next to it as src/composer/index.d.ts by esbuild.config.mjs.
export interface Me { name?: string; x_username?: string; plan?: string }
export interface Storage {
	get(key: string): Promise<unknown>;
	set(key: string, value: unknown): Promise<void>;
	remove(key: string): Promise<void>;
}
export interface Adapter {
	id: string;
	hostWord: string;
	storage: Storage;
	openUrl(url: string): void;
	capabilities: { video: boolean };
	getPrefill?(): Promise<unknown>;
}
export interface Api { me(key?: string): Promise<Me> }
export interface FetchLike {
	(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | FormData | Blob }): Promise<{
		ok: boolean; status: number; headers: { get(name: string): string | null }; text(): Promise<string>; json(): Promise<unknown>;
	}>;
}
export interface Initial { text: string; files: File[]; mediaUrls: string[]; source?: { title: string; url: string } }
export function createApi(o: { getKey: () => Promise<unknown>; baseUrl?: string; fetchImpl?: FetchLike }): Api;
export function assertAdapter(a: { id?: string; hostWord?: string; storage: Storage; openUrl(url: string): void; capabilities?: { video?: boolean } }): Adapter;
export function mountOnboarding(root: HTMLElement, o: { api: Api; adapter: Adapter; notice?: string; welcomeText?: string; onConnected(): void }): void;
export function mountComposerFlow(root: HTMLElement, o: { api: Api; adapter: Adapter; initial: Initial | null; onUnauthorized(): void | Promise<void> }): { destroy(): void; load(c: Initial | null): void };
export function friendlyError(e: unknown): string;
export const KEYS: { apiKey: string; draft: string; networks: string; socialSetId: string; account: string };
export const APP_URL: string;
export const SITE_URL: string;
export const ui: {
	h: (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]) => HTMLElement;
	icon: (name: string, cls?: string) => SVGElement;
	feather: (cls?: string) => SVGElement;
};
