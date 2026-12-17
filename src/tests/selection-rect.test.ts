import { beforeEach, expect, test } from "bun:test";
import { registerSelectionRect } from "../components/editor/selection/selection-rect";
import { fakeRects, makeEditor, mouse, rectSelect } from "./selection-rect-test-helpers";
import { domDocument, domWindow, installDomGlobals } from "./editor-test-setup";

beforeEach(installDomGlobals);

test("drag from outside highlights intersecting blocks and selects them", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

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
    const { stop } = registerSelectionRect(editor);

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
    const { stop } = registerSelectionRect(editor);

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
    const { stop } = registerSelectionRect(editor);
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
    const { stop } = registerSelectionRect(editor);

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
    const { stop } = registerSelectionRect(editor);

    expect(domDocument.body.querySelector(".selection-rect")).not.toBeNull();

    stop();

    expect(domDocument.body.querySelector(".selection-rect")).toBeNull();

    editor.destroy();
});

test("drag starting inside the editor selects blocks", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);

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

function key(target: HTMLElement, keyName: string, modifiers: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...modifiers });
    return target.dispatchEvent(event);
}

function pressSelectAll(target: HTMLElement): boolean {
    return key(target, "a", { metaKey: true });
}

function selectionTexts(target: HTMLElement): string[] {
    return Array.from(target.querySelectorAll(".selected-block"), (block) => block.textContent);
}

test("a drag starting on unselected text does not start a selection rectangle", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);
    const first = editor.view.dom.firstElementChild as HTMLElement;
    mouse({ type: "mousedown", x: 10, y: 10, target: first });
    mouse({ type: "mousemove", x: 50, y: 40, target: domDocument, buttons: 1 });

    expect(domDocument.querySelector<HTMLElement>(".selection-rect")?.style.display).toBe("none");
    expect(editor.view.dom.querySelector(".selected-block")).toBeNull();

    mouse({ type: "mouseup", x: 50, y: 40, target: domDocument });
    stop();
    editor.destroy();
});

test("Command+A selects the current block first and all blocks the second time", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    editor.view.dom.focus();
    editor.commands.setTextSelection({ from: 1, to: 5 });
    const allowedDefault = pressSelectAll(editor.view.dom);

    expect(allowedDefault).toBe(false);
    expect(editor.state.selection.empty).toBe(true);
    expect(selectionTexts(editor.view.dom)).toEqual(["a"]);
    expect(pressSelectAll(editor.view.dom)).toBe(false);
    expect(selectionTexts(editor.view.dom)).toEqual(["a", "b", "c"]);

    stop();
    editor.destroy();
});

test("Escape selects the current block and then clears the selection", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    editor.view.dom.focus();
    editor.commands.setTextSelection(4);

    expect(key(editor.view.dom, "Escape")).toBe(false);
    expect(selectionTexts(editor.view.dom)).toEqual(["b"]);
    expect(editor.isFocused).toBe(false);
    expect(domWindow.getSelection()?.rangeCount ?? 0).toBe(0);
    expect(key(editor.view.dom, "Escape")).toBe(false);
    expect(selectionTexts(editor.view.dom)).toEqual([]);

    stop();
    editor.destroy();
});

test("Escape cancels an unfinished rectangle and restores its previous selection", () => {
    const editor = makeEditor();
    fakeRects(editor);
    const { stop } = registerSelectionRect(editor);
    rectSelect(editor, 0, 10);
    mouse({ type: "mousedown", x: 200, y: 25, target: domDocument.body });
    mouse({ type: "mousemove", x: 50, y: 45, target: domDocument });

    expect(selectionTexts(editor.view.dom)).toEqual(["b", "c"]);
    expect(key(domDocument.body, "Escape")).toBe(false);
    expect(selectionTexts(editor.view.dom)).toEqual(["a"]);
    expect(domDocument.querySelector<HTMLElement>(".selection-rect")?.style.display).toBe("none");

    mouse({ type: "mouseup", x: 50, y: 45, target: domDocument });
    stop();
    editor.destroy();
});

test("Shift-click ranges and Command+Shift-click toggles a block", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    editor.view.dom.focus();
    editor.commands.setTextSelection(4);
    const [first, middle, last] = [...editor.view.dom.children];
    last!.dispatchEvent(new MouseEvent("mousedown", { shiftKey: true, bubbles: true, cancelable: true }));

    expect(selectionTexts(editor.view.dom)).toEqual(["b", "c"]);

    first!.dispatchEvent(new MouseEvent("mousedown", { shiftKey: true, bubbles: true, cancelable: true }));

    expect(selectionTexts(editor.view.dom)).toEqual(["a", "b"]);

    middle!.dispatchEvent(
        new MouseEvent("mousedown", { metaKey: true, shiftKey: true, bubbles: true, cancelable: true }),
    );

    expect(selectionTexts(editor.view.dom)).toEqual(["a"]);

    last!.dispatchEvent(
        new MouseEvent("mousedown", { metaKey: true, shiftKey: true, bubbles: true, cancelable: true }),
    );

    expect(selectionTexts(editor.view.dom)).toEqual(["a", "c"]);

    stop();
    editor.destroy();
});

test("Shift+Arrow grows or shrinks a block range from its anchor", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    const root = editor.view.dom;
    root.focus();
    editor.commands.setTextSelection(4);
    key(root, "Escape");
    key(root, "ArrowDown", { shiftKey: true });

    expect(selectionTexts(root)).toEqual(["b", "c"]);

    key(root, "ArrowUp", { shiftKey: true });

    expect(selectionTexts(root)).toEqual(["b"]);

    key(root, "ArrowUp", { shiftKey: true });

    expect(selectionTexts(root)).toEqual(["a", "b"]);

    stop();
    editor.destroy();
});

test("Command+A extends a rectangle selection but leaves an outside input alone", () => {
    const editor = makeEditor();
    const { stop } = registerSelectionRect(editor);
    const input = domDocument.createElement("input");
    domDocument.body.append(input);
    fakeRects(editor);
    rectSelect(editor, 0, 30);

    expect(pressSelectAll(input)).toBe(true);
    expect(editor.view.dom.querySelectorAll(":scope > .selected-block")).toHaveLength(2);
    expect(pressSelectAll(domDocument.body)).toBe(false);
    expect(editor.view.dom.querySelectorAll(":scope > .selected-block")).toHaveLength(3);

    input.remove();
    stop();
    editor.destroy();
});
