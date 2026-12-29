"use client";

import layout from "./pages/(docs)/layout";
import { DocEditorPage } from "./components/doc-editor-page";
import { DocsPage } from "./components/docs-page";

/** Screens and the app frame by address: /docs lists the docs, /docs/<id> edits one. */
export default {
	docs: DocsPage,
	"docs/[id]": ({ params }: { params: { id: string } }) => <DocEditorPage id={params.id} />,
	layout,
};