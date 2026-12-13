import { expect, test } from "bun:test";
import { Window } from "happy-dom";

const domWindow = new Window({
	url: "http://localhost/",
}) as unknown as Window & typeof globalThis;

const domDocument = domWindow.document as unknown as Document;

for (const [key, value] of Object.entries({
	window: domWindow,
	document: domDocument,
	navigator: domWindow.navigator,
})) {
	Object.defineProperty(globalThis, key, {
		value,
		configurable: true,
		writable: true,
	});
}
globalThis.getComputedStyle = domWindow.getComputedStyle.bind(domWindow);
globalThis.requestAnimationFrame =
	domWindow.requestAnimationFrame.bind(domWindow);
globalThis.cancelAnimationFrame =
	domWindow.cancelAnimationFrame.bind(domWindow);

const { Editor } = await import("@tiptap/core");
const { default: StarterKit } = await import("@tiptap/starter-kit");
const { createSlashMenuExtension, slashItems } = await import("./slash-menu");
const { Subpage } = await import("./subpage");
const store = await import("./store");

function makeEditor(): InstanceType<typeof Editor> {
	const element = domDocument.createElement("div");
	domDocument.body.appendChild(element);
	return new Editor({
		element,
		extensions: [StarterKit, Subpage],
		content: { type: "doc", content: [{ type: "paragraph" }] },
	});
}

test("editor schema accepts and round-trips subpage nodes", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{ type: "paragraph" },
			{ type: "subpage", attrs: { slug: "untitled-1" } },
		],
	});
	expect(editor.getJSON().content?.[1]).toEqual({
		type: "subpage",
		attrs: { slug: "untitled-1" },
	});
	editor.destroy();
});

test("subpage slash action creates a page and inserts a reference", () => {
	const editor = makeEditor();
	editor.registerPlugin(createSlashMenuExtension(editor, "home"));
	const subpageItem = slashItems("home").find((item) => item.id === "subpage");
	expect(subpageItem).toBeDefined();
	subpageItem?.action(editor);
	const json = JSON.stringify(editor.getJSON());
	expect(json).toContain('"subpage"');
	const slug = JSON.parse(json).content[0].attrs.slug;
	expect(store.getDoc(slug)).toBeDefined();
	expect(store.getTitle(slug)).toBe("Untitled");
	editor.destroy();
});
