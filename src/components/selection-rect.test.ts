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
const { registerSelectionRect } = await import("./selection-rect");
const { Text } = await import("./blocks/text");
const { Header } = await import("./blocks/header");
const { ListItem } = await import("./blocks/list");
const { Divider } = await import("./blocks/divider");
const { Subpage } = await import("./blocks/subpage");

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
		],
		content: {
			type: "doc",
			content: ["a", "b", "c"].map((text) => ({
				type: "paragraph",
				content: [{ type: "text", text }],
			})),
		},
	});
}

function fakeRects(editor: InstanceType<typeof Editor>) {
	const children = Array.from(editor.view.dom.children);
	children.forEach((child, index) => {
		(child as HTMLElement).getBoundingClientRect = () =>
			({
				left: 0,
				right: 100,
				top: index * 20,
				bottom: index * 20 + 20,
			}) as DOMRect;
	});
	editor.view.dom.getBoundingClientRect = () =>
		({ left: 0, right: 100, top: 0, bottom: 60 }) as DOMRect;
}

function mouse(
	type: string,
	x: number,
	y: number,
	target: EventTarget,
	buttons = 0,
) {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		clientX: x,
		clientY: y,
		buttons,
	});
	target.dispatchEvent(event);
	return event;
}

test("drag from outside highlights intersecting blocks and selects them", () => {
	const editor = makeEditor();
	fakeRects(editor);
	const stop = registerSelectionRect(editor);

	mouse("mousedown", 200, 0, domDocument.body);
	mouse("mousemove", 50, 30, domDocument);
	mouse("mouseup", 50, 30, domDocument);

	const children = Array.from(editor.view.dom.children);
	expect(
		(children[0] as HTMLElement).classList.contains("selected-block"),
	).toBe(true);
	expect(
		(children[1] as HTMLElement).classList.contains("selected-block"),
	).toBe(true);
	expect(
		(children[2] as HTMLElement).classList.contains("selected-block"),
	).toBe(false);
	expect(editor.state.selection.empty).toBe(true);
	const overlay = domDocument.body.querySelector(
		".selection-rect",
	) as HTMLElement;
	expect(overlay.style.display).toBe("none");
	stop();
	editor.destroy();
});

test("plain click outside does not change the selection or highlight", () => {
	const editor = makeEditor();
	fakeRects(editor);
	const stop = registerSelectionRect(editor);

	mouse("mousedown", 200, 0, domDocument.body);
	mouse("mouseup", 200, 0, domDocument);

	const children = Array.from(editor.view.dom.children);
	for (const child of children)
		expect((child as HTMLElement).classList.contains("selected-block")).toBe(
			false,
		);
	expect(editor.state.selection.empty).toBe(true);
	stop();
	editor.destroy();
});

test("mousedown outside a block blurs the editor and clears the caret", () => {
	const editor = makeEditor();
	fakeRects(editor);
	const stop = registerSelectionRect(editor);

	editor.view.dom.focus();
	editor.commands.setTextSelection(2);
	expect(editor.isFocused).toBe(true);

	mouse("mousedown", 200, 0, domDocument.body);
	expect(editor.isFocused).toBe(false);
	expect(domWindow.getSelection()?.rangeCount ?? 0).toBe(0);

	stop();
	editor.destroy();
});

test("rectangle drag inside the editor cancels ProseMirror's drag selection", () => {
	const editor = makeEditor();
	fakeRects(editor);
	const stop = registerSelectionRect(editor);
	const input = (editor.view as unknown as { input: { mouseDown: unknown } }).input;

	mouse("mousedown", 50, 10, editor.view.dom);
	expect(input.mouseDown).not.toBeNull();
	mouse("mousemove", 50, 40, editor.view.dom, 1);
	expect(input.mouseDown).toBeNull();
	mouse("mouseup", 50, 40, editor.view.dom, 1);

	const children = Array.from(editor.view.dom.children);
	expect(
		(children[0] as HTMLElement).classList.contains("selected-block"),
	).toBe(true);
	expect(editor.state.selection.empty).toBe(true);
	stop();
	editor.destroy();
});

test("ending a rectangle collapses a leftover text selection", () => {
	const editor = makeEditor();
	fakeRects(editor);
	const stop = registerSelectionRect(editor);

	editor.commands.setTextSelection({
		from: 1,
		to: editor.state.doc.content.size - 1,
	});
	expect(editor.state.selection.empty).toBe(false);

	mouse("mousedown", 200, 0, domDocument.body);
	mouse("mousemove", 50, 30, domDocument);
	mouse("mouseup", 50, 30, domDocument);

	expect(editor.state.selection.empty).toBe(true);
	stop();
	editor.destroy();
});

test("cleanup removes listeners and overlay", () => {
	const editor = makeEditor();
	const stop = registerSelectionRect(editor);
	expect(domDocument.body.querySelector(".selection-rect")).not.toBeNull();
	stop();
	expect(domDocument.body.querySelector(".selection-rect")).toBeNull();
	editor.destroy();
});

test("drag starting inside the editor selects blocks", () => {
	const editor = makeEditor();
	fakeRects(editor);
	const stop = registerSelectionRect(editor);

	mouse("mousedown", 50, 10, editor.view.dom);
	mouse("mousemove", 50, 40, domDocument);
	mouse("mouseup", 50, 40, domDocument);

	const children = Array.from(editor.view.dom.children);
	expect(
		(children[0] as HTMLElement).classList.contains("selected-block"),
	).toBe(true);
	expect(
		(children[1] as HTMLElement).classList.contains("selected-block"),
	).toBe(true);
	expect(
		(children[2] as HTMLElement).classList.contains("selected-block"),
	).toBe(false);
	expect(editor.state.selection.empty).toBe(true);
	stop();
	editor.destroy();
});
