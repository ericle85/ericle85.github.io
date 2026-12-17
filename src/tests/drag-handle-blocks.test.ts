import { expect, test } from "bun:test";
import {
    bulletList,
    docJson,
    headingText,
    listItem,
    orderedItem,
    orderedList,
    para,
    paraText,
} from "./editor-test-helpers";
import { moveBlock, moveBlockMergingLists } from "../components/editor/drag-handle/drag-handle-moves";
import { docOf, itemTexts, makeDragEditor, textDoc, texts, types } from "./drag-handle-test-helpers";

test("moveBlock moves a block down and up", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));

    expect(moveBlock(editor, 0, 2)).toBe(true);
    expect(texts(editor)).toEqual(["b", "a", "c"]);
    expect(moveBlock(editor, 2, 0)).toBe(true);
    expect(texts(editor)).toEqual(["c", "b", "a"]);

    editor.destroy();
});

test("moveBlock is a no-op for the same slot and returns false", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));

    expect(moveBlock(editor, 1, 1)).toBe(false);
    expect(moveBlock(editor, 1, 2)).toBe(false);
    expect(moveBlock(editor, -1, 0)).toBe(false);
    expect(moveBlock(editor, 3, 0)).toBe(false);
    expect(texts(editor)).toEqual(["a", "b", "c"]);

    editor.destroy();
});

test("moveBlock handles mixed block sizes including lists", () => {
    const list = bulletList([listItem([para()]), listItem([para()])]);
    const editor = makeDragEditor(docOf(paraText("intro"), list, { type: "horizontalRule" }, paraText("outro")));

    expect(moveBlock(editor, 0, 3)).toBe(true);
    expect(types(editor)).toEqual(["bulletList", "horizontalRule", "paragraph", "paragraph"]);
    expect(texts(editor)).toEqual(["", "", "intro", "outro"]);
    expect(moveBlock(editor, 3, 0)).toBe(true);
    expect(types(editor)).toEqual(["paragraph", "bulletList", "horizontalRule", "paragraph"]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});

test("moveBlock places the cursor inside the moved block", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));
    moveBlock(editor, 2, 0);

    expect(editor.state.selection.$from.parent.textContent).toBe("c");

    editor.destroy();
});

test("moveBlock does not append a trailing paragraph when the move ends on a non-paragraph", () => {
    const editor = makeDragEditor(docOf(headingText(1, "Eric Le"), paraText("Hello World")));
    moveBlock(editor, 1, 0);

    expect(texts(editor)).toEqual(["Hello World", "Eric Le"]);
    expect(types(editor)).toEqual(["paragraph", "heading"]);

    editor.destroy();
});

function abDoc(): object {
    return bulletList([orderedItem("a"), orderedItem("b")]);
}

function cdDoc(): object {
    return bulletList([orderedItem("c"), orderedItem("d")]);
}

test("moveBlockMergingLists merges the lists a moved block separated", () => {
    const editor = makeDragEditor(docOf(paraText("top"), abDoc(), paraText("mid"), cdDoc()));

    expect(moveBlockMergingLists(editor, 2, 0)).toBe(true);
    expect(types(editor)).toEqual(["paragraph", "paragraph", "bulletList"]);
    expect(texts(editor)).toEqual(["mid", "top", ""]);
    expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});

test("moveBlockMergingLists merges when the block moves below both lists", () => {
    const editor = makeDragEditor(docOf(abDoc(), paraText("mid"), cdDoc(), paraText("tail")));

    expect(moveBlockMergingLists(editor, 1, 3)).toBe(true);
    expect(types(editor)).toEqual(["bulletList", "paragraph", "paragraph"]);
    expect(texts(editor)).toEqual(["", "mid", "tail"]);
    expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);

    editor.destroy();
});

test("moveBlockMergingLists keeps the first list's start number", () => {
    const first = orderedList([orderedItem("a"), orderedItem("b")], 5);
    const second = orderedList([orderedItem("c"), orderedItem("d")], 1);
    const editor = makeDragEditor(docOf(first, paraText("mid"), second));

    expect(moveBlockMergingLists(editor, 1, 3)).toBe(true);

    expect(types(editor)).toEqual(["orderedList", "paragraph"]);
    expect(docJson(editor).content?.[0]?.attrs?.start).toBe(5);
    expect(itemTexts(editor)).toEqual(["a", "b", "c", "d"]);

    editor.destroy();
});

test("moveBlockMergingLists moves plainly when no lists are separated", () => {
    const editor = makeDragEditor(textDoc("a", "b", "c"));

    expect(moveBlockMergingLists(editor, 1, 0)).toBe(true);
    expect(texts(editor)).toEqual(["b", "a", "c"]);

    editor.destroy();

    const bullets = bulletList([listItem([para()])]);
    const ordered = orderedList([listItem([para()])]);
    const mixed = makeDragEditor(docOf(bullets, headingText(2, "h"), ordered));

    expect(moveBlockMergingLists(mixed, 1, 0)).toBe(true);
    expect(types(mixed)).toEqual(["heading", "bulletList", "orderedList"]);

    mixed.destroy();
});
