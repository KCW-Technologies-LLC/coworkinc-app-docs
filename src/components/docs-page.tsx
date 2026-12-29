"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { translate, useLanguage } from "@mailflare/plugin-sdk/ui";
import { FileText, Pencil, Plus, Search, Trash2 } from "@mailflare/plugin-sdk/host/components/icons";
import { AppToaster } from "@mailflare/plugin-sdk/host/components/app-toaster";
import { Button } from "@mailflare/plugin-sdk/host/components/ui/button";
import { confirmDestructive } from "@mailflare/plugin-sdk/host/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@mailflare/plugin-sdk/host/components/ui/dialog";
import { Input } from "@mailflare/plugin-sdk/host/components/ui/input";
import { List, ListRow } from "@mailflare/plugin-sdk/host/components/ui/list";
import { Tooltip } from "@mailflare/plugin-sdk/host/components/ui/tooltip";
import { Alert, EmptyState, PageHeader, Spinner } from "@mailflare/plugin-sdk/host/design-system";
import strings from "../strings.json";
import { DriveUnavailableError, createFolder, listItems, patchItem, uploadDoc } from "./drive-api";
import type { DriveItem } from "./drive-api";
import { ensureDocExtension, findDocsFolder, formatRelativeTime, isEditableDoc, sanitizeDocName } from "../docs-utils";

const SEARCH_DEBOUNCE_MS = 250;
const sizeFormat = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

type Load =
	| { state: "loading" }
	| { state: "ready"; folderId: string | null; items: DriveItem[] }
	| { state: "failed"; error: string };

