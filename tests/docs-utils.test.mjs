import assert from "node:assert/strict";
import test from "node:test";
import { bundle } from "../../../tests/helpers/plugin-bundle.mjs";

const { plugin, utils } = await bundle("app-docs", `
	export { default as plugin } from "./extensions/plugin-app-docs/src/index.ts";
	export * as utils from "./extensions/plugin-app-docs/src/docs-utils.ts";
`);

test("is declared", () => {
	assert.equal(plugin.id, "app-docs");
	assert.equal(plugin.version, "0.1.0");
	assert.equal(plugin.name, "Docs");
	assert.deepEqual(plugin.capabilities, []);
});

test("text content types are editable whatever the name", () => {
	assert.equal(utils.isEditableDoc("notes", "text/markdown"), true);
	assert.equal(utils.isEditableDoc("data.json", "application/json"), false);
	assert.equal(utils.isEditableDoc("letter", "text/plain"), true);
});

test("document extensions are editable whatever the content type", () => {
	assert.equal(utils.isEditableDoc("notes.md", "application/octet-stream"), true);
	assert.equal(utils.isEditableDoc("NOTES.MD", ""), true);
	assert.equal(utils.isEditableDoc("readme.txt", "application/octet-stream"), true);
	assert.equal(utils.isEditableDoc("sheet.csv", "application/octet-stream"), false);
});

test("other files are not editable", () => {
	assert.equal(utils.isEditableDoc("photo.png", "image/png"), false);
	assert.equal(utils.isEditableDoc("slide.pdf", "application/pdf"), false);
	assert.equal(utils.isEditableDoc("archive.zip", "application/zip"), false);
});

test("new docs get a document extension", () => {
	assert.equal(utils.ensureDocExtension("notes"), "notes.md");
	assert.equal(utils.ensureDocExtension("readme.txt"), "readme.txt");
	assert.equal(utils.ensureDocExtension("A.MD"), "A.MD");
	assert.equal(utils.ensureDocExtension("plan.markdown"), "plan.markdown");
});

test("typed names are cleaned the way Drive cleans them", () => {
	assert.equal(utils.sanitizeDocName("  my   doc  "), "my doc");
	assert.equal(utils.sanitizeDocName("a/b\\c"), "a b c");
	assert.equal(utils.sanitizeDocName("bad\u0000name"), "bad name");
	assert.equal(utils.sanitizeDocName("   "), "Untitled");
	assert.equal(utils.sanitizeDocName(""), "Untitled");
});

test("the Docs folder is found by name, not by case or padding", () => {
	const items = [
		{ id: "f1", kind: "folder", name: "Docs" },
		{ id: "f2", kind: "folder", name: "Invoices" },
		{ id: "x1", kind: "file", name: "Docs" },
	];
	assert.equal(utils.findDocsFolder(items), "f1");
	assert.equal(utils.findDocsFolder([{ id: "f3", kind: "folder", name: " docs " }]), "f3");
	assert.equal(utils.findDocsFolder([{ id: "x1", kind: "file", name: "Docs" }]), null);
	assert.equal(utils.findDocsFolder([]), null);
});

test("binary detection looks at the first chunk only", () => {
	assert.equal(utils.looksBinary(new Uint8Array([104, 105, 0, 33])), true);
	assert.equal(utils.looksBinary(new TextEncoder().encode("# hi")), false);
	assert.equal(utils.looksBinary(new Uint8Array(0)), false);
	const far = new Uint8Array(9000).fill(65);
	far[8500] = 0;
	assert.equal(utils.looksBinary(far), false);
});