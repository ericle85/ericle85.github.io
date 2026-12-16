import { beforeEach, expect, test } from "bun:test";
import { sleep } from "bun";
import { registerDragHandle } from "../components/drag-handle/drag-handle";
import {
    blockEls,
    dragIndices,
    markSelected,
    moveSelected,
    selectedIndices,
} from "../components/editor/block-selection";
import { selectionRows } from "../components/editor/selection-rows";
import { registerSelectionRect } from "../components/editor/selection-rect";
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

test("dragging selected blocks reorders them and keeps the selection", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

    rectSelect(editor, 0, 30);
    const before = [...editor.view.dom.children];
    mouse({ type: "mousedown", x: 50, y: 10, target: before[0] as HTMLElement });
    mouse({ type: "mousemove", x: 50, y: 55, target: domDocument });
    const dragging = editor.view.dom.querySelectorAll(":scope > .dragging");
    const ghost = domDocument.querySelector<HTMLElement>(".drag-ghost");

    expect([...dragging].map((el) => el.textContent)).toEqual(["a", "b"]);
    expect(ghost?.style.display).toBe("block");
    expect(ghost?.style.top).toBe("45px");
    expect(Array.from(ghost?.children ?? [], (block) => block.textContent)).toEqual(["a", "b"]);

    mouse({ type: "mouseup", x: 50, y: 55, target: domDocument });

    const after = [...editor.view.dom.children];

    expect(texts(editor)).toEqual(["c", "a", "b"]);
    expect((after[0] as HTMLElement).classList.contains("selected-block")).toBe(false);
    expect((after[1] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect((after[2] as HTMLElement).classList.contains("selected-block")).toBe(true);
    expect(after.every((el) => !(el as HTMLElement).classList.contains("dragging"))).toBe(true);
    expect(ghost?.isConnected).toBe(false);

    const indicator = domDocument.body.querySelector(".drop-indicator") as HTMLElement;

    expect(indicator.style.display).toBe("none");

    stop();
    editor.destroy();
});

test("dragging selected blocks to the top reorders them", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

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

test("grabbing the handle of a selected block moves the group between other blocks", () => {
    const editor = makeEditor();
    editor.commands.insertContentAt(editor.state.doc.content.size, {
        type: "paragraph",
        content: [{ type: "text", text: "d" }],
    });
    fakeRects(editor);
    const { stop, grabSelected } = registerSelectionRect(editor);
    const stopHandle = registerDragHandle(editor, grabSelected);

    try {
        rectSelect(editor, 0, 30);
        mouse({ type: "mousemove", x: 50, y: 30, target: domDocument });
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle")!;

        expect(handle.style.display).toBe("block");

        mouse({ type: "mousedown", x: -25, y: 30, target: handle });
        mouse({ type: "mousemove", x: -25, y: 55, target: domDocument });
        mouse({ type: "mouseup", x: -25, y: 55, target: domDocument });

        const selected = [...editor.view.dom.querySelectorAll(".selected-block")];

        expect(texts(editor)).toEqual(["c", "a", "b", "d"]);
        expect(selected.map((el) => el.textContent)).toEqual(["a", "b"]);
    } finally {
        stopHandle();
        stop();
        editor.destroy();
    }
});

test("dragging a selected list row keeps its nested child with it", () => {
    const editor = makeEditor();
    editor.commands.setContent("<ul><li><p>item 1</p><ul><li><p>item 2</p></li></ul></li><li><p>item 3</p></li></ul>");
    const rows = blockEls(editor);
    for (const [index, row] of rows.entries()) {
        const top = [0, 20, 40, 60][index]!;
        row.getBoundingClientRect = () => new DOMRect(0, top, 100, [40, 20, 20, 20][index]!);
    }
    rows[0]!.querySelector("ul")!.getBoundingClientRect = () => new DOMRect(20, 20, 80, 20);
    const { stop } = registerSelectionRect(editor);

    rectSelect(editor, 0, 35);
    const selected = editor.view.dom.querySelectorAll(".selected-block");

    expect(Array.from(selected, (row) => row.textContent)).toEqual(["item 1item 2"]);

    mouse({ type: "mousedown", x: 50, y: 10, target: rows[0]! });
    mouse({ type: "mousemove", x: 50, y: 55, target: domDocument });
    mouse({ type: "mouseup", x: 50, y: 55, target: domDocument });
    const reordered = editor.view.dom.querySelectorAll(":scope > ul > li");

    expect(Array.from(reordered, (row) => row.textContent)).toEqual(["item 3", "item 1item 2"]);
    expect(reordered[1]?.querySelector("ul > li")?.textContent).toBe("item 2");
    expect(reordered[1]?.classList.contains("selected-block")).toBe(true);

    stop();
    editor.destroy();
});

test("the grabbed indentation depth excludes selected rows farther out", () => {
    const editor = makeEditor();
    editor.commands.setContent(
        "<ol><li><p>1</p><ol><li><p>2</p><ol><li><p>2a</p></li></ol></li></ol></li><li><p>3</p></li></ol><p></p>",
    );
    markSelected(editor, [0, 1, 2, 3, 4]);

    expect(dragIndices(editor, 0)).toEqual([0, 3, 4]);
    expect(dragIndices(editor, 1)).toEqual([1]);
    expect(dragIndices(editor, 2)).toEqual([2]);
    expect(dragIndices(editor, 3)).toEqual([0, 3, 4]);

    editor.destroy();
});

test("dropping a bullet between numbered children preserves the list types", () => {
    const editor = makeEditor();
    editor.commands.setContent(
        "<ul><li><p>bullet</p></li></ul><ol><li><p>parent</p><ol><li><p>first</p></li><li><p>second</p></li></ol></li></ol>",
    );
    const target = selectionRows(editor.state.doc)[3]!;
    const nested = { row: target, side: "before" as const, left: 0, width: 100, y: 0 };
    const moved = moveSelected(editor, [0], { slot: 1, nested, copy: false });
    const lists = editor.view.dom.querySelectorAll(":scope > ol > li > :is(ul, ol)");

    expect(moved).toEqual([2]);
    expect(Array.from(lists, (list) => [list.tagName, list.textContent])).toEqual([
        ["OL", "first"],
        ["UL", "bullet"],
        ["OL", "second"],
    ]);

    editor.destroy();
});
