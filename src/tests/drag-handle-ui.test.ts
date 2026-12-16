import { beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { headingText, keydown, paraText } from "./editor-test-helpers";
import { registerDragHandle } from "../components/drag-handle/drag-handle";
import { domDocument, domWindow, installDomGlobals } from "./editor-test-setup";
import {
    applyRects,
    blockEl,
    docOf,
    makeDragEditor,
    mouse,
    moveDoc,
    pressHandle,
    requireBlock,
    setRectBox,
    textDoc,
    texts,
} from "./drag-handle-test-helpers";

beforeEach(installDomGlobals);

test("drag handle shows on hover and reorders blocks on drop", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const indicator = domDocument.querySelector<HTMLDivElement>(".drop-indicator");
        const ghost = domDocument.querySelector<HTMLDivElement>(".drag-ghost");

        expect(handle).not.toBeNull();
        expect(handle?.style.display).toBe("none");

        mouse(editor.view.dom, "mousemove", 0);

        expect(handle?.style.display).toBe("block");
        expect(blockEl(editor, 0)?.classList.contains("dragging")).toBe(false);

        pressHandle(handle);

        expect(handle?.style.display).toBe("none");
        expect(blockEl(editor, 0)?.classList.contains("dragging")).toBe(true);
        expect(indicator?.style.display).toBe("none");
        expect(ghost?.style.display).toBe("block");
        expect(ghost?.textContent).toBe("a");

        moveDoc(5);

        expect(indicator?.style.display).toBe("block");
        expect(ghost?.style.left).not.toBe("");

        mouse(domDocument, "mouseup", 5);

        expect(texts(editor)).toEqual(["b", "c", "a"]);
        expect(blockEl(editor, 0)?.classList.contains("dragging")).toBe(false);
        expect(indicator?.style.display).toBe("none");
        expect(ghost?.style.display).toBe("none");

        cleanup();

        expect(domDocument.querySelector(".drag-handle")).toBeNull();
        expect(domDocument.querySelector(".drop-indicator")).toBeNull();
        expect(domDocument.querySelector(".drag-ghost")).toBeNull();
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

test("drag handle hides when the user starts typing or presses an arrow key", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");

        mouse(editor.view.dom, "mousemove", 0);

        expect(handle?.style.display).toBe("block");

        editor.commands.insertContent("x");

        expect(handle?.style.display).toBe("none");

        mouse(editor.view.dom, "mousemove", 0);

        expect(handle?.style.display).toBe("block");

        keydown(editor, "ArrowDown");

        expect(handle?.style.display).toBe("none");

        mouse(editor.view.dom, "mousemove", 0);

        expect(handle?.style.display).toBe("block");

        keydown(editor, "a");

        expect(handle?.style.display).toBe("block");
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

test("drag ghost renders the block with no margins so it sits exactly at the cursor", () => {
    const style = domDocument.createElement("style");
    style.textContent = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    style.textContent += "\n.ProseMirror { position: relative; }";
    domDocument.head.append(style);

    const editor = makeDragEditor(docOf(headingText(1, "Title")));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const ghost = domDocument.querySelector<HTMLDivElement>(".drag-ghost");
        mouse(editor.view.dom, "mousemove", 0);
        pressHandle(handle);
        const child = ghost?.firstElementChild ?? null;

        expect(child?.tagName).toBe("H1");

        const computed = domWindow.getComputedStyle(child as Element);

        expect(computed.marginTop).toBe("0px");
        expect(computed.marginBottom).toBe("0px");
        expect(domWindow.getComputedStyle(ghost as Element).position).toBe("fixed");
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

test("drag ghost lifts the block pixel-identically and keeps the grab offset", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const ghost = domDocument.querySelector<HTMLDivElement>(".drag-ghost");
        const block = requireBlock(blockEl(editor, 0));
        const rect = { left: 100, top: 50, right: 800, bottom: 90, width: 700, height: 40 } as DOMRect;
        block.getBoundingClientRect = () => rect;
        mouse(editor.view.dom, "mousemove", 0);
        const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: 130, clientY: 70 });
        handle?.dispatchEvent(down);

        expect(ghost?.style.left).toBe("100px");
        expect(ghost?.style.top).toBe("50px");

        const move = new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX: 230, clientY: 170 });
        domDocument.dispatchEvent(move);

        expect(ghost?.style.left).toBe("200px");
        expect(ghost?.style.top).toBe("150px");
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

test("drag handle centers on short blocks like the divider instead of the line height", () => {
    const editor = makeDragEditor(docOf(paraText("a"), { type: "horizontalRule" }));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        setRectBox(editor.view.dom, { top: 0, bottom: 1000 });
        applyRects(
            [...editor.view.dom.children],
            [
                { top: 0, bottom: 40 },
                { top: 100, bottom: 101 },
            ],
        );

        mouse(editor.view.dom, "mousemove", 100);

        expect(handle?.style.display).toBe("block");

        const center = Number(handle?.style.top.replace("px", "") ?? "") + (handle?.offsetHeight ?? 0) / 2;

        expect(Math.abs(center - 100.5)).toBeLessThanOrEqual(1);
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

test("drop indicator only shows when the drop would move the block", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const indicator = domDocument.querySelector<HTMLDivElement>(".drop-indicator");
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const rects = [0, 40, 80].map((top) => ({ top, bottom: top + 40 }));
        applyRects([...editor.view.dom.children], rects);
        mouse(editor.view.dom, "mousemove", 0);
        pressHandle(handle);

        expect(indicator?.style.display).toBe("none");

        moveDoc(20);

        expect(indicator?.style.display).toBe("none");

        moveDoc(50);

        expect(indicator?.style.display).toBe("none");

        moveDoc(100);

        expect(indicator?.style.display).toBe("block");
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

test("drag handle hides when the pointer leaves the editor band", () => {
    const editor = makeDragEditor(textDoc("a", "b"));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        mouse(domDocument, "mousemove", 0);

        expect(handle?.style.display).toBe("block");

        mouse(domDocument, "mousemove", 50);

        expect(handle?.style.display).toBe("none");
    } finally {
        cleanup?.();
        editor.destroy();
    }
});
