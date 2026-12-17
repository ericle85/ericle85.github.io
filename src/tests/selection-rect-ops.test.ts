import { beforeEach, expect, test } from "bun:test";
import { sleep } from "bun";
import { registerDragHandle } from "../components/editor/drag-handle/drag-handle";
import { selectedIndices } from "../components/editor/selection/block-selection";
import { registerSelectionRect } from "../components/editor/selection/selection-rect";
import { fakeRects, makeEditor, mouse, pressBackspace, rectSelect, texts } from "./selection-rect-test-helpers";
import { domDocument, installDomGlobals } from "./editor-test-setup";

beforeEach(installDomGlobals);

test("Backspace deletes the selected blocks", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

    rectSelect(editor, 0, 30);
    pressBackspace();

    expect(texts(editor)).toEqual(["c"]);

    stop();
    editor.destroy();
});

test("Backspace without a block selection does not delete", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

    pressBackspace();

    expect(texts(editor)).toEqual(["a", "b", "c"]);

    stop();
    editor.destroy();
});

test("deleting every block leaves a single empty paragraph", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

    rectSelect(editor, 0, 70);
    pressBackspace();

    expect(texts(editor)).toEqual([""]);

    stop();
    editor.destroy();
});

test("Arrow keys move block selection and hide the pointer", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    editor.commands.setTextSelection(1);
    editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));

    expect(editor.view.dom.querySelector(".selected-block")?.textContent).toBe("b");
    expect(domDocument.documentElement.classList.contains("hide-cursor")).toBe(true);

    stop();
    editor.destroy();
});

test("Enter opens the selected block for typing", async () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

    rectSelect(editor, 0, 10);
    editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await sleep(20);

    expect(editor.view.dom.querySelector(".selected-block")).toBeNull();
    expect(editor.isFocused).toBe(true);
    expect(editor.state.selection.from).toBe(2);

    editor.commands.insertContent("!");

    expect(texts(editor)[0]).toBe("a!");

    stop();
    editor.destroy();
});

test("clicking a selected block clears the selection and places the cursor in it", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

    editor.commands.setTextSelection(4);
    rectSelect(editor, 0, 30);
    const before = [...editor.view.dom.children];
    mouse({ type: "mousedown", x: 50, y: 10, target: before[0] as HTMLElement });
    mouse({ type: "mouseup", x: 50, y: 10, target: before[0] as HTMLElement });

    expect(editor.view.dom.querySelector(".selected-block")).toBeNull();
    expect(editor.state.selection.from).toBeLessThanOrEqual(2);

    stop();
    editor.destroy();
});

test("clicking the drag handle selects the block", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const stopHandle = registerDragHandle(editor);

    try {
        mouse({ type: "mousemove", x: 50, y: 10, target: domDocument });
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle")!;
        mouse({ type: "mousedown", x: -25, y: 10, target: handle });
        mouse({ type: "mouseup", x: -25, y: 10, target: domDocument });

        expect(selectedIndices(editor)).toEqual([0]);
        expect(editor.view.dom.querySelectorAll(".selected-block").length).toBe(1);
        expect(editor.view.dom.querySelector(".selected-block")?.textContent).toBe("a");
    } finally {
        stopHandle();
        editor.destroy();
    }
});

test("clicking the drag handle of selected blocks keeps the selection", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop, grabSelected } = registerSelectionRect(editor);
    const stopHandle = registerDragHandle(editor, grabSelected);

    try {
        rectSelect(editor, 0, 30);
        mouse({ type: "mousemove", x: 50, y: 30, target: domDocument });
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle")!;
        mouse({ type: "mousedown", x: -25, y: 30, target: handle });
        mouse({ type: "mouseup", x: -25, y: 30, target: domDocument });

        expect(selectedIndices(editor)).toEqual([0, 1]);
    } finally {
        stopHandle();
        stop();
        editor.destroy();
    }
});
