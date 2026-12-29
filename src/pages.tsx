"use client";

import { AppPageGate } from "@mailflare/plugin-sdk/host/plugins/app-page-gate";
import { DocEditorPage } from "./components/doc-editor-page";
import { DocsPage } from "./components/docs-page";

/** Screens by address: /docs lists the docs, /docs/<id> edits one. */
export default {
	docs: () => (
		<AppPageGate app="app-docs">
			<DocsPage />
		</AppPageGate>
	),
	"docs/[id]": ({ params }: { params: { id: string } }) => (
		<AppPageGate app="app-docs">
			<DocEditorPage id={params.id} />
		</AppPageGate>
	),
};