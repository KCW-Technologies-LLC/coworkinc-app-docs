import { definePlugin } from "@mailflare/plugin-sdk";

/**
 * The Docs app. Documents are plain-text files in the user's Drive ("Docs" folder); every read, write, share and
 * backup goes through the Drive app's own API, so Docs adds no tables, routes or storage of its own.
 */
export default definePlugin({
	id: "app-docs",
	version: "0.2.0",
	mailflare: ">=0.7.0",
	name: "Docs",
	description: "Markdown documents stored as files in Drive.",
	capabilities: [],
});