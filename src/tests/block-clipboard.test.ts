import { beforeEach, expect, test } from "bun:test";
import { registerBlockClipboard } from "../components/editor/clipboard/block-clipboard";
import { markSelected } from "../components/editor/selection/block-selection";
import { registerSelectionRect } from "../components/editor/selection/selection-rect";
import { fakeRects, makeEditor, rectSelect, texts } from "./selection-rect-test-helpers";
import { domDocument, installDomGlobals } from "./editor-test-setup";

beforeEach(installDomGlobals);

function clipboard(data: Record<string, string> = {}) {
    return {
        getData: (type: string) => data[type] ?? "",
        setData: (type: string, value: string) => (data[type] = value),
        data,
    };
}

function dispatchClipboard(target: EventTarget, type: "copy" | "paste", data: ReturnType<typeof clipboard>): Event {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: data });
    target.dispatchEvent(event);
    return event;
}

test("copying selected blocks writes them to the clipboard", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);
    const stopClipboard = registerBlockClipboard(editor);

    rectSelect(editor, 0, 30);
    const data = clipboard();
    const event = dispatchClipboard(domDocument.body, "copy", data);

    expect(event.defaultPrevented).toBe(true);

    const expectedA = { type: "paragraph", attrs: { indent: 0 }, content: [{ type: "text", text: "a" }] };

    const expectedB = { type: "paragraph", attrs: { indent: 0 }, content: [{ type: "text", text: "b" }] };

    expect(JSON.parse(data.data["application/x-tiptap-blocks+json"]!)).toEqual({
        type: "doc",
        content: [expectedA, expectedB],
    });
    expect(data.data["text/plain"]).toContain("a");
    expect(data.data["text/plain"]).toContain("b");

    stopClipboard();
    stop();
    editor.destroy();
});

test("pasting a copied page block as HTML preserves the block and its slug", () => {
    const page = { type: "subpage", attrs: { slug: "projects" } };
    const source = makeEditor({ type: "doc", content: [page] });
    const target = makeEditor();

    try {
        source.commands.setNodeSelection(0);
        const { dom } = source.view.serializeForClipboard(source.state.selection.content());
        target.view.pasteHTML(dom.innerHTML);

        expect(target.getJSON().content?.[0]).toEqual(page);
    } finally {
        source.destroy();
        target.destroy();
    }
});

test.each(["", ' data-subpage="/evil.example"'])("HTML paste keeps ordinary links inline (%s)", (attributes) => {
    const editor = makeEditor({ type: "doc", content: [{ type: "paragraph" }] });
    const paragraph = {
        type: "paragraph",
        content: [{ type: "text", marks: [{ type: "link", attrs: { href: "/projects" } }] }],
    };
    try {
        editor.view.pasteHTML(`<a href="/projects"${attributes}>Projects</a>`);

        expect(editor.getJSON().content?.[0]).toMatchObject(paragraph);
    } finally {
        editor.destroy();
    }
});

test("pasting blocks splits the paragraph at the cursor", () => {
    const source = makeEditor();
    fakeRects(source);
    const { stop: stopSource } = registerSelectionRect(source);
    const stopSourceClipboard = registerBlockClipboard(source);

    rectSelect(source, 0, 10);
    const data = clipboard();
    dispatchClipboard(domDocument.body, "copy", data);

    const target = makeEditor({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }],
    });
    const stopTargetClipboard = registerBlockClipboard(target);

    target.commands.setTextSelection(3);
    dispatchClipboard(target.view.dom, "paste", data);

    expect(texts(target)).toEqual(["he", "a", "llo"]);

    stopTargetClipboard();
    target.destroy();
    stopSourceClipboard();
    stopSource();
    source.destroy();
});

test("pasting blocks replaces a block selection", () => {
    const source = makeEditor();
    fakeRects(source);
    const { stop: stopSource } = registerSelectionRect(source);
    const stopSourceClipboard = registerBlockClipboard(source);

    rectSelect(source, 0, 10);
    const data = clipboard();
    dispatchClipboard(domDocument.body, "copy", data);

    const target = makeEditor();
    const stopTargetClipboard = registerBlockClipboard(target);

    markSelected(target, [1]);
    dispatchClipboard(domDocument.body, "paste", data);

    expect(texts(target)).toEqual(["a", "a", "c"]);

    stopTargetClipboard();
    target.destroy();
    stopSourceClipboard();
    stopSource();
    source.destroy();
});

test("copying and pasting nested list rows preserves their structure", () => {
    const source = makeEditor();
    source.commands.setContent("<ul><li><p>item 1</p><ul><li><p>item 2</p></li></ul></li><li><p>item 3</p></li></ul>");
    markSelected(source, [0]);
    const stopSourceClipboard = registerBlockClipboard(source);

    const data = clipboard();
    dispatchClipboard(domDocument.body, "copy", data);

    const target = makeEditor();
    const stopTargetClipboard = registerBlockClipboard(target);

    target.commands.setTextSelection(1);
    dispatchClipboard(target.view.dom, "paste", data);

    expect(target.view.dom.querySelector("ul > li > ul > li")?.textContent).toBe("item 2");
    expect(texts(target)).toEqual(["item 1item 2", "a", "b", "c"]);

    stopTargetClipboard();
    target.destroy();
    stopSourceClipboard();
    source.destroy();
});

test("a malformed block clipboard payload is ignored", () => {
    const editor = makeEditor();
    const stop = registerBlockClipboard(editor);
    editor.commands.setTextSelection(1);
    const data = clipboard({ "application/x-tiptap-blocks+json": "{nope" });
    const event = dispatchClipboard(editor.view.dom, "paste", data);

    expect(event.defaultPrevented).toBe(false);
    expect(texts(editor)).toEqual(["a", "b", "c"]);

    stop();
    editor.destroy();
});

test("right-clicking a block selection keeps focus and a DOM selection for the native menu", () => {
    const editor = makeEditor();
    const stop = registerBlockClipboard(editor);
    markSelected(editor, [0]);
    editor.view.dom.children[0]!.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 1, clientY: 1 }),
    );

    expect(domDocument.activeElement).toBe(editor.view.dom);
    expect(domDocument.getSelection()?.toString()).toContain("a");

    stop();
    editor.destroy();
});

test("right-clicking plain editor text moves the caret to the click point and focuses", () => {
    const editor = makeEditor();
    const stop = registerBlockClipboard(editor);
    editor.view.posAtCoords = () => ({ pos: 1, inside: -1, affinity: 1 });
    editor.view.dom.children[0]!.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 1, clientY: 1 }),
    );

    expect(domDocument.activeElement).toBe(editor.view.dom);
    expect(editor.state.selection.from).toBe(1);

    stop();
    editor.destroy();
});

test("paste elsewhere on the page is not intercepted", () => {
    const editor = makeEditor();
    const stop = registerBlockClipboard(editor);
    const data = clipboard({
        "application/x-tiptap-blocks+json": JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }),
    });
    const input = domDocument.createElement("input");
    domDocument.body.append(input);
    const event = dispatchClipboard(input, "paste", data);

    expect(event.defaultPrevented).toBe(false);

    input.remove();
    stop();
    editor.destroy();
});
