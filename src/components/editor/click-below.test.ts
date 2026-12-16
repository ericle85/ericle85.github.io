import { beforeEach, expect, test } from "bun:test";
import { registerSelectionRect } from "./selection-rect";
import { fakeRects, makeEditor, mouse, texts } from "./selection-rect-test-helpers";
import { installDomGlobals } from "./editor-test-setup";

beforeEach(installDomGlobals);

function clickBelowLastBlock(editor: ReturnType<typeof makeEditor>): void {
    fakeRects(editor);
    editor.view.dom.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 120 }) as DOMRect;
    mouse({ type: "mousedown", x: 50, y: 90, target: editor.view.dom });
    mouse({ type: "mouseup", x: 50, y: 90, target: editor.view.dom });
}

test("clicking below the last block appends a paragraph and focuses it", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    editor.view.dom.focus();
    editor.commands.setTextSelection(7);

    clickBelowLastBlock(editor);

    expect(texts(editor)).toEqual(["a", "b", "c", ""]);
    expect(editor.state.doc.lastChild?.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.parent.content.size).toBe(0);
    expect(editor.state.selection.from).toBe(10);
    expect(editor.isFocused).toBe(true);

    stop();
    editor.destroy();
});

test("clicking below the last block outside the editor width appends a paragraph", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    fakeRects(editor);
    editor.view.dom.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 120 }) as DOMRect;
    mouse({ type: "mousedown", x: 500, y: 90, target: document.body });
    mouse({ type: "mouseup", x: 500, y: 90, target: document.body });

    expect(texts(editor)).toEqual(["a", "b", "c", ""]);
    expect(editor.state.selection.from).toBe(10);

    stop();
    editor.destroy();
});

test("dragging below the last block does a rectangle select without appending a paragraph", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    fakeRects(editor);
    mouse({ type: "mousedown", x: 200, y: 90, target: document.body });
    mouse({ type: "mousemove", x: 210, y: 90, target: document });
    mouse({ type: "mouseup", x: 210, y: 90, target: document });

    expect(texts(editor)).toEqual(["a", "b", "c"]);
    expect(editor.state.doc.childCount).toBe(3);

    stop();
    editor.destroy();
});

test("clicking below an already empty last paragraph focuses it without adding another", () => {
    const editor = makeEditor({
        type: "doc",
        content: [
            { type: "paragraph", content: [{ type: "text", text: "a" }] },
            { type: "paragraph" },
        ],
    });
    const { stop } = registerSelectionRect(editor);

    clickBelowLastBlock(editor);

    expect(texts(editor)).toEqual(["a", ""]);
    expect(editor.state.doc.childCount).toBe(2);
    expect(editor.state.selection.from).toBe(4);
    expect(editor.isFocused).toBe(true);

    stop();
    editor.destroy();
});
