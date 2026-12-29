"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { FileText } from "@mailflare/plugin-sdk/host/components/icons";
import { useLanguage } from "@mailflare/plugin-sdk/host/components/language-provider";
import { PoweredBy } from "@mailflare/plugin-sdk/host/components/sidebar-footer";
import { useSidebar } from "@mailflare/plugin-sdk/host/components/sidebar-state";

/** The Docs sidebar: the one app link, styled like the Drive nav. */
export function DocsNav({ onNavigate }: { onNavigate?: () => void }) {
	const { t } = useLanguage();
	const { minimal, mobile } = useSidebar();
	const pathname = usePathname();
	const compact = minimal && !mobile;
	const active = pathname === "/docs";

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="min-h-0 flex-1 overflow-y-auto px-3 pt-1">
				<nav aria-label={t("title")} className="space-y-0.5">
					<Link
						href="/docs"
						onClick={onNavigate}
						aria-current={active ? "page" : undefined}
						title={compact ? t("title") : undefined}
						className={clsx(
							"flex h-10 items-center gap-3 rounded-full text-sm",
							compact ? "w-10 justify-center" : "px-4",
							active ? "bg-blue-100 font-semibold text-blue-900 dark:text-on-fill" : "text-neutral-700 hover:bg-neutral-200/60",
						)}
					>
						<FileText size={16} />
						{!compact && t("title")}
					</Link>
				</nav>
			</div>
			{!compact && (
				<div className="shrink-0 border-t border-neutral-200/70 px-4 py-3">
					<PoweredBy className="" />
				</div>
			)}
		</div>
	);
}