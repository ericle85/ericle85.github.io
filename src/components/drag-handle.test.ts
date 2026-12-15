import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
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
	Text: domWindow.Text,
	DocumentFragment: domWindow.DocumentFragment,
	DOMRect: domWindow.DOMRect,
	Node: domWindow.Node,
	Event: domWindow.Event,
	MouseEvent: domWindow.MouseEvent,
})) {
	Object.defineProperty(globalThis, key, {
		value,
		configurable: true,
		writable: true,
	});
}

const { Editor } = await import("@tiptap/core");
const { default: StarterKit } = await import("@tiptap/starter-kit");
const {
	moveBlock,
	moveBlockMergingLists,
	moveListItem,
	moveListItemToNewList,
	registerDragHandle,
	splitListAt,
} = await import("./drag-handle");
const { Text } = await import("./blocks/text");
const { Header } = await import("./blocks/header");
const { ListItem } = await import("./blocks/list");
const { Divider } = await import("./blocks/divider");
const { Subpage } = await import("./blocks/subpage");

function makeEditor(content: object): InstanceType<typeof Editor> {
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
		],
		content,
	});
}

function textDoc(...texts: string[]) {
	return {
		type: "doc",
		content: texts.map((text) => ({
			type: "paragraph",
			content: [{ type: "text", text }],
		})),
	};
}

function types(editor: InstanceType<typeof Editor>): string[] {
	return JSON.parse(JSON.stringify(editor.getJSON())).content.map(
		(node: { type: string }) => node.type,
	);
}

function texts(editor: InstanceType<typeof Editor>): string[] {
	return JSON.parse(JSON.stringify(editor.getJSON())).content.map(
		(node: { content?: { text?: string }[] }) => node.content?.[0]?.text ?? "",
	);
}

test("moveBlock moves a block down and up", () => {
	const editor = makeEditor(textDoc("a", "b", "c"));
	expect(moveBlock(editor, 0, 2)).toBe(true);
	expect(texts(editor)).toEqual(["b", "a", "c"]);
	expect(moveBlock(editor, 2, 0)).toBe(true);
	expect(texts(editor)).toEqual(["c", "b", "a"]);
	editor.destroy();
});

test("moveBlock is a no-op for the same slot and returns false", () => {
	const editor = makeEditor(textDoc("a", "b", "c"));
	expect(moveBlock(editor, 1, 1)).toBe(false);
	expect(moveBlock(editor, 1, 2)).toBe(false);
	expect(moveBlock(editor, -1, 0)).toBe(false);
	expect(moveBlock(editor, 3, 0)).toBe(false);
	expect(texts(editor)).toEqual(["a", "b", "c"]);
	editor.destroy();
});

test("moveBlock handles mixed block sizes including lists", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "intro" }] },
			{
				type: "bulletList",
				content: [
					{ type: "listItem", content: [{ type: "paragraph" }] },
					{ type: "listItem", content: [{ type: "paragraph" }] },
				],
			},
			{ type: "horizontalRule" },
			{ type: "paragraph", content: [{ type: "text", text: "outro" }] },
		],
	});
	expect(moveBlock(editor, 0, 3)).toBe(true);
	expect(types(editor)).toEqual([
		"bulletList",
		"horizontalRule",
		"paragraph",
		"paragraph",
	]);
	expect(texts(editor)).toEqual(["", "", "intro", "outro"]);
	expect(moveBlock(editor, 3, 0)).toBe(true);
	expect(types(editor)).toEqual([
		"paragraph",
		"bulletList",
		"horizontalRule",
		"paragraph",
	]);
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	editor.destroy();
});

test("moveBlock places the cursor inside the moved block", () => {
	const editor = makeEditor(textDoc("a", "b", "c"));
	moveBlock(editor, 2, 0);
	expect(editor.state.selection.$from.parent.textContent).toBe("c");
	editor.destroy();
});

