import { authFetch } from "@mailflare/plugin-sdk/host/lib/auth/client";
import { looksBinary } from "../docs-utils";

/**
 * The Drive app's HTTP surface, as the Docs screens use it. Every call rides the session cookie; when the Drive app
 * is off its routes answer 404 and `DriveUnavailableError` says so.
 */

export type DriveItem = {
	id: string;
	kind: "file" | "folder";
	name: string;
	size: number;
	contentType: string;
	parentId: string | null;
	updatedAt: string;
	trashedAt: string | null;
};

export class DriveUnavailableError extends Error {
	constructor() {
		super("Drive is not available");
		this.name = "DriveUnavailableError";
	}
}

async function readError(response: Response): Promise<Error> {
	const data = (await response.json().catch(() => null)) as { error?: string } | null;
	return new Error(data?.error ?? `Drive request failed (${response.status})`);
}

async function getJson<T>(url: string): Promise<T> {
	const response = await authFetch(url);
	if (response.status === 404) throw new DriveUnavailableError();
	if (!response.ok) throw await readError(response);
	return (await response.json()) as T;
}

/** Lists Drive items: no parent is the top level, a parent lists one folder, `q` searches every folder. */
export async function listItems(options: { parent?: string | null; q?: string } = {}): Promise<{ items: DriveItem[] }> {
	const params = new URLSearchParams();
	if (options.parent) params.set("parent", options.parent);
	if (options.q) params.set("q", options.q);
	const query = params.toString();
	return getJson(`/api/drive/items${query ? `?${query}` : ""}`);
}

/** Every folder the user owns, flat. */
export async function listFolders(): Promise<{ folders: Array<{ id: string; name: string; parentId: string | null }> }> {
	return getJson("/api/drive/folders");
}

export async function createFolder(name: string, parentId?: string | null): Promise<DriveItem> {
	const response = await authFetch("/api/drive/items", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ name, parentId: parentId ?? undefined }),
	});
	if (!response.ok) throw await readError(response);
	return ((await response.json()) as { item: DriveItem }).item;
}

/** Renames an item or moves it to (or out of) the trash. */
export async function patchItem(id: string, patch: { name?: string; trashed?: boolean }): Promise<DriveItem> {
	const response = await authFetch(`/api/drive/items/${encodeURIComponent(id)}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(patch),
	});
	if (!response.ok) throw await readError(response);
	return ((await response.json()) as { item: DriveItem }).item;
}

/** Finds one item by id: the top level first, then every folder. Drive has no single-item read. */
export async function findItemById(id: string): Promise<DriveItem | null> {
	const top = await listItems();
	const atTop = top.items.find((item) => item.id === id);
	if (atTop) return atTop;
	const { folders } = await listFolders();
	for (const folder of folders.slice(0, 100)) {
		const { items } = await listItems({ parent: folder.id });
		const found = items.find((item) => item.id === id);
		if (found) return found;
	}
	return null;
}

export type DocRead = { ok: true; text: string } | { ok: false; reason: "missing" | "binary" };

/** Reads a file's bytes as text; says why it cannot when the file is gone or binary. */
export async function readDocText(id: string): Promise<DocRead> {
	const response = await authFetch(`/api/drive/items/${encodeURIComponent(id)}/content`);
	if (response.status === 404) return { ok: false, reason: "missing" };
	if (!response.ok) throw await readError(response);
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (looksBinary(bytes)) return { ok: false, reason: "binary" };
	return { ok: true, text: new TextDecoder().decode(bytes) };
}

/**
 * Writes a file through Drive's upload flow and returns the created item. Drive files are write-once, so a "save"
 * is a new upload; the caller trashes the previous version.
 */
export async function uploadDoc(
	options: { name: string; contentType: string; bytes: Uint8Array; parentId: string | null; fingerprint: string },
	onProgress?: (percent: number) => void,
): Promise<DriveItem> {
	const start = await authFetch("/api/drive/upload", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ name: options.name, size: options.bytes.length, contentType: options.contentType, parentId: options.parentId, fingerprint: options.fingerprint }),
	});
	if (!start.ok) throw await readError(start);
	const session = (await start.json()) as { id?: string; partSize?: number; parts?: number; complete?: boolean; item?: DriveItem };
	if (session.complete && session.item) return session.item;
	if (!session.id || !session.partSize || !session.parts) throw new Error("Drive did not start the upload");
	const { id, partSize, parts } = session;
	for (let part = 1; part <= parts; part += 1) {
		const from = (part - 1) * partSize;
		const chunk = options.bytes.slice(from, Math.min(options.bytes.length, from + partSize));
		const put = await authFetch(`/api/drive/upload/${encodeURIComponent(id)}?part=${part}`, {
			method: "PUT",
			headers: { "Content-Type": "application/octet-stream" },
			body: chunk,
		});
		if (!put.ok) throw await readError(put);
		onProgress?.(Math.min(99, Math.floor((part / parts) * 100)));
	}
	const finish = await authFetch(`/api/drive/upload/${encodeURIComponent(id)}`, { method: "POST" });
	if (!finish.ok) throw await readError(finish);
	return ((await finish.json()) as { item: DriveItem }).item;
}

/** A fingerprint that identifies one save attempt, so an interrupted save can be resumed and not confused with another. */
export function saveFingerprint(previousItemId: string): string {
	return `docs-${previousItemId}-${Date.now().toString(36)}`;
}