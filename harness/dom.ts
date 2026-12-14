import type { Editor, JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Window } from "happy-dom";

let installed = false;

export function installDom(): void {
	if (installed) return;
	installed = true;
	const domWindow = new Window({
		url: "http://localhost/",
	}) as unknown as Window & typeof globalThis;
	const domDocument = domWindow.document as unknown as Document;
	const globals: Record<string, unknown> = {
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
	};
	for (const [key, value] of Object.entries(globals)) {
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
}

export async function makeEditor(
	content: JSONContent,
	editable = false,
): Promise<Editor> {
	installDom();
	const { Editor: TiptapEditor } = await import("@tiptap/core");
	const { baseExtensions } = await import("../src/lib/extensions");
	const { GhostText } = await import("../src/components/blocks/ghost-text");
	const element = document.createElement("div");
	document.body.appendChild(element);
	return new TiptapEditor({
		element,
		extensions: editable ? [...baseExtensions, GhostText] : baseExtensions,
		content,
		editable,
	});
}

export async function renderDoc(
	doc: JSONContent,
): Promise<{ html: string; text: string }> {
	const editor = await makeEditor(doc);
	try {
		return { html: editor.getHTML(), text: editor.getText() };
	} finally {
		editor.destroy();
	}
}

export function validateDoc(editor: Editor, doc: JSONContent): void {
	const node = editor.schema.nodeFromJSON(doc);
	if (node.type !== editor.schema.topNodeType) {
		throw new Error(`expected "${editor.schema.topNodeType.name}" at the root`);
	}
	const visit = (current: PMNode): void => {
		if (!current.type.validContent(current.content)) {
			throw new Error(`invalid content inside "${current.type.name}"`);
		}
		current.forEach(visit);
	};
	visit(node);
}