test("moveBlock does not append a trailing paragraph when the move ends on a non-paragraph", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{
				type: "heading",
				attrs: { level: 1 },
				content: [{ type: "text", text: "Eric Le" }],
			},
			{ type: "paragraph", content: [{ type: "text", text: "Hello World" }] },
		],
	});
	moveBlock(editor, 1, 0);
	expect(texts(editor)).toEqual(["Hello World", "Eric Le"]);
	expect(types(editor)).toEqual(["paragraph", "heading"]);
	editor.destroy();
});

function bulletListDoc(...lists: string[][]) {
	return {
		type: "doc",
		content: lists.map((items) => ({
			type: "bulletList",
			content: items.map((text) => ({
				type: "listItem",
				content: [{ type: "paragraph", content: [{ type: "text", text }] }],
			})),
		})),
	};
}

function itemPos(editor: InstanceType<typeof Editor>, index: number): number {
	const all: number[] = [];
	editor.state.doc.forEach((node, pos) => {
		if (node.type.name !== "bulletList" && node.type.name !== "orderedList")
			return;
		node.forEach((_item, offset) => {
			all.push(pos + 1 + offset);
		});
	});
	return all[index] as number;
}

function itemTexts(editor: InstanceType<typeof Editor>): string[] {
	const out: string[] = [];
	editor.state.doc.forEach((list) => {
		if (list.type.name !== "bulletList" && list.type.name !== "orderedList")
			return;
		list.forEach((item) => {
			let text = "";
			item.descendants((node) => {
				if (node.isText) text += node.text;
			});
			out.push(text);
		});
	});
	return out;
}

function blockEl(
	editor: InstanceType<typeof Editor>,
	index: number,
): HTMLElement | null {
	return editor.view.dom.children.item(index) as HTMLElement | null;
}

function mouse(target: EventTarget, type: string, clientY: number) {
	target.dispatchEvent(
		new MouseEvent(type, {
			bubbles: true,
			cancelable: true,
			clientY,
		}),
	);
}

