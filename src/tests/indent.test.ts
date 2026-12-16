import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { indentText, outdentText } from "../components/editor/indent";
import { Text } from "../components/blocks/text";
import { Header } from "../components/blocks/header";
import { ListItem } from "../components/blocks/list";
import { Divider } from "../components/blocks/divider";
import { Subpage } from "../components/blocks/subpage";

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
    KeyboardEvent: domWindow.KeyboardEvent,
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

function makeEditor(content: object): Editor {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    return new Editor({
        element,
        extensions: [starterKitConfig(), Text, Header, ListItem, Divider, Subpage],
        content,
    });
}

function para(text: string) {
    return {
        type: "paragraph",
        content: [{ type: "text", text }],
    };
}

function indentedParagraph(text: string, indent: number) {
    return {
        type: "paragraph",
        attrs: { indent },
        content: [{ type: "text", text }],
    };
}

function bulletListBlock() {
    return {
        type: "bulletList",
        content: [{ type: "listItem", content: [para("a")] }],
    };
}

function headingBlock() {
    return {
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: "h" }],
    };
}

function refusedBlocks() {
    return [headingBlock(), { type: "horizontalRule" }, { type: "subpage", attrs: { slug: "home" } }];
}

function keydown(editor: Editor, key: string): boolean {
    return editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function indentOf(editor: Editor, index: number): number {
    return editor.state.doc.child(index).attrs.indent;
}

function cursorInContentOf(editor: Editor, pos: number) {
    editor.commands.setTextSelection(pos + 1);
}

test("Tab indents a text block when the block above is text", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("a"), para("b"), para("c")],
    });
    cursorInContentOf(editor, editor.state.doc.child(0).nodeSize);

    expect(indentText(editor)).toBe(true);
    expect(indentOf(editor, 1)).toBe(1);
    expect(indentOf(editor, 2)).toBe(0);

    editor.destroy();
});

test("Tab indents a text block when the block above is a list", () => {
    const editor = makeEditor({
        type: "doc",
        content: [bulletListBlock(), para("b")],
    });
    cursorInContentOf(editor, editor.state.doc.child(0).nodeSize);

    expect(indentText(editor)).toBe(true);
    expect(indentOf(editor, 1)).toBe(1);

    editor.destroy();
});

test("Tab refuses to indent deeper than one level past the block above", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("a"), para("b")],
    });
    const pos = editor.state.doc.child(0).nodeSize;
    cursorInContentOf(editor, pos);

    expect(indentText(editor)).toBe(true);
    expect(indentOf(editor, 1)).toBe(1);
    expect(indentText(editor)).toBe(false);
    expect(indentOf(editor, 1)).toBe(1);

    editor.destroy();
});

test("Tab can catch up to the indent level of the block above", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("z"), indentedParagraph("a", 1), para("b")],
    });
    cursorInContentOf(editor, editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize);

    expect(indentText(editor)).toBe(true);
    expect(indentOf(editor, 2)).toBe(1);

    editor.destroy();
});

test("Tab is refused for the first block", () => {
    const editor = makeEditor({ type: "doc", content: [para("a"), para("b")] });
    cursorInContentOf(editor, 0);

    expect(indentText(editor)).toBe(false);
    expect(indentOf(editor, 0)).toBe(0);

    editor.destroy();
});

test("Tab is refused without a text or list block above", () => {
    for (const block of refusedBlocks()) {
        const editor = makeEditor({ type: "doc", content: [block, para("b")] });
        cursorInContentOf(editor, editor.state.doc.child(0).nodeSize);

        expect(indentText(editor)).toBe(false);
        expect(indentOf(editor, 1)).toBe(0);

        editor.destroy();
    }
});

test("Shift-Tab outdents an indented text block", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("a"), indentedParagraph("b", 2)],
    });
    cursorInContentOf(editor, editor.state.doc.child(0).nodeSize);

    expect(outdentText(editor)).toBe(true);
    expect(indentOf(editor, 1)).toBe(1);

    editor.destroy();
});

test("Shift-Tab does nothing for a non-indented text block", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("a"), para("b")],
    });
    cursorInContentOf(editor, editor.state.doc.child(0).nodeSize);

    expect(outdentText(editor)).toBe(false);
    expect(indentOf(editor, 1)).toBe(0);

    editor.destroy();
});

test("Backspace on an empty indented text block outdents it one level", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("a"), { type: "paragraph", attrs: { indent: 2 } }],
    });
    cursorInContentOf(editor, editor.state.doc.child(0).nodeSize);
    keydown(editor, "Backspace");

    expect(indentOf(editor, 1)).toBe(1);

    keydown(editor, "Backspace");

    expect(indentOf(editor, 1)).toBe(0);

    editor.destroy();
});

test("Backspace on an empty non-indented text block is left to the default", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("a"), para("b"), { type: "paragraph" }],
    });
    const pos = editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize;
    cursorInContentOf(editor, pos);
    keydown(editor, "Backspace");

    expect(editor.state.doc.childCount).toBe(2);

    editor.destroy();
});

test("indent round-trips through the document JSON", () => {
    const editor = makeEditor({
        type: "doc",
        content: [para("a"), indentedParagraph("b", 1)],
    });
    const json = structuredClone(editor.getJSON()) as unknown as { content: { attrs: { indent: number } }[] };

    expect(json.content[0]!.attrs.indent).toBe(0);
    expect(json.content[1]!.attrs.indent).toBe(1);

    editor.destroy();
});