export function DocsPage() {
	const { locale } = useLanguage();
	const t = useCallback((key: string, values?: Record<string, string | number>) => translate(strings, locale, key, values), [locale]);
	const router = useRouter();
	const [input, setInput] = useState("");
	const [query, setQuery] = useState("");
	const [load, setLoad] = useState<Load>({ state: "loading" });
	const [driveOff, setDriveOff] = useState(false);
	const [creating, setCreating] = useState(false);
	const [newName, setNewName] = useState("");
	const [creatingBusy, setCreatingBusy] = useState(false);
	const [renaming, setRenaming] = useState<DriveItem | null>(null);
	const [renameValue, setRenameValue] = useState("");
	const [busyId, setBusyId] = useState<string | null>(null);

	useEffect(() => {
		const timer = setTimeout(() => setQuery(input.trim()), SEARCH_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [input]);

	const reload = useCallback(async () => {
		setLoad({ state: "loading" });
		try {
			const top = await listItems();
			const folderId = findDocsFolder(top.items);
			if (query) {
				const found = await listItems({ q: query });
				setLoad({ state: "ready", folderId, items: found.items });
			} else if (folderId) {
				const folder = await listItems({ parent: folderId });
				setLoad({ state: "ready", folderId, items: folder.items });
			} else {
				setLoad({ state: "ready", folderId: null, items: [] });
			}
		} catch (error) {
			if (error instanceof DriveUnavailableError) {
				setDriveOff(true);
				return;
			}
			setLoad({ state: "failed", error: error instanceof Error ? error.message : String(error) });
		}
	}, [query]);

	useEffect(() => {
		void reload();
	}, [reload]);

	const docs = useMemo(() => {
		if (load.state !== "ready") return [];
		return load.items.filter((item) => item.kind === "file");
	}, [load]);

	async function ensureDocsFolder(): Promise<string> {
		if (load.state === "ready" && load.folderId) return load.folderId;
		const top = await listItems();
		const existing = findDocsFolder(top.items);
		if (existing) return existing;
		const folder = await createFolder("Docs");
		return folder.id;
	}

	async function createDoc() {
		const name = ensureDocExtension(sanitizeDocName(newName));
		setCreatingBusy(true);
		try {
			const folderId = await ensureDocsFolder();
			const item = await uploadDoc({ name, contentType: "text/markdown", bytes: new Uint8Array(0), parentId: folderId, fingerprint: `docs-new-${Date.now().toString(36)}` });
			setCreating(false);
			setNewName("");
			router.push(`/docs/${item.id}`);
		} catch (error) {
			setLoad({ state: "failed", error: error instanceof Error ? error.message : String(error) });
			setCreating(false);
		} finally {
			setCreatingBusy(false);
		}
	}

	async function renameDoc() {
		if (!renaming) return;
		const name = sanitizeDocName(renameValue);
		setBusyId(renaming.id);
		try {
			await patchItem(renaming.id, { name });
			setRenaming(null);
			toast.success(t("renamedToast", { name }));
			await reload();
		} catch (error) {
			setLoad({ state: "failed", error: error instanceof Error ? error.message : String(error) });
			setRenaming(null);
		} finally {
			setBusyId(null);
		}
	}

	async function trashDoc(item: DriveItem) {
		if (!(await confirmDestructive(t("trashConfirm", { name: item.name })))) return;
		setBusyId(item.id);
		try {
			await patchItem(item.id, { trashed: true });
			toast.success(t("trashedToast"));
			await reload();
		} catch (error) {
			setLoad({ state: "failed", error: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusyId(null);
		}
	}

	if (driveOff) {
		return (
			<div className="@container/page h-full overflow-y-auto px-6 py-10 lg:px-12">
				<div className="w-full max-w-3xl">
					<PageHeader title={t("title")} className="my-0" />
					<Alert tone="warning" role="alert">{t("driveNeeded")}</Alert>
				</div>
			</div>
		);
	}

	return (
		<div className="@container/page h-full overflow-y-auto px-6 py-10 lg:px-12">
			<div className="w-full max-w-3xl space-y-6">
				<PageHeader
					title={t("title")}
					className="my-0"
					primaryAction={(
						<Button type="button" onClick={() => { setNewName(""); setCreating(true); }}>
							<Plus className="h-4 w-4" />
							{t("new")}
						</Button>
					)}
				/>

				<div className="relative">
					<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
					<Input
						type="search"
						value={input}
						onChange={(event) => setInput(event.target.value)}
						placeholder={t("search")}
						aria-label={t("search")}
						className="bg-white pl-9"
					/>
				</div>

				{load.state === "loading" && (
					<div className="flex items-center gap-2 text-sm text-fg-muted"><Spinner />{t("loading")}</div>
				)}
				{load.state === "failed" && (
					<Alert tone="danger" role="alert">
						{t("failed", { error: load.error })}{" "}
						<button type="button" className="font-medium underline" onClick={() => void reload()}>{t("retry")}</button>
					</Alert>
				)}
				{load.state === "ready" && docs.length === 0 && (
					<EmptyState>
						<p className="font-medium">{query ? t("noResults") : t("empty")}</p>
						{!query && <p className="mt-1 text-sm">{t("emptyHint")}</p>}
						{!query && (
							<div className="mt-4">
								<Button type="button" onClick={() => { setNewName(""); setCreating(true); }}>
									<Plus className="h-4 w-4" />
									{t("new")}
								</Button>
							</div>
						)}
					</EmptyState>
				)}
				{load.state === "ready" && docs.length > 0 && (
					<List>
						{docs.map((item) => (
							<ListRow
								key={item.id}
								role="button"
								tabIndex={0}
								className="cursor-pointer"
								onClick={() => {
									if (isEditableDoc(item.name, item.contentType)) router.push(`/docs/${item.id}`);
									else router.push(`/drive?folder=${load.state === "ready" && load.folderId ? load.folderId : ""}`);
								}}
								onKeyDown={(event) => {
									if (event.key === "Enter" || event.key === " ") {
										event.preventDefault();
										if (isEditableDoc(item.name, item.contentType)) router.push(`/docs/${item.id}`);
									}
								}}
							>
								<FileText className="h-4 w-4 shrink-0 text-neutral-400" />
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium text-fg">{item.name}</p>
									<p className="truncate text-xs text-fg-muted">{t("docMeta", { size: sizeFormat.format(item.size), date: formatRelativeTime(item.updatedAt, Date.now(), locale) })}</p>
								</div>
								<div className="flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>
									<Tooltip label={t("rename")}>
										<Button
											variant="ghost"
											size="icon"
											aria-label={t("rename")}
											disabled={busyId === item.id}
											onClick={() => { setRenameValue(item.name); setRenaming(item); }}
										>
											<Pencil className="h-4 w-4" />
										</Button>
									</Tooltip>
									<Tooltip label={t("trash")}>
										<Button
											variant="ghost"
											size="icon"
											aria-label={t("trash")}
											disabled={busyId === item.id}
											onClick={() => void trashDoc(item)}
										>
											<Trash2 className="h-4 w-4" />
										</Button>
									</Tooltip>
								</div>
							</ListRow>
						))}
					</List>
				)}
			</div>

			<Dialog open={creating} onOpenChange={setCreating}>
				<DialogContent className="sm:max-w-[440px]">
					<DialogHeader><DialogTitle>{t("new")}</DialogTitle></DialogHeader>
					<div className="space-y-4">
						<Input
							value={newName}
							onChange={(event) => setNewName(event.target.value)}
							placeholder={t("docName")}
							aria-label={t("docName")}
							onKeyDown={(event) => { if (event.key === "Enter" && !creatingBusy) void createDoc(); }}
						/>
						<div className="flex justify-end gap-2">
							<Button type="button" variant="outline" onClick={() => setCreating(false)}>{t("cancel")}</Button>
							<Button type="button" disabled={creatingBusy || !newName.trim()} onClick={() => void createDoc()}>{creatingBusy ? <Spinner /> : null}{t("create")}</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog open={!!renaming} onOpenChange={(open) => { if (!open) setRenaming(null); }}>
				<DialogContent className="sm:max-w-[440px]">
					<DialogHeader><DialogTitle>{t("rename")}</DialogTitle></DialogHeader>
					<div className="space-y-4">
						<Input
							value={renameValue}
							onChange={(event) => setRenameValue(event.target.value)}
							placeholder={t("renameTo")}
							aria-label={t("renameTo")}
							onKeyDown={(event) => { if (event.key === "Enter" && !busyId) void renameDoc(); }}
						/>
						<div className="flex justify-end gap-2">
							<Button type="button" variant="outline" onClick={() => setRenaming(null)}>{t("cancel")}</Button>
							<Button type="button" disabled={!!busyId || !renameValue.trim()} onClick={() => void renameDoc()}>{busyId ? <Spinner /> : null}{t("rename")}</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>
			<AppToaster />
		</div>
	);
}