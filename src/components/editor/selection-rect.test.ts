import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { registerSelectionRect } from "./selection-rect";
import { Text } from "../blocks/text";
import { Header } from "../blocks/header";
import { ListItem } from "../blocks/list";
import { Divider } from "../blocks/divider";
import { Subpage } from "../blocks/subpage";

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
    getSelection: () => domWindow.getSelection(),
})) {
    Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
    });
}

function starterKitConfig() {
    return StarterKit.configure({
        paragraph: false,
        heading: false,
        listItem: false,
        horizontalRule: false,
    });
}

function paragraph(text: string) {
    return {
        type: "paragraph",
        content: [{ type: "text", text }],
    };
}

function docContent() {
    return {
        type: "doc",
        content: ["a", "b", "c"].map(paragraph),
    };
}

function makeEditor(): Editor {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    return new Editor({
        element,
        extensions: [starterKitConfig(), Text, Header, ListItem, Divider, Subpage],
        content: docContent(),
    });
}

function rectFor(index: number): DOMRect {
    return { left: 0, right: 100, top: index * 20, bottom: index * 20 + 20 } as DOMRect;
}

function fakeRects(editor: Editor): void {
    const children = [...editor.view.dom.children];
    for (const [index, child] of children.entries()) {
        (child as HTMLElement).getBoundingClientRect = () => rectFor(index);
    }
    editor.view.dom.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 60 }) as DOMRect;
}

interface MouseOptions {
    type: string;
    x: number;
    y: number;
    target: EventTarget;
    buttons?: number;
}

function mouse(options: MouseOptions): MouseEvent {
    const event = new MouseEvent(options.type, {
        bubbles: true,
        cancelable: true,
        clientX: options.x,
        clientY: options.y,
        buttons: options.buttons ?? 0,
    });
    options.target.dispatchEvent(event);
    return event;
}

test("drag from outside highlights intersecting blocks and selects them", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);

    mouse({ type: "mousedown", x: 200, y: 0, target: domDocument.body });
    mouse({ type: "mousemove", x: 50, y: 30, target: domDocument });
    mouse({ type: "mouseup", x: 50, y: 30, target: domDocument });

    const children = [...editor.view.dom.children];

    expect((children[0] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((children[1] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((children[2] as HTMLElement).classList.contains("selected-block")).toBe(false);
    expect(editor.state.selection.empty).toBe(true);

    const overlay = domDocument.body.querySelector(".selection-rect") as HTMLElement;

    expect(overlay.style.display).toBe("none");

    stop();
    editor.destroy();
});

test("plain click outside does not change the selection or highlight", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);

    mouse({ type: "mousedown", x: 200, y: 0, target: domDocument.body });
    mouse({ type: "mouseup", x: 200, y: 0, target: domDocument });

    const children = [...editor.view.dom.children];
    for (const child of children) {
        expect((child as HTMLElement).classList.contains("selected-block")).toBe(false);
    }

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

    mouse({ type: "mousedown", x: 200, y: 0, target: domDocument.body });

    expect(editor.isFocused).toBe(false);
    expect(domWindow.getSelection()?.rangeCount ?? 0).toBe(0);

    stop();
    editor.destroy();
});

test("rectangle drag inside the editor cancels ProseMirror's drag selection", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);
    const { input } = editor.view as unknown as { input: { mouseDown: unknown } };

    mouse({ type: "mousedown", x: 50, y: 10, target: editor.view.dom });

    expect(input.mouseDown).not.toBeNull();

    mouse({ type: "mousemove", x: 50, y: 40, target: editor.view.dom, buttons: 1 });

    expect(input.mouseDown).toBeNull();

    mouse({ type: "mouseup", x: 50, y: 40, target: editor.view.dom, buttons: 1 });

    const children = [...editor.view.dom.children];

    expect((children[0] as HTMLElement).classList.contains("selected-block")).toBe(true);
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

    mouse({ type: "mousedown", x: 200, y: 0, target: domDocument.body });
    mouse({ type: "mousemove", x: 50, y: 30, target: domDocument });
    mouse({ type: "mouseup", x: 50, y: 30, target: domDocument });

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

    mouse({ type: "mousedown", x: 50, y: 10, target: editor.view.dom });
    mouse({ type: "mousemove", x: 50, y: 40, target: domDocument });
    mouse({ type: "mouseup", x: 50, y: 40, target: domDocument });

    const children = [...editor.view.dom.children];

    expect((children[0] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((children[1] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((children[2] as HTMLElement).classList.contains("selected-block")).toBe(false);
    expect(editor.state.selection.empty).toBe(true);

    stop();
    editor.destroy();
});