test("drag handle shows on hover and reorders blocks on drop", () => {
	const editor = makeEditor(textDoc("a", "b", "c"));
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const indicator =
			domDocument.querySelector<HTMLDivElement>(".drop-indicator");
		const ghost = domDocument.querySelector<HTMLDivElement>(".drag-ghost");
		expect(handle).not.toBeNull();
		expect(handle?.style.display).toBe("none");

		mouse(editor.view.dom, "mousemove", 0);
		expect(handle?.style.display).toBe("block");
		expect(blockEl(editor, 0)?.classList.contains("dragging")).toBe(false);

		handle?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
		);
		expect(handle?.style.display).toBe("none");
		expect(blockEl(editor, 0)?.classList.contains("dragging")).toBe(true);
		expect(indicator?.style.display).toBe("none");
		expect(ghost?.style.display).toBe("block");
		expect(ghost?.textContent).toBe("a");

		mouse(domDocument, "mousemove", 5);
		expect(indicator?.style.display).toBe("block");
		expect(ghost?.style.left).not.toBe("");

		mouse(domDocument, "mouseup", 5);
		expect(texts(editor)).toEqual(["b", "c", "a"]);
		expect(blockEl(editor, 0)?.classList.contains("dragging")).toBe(false);
		expect(indicator?.style.display).toBe("none");
		expect(ghost?.style.display).toBe("none");

		cleanup();
		expect(domDocument.querySelector(".drag-handle")).toBeNull();
		expect(domDocument.querySelector(".drop-indicator")).toBeNull();
		expect(domDocument.querySelector(".drag-ghost")).toBeNull();
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("drag ghost renders the block with no margins so it sits exactly at the cursor", () => {
	const style = domDocument.createElement("style");
	style.textContent = readFileSync(
		new URL("../styles.css", import.meta.url),
		"utf8",
	);
	style.textContent += "\n.ProseMirror { position: relative; }";
	domDocument.head.appendChild(style);

	const editor = makeEditor({
		type: "doc",
		content: [
			{
				type: "heading",
				attrs: { level: 1 },
				content: [{ type: "text", text: "Title" }],
			},
		],
	});
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const ghost = domDocument.querySelector<HTMLDivElement>(".drag-ghost");
		mouse(editor.view.dom, "mousemove", 0);
		handle?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
		);
		const child = ghost?.firstElementChild;
		expect(child?.tagName).toBe("H1");
		const computed = domWindow.getComputedStyle(child as Element);
		expect(computed.marginTop).toBe("0px");
		expect(computed.marginBottom).toBe("0px");
		expect(domWindow.getComputedStyle(ghost as Element).position).toBe("fixed");
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("drag ghost lifts the block pixel-identically and keeps the grab offset", () => {
	const editor = makeEditor(textDoc("a", "b", "c"));
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const ghost = domDocument.querySelector<HTMLDivElement>(".drag-ghost");
		const block = blockEl(editor, 0);
		if (!block) throw new Error("expected the first block");
		block.getBoundingClientRect = () =>
			({
				left: 100,
				top: 50,
				right: 800,
				bottom: 90,
				width: 700,
				height: 40,
			}) as DOMRect;
		mouse(editor.view.dom, "mousemove", 0);
		handle?.dispatchEvent(
			new MouseEvent("mousedown", {
				bubbles: true,
				cancelable: true,
				clientX: 130,
				clientY: 70,
			}),
		);
		expect(ghost?.style.left).toBe("100px");
		expect(ghost?.style.top).toBe("50px");
		domDocument.dispatchEvent(
			new MouseEvent("mousemove", {
				bubbles: true,
				cancelable: true,
				clientX: 230,
				clientY: 170,
			}),
		);
		expect(ghost?.style.left).toBe("200px");
		expect(ghost?.style.top).toBe("150px");
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("drop indicator only shows when the drop would move the block", () => {
	const editor = makeEditor(textDoc("a", "b", "c"));
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const indicator =
			domDocument.querySelector<HTMLDivElement>(".drop-indicator");
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const rects = [
			{ top: 0, bottom: 40 },
			{ top: 40, bottom: 80 },
			{ top: 80, bottom: 120 },
		];
		Array.from(editor.view.dom.children).forEach((el, i) => {
			const rect = rects[i];
			if (!rect) return;
			const { top, bottom } = rect;
			(el as HTMLElement).getBoundingClientRect = () =>
				({
					left: 0,
					right: 100,
					top,
					bottom,
					width: 100,
					height: bottom - top,
				}) as DOMRect;
		});
		mouse(editor.view.dom, "mousemove", 0);
		handle?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
		);
		expect(indicator?.style.display).toBe("none");

		const move = (y: number) =>
			domDocument.dispatchEvent(
				new MouseEvent("mousemove", {
					bubbles: true,
					cancelable: true,
					clientY: y,
				}),
			);
		move(20);
		expect(indicator?.style.display).toBe("none");
		move(50);
		expect(indicator?.style.display).toBe("none");
		move(100);
		expect(indicator?.style.display).toBe("block");
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("moveListItem reorders items within a list", () => {
	const editor = makeEditor(bulletListDoc(["a", "b", "c"]));
	expect(
		moveListItem(editor, itemPos(editor, 0), itemPos(editor, 2), true),
	).toBe(true);
	expect(itemTexts(editor)).toEqual(["b", "c", "a"]);
	expect(
		moveListItem(editor, itemPos(editor, 0), itemPos(editor, 2), true),
	).toBe(true);
	expect(itemTexts(editor)).toEqual(["c", "a", "b"]);
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	editor.destroy();
});

test("moveListItem moves an item into another list of the same type", () => {
	const editor = makeEditor(bulletListDoc(["a", "b"], ["x", "y"]));
	expect(
		moveListItem(editor, itemPos(editor, 0), itemPos(editor, 3), true),
	).toBe(true);
	const texts = itemTexts(editor);
	expect(texts).toEqual(["b", "x", "y", "a"]);
	const listCount = JSON.parse(JSON.stringify(editor.getJSON())).content.filter(
		(node: { type: string }) => node.type === "bulletList",
	).length;
	expect(listCount).toBe(2);
	editor.destroy();
});

test("moveListItem removes a list left empty by the move", () => {
	const editor = makeEditor(bulletListDoc(["a"], ["x", "y"]));
	expect(
		moveListItem(editor, itemPos(editor, 0), itemPos(editor, 2), true),
	).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content).toHaveLength(1);
	expect(json.content[0].type).toBe("bulletList");
	expect(itemTexts(editor)).toEqual(["x", "y", "a"]);
	editor.destroy();
});

test("moving a list item carries its nested list with it", () => {
	const editor = makeEditor({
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
								content: [{ type: "text", text: "parent" }],
							},
							{
								type: "bulletList",
								content: [
									{
										type: "listItem",
										content: [
											{
												type: "paragraph",
												content: [{ type: "text", text: "child" }],
											},
										],
									},
								],
							},
						],
					},
					{
						type: "listItem",
						content: [
							{
								type: "paragraph",
								content: [{ type: "text", text: "sibling" }],
							},
						],
					},
				],
			},
		],
	});
	expect(
		moveListItem(editor, itemPos(editor, 1), itemPos(editor, 0), false),
	).toBe(true);
	const list = JSON.parse(JSON.stringify(editor.getJSON())).content[0];
	const first = list.content[0].content[0].content[0].text;
	expect(first).toBe("sibling");
	expect(list.content[1].content[1].type).toBe("bulletList");
	expect(list.content[1].content[1].content[0].content[0].content[0].text).toBe(
		"child",
	);
	editor.destroy();
});

