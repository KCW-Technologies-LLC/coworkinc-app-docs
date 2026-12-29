"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { translate, useLanguage } from "@mailflare/plugin-sdk/ui";
import { ArrowLeft, ExternalLink, Pencil, Save, Trash2 } from "@mailflare/plugin-sdk/host/components/icons";
import { AppToaster } from "@mailflare/plugin-sdk/host/components/app-toaster";
import { Button } from "@mailflare/plugin-sdk/host/components/ui/button";
import { confirmDestructive } from "@mailflare/plugin-sdk/host/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@mailflare/plugin-sdk/host/components/ui/dialog";
import { Input } from "@mailflare/plugin-sdk/host/components/ui/input";
import { Textarea } from "@mailflare/plugin-sdk/host/components/ui/textarea";
import { Tooltip } from "@mailflare/plugin-sdk/host/components/ui/tooltip";
import { Alert, PageHeader, Spinner } from "@mailflare/plugin-sdk/host/design-system";
import strings from "../strings.json";
import { DriveUnavailableError, findItemById, patchItem, readDocText, saveFingerprint, uploadDoc } from "./drive-api";
import type { DriveItem } from "./drive-api";
import { countWords, formatRelativeTime, isEditableDoc, renderMarkdown, sanitizeDocName } from "../docs-utils";

/** How long typing stays quiet before a save goes to Drive on its own. */
const AUTOSAVE_DELAY_MS = 2000;

/** Preview typography, written as arbitrary variants because the app has no prose plugin. */
const PREVIEW_CLASSES = [
	"[&>h1]:mt-6 [&>h1]:mb-3 [&>h1]:text-2xl [&>h1]:font-semibold",
	"[&>h2]:mt-6 [&>h2]:mb-3 [&>h2]:text-xl [&>h2]:font-semibold",
	"[&>h3]:mt-5 [&>h3]:mb-2 [&>h3]:text-lg [&>h3]:font-semibold",
	"[&>p]:my-3 [&>p]:leading-7",
	"[&>ul]:my-3 [&>ul]:list-disc [&>ul]:pl-6 [&>ol]:my-3 [&>ol]:list-decimal [&>ol]:pl-6 [&>li]:my-1",
	"[&>blockquote]:my-3 [&>blockquote]:border-l-2 [&>blockquote]:border-neutral-300 [&>blockquote]:pl-4 [&>blockquote]:text-fg-secondary",
	"[&>pre]:my-3 [&>pre]:overflow-x-auto [&>pre]:rounded-lg [&>pre]:bg-neutral-100 [&>pre]:p-3 [&>pre]:text-sm",
	"[&>pre_code]:bg-transparent [&>pre_code]:p-0",
	"[&>code]:rounded [&>code]:bg-neutral-100 [&>code]:px-1 [&>code]:py-0.5 [&>code]:text-sm",
	"[&>a]:text-blue-600 [&>a]:underline",
	"[&>hr]:my-5 [&>hr]:border-neutral-200",
	"[&>table]:my-3 [&>table]:border-collapse [&>th]:border [&>th]:border-neutral-200 [&>th]:px-2 [&>th]:py-1 [&>td]:border [&>td]:border-neutral-200 [&>td]:px-2 [&>td]:py-1",
	"[&>img]:max-w-full",
].join(" ");

type Load =
	| { state: "loading" }
	| { state: "ready"; item: DriveItem; text: string }
	| { state: "blocked"; reason: "missing" | "binary" | "notEditable"; item?: DriveItem }
	| { state: "failed"; error: string };

