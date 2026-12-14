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
	Element: domWindow.Element,
	HTMLElement: domWindow.HTMLElement,
	HTMLAnchorElement: domWindow.HTMLAnchorElement,
	Text: domWindow.Text,
	DocumentFragment: domWindow.DocumentFragment,
	DOMRect: domWindow.DOMRect,
	Node: domWindow.Node,
	Event: domWindow.Event,
	KeyboardEvent: domWindow.KeyboardEvent,
	MouseEvent: domWindow.MouseEvent,
	getComputedStyle: domWindow.getComputedStyle.bind(domWindow),
})) {
	Object.defineProperty(globalThis, key, {
		value,
		configurable: true,
		writable: true,
	});
}
globalThis.requestAnimationFrame =
	domWindow.requestAnimationFrame.bind(domWindow);
globalThis.cancelAnimationFrame =
	domWindow.cancelAnimationFrame.bind(domWindow);

const { Editor } = await import("@tiptap/core");
const { default: StarterKit } = await import("@tiptap/starter-kit");
const { isSlashMenuOpen, registerSlashMenu, slashItems } = await import(
	"./slash-menu"
);
const { Subpage } = await import("./subpage");
const { GhostText } = await import("./ghost-text");
const store = await import("../lib/store");

function makeEditor(): InstanceType<typeof Editor> {
	const element = domDocument.createElement("div");
	domDocument.body.appendChild(element);
	return new Editor({
		element,
		extensions: [StarterKit, Subpage, GhostText],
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

async function typeSlash(editor: InstanceType<typeof Editor>) {
	editor.commands.focus();
	editor.commands.insertContentAt(
		{ from: editor.state.selection.from, to: editor.state.selection.from },
		"/",
	);
	await new Promise((resolve) => setTimeout(resolve, 50));
}

function keydown(editor: InstanceType<typeof Editor>, key: string): boolean {
	return editor.view.dom.dispatchEvent(
		new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
	);
}

test("typing / opens the slash menu popup with items", async () => {
	const editor = makeEditor();
	registerSlashMenu(editor, "home");
	await typeSlash(editor);
	const popup = domDocument.querySelector(".slash-menu");
	expect(popup).not.toBeNull();
	expect(popup?.querySelectorAll(".slash-item")).toHaveLength(
		slashItems("home").length,
	);
	expect(isSlashMenuOpen()).toBe(true);
	editor.destroy();
	expect(domDocument.querySelector(".slash-menu")).toBeNull();
	expect(isSlashMenuOpen()).toBe(false);
});

test("typing /query filters the popup, arrows move, enter applies", async () => {
	const editor = makeEditor();
	registerSlashMenu(editor, "home");
	await typeSlash(editor);
	editor.commands.insertContentAt(
		{ from: editor.state.selection.from, to: editor.state.selection.from },
		"head",
	);
	await new Promise((resolve) => setTimeout(resolve, 50));
	const popup = domDocument.querySelector(".slash-menu");
	expect(popup).not.toBeNull();
	expect(popup?.querySelectorAll(".slash-item")).toHaveLength(3);

	keydown(editor, "ArrowDown");
	expect(popup?.querySelectorAll(".slash-item.active")[0]?.textContent).toBe(
		"Heading 2",
	);

	keydown(editor, "Enter");
	await new Promise((resolve) => setTimeout(resolve, 50));
	expect(editor.isActive("heading", { level: 2 })).toBe(true);
	expect(editor.getText().trim()).toBe("");
	expect(domDocument.querySelector(".slash-menu")).toBeNull();
	editor.destroy();
});

test("escape closes the menu without leaking to window listeners", async () => {
	const editor = makeEditor();
	registerSlashMenu(editor, "home");
	await typeSlash(editor);
	expect(isSlashMenuOpen()).toBe(true);

	let sawOpenAtWindow = false;
	const onWindowKeyDown = () => {
		sawOpenAtWindow = isSlashMenuOpen();
	};
	domWindow.addEventListener("keydown", onWindowKeyDown, true);
	keydown(editor, "Escape");
	domWindow.removeEventListener("keydown", onWindowKeyDown, true);

	expect(domDocument.querySelector(".slash-menu")).toBeNull();
	expect(isSlashMenuOpen()).toBe(false);
	expect(sawOpenAtWindow).toBe(true);
	editor.destroy();
});

test("ghost text only shows in the empty block with the cursor", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{ type: "paragraph" },
			{ type: "heading", attrs: { level: 1 } },
			{ type: "heading", attrs: { level: 3 } },
			{
				type: "bulletList",
				content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
			},
			{
				type: "orderedList",
				content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
			},
		],
	});
	const dom = editor.view.dom;
	const positions: number[] = [];
	editor.state.doc.descendants((node, pos) => {
		if (node.isTextblock && node.content.size === 0) positions.push(pos + 1);
	});
	expect(positions.length).toBeGreaterThanOrEqual(5);
	const [pPos, h1Pos, , ulPos] = positions as [number, number, number, number];

	editor.commands.setTextSelection(pPos);
	expect(dom.querySelector("p")?.getAttribute("data-ghost")).toBe(
		"Press / to insert blocks",
	);
	expect(dom.querySelector("h1")?.hasAttribute("data-ghost")).toBe(false);
	expect(dom.querySelector("h3")?.hasAttribute("data-ghost")).toBe(false);
	expect(dom.querySelector("ul li p")?.hasAttribute("data-ghost")).toBe(false);
	expect(dom.querySelector("ol li p")?.hasAttribute("data-ghost")).toBe(false);

	editor.commands.setTextSelection(h1Pos);
	expect(dom.querySelector("h1")?.getAttribute("data-ghost")).toBe("Heading 1");
	expect(dom.querySelector("p")?.hasAttribute("data-ghost")).toBe(false);

	editor.commands.setTextSelection(ulPos);
	expect(dom.querySelector("ul li p")?.getAttribute("data-ghost")).toBe("List");
	expect(dom.querySelector("ol li p")?.hasAttribute("data-ghost")).toBe(false);

	editor.commands.setTextSelection(pPos);
	editor.commands.insertContent("Hi");
	expect(dom.querySelector("p")?.hasAttribute("data-ghost")).toBe(false);

	editor.commands.deleteRange({ from: pPos, to: pPos + 2 });
	expect(dom.querySelector("p")?.getAttribute("data-ghost")).toBe(
		"Press / to insert blocks",
	);
	editor.destroy();
});

test("subpage slash action creates a page and inserts a reference", () => {
	const editor = makeEditor();
	registerSlashMenu(editor, "home");
	const subpageItem = slashItems("home").find((item) => item.id === "subpage");
	expect(subpageItem).toBeDefined();
	subpageItem?.action(editor);
	const json = JSON.stringify(editor.getJSON());
	expect(json).toContain('"subpage"');
	const doc = JSON.parse(json);
	const slug = doc.content[0].attrs.slug;
	expect(store.getDoc(slug)).toBeDefined();
	expect(store.getTitle(slug)).toBe("Untitled");
	expect(doc.content[1]).toEqual({ type: "paragraph" });
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	editor.destroy();
});
