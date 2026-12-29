/**
 * Pure helpers for the Docs app, kept free of React and the SDK so tests can import them directly.
 */

/** Extensions the editor treats as plain-text documents. */
export const DOC_EXTENSIONS = [".md", ".markdown", ".txt", ".rtf"] as const;

/** Whether a Drive item can be opened in the editor: a text content type or a document extension. */
export function isEditableDoc(name: string, contentType: string): boolean {
	if (contentType.startsWith("text/")) return true;
	const lower = name.toLowerCase();
	return DOC_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

/** The extension a new doc gets: the typed one when it is already a document extension, else .md. */
export function ensureDocExtension(name: string): string {
	const lower = name.toLowerCase();
	return DOC_EXTENSIONS.some((extension) => lower.endsWith(extension)) ? name : `${name}.md`;
}

/** Cleans a typed name the way Drive cleans one, with a fallback for empty input. */
export function sanitizeDocName(value: string): string {
	const name = value.replace(/[\u0000-\u001f/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
	return name || "Untitled";
}

/** The id of the user's "Docs" folder in a top-level listing, or null when it does not exist yet. */
export function findDocsFolder(items: ReadonlyArray<{ id: string; kind: string; name: string }>): string | null {
	const folder = items.find((item) => item.kind === "folder" && item.name.trim().toLowerCase() === "docs");
	return folder?.id ?? null;
}

/** Whether bytes look like a binary file rather than text: a NUL byte in the first chunk is enough. */
export function looksBinary(bytes: Uint8Array): boolean {
	const limit = Math.min(bytes.length, 8192);
	for (let index = 0; index < limit; index += 1) if (bytes[index] === 0) return true;
	return false;
}