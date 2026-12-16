import { beforeEach, expect, test } from "bun:test";
import { registerSelectionRect } from "../components/editor/selection-rect";
import { fakeRects, makeEditor, mouse } from "./selection-rect-test-helpers";
import { domDocument, installDomGlobals } from "./editor-test-setup";

beforeEach(installDomGlobals);

test("a page block is selected when the rectangle covers only its empty space", () => {
    const editor = makeEditor({
        type: "doc",
        content: [
            { type: "paragraph", content: [{ type: "text", text: "a" }] },
            { type: "subpage", attrs: { slug: "s" } },
        ],
    });
    fakeRects(editor);
    const anchor = editor.view.dom.children[1] as HTMLElement;
    anchor.getBoundingClientRect = () => ({ left: 0, right: 20, top: 20, bottom: 40 }) as DOMRect;
    const { stop } = registerSelectionRect(editor);

    mouse({ type: "mousedown", x: 30, y: 0, target: domDocument.body });
    mouse({ type: "mousemove", x: 60, y: 30, target: domDocument });
    mouse({ type: "mouseup", x: 60, y: 30, target: domDocument });

    expect(anchor.classList.contains("selected-block")).toBe(true);

    stop();
    editor.destroy();
});

test("the cursor highlights the divider it lands on and drops it when leaving", () => {
    const editor = makeEditor({
        type: "doc",
        content: [
            { type: "paragraph", content: [{ type: "text", text: "a" }] },
            { type: "horizontalRule" },
            { type: "paragraph", content: [{ type: "text", text: "b" }] },
        ],
    });
    const divider = editor.view.dom.children[1] as HTMLElement;
    const dividerPos = editor.state.doc.child(0).nodeSize;

    editor.commands.setNodeSelection(dividerPos);

    expect(divider.classList.contains("selected-block")).toBe(true);

    editor.commands.setTextSelection(1);

    expect(divider.classList.contains("selected-block")).toBe(false);

    editor.destroy();
});

test("the cursor highlights the page block it lands on and drops it when leaving", () => {
    const editor = makeEditor({
        type: "doc",
        content: [
            { type: "paragraph", content: [{ type: "text", text: "a" }] },
            { type: "subpage", attrs: { slug: "s" } },
            { type: "paragraph", content: [{ type: "text", text: "b" }] },
        ],
    });
    const anchor = editor.view.dom.children[1] as HTMLElement;
    const pageBlockPos = editor.state.doc.child(0).nodeSize;

    editor.commands.setNodeSelection(pageBlockPos);

    expect(anchor.classList.contains("selected-block")).toBe(true);

    editor.commands.setTextSelection(1);

    expect(anchor.classList.contains("selected-block")).toBe(false);

    editor.destroy();
});
