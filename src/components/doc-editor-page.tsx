"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { translate, useLanguage } from "@mailflare/plugin-sdk/ui";
import { ArrowLeft, ExternalLink, Pencil, Save, Trash2 } from "@mailflare/plugin-sdk/host/components/icons";
import { Button } from "@mailflare/plugin-sdk/host/components/ui/button";
import { confirmDestructive } from "@mailflare/plugin-sdk/host/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@mailflare/plugin-sdk/host/components/ui/dialog";
import { Input } from "@mailflare/plugin-sdk/host/components/ui/input";
import { Textarea } from "@mailflare/plugin-sdk/host/components/ui/textarea";
import { Alert, PageHeader, Spinner } from "@mailflare/plugin-sdk/host/design-system";
import strings from "../strings.json";
import { DriveUnavailableError, findItemById, patchItem, readDocText, saveFingerprint, uploadDoc } from "./drive-api";
import type { DriveItem } from "./drive-api";
import { isEditableDoc, sanitizeDocName } from "../docs-utils";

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
	const [status, setStatus] = useState<string | null>(null);
	const [renaming, setRenaming] = useState(false);
	const [renameValue, setRenameValue] = useState("");
	const [busy, setBusy] = useState(false);
	const loadSeq = useRef(0);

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
			setDirty(false);
			setStatus(null);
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
		void loadDoc(id);
	}, [id, loadDoc]);

	const save = useCallback(async () => {
		if (load.state !== "ready" || saving || !dirty) return;
		setSaving(true);
		setStatus(null);
		try {
			const bytes = new TextEncoder().encode(content);
			const contentType = load.item.contentType.startsWith("text/") ? load.item.contentType : "text/markdown";
			// Drive files are write-once: a save uploads the new version, then trashes the old one.
			const item = await uploadDoc(
				{ name: load.item.name, contentType, bytes, parentId: load.item.parentId, fingerprint: saveFingerprint(load.item.id) },
				() => undefined,
			);
			await patchItem(load.item.id, { trashed: true });
			setLoad({ state: "ready", item, text: content });
			router.replace(`/docs/${item.id}`);
			setDirty(false);
			setStatus(t("savedNewVersion"));
		} catch (error) {
			setStatus(t("failed", { error: error instanceof Error ? error.message : String(error) }));
		} finally {
			setSaving(false);
		}
	}, [load, saving, dirty, content, router, t]);

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
				event.preventDefault();
				void save();
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [save]);

	async function renameDoc() {
		if (load.state !== "ready") return;
		const name = sanitizeDocName(renameValue);
		setBusy(true);
		try {
			await patchItem(load.item.id, { name });
			setLoad({ state: "ready", item: { ...load.item, name }, text: load.text });
			setRenaming(false);
		} catch (error) {
			setStatus(t("failed", { error: error instanceof Error ? error.message : String(error) }));
			setRenaming(false);
		} finally {
			setBusy(false);
		}
	}

	async function trashDoc() {
		if (load.state !== "ready") return;
		if (!(await confirmDestructive(t("trashConfirm", { name: load.item.name })))) return;
		setBusy(true);
		try {
			await patchItem(load.item.id, { trashed: true });
			router.push("/docs");
		} catch (error) {
			setStatus(t("failed", { error: error instanceof Error ? error.message : String(error) }));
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
			<div className="@container/page px-6 py-10 lg:px-12">
				<div className="w-full max-w-3xl">
					<PageHeader title={t("title")} className="my-0" actions={backButton} />
					<div className="flex items-center gap-2 text-sm text-fg-muted"><Spinner />{t("loading")}</div>
				</div>
			</div>
		);
	}

	if (load.state === "failed") {
		return (
			<div className="@container/page px-6 py-10 lg:px-12">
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
			<div className="@container/page px-6 py-10 lg:px-12">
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
	return (
		<div className="@container/page flex min-h-[calc(100vh-9rem)] flex-col px-6 py-6 lg:px-12">
			<div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4">
				<PageHeader
					title={item.name}
					className="my-0"
					actions={backButton}
					primaryAction={(
						<Button type="button" onClick={() => void save()} disabled={!dirty || saving}>
							{saving ? <Spinner /> : <Save className="h-4 w-4" />}
							{saving ? t("saving") : t("save")}
						</Button>
					)}
				/>
				<div className="flex items-center gap-3 text-xs text-fg-muted">
					{dirty ? <span>{t("unsaved")}</span> : null}
					{status ? <span role="status">{status}</span> : null}
					<div className="ml-auto flex items-center gap-1">
						<Button type="button" variant="ghost" size="icon" aria-label={t("rename")} onClick={() => { setRenameValue(item.name); setRenaming(true); }}>
							<Pencil className="h-4 w-4" />
						</Button>
						<Button type="button" variant="ghost" size="icon" aria-label={t("trash")} disabled={busy} onClick={() => void trashDoc()}>
							<Trash2 className="h-4 w-4" />
						</Button>
						<a
							href={`/drive?folder=${item.parentId ?? ""}`}
							className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-fg-secondary hover:bg-neutral-100"
						>
							<ExternalLink className="h-3.5 w-3.5" />
							{t("openInDrive")}
						</a>
					</div>
				</div>
				<Textarea
					value={content}
					onChange={(event) => { setContent(event.target.value); setDirty(true); setStatus(null); }}
					aria-label={item.name}
					spellCheck={false}
					className="min-h-[55vh] flex-1 resize-y border-neutral-200 bg-white font-mono text-sm leading-6"
				/>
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
		</div>
	);
}