import { beforeEach, expect, test } from "bun:test";
import { registerSelectionRect } from "./selection-rect";
import { fakeRects, makeEditor, mouse, pressBackspace, rectSelect, texts } from "./selection-rect-test-helpers";
import { domDocument, installDomGlobals } from "./editor-test-setup";

beforeEach(installDomGlobals);

test("Backspace deletes the selected blocks", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);

    rectSelect(editor, 0, 30);
    pressBackspace();

    expect(texts(editor)).toEqual(["c"]);

    stop();
    editor.destroy();
});

test("Backspace without a block selection does not delete", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);

    pressBackspace();

    expect(texts(editor)).toEqual(["a", "b", "c"]);

    stop();
    editor.destroy();
});

test("deleting every block leaves a single empty paragraph", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);

    rectSelect(editor, 0, 70);
    pressBackspace();

    expect(texts(editor)).toEqual([""]);

    stop();
    editor.destroy();
});

test("dragging selected blocks reorders them and keeps the selection", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);

    rectSelect(editor, 0, 30);
    const before = [...editor.view.dom.children];
    mouse({ type: "mousedown", x: 50, y: 10, target: before[0] as HTMLElement });
    mouse({ type: "mousemove", x: 50, y: 50, target: domDocument });
    const dragging = editor.view.dom.querySelectorAll(":scope > .dragging");

    expect([...dragging].map((el) => el.textContent)).toEqual(["a", "b"]);

    mouse({ type: "mouseup", x: 50, y: 50, target: domDocument });

    const after = [...editor.view.dom.children];

    expect(texts(editor)).toEqual(["c", "a", "b"]);
    expect((after[0] as HTMLElement).classList.contains("selected-block")).toBe(false);
    expect((after[1] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((after[2] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect(after.every((el) => !(el as HTMLElement).classList.contains("dragging"))).toBe(true);

    const indicator = domDocument.body.querySelector(".drop-indicator") as HTMLElement;

    expect(indicator.style.display).toBe("none");

    stop();
    editor.destroy();
});

test("dragging selected blocks to the top reorders them", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stop = registerSelectionRect(editor);

    rectSelect(editor, 25, 55);
    const before = [...editor.view.dom.children];
    mouse({ type: "mousedown", x: 50, y: 30, target: before[1] as HTMLElement });
    mouse({ type: "mousemove", x: 50, y: 10, target: domDocument });
    mouse({ type: "mouseup", x: 50, y: 10, target: domDocument });

    expect(texts(editor)).toEqual(["b", "c", "a"]);

    const after = [...editor.view.dom.children];

    expect((after[0] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((after[1] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((after[2] as HTMLElement).classList.contains("selected-block")).toBe(false);

    stop();
    editor.destroy();
});
