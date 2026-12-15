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
const { Subpage } = await import("./blocks/subpage");
const { Text } = await import("./blocks/text");
const { Header } = await import("./blocks/header");
const { ListItem } = await import("./blocks/list");
const { Divider } = await import("./blocks/divider");
const { GhostText } = await import("./blocks/ghost-text");
const { Block } = await import("./blocks/block");
const { mergeAdjacentLists } = await import("../lib/extensions");
const store = await import("../lib/store");
const { insertBlockAtTop } = await import("../lib/editor");

function makeEditor(): InstanceType<typeof Editor> {
	const element = domDocument.createElement("div");
	domDocument.body.appendChild(element);
	return new Editor({
		element,
		extensions: [
			StarterKit.configure({
				paragraph: false,
				heading: false,
				listItem: false,
				horizontalRule: false,
			}),
			Text,
			Header,
			ListItem,
			Divider,
			Subpage,
			GhostText,
			mergeAdjacentLists,
		],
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

test("list items can hold a subpage as their content", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [{ type: "subpage", attrs: { slug: "home" } }],
					},
				],
			},
		],
	});
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(doc.content[0].content[0].content[0]).toEqual({
		type: "subpage",
		attrs: { slug: "home" },
	});
	editor.destroy();
});

test("subpage slash action inside a list item gives the caret line its own item", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [
							{
								type: "paragraph",
								content: [{ type: "text", text: "one" }],
							},
						],
					},
					{ type: "listItem", content: [{ type: "paragraph" }] },
				],
			},
		],
	});
	registerSlashMenu(editor, "home");
	const positions: number[] = [];
	editor.state.doc.descendants((node, pos, parent) => {
		if (
			parent?.type.name === "listItem" &&
			node.isTextblock &&
			node.content.size === 0
		) {
			positions.push(pos + 1);
		}
	});
	expect(positions).toHaveLength(1);
	const [emptyItemPos] = positions as [number];
	editor.commands.setTextSelection(emptyItemPos);
	const subpageItem = slashItems("home").find((item) => item.id === "subpage");
	subpageItem?.action(editor);
	const items = JSON.parse(JSON.stringify(editor.getJSON())).content[0].content;
	expect(items).toHaveLength(3);
	expect(items[0].content[0].content).toEqual([{ type: "text", text: "one" }]);
	expect(items[1].content[0]).toMatchObject({ type: "subpage" });
	expect(items[2].content).toEqual([
		{ type: "paragraph", attrs: { indent: 0 } },
	]);
	expect(editor.state.selection.$from.node(-1).type.name).toBe("listItem");
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	editor.destroy();
});

test("Enter inside an empty list item that follows another item adds an item", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [{ type: "subpage", attrs: { slug: "home" } }],
					},
					{ type: "listItem", content: [{ type: "paragraph" }] },
				],
			},
		],
	});
	let cursorPos = -1;
	editor.state.doc.descendants((node, pos, parent) => {
		if (
			parent?.type.name === "listItem" &&
			node.isTextblock &&
			node.content.size === 0
		) {
			cursorPos = pos + 1;
		}
	});
	editor.commands.setTextSelection(cursorPos);
	keydown(editor, "Enter");
	const items = JSON.parse(JSON.stringify(editor.getJSON())).content[0].content;
	expect(items).toHaveLength(3);
	expect(items[2].content).toEqual([
		{ type: "paragraph", attrs: { indent: 0 } },
	]);
	expect(editor.state.selection.$from.node(-1).type.name).toBe("listItem");
	editor.destroy();
});

test("Enter inside a subpage list item creates a new list item below it", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [
							{ type: "subpage", attrs: { slug: "home" } },
							{ type: "paragraph" },
						],
					},
				],
			},
		],
	});
	let cursorPos = -1;
	editor.state.doc.descendants((node, pos, parent) => {
		if (
			parent?.type.name === "listItem" &&
			node.isTextblock &&
			node.content.size === 0
		) {
			cursorPos = pos + 1;
		}
	});
	editor.commands.setTextSelection(cursorPos);
	keydown(editor, "Enter");
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	const items = doc.content[0].content;
	expect(items).toHaveLength(2);
	expect(items[0].content[0]).toMatchObject({ type: "subpage" });
	expect(items[1].content).toEqual([
		{ type: "paragraph", attrs: { indent: 0 } },
	]);
	expect(editor.state.selection.$from.node(-1).type.name).toBe("listItem");
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	editor.destroy();
});

test("ghost text uses the block's ghostText property", () => {
	const Note = Block.extend({
		name: "note",
		content: "inline*",
		ghostText: "Write a note",
		parseHTML() {
			return [{ tag: "aside" }];
		},
		renderHTML({ HTMLAttributes }) {
			return ["aside", HTMLAttributes, 0];
		},
	});
	const element = domDocument.createElement("div");
	domDocument.body.appendChild(element);
	const editor = new Editor({
		element,
		extensions: [
			StarterKit.configure({
				paragraph: false,
				heading: false,
				listItem: false,
				horizontalRule: false,
			}),
			Text,
			Header,
			ListItem,
			Divider,
			Subpage,
			Note,
			GhostText,
		],
		content: { type: "doc", content: [{ type: "note" }] },
	});
	editor.commands.setTextSelection(1);
	expect(
		editor.view.dom.querySelector("aside")?.getAttribute("data-ghost"),
	).toBe("Write a note");
	editor.destroy();
});