test("moveListItemToNewList extracts an item into a new list of the same type", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "para" }] },
			{
				type: "bulletList",
				content: ["a", "b", "c"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "tail" }] },
		],
	});
	expect(moveListItemToNewList(editor, itemPos(editor, 1), 2)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"paragraph",
		"bulletList",
		"bulletList",
		"paragraph",
	]);
	expect(
		json.content[1].content.map(
			(item: { content: { content: { text?: string }[] }[] }) =>
				item.content[0]?.content[0]?.text ?? "",
		),
	).toEqual(["a", "c"]);
	expect(json.content[2].content[0].content[0].content[0].text).toBe("b");
	editor.destroy();
});

test("moveListItemToNewList removes the source list when the move empties it", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "para" }] },
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [
							{ type: "paragraph", content: [{ type: "text", text: "only" }] },
						],
					},
				],
			},
			{ type: "paragraph", content: [{ type: "text", text: "tail" }] },
		],
	});
	expect(moveListItemToNewList(editor, itemPos(editor, 0), 3)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"paragraph",
		"paragraph",
		"bulletList",
	]);
	expect(json.content[2].content[0].content[0].content[0].text).toBe("only");
	editor.destroy();
});

test("moveListItemToNewList carries nested blocks with the extracted item", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "para" }] },
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [
							{
								type: "paragraph",
								content: [{ type: "text", text: "parent" }],
							},
							{
								type: "bulletList",
								content: [
									{
										type: "listItem",
										content: [
											{
												type: "paragraph",
												content: [{ type: "text", text: "child" }],
											},
										],
									},
								],
							},
						],
					},
					{
						type: "listItem",
						content: [
							{
								type: "paragraph",
								content: [{ type: "text", text: "sibling" }],
							},
						],
					},
				],
			},
		],
	});
	expect(moveListItemToNewList(editor, itemPos(editor, 0), 2)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"paragraph",
		"bulletList",
		"bulletList",
	]);
	expect(
		json.content[1].content.map(
			(item: { content: { content: { text?: string }[] }[] }) =>
				item.content[0]?.content[0]?.text ?? "",
		),
	).toEqual(["sibling"]);
	const extracted = json.content[2].content[0];
	expect(extracted.content[0].content[0].text).toBe("parent");
	expect(extracted.content[1].type).toBe("bulletList");
	expect(extracted.content[1].content[0].content[0].content[0].text).toBe(
		"child",
	);
	editor.destroy();
});