export function DocEditorPage({ id }: { id: string }) {
	const { locale } = useLanguage();
	const t = useCallback((key: string, values?: Record<string, string | number>) => translate(strings, locale, key, values), [locale]);
	const router = useRouter();
	const [load, setLoad] = useState<Load>({ state: "loading" });
	const [content, setContent] = useState("");
	const [dirty, setDirty] = useState(false);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
	const [mode, setMode] = useState<"write" | "preview">("write");
	const [renaming, setRenaming] = useState(false);
	const [renameValue, setRenameValue] = useState("");
	const [busy, setBusy] = useState(false);
	const [, setClockTick] = useState(0);
	const [isMac] = useState(() => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent));
	const loadSeq = useRef(0);
	const contentRef = useRef("");
	const dirtyRef = useRef(false);
	const savingRef = useRef(false);
	const pendingRef = useRef(false);
	const itemRef = useRef<DriveItem | null>(null);
	const selfNavigate = useRef(false);
	const saveRef = useRef<(manual?: boolean) => Promise<void>>(async () => {});

	useEffect(() => {
		contentRef.current = content;
	}, [content]);
	useEffect(() => {
		dirtyRef.current = dirty;
	}, [dirty]);
	useEffect(() => {
		if (load.state === "ready") itemRef.current = load.item;
	}, [load]);

	// Refresh the relative "saved" time while the page is open.
	useEffect(() => {
		const timer = setInterval(() => setClockTick((tick) => tick + 1), 30000);
		return () => clearInterval(timer);
	}, []);

	const loadDoc = useCallback(async (docId: string) => {
		const seq = ++loadSeq.current;
		setLoad({ state: "loading" });
		try {
			const item = await findItemById(docId);
			if (!item) {
				setLoad({ state: "blocked", reason: "missing" });
				return;
			}
			if (!isEditableDoc(item.name, item.contentType)) {
				setLoad({ state: "blocked", reason: "notEditable", item });
				return;
			}
			const read = await readDocText(docId);
			if (seq !== loadSeq.current) return;
			if (!read.ok) {
				setLoad({ state: "blocked", reason: read.reason, item });
				return;
			}
			setLoad({ state: "ready", item, text: read.text });
			setContent(read.text);
			contentRef.current = read.text;
			setDirty(false);
			dirtyRef.current = false;
			setSaveError(null);
			setLastSavedAt(null);
		} catch (error) {
			if (seq !== loadSeq.current) return;
			if (error instanceof DriveUnavailableError) {
				setLoad({ state: "blocked", reason: "missing" });
				return;
			}
			setLoad({ state: "failed", error: error instanceof Error ? error.message : String(error) });
		}
	}, []);

	useEffect(() => {
		if (selfNavigate.current) {
			selfNavigate.current = false;
			return;
		}
		void loadDoc(id);
	}, [id, loadDoc]);

	const saveNow = useCallback(async (manual = false) => {
		const item = itemRef.current;
		if (!item) return;
		if (savingRef.current) {
			pendingRef.current = true;
			return;
		}
		if (!dirtyRef.current) return;
		savingRef.current = true;
		setSaving(true);
		setSaveError(null);
		try {
			const bytes = new TextEncoder().encode(contentRef.current);
			const contentType = item.contentType.startsWith("text/") ? item.contentType : "text/markdown";
			// Drive files are write-once: a save uploads the new version, then trashes the old one.
			const next = await uploadDoc(
				{ name: item.name, contentType, bytes, parentId: item.parentId, fingerprint: saveFingerprint(item.id) },
				() => undefined,
			);
			await patchItem(item.id, { trashed: true });
			dirtyRef.current = false;
			setDirty(false);
			setLastSavedAt(Date.now());
			setLoad({ state: "ready", item: next, text: contentRef.current });
			itemRef.current = next;
			selfNavigate.current = true;
			router.replace(`/docs/${next.id}`);
			if (manual) toast.success(t("savedToast"));
		} catch (error) {
			setSaveError(t("saveFailed", { error: error instanceof Error ? error.message : String(error) }));
		} finally {
			savingRef.current = false;
			setSaving(false);
			if (pendingRef.current && dirtyRef.current) {
				pendingRef.current = false;
				void saveRef.current(false);
			}
		}
	}, [router, t]);

	useEffect(() => {
		saveRef.current = saveNow;
	}, [saveNow]);

	// Autosave: two seconds of quiet typing pushes the doc to Drive.
	useEffect(() => {
		if (!dirty) return;
		const timer = setTimeout(() => {
			void saveNow(false);
		}, AUTOSAVE_DELAY_MS);
		return () => clearTimeout(timer);
	}, [content, dirty, saveNow]);

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
				event.preventDefault();
				void saveNow(true);
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [saveNow]);

	// Guard the short window between a keystroke and its autosave.
	useEffect(() => {
		function onBeforeUnload(event: BeforeUnloadEvent) {
			if (dirtyRef.current || savingRef.current) event.preventDefault();
		}
		window.addEventListener("beforeunload", onBeforeUnload);
		return () => window.removeEventListener("beforeunload", onBeforeUnload);
	}, []);

	async function renameDoc() {
		const item = itemRef.current;
		if (!item) return;
		const name = sanitizeDocName(renameValue);
		setBusy(true);
		try {
			const renamed = await patchItem(item.id, { name });
			itemRef.current = renamed;
			setLoad((current) => (current.state === "ready" ? { ...current, item: renamed } : current));
			setRenaming(false);
			setSaveError(null);
		} catch (error) {
			setSaveError(t("failed", { error: error instanceof Error ? error.message : String(error) }));
			setRenaming(false);
		} finally {
			setBusy(false);
		}
	}

	async function trashDoc() {
		const item = itemRef.current;
		if (!item) return;
		if (!(await confirmDestructive(t("trashConfirm", { name: item.name })))) return;
		setBusy(true);
		try {
			await patchItem(item.id, { trashed: true });
			router.push("/docs");
		} catch (error) {
			setSaveError(t("failed", { error: error instanceof Error ? error.message : String(error) }));
			setBusy(false);
		}
	}

	const backButton = (
		<Button type="button" variant="ghost" size="icon" aria-label={t("back")} onClick={() => router.push("/docs")}>
			<ArrowLeft className="h-4 w-4" />
		</Button>
	);

	if (load.state === "loading") {
		return (
			<div className="@container/page h-full overflow-y-auto px-6 py-10 lg:px-12">
				<div className="w-full max-w-3xl">
					<PageHeader title={t("title")} className="my-0" actions={backButton} />
					<div className="flex items-center gap-2 text-sm text-fg-muted"><Spinner />{t("loading")}</div>
				</div>
			</div>
		);
	}

	if (load.state === "failed") {
		return (
			<div className="@container/page h-full overflow-y-auto px-6 py-10 lg:px-12">
				<div className="w-full max-w-3xl space-y-4">
					<PageHeader title={t("title")} className="my-0" actions={backButton} />
					<Alert tone="danger" role="alert">
						{t("failed", { error: load.error })}{" "}
						<button type="button" className="font-medium underline" onClick={() => void loadDoc(id)}>{t("retry")}</button>
					</Alert>
				</div>
			</div>
		);
	}

	if (load.state === "blocked") {
		return (
			<div className="@container/page h-full overflow-y-auto px-6 py-10 lg:px-12">
				<div className="w-full max-w-3xl space-y-4">
					<PageHeader title={t("title")} className="my-0" actions={backButton} />
					<Alert tone="warning" role="alert">
						{load.reason === "missing" ? t("notFound") : t("notEditable")}
					</Alert>
					{load.item && (
						<a href={`/api/drive/items/${encodeURIComponent(load.item.id)}/content?download=1`} className="inline-flex items-center gap-2 text-sm font-medium text-fg underline">
							<ExternalLink className="h-4 w-4" />
							{t("download")}
						</a>
					)}
				</div>
			</div>
		);
	}

	// Ready: the doc is open for editing.
	const item = load.item;
	const statusText = saving
		? t("saving")
		: dirty
			? t("unsaved")
			: lastSavedAt
				? t("savedAgo", { time: formatRelativeTime(new Date(lastSavedAt).toISOString(), Date.now(), locale) })
				: null;

	return (
		<div className="@container/page flex h-full flex-col px-6 py-6 lg:px-12">
			<div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3">
				<PageHeader
					title={item.name}
					className="my-0"
					actions={backButton}
					primaryAction={(
						<Button type="button" onClick={() => void saveNow(true)} disabled={saving}>
							{saving ? <Spinner /> : <Save className="h-4 w-4" />}
							{saving ? t("saving") : t("save")}
						</Button>
					)}
				/>
				<div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
					{statusText ? (
						<span role="status" className="inline-flex items-center gap-1.5">
							<span className={`h-1.5 w-1.5 rounded-full ${dirty || saving ? "bg-amber-500" : "bg-green-600"}`} />
							{statusText}
						</span>
					) : null}
					{saveError ? (
						<span role="alert" className="text-red-600">{saveError}</span>
					) : null}
					<div className="ml-auto flex items-center gap-1">
						<Tooltip label={t("rename")}>
							<Button type="button" variant="ghost" size="icon" aria-label={t("rename")} onClick={() => { setRenameValue(item.name); setRenaming(true); }}>
								<Pencil className="h-4 w-4" />
							</Button>
						</Tooltip>
						<Tooltip label={t("trash")}>
							<Button type="button" variant="ghost" size="icon" aria-label={t("trash")} disabled={busy} onClick={() => void trashDoc()}>
								<Trash2 className="h-4 w-4" />
							</Button>
						</Tooltip>
						<a
							href={`/drive?folder=${item.parentId ?? ""}`}
							className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-fg-secondary hover:bg-neutral-100"
						>
							<ExternalLink className="h-3.5 w-3.5" />
							{t("openInDrive")}
						</a>
					</div>
				</div>
				<div className="flex items-center gap-2">
					<div className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5" role="group" aria-label={t("write")}>
						<Button type="button" size="sm" variant={mode === "write" ? "secondary" : "ghost"} aria-pressed={mode === "write"} onClick={() => setMode("write")}>
							{t("write")}
						</Button>
						<Button type="button" size="sm" variant={mode === "preview" ? "secondary" : "ghost"} aria-pressed={mode === "preview"} onClick={() => setMode("preview")}>
							{t("preview")}
						</Button>
					</div>
					<span className="ml-auto text-xs text-fg-muted">
						{t("wordCount", { count: countWords(content) })} · {t("charCount", { count: content.length })}
					</span>
				</div>
				{mode === "write" ? (
					<Textarea
						value={content}
						onChange={(event) => {
							setContent(event.target.value);
							setDirty(true);
						}}
						aria-label={item.name}
						spellCheck={false}
						className="min-h-0 flex-1 resize-none border-neutral-200 bg-white font-mono text-sm leading-6"
					/>
				) : (
					<div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-neutral-200 bg-white px-6 py-4">
						<div className={PREVIEW_CLASSES} dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
					</div>
				)}
				<div className="text-right text-xs text-fg-muted">{t("saveHint", { keys: isMac ? "⌘S" : "Ctrl+S" })}</div>
			</div>

			<Dialog open={renaming} onOpenChange={setRenaming}>
				<DialogContent className="sm:max-w-[440px]">
					<DialogHeader><DialogTitle>{t("rename")}</DialogTitle></DialogHeader>
					<div className="space-y-4">
						<Input
							value={renameValue}
							onChange={(event) => setRenameValue(event.target.value)}
							placeholder={t("renameTo")}
							aria-label={t("renameTo")}
							onKeyDown={(event) => { if (event.key === "Enter" && !busy) void renameDoc(); }}
						/>
						<div className="flex justify-end gap-2">
							<Button type="button" variant="outline" onClick={() => setRenaming(false)}>{t("cancel")}</Button>
							<Button type="button" disabled={busy || !renameValue.trim()} onClick={() => void renameDoc()}>{busy ? <Spinner /> : null}{t("rename")}</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>
			<AppToaster />
		</div>
	);
}