test("insertBlockAtTop pushes existing blocks down and puts the cursor in the new block", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "heading",
				attrs: { level: 1 },
				content: [{ type: "text", text: "Old top" }],
			},
			{ type: "paragraph" },
		],
	});
	insertBlockAtTop(editor);
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(doc.content[0]).toEqual({ type: "paragraph", attrs: { indent: 0 } });
	expect(doc.content[1].type).toBe("heading");
	expect(doc.content[1].content[0].text).toBe("Old top");
	expect(doc.content[2].type).toBe("paragraph");
	expect(editor.state.selection.from).toBe(1);
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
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
	expect(doc.content[1]).toEqual({ type: "paragraph", attrs: { indent: 0 } });
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	editor.destroy();
});

function orderedItem(text: string) {
	return {
		type: "listItem",
		content: [{ type: "paragraph", content: [{ type: "text", text }] }],
	};
}

test("deleting a block between two ordered lists merges them and renumbers", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "orderedList",
				attrs: { start: 5 },
				content: [orderedItem("one"), orderedItem("two")],
			},
			{ type: "paragraph", content: [{ type: "text", text: "middle" }] },
			{
				type: "orderedList",
				attrs: { start: 1 },
				content: [orderedItem("three"), orderedItem("four")],
			},
		],
	});
	let paraPos = -1;
	let paraSize = 0;
	editor.state.doc.forEach((node, pos) => {
		if (node.type.name === "paragraph" && node.textContent === "middle") {
			paraPos = pos;
			paraSize = node.nodeSize;
		}
	});
	editor.commands.setTextSelection(paraPos + 10);
	editor.commands.deleteRange({ from: paraPos, to: paraPos + paraSize });
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	const lists = doc.content.filter(
		(node: { type: string }) => node.type === "orderedList",
	);
	expect(lists).toHaveLength(1);
	expect(lists[0].attrs.start).toBe(5);
	expect(
		lists[0].content.map(
			(item: { content: { content: { text: string }[] }[] }) =>
				item.content[0]?.content[0]?.text,
		),
	).toEqual(["one", "two", "three", "four"]);
	expect(editor.state.selection.$from.node(-1)?.textContent).toBe("three");
	editor.destroy();
});

test("deleting a block between two bullet lists merges them", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: [orderedItem("a"), orderedItem("b")],
			},
			{ type: "paragraph", content: [{ type: "text", text: "middle" }] },
			{
				type: "bulletList",
				content: [orderedItem("c")],
			},
		],
	});
	let paraPos = -1;
	let paraSize = 0;
	editor.state.doc.forEach((node, pos) => {
		if (node.type.name === "paragraph" && node.textContent === "middle") {
			paraPos = pos;
			paraSize = node.nodeSize;
		}
	});
	editor.commands.deleteRange({ from: paraPos, to: paraPos + paraSize });
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	const lists = doc.content.filter(
		(node: { type: string }) => node.type === "bulletList",
	);
	expect(lists).toHaveLength(1);
	expect(lists[0].content).toHaveLength(3);
	editor.destroy();
});

test("a non-deleting change does not merge adjacent lists", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "orderedList",
				content: [orderedItem("one")],
			},
			{ type: "paragraph", content: [{ type: "text", text: "middle" }] },
			{
				type: "orderedList",
				content: [orderedItem("two")],
			},
		],
	});
	let midPos = -1;
	editor.state.doc.forEach((node, pos) => {
		if (node.type.name === "paragraph" && node.textContent === "middle")
			midPos = pos;
	});
	editor.commands.insertContentAt({ from: midPos + 1, to: midPos + 1 }, "x");
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(
		doc.content.filter((node: { type: string }) => node.type === "orderedList"),
	).toHaveLength(2);
	editor.destroy();
});

async function typeListMarker(
	editor: InstanceType<typeof Editor>,
	marker: string,
) {
	editor.commands.focus();
	editor.commands.insertContentAt({ from: 1, to: 1 }, marker, {
		applyInputRules: true,
	});
	await new Promise((resolve) => setTimeout(resolve, 50));
}

test("backspace on an empty bullet list item lifts it back to a text block", async () => {
	const editor = makeEditor();
	await typeListMarker(editor, "- ");
	expect(editor.state.doc.child(0).type.name).toBe("bulletList");
	keydown(editor, "Backspace");
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(doc.content[0].type).toBe("paragraph");
	expect(doc.content[0].content).toBeUndefined();
	expect(editor.view.dom.querySelector("p")?.getAttribute("data-ghost")).toBe(
		"Press / to insert blocks",
	);
	editor.destroy();
});

test("backspace on an empty numbered list item lifts it back to a text block", async () => {
	const editor = makeEditor();
	await typeListMarker(editor, "1. ");
	expect(editor.state.doc.child(0).type.name).toBe("orderedList");
	keydown(editor, "Backspace");
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(doc.content[0].type).toBe("paragraph");
	expect(doc.content[0].content).toBeUndefined();
	editor.destroy();
});

test("backspace on a non-empty list item does not lift it out of the list", () => {
	const editor = makeEditor();
	editor.commands.setContent({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: [{ type: "listItem", content: [orderedItem("hi")] }],
			},
		],
	});
	editor.commands.setTextSelection(5);
	keydown(editor, "Backspace");
	const doc = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(doc.content[0].type).toBe("bulletList");
	editor.destroy();
});
