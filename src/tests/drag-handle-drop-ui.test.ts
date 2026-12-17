import { beforeEach, expect, test } from "bun:test";
import { bulletList, docJson, orderedItem, paraText } from "./editor-test-helpers";
import { registerDragHandle } from "../components/editor/drag-handle/drag-handle";
import { domDocument, installDomGlobals } from "./editor-test-setup";
import {
    applyRects,
    bulletListDoc,
    docOf,
    itemTexts,
    itemTextsOfList,
    listOfItems,
    makeDragEditor,
    mouse,
    moveDoc,
    pressHandle,
    setRectBox,
    texts,
    types,
} from "./drag-handle-test-helpers";

beforeEach(installDomGlobals);

test("dragging a bullet away from its list starts a new list", () => {
    const list = bulletList([orderedItem("a"), orderedItem("b")]);
    const editor = makeDragEditor(docOf(list, paraText("tail")));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const indicator = domDocument.querySelector<HTMLDivElement>(".drop-indicator");
        const items = listOfItems(editor);
        const para = editor.view.dom.children.item(1);
        setRectBox(items[0] ?? null, { top: 0, bottom: 30 });
        setRectBox(items[1] ?? null, { top: 30, bottom: 60 });
        setRectBox(para, { top: 60, bottom: 90 });

        mouse(editor.view.dom, "mousemove", 0);

        expect(handle?.style.display).toBe("block");

        pressHandle(handle);

        expect(items[0]?.classList.contains("dragging")).toBe(true);

        moveDoc(100);

        expect(indicator?.style.display).toBe("block");

        mouse(domDocument, "mouseup", 100);

        expect(types(editor)).toEqual(["bulletList", "paragraph", "bulletList"]);
        expect(itemTextsOfList(docJson(editor).content?.[0] ?? {})).toEqual(["b"]);
        expect(docJson(editor).content?.[2]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("a");
        expect(items[0]?.classList.contains("dragging")).toBe(false);
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

test("drag handle treats each bullet as its own block and reorders on drop", () => {
    const editor = makeDragEditor(bulletListDoc(["a", "b", "c"]));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const indicator = domDocument.querySelector<HTMLDivElement>(".drop-indicator");
        const items = listOfItems(editor);

        mouse(editor.view.dom, "mousemove", 0);

        expect(handle?.style.display).toBe("block");

        pressHandle(handle);

        expect(items[0]?.classList.contains("dragging")).toBe(true);
        expect(indicator?.style.display).toBe("none");

        moveDoc(100);

        expect(indicator?.style.display).toBe("block");

        mouse(domDocument, "mouseup", 100);

        expect(itemTexts(editor)).toEqual(["b", "c", "a"]);
        expect(items[0]?.classList.contains("dragging")).toBe(false);
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

function releaseWithOption(): void {
    domDocument.dispatchEvent(new MouseEvent("mouseup", { altKey: true, clientY: 5 }));
}

test("Option on release copies a single block only after dragging", () => {
    const editor = makeDragEditor(docOf(paraText("one"), paraText("two")));
    const cleanup = registerDragHandle(editor);
    const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");

    try {
        mouse(editor.view.dom, "mousemove", 0);
        pressHandle(handle);
        releaseWithOption();

        expect(texts(editor)).toEqual(["one", "two"]);

        mouse(editor.view.dom, "mousemove", 0);
        pressHandle(handle);
        moveDoc(5);
        releaseWithOption();

        expect(texts(editor)).toEqual(["one", "two", "one"]);
    } finally {
        cleanup();
        editor.destroy();
    }
});

test("dropping a block inside a list splits the list", () => {
    const list = bulletList([orderedItem("a"), orderedItem("b")]);
    const editor = makeDragEditor(docOf(paraText("para"), list));
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const indicator = domDocument.querySelector<HTMLDivElement>(".drop-indicator");
        const rects = [0, 40, 80].map((top) => ({ top, bottom: top + 40 }));
        const targets = [editor.view.dom.children.item(0), ...listOfItems(editor)];
        applyRects(targets, rects);

        mouse(editor.view.dom, "mousemove", 0);

        expect(handle?.style.display).toBe("block");

        pressHandle(handle);

        moveDoc(100);

        expect(indicator?.style.display).toBe("block");

        mouse(domDocument, "mouseup", 100);

        expect(types(editor)).toEqual(["bulletList", "paragraph", "bulletList"]);
        expect(itemTexts(editor)).toEqual(["a", "b"]);
    } finally {
        cleanup?.();
        editor.destroy();
    }
});

function mergeListsDoc(): object {
    return docOf(
        paraText("top"),
        bulletList([orderedItem("a"), orderedItem("b")]),
        paraText("mid"),
        bulletList([orderedItem("c"), orderedItem("d")]),
    );
}

test("dragging a block out from between two lists merges them", () => {
    const editor = makeDragEditor(mergeListsDoc());
    let cleanup: (() => void) | null = null;
    try {
        cleanup = registerDragHandle(editor);
        const handle = domDocument.querySelector<HTMLButtonElement>(".drag-handle");
        const indicator = domDocument.querySelector<HTMLDivElement>(".drop-indicator");
        const lis = listOfItems(editor);
        const first = editor.view.dom.children.item(0);
        const third = editor.view.dom.children.item(2);
        const targets = [first, lis[0] ?? null, lis[1] ?? null, third, lis[2] ?? null, lis[3] ?? null];
        const rects = [0, 40, 80, 120, 160, 200].map((top) => ({ top, bottom: top + 40 }));
        applyRects(targets, rects);
        const domRect = { left: 0, right: 100, top: 0, bottom: 300, width: 100, height: 300 } as DOMRect;
        editor.view.dom.getBoundingClientRect = () => domRect;

        mouse(editor.view.dom, "mousemove", 140);

        expect(handle?.style.display).toBe("block");

        pressHandle(handle);

        moveDoc(10);

        expect(indicator?.style.display).toBe("block");

        mouse(domDocument, "mouseup", 10);

        expect(types(editor)).toEqual(["paragraph", "paragraph", "bulletList"]);
        expect(texts(editor)).toEqual(["mid", "top", ""]);
        expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);
    } finally {
        cleanup?.();
        editor.destroy();
    }
});