test("moveListItemToNewList keeps the ordered-list type", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "para" }] },
			{
				type: "orderedList",
				attrs: { start: 1 },
				content: ["one", "two", "three"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
		],
	});
	expect(moveListItemToNewList(editor, itemPos(editor, 1), 2)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"paragraph",
		"orderedList",
		"orderedList",
	]);
	expect(
		json.content[1].content.map(
			(item: { content: { content: { text?: string }[] }[] }) =>
				item.content[0]?.content[0]?.text ?? "",
		),
	).toEqual(["one", "three"]);
	expect(json.content[2].content[0].content[0].content[0].text).toBe("two");
	editor.destroy();
});

test("splitListAt splits a list and inserts the block between the halves", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "top" }] },
			{
				type: "bulletList",
				content: ["a", "b", "c"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "bottom" }] },
		],
	});
	expect(splitListAt(editor, 1, itemPos(editor, 1), 0)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"bulletList",
		"paragraph",
		"bulletList",
		"paragraph",
	]);
	expect(json.content[0].content).toHaveLength(1);
	expect(json.content[2].content).toHaveLength(2);
	expect(itemTexts(editor)).toEqual(["a", "b", "c"]);
	expect(json.content[1].content[0].text).toBe("top");
	expect(json.content[3].content[0].text).toBe("bottom");
	editor.destroy();
});

test("splitListAt works when the dragged block sits after the list", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: ["a", "b", "c"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "tail" }] },
		],
	});
	expect(splitListAt(editor, 0, itemPos(editor, 2), 1)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"bulletList",
		"paragraph",
		"bulletList",
	]);
	expect(json.content[0].content).toHaveLength(2);
	expect(json.content[2].content).toHaveLength(1);
	expect(itemTexts(editor)).toEqual(["a", "b", "c"]);
	editor.destroy();
});

test("splitListAt keeps the original start number in the second half", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "top" }] },
			{
				type: "orderedList",
				attrs: { start: 1 },
				content: ["a", "b", "c", "d"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
		],
	});
	expect(splitListAt(editor, 1, itemPos(editor, 2), 0)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"orderedList",
		"paragraph",
		"orderedList",
	]);
	expect(json.content[0].content).toHaveLength(2);
	expect(json.content[2].content).toHaveLength(2);
	expect(json.content[0].attrs.start).toBe(1);
	expect(json.content[2].attrs.start).toBe(1);
	editor.destroy();
});

test("splitListAt rejects a split before the first item and non-list targets", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "top" }] },
			{
				type: "bulletList",
				content: ["a", "b"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
		],
	});
	expect(splitListAt(editor, 1, itemPos(editor, 0), 0)).toBe(false);
	expect(splitListAt(editor, 0, itemPos(editor, 0), 1)).toBe(false);
	editor.destroy();
});

