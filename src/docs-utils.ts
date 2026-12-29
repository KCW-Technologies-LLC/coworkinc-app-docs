/**
 * Pure helpers for the Docs app, kept free of React and the SDK so tests can import them directly.
 */
import { marked } from "marked";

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

/** Escapes HTML so the preview shows raw tags as text; markdown syntax still parses. */
export function escapeHtml(text: string): string {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Preview HTML for markdown. The input is escaped first, so injected scripts cannot run. */
export function renderMarkdown(text: string): string {
	return marked.parse(escapeHtml(text), { gfm: true, breaks: false }) as string;
}

/** Word count: runs of non-whitespace. */
export function countWords(text: string): number {
	return (text.match(/\S+/g) ?? []).length;
}

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
	["year", 31536000],
	["month", 2592000],
	["week", 604800],
	["day", 86400],
	["hour", 3600],
	["minute", 60],
	["second", 1],
];

/** A "2 hours ago" style time for a timestamp, in the given locale. */
export function formatRelativeTime(iso: string, now: number, locale?: string): string {
	const then = new Date(iso).getTime();
	if (!Number.isFinite(then)) return "";
	const seconds = Math.round((then - now) / 1000);
	const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
	if (Math.abs(seconds) < 45) return rtf.format(0, "second");
	for (const [unit, unitSeconds] of RELATIVE_UNITS) {
		if (Math.abs(seconds) >= unitSeconds || unit === "second") {
			return rtf.format(Math.round(seconds / unitSeconds), unit);
		}
	}
	return "";
}