test("dragging a bullet away from its list starts a new list", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: ["a", "b"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "tail" }] },
		],
	});
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const indicator =
			domDocument.querySelector<HTMLDivElement>(".drop-indicator");
		const items = Array.from(editor.view.dom.querySelectorAll("li"));
		const para = editor.view.dom.children.item(1) as HTMLElement | null;
		const setRect = (
			el: Element | null | undefined,
			top: number,
			bottom: number,
		) => {
			if (!el) return;
			el.getBoundingClientRect = () =>
				({
					left: 0,
					right: 100,
					top,
					bottom,
					width: 100,
					height: bottom - top,
				}) as DOMRect;
		};
		setRect(items[0], 0, 30);
		setRect(items[1], 30, 60);
		setRect(para, 60, 90);

		mouse(editor.view.dom, "mousemove", 0);
		expect(handle?.style.display).toBe("block");
		handle?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
		);
		expect(items[0]?.classList.contains("dragging")).toBe(true);

		mouse(domDocument, "mousemove", 100);
		expect(indicator?.style.display).toBe("block");

		mouse(domDocument, "mouseup", 100);
		const json = JSON.parse(JSON.stringify(editor.getJSON()));
		expect(json.content.map((node: { type: string }) => node.type)).toEqual([
			"bulletList",
			"paragraph",
			"bulletList",
		]);
		expect(
			json.content[0].content.map(
				(item: { content: { content: { text?: string }[] }[] }) =>
					item.content[0]?.content[0]?.text ?? "",
			),
		).toEqual(["b"]);
		expect(json.content[2].content[0].content[0].content[0].text).toBe("a");
		expect(items[0]?.classList.contains("dragging")).toBe(false);
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("drag handle treats each bullet as its own block and reorders on drop", () => {
	const editor = makeEditor(bulletListDoc(["a", "b", "c"]));
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const indicator =
			domDocument.querySelector<HTMLDivElement>(".drop-indicator");
		const items = Array.from(editor.view.dom.querySelectorAll("li"));

		mouse(editor.view.dom, "mousemove", 0);
		expect(handle?.style.display).toBe("block");

		handle?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
		);
		expect(items[0]?.classList.contains("dragging")).toBe(true);
		expect(indicator?.style.display).toBe("none");

		mouse(domDocument, "mousemove", 100);
		expect(indicator?.style.display).toBe("block");

		mouse(domDocument, "mouseup", 100);
		expect(itemTexts(editor)).toEqual(["b", "c", "a"]);
		expect(items[0]?.classList.contains("dragging")).toBe(false);
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("dropping a block inside a list splits the list", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "para" }] },
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [
							{ type: "paragraph", content: [{ type: "text", text: "a" }] },
						],
					},
					{
						type: "listItem",
						content: [
							{ type: "paragraph", content: [{ type: "text", text: "b" }] },
						],
					},
				],
			},
		],
	});
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const indicator =
			domDocument.querySelector<HTMLDivElement>(".drop-indicator");
		const rects: [number, number][] = [
			[0, 40],
			[40, 80],
			[80, 120],
		];
		const targets: HTMLElement[] = [
			editor.view.dom.children.item(0) as HTMLElement,
			...Array.from(editor.view.dom.querySelectorAll("li")),
		];
		targets.forEach((el, i) => {
			const rect = rects[i];
			if (!rect) return;
			const [top, bottom] = rect;
			el.getBoundingClientRect = () =>
				({
					left: 0,
					right: 100,
					top,
					bottom,
					width: 100,
					height: bottom - top,
				}) as DOMRect;
		});

		mouse(editor.view.dom, "mousemove", 0);
		expect(handle?.style.display).toBe("block");
		handle?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
		);

		const move = (y: number) =>
			domDocument.dispatchEvent(
				new MouseEvent("mousemove", {
					bubbles: true,
					cancelable: true,
					clientY: y,
				}),
			);
		move(100);
		expect(indicator?.style.display).toBe("block");

		mouse(domDocument, "mouseup", 100);
		expect(types(editor)).toEqual(["bulletList", "paragraph", "bulletList"]);
		expect(itemTexts(editor)).toEqual(["a", "b"]);
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("moveBlockMergingLists merges the lists a moved block separated", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "top" }] },
			{
				type: "bulletList",
				content: ["a", "b"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "mid" }] },
			{
				type: "bulletList",
				content: ["c", "d"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
		],
	});
	expect(moveBlockMergingLists(editor, 2, 0)).toBe(true);
	expect(types(editor)).toEqual(["paragraph", "paragraph", "bulletList"]);
	expect(texts(editor)).toEqual(["mid", "top", ""]);
	expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);
	expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	editor.destroy();
});

test("moveBlockMergingLists merges when the block moves below both lists", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: ["a", "b"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "mid" }] },
			{
				type: "bulletList",
				content: ["c", "d"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "tail" }] },
		],
	});
	expect(moveBlockMergingLists(editor, 1, 3)).toBe(true);
	expect(types(editor)).toEqual(["bulletList", "paragraph", "paragraph"]);
	expect(texts(editor)).toEqual(["", "mid", "tail"]);
	expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);
	editor.destroy();
});

test("moveBlockMergingLists keeps the first list's start number", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{
				type: "orderedList",
				attrs: { start: 5 },
				content: ["a", "b"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
			{ type: "paragraph", content: [{ type: "text", text: "mid" }] },
			{
				type: "orderedList",
				attrs: { start: 1 },
				content: ["c", "d"].map((text) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: [{ type: "text", text }] }],
				})),
			},
		],
	});
	expect(moveBlockMergingLists(editor, 1, 3)).toBe(true);
	const json = JSON.parse(JSON.stringify(editor.getJSON()));
	expect(json.content.map((node: { type: string }) => node.type)).toEqual([
		"orderedList",
		"paragraph",
	]);
	expect(json.content[0].attrs.start).toBe(5);
	expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);
	editor.destroy();
});

test("moveBlockMergingLists moves plainly when no lists are separated", () => {
	const editor = makeEditor(textDoc("a", "b", "c"));
	expect(moveBlockMergingLists(editor, 1, 0)).toBe(true);
	expect(texts(editor)).toEqual(["b", "a", "c"]);
	editor.destroy();

	const mixed = makeEditor({
		type: "doc",
		content: [
			{
				type: "bulletList",
				content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
			},
			{
				type: "heading",
				attrs: { level: 2 },
				content: [{ type: "text", text: "h" }],
			},
			{
				type: "orderedList",
				content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
			},
		],
	});
	expect(moveBlockMergingLists(mixed, 1, 0)).toBe(true);
	expect(types(mixed)).toEqual(["heading", "bulletList", "orderedList"]);
	mixed.destroy();
});

test("dragging a block out from between two lists merges them", () => {
	const editor = makeEditor({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "top" }] },
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [
							{ type: "paragraph", content: [{ type: "text", text: "a" }] },
						],
					},
					{
						type: "listItem",
						content: [
							{ type: "paragraph", content: [{ type: "text", text: "b" }] },
						],
					},
				],
			},
			{ type: "paragraph", content: [{ type: "text", text: "mid" }] },
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [
							{ type: "paragraph", content: [{ type: "text", text: "c" }] },
						],
					},
					{
						type: "listItem",
						content: [
							{ type: "paragraph", content: [{ type: "text", text: "d" }] },
						],
					},
				],
			},
		],
	});
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		const indicator =
			domDocument.querySelector<HTMLDivElement>(".drop-indicator");
		const rects: [number, number][] = [
			[0, 40],
			[40, 80],
			[80, 120],
			[120, 160],
			[160, 200],
			[200, 240],
		];
		const lis = Array.from(
			editor.view.dom.querySelectorAll("li"),
		) as HTMLElement[];
		const targets: HTMLElement[] = [
			editor.view.dom.children.item(0) as HTMLElement,
			lis[0] as HTMLElement,
			lis[1] as HTMLElement,
			editor.view.dom.children.item(2) as HTMLElement,
			lis[2] as HTMLElement,
			lis[3] as HTMLElement,
		];
		targets.forEach((el, i) => {
			const rect = rects[i];
			if (!rect) return;
			const [top, bottom] = rect;
			el.getBoundingClientRect = () =>
				({
					left: 0,
					right: 100,
					top,
					bottom,
					width: 100,
					height: bottom - top,
				}) as DOMRect;
		});
		editor.view.dom.getBoundingClientRect = () =>
			({
				left: 0,
				right: 100,
				top: 0,
				bottom: 300,
				width: 100,
				height: 300,
			}) as DOMRect;

		mouse(editor.view.dom, "mousemove", 140);
		expect(handle?.style.display).toBe("block");
		handle?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
		);

		mouse(domDocument, "mousemove", 10);
		expect(indicator?.style.display).toBe("block");

		mouse(domDocument, "mouseup", 10);
		expect(types(editor)).toEqual(["paragraph", "paragraph", "bulletList"]);
		expect(texts(editor)).toEqual(["mid", "top", ""]);
		expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);
	} finally {
		cleanup?.();
		editor.destroy();
	}
});

test("drag handle hides when the pointer leaves the editor band", () => {
	const editor = makeEditor(textDoc("a", "b"));
	let cleanup: (() => void) | undefined;
	try {
		cleanup = registerDragHandle(editor);
		const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
		mouse(domDocument, "mousemove", 0);
		expect(handle?.style.display).toBe("block");
		mouse(domDocument, "mousemove", 50);
		expect(handle?.style.display).toBe("none");
	} finally {
		cleanup?.();
		editor.destroy();
	}
});
