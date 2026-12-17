import { expect, test } from "bun:test";
import { bulletList, docJson, orderedItem, orderedList, paraText } from "./editor-test-helpers";
import { splitListAt } from "../components/editor/drag-handle/drag-handle-moves";
import { docOf, itemPos, itemTexts, makeDragEditor, types } from "./drag-handle-test-helpers";

function abcList(): object {
    return bulletList([orderedItem("a"), orderedItem("b"), orderedItem("c")]);
}

test("splitListAt splits a list and inserts the block between the halves", () => {
    const editor = makeDragEditor(docOf(paraText("top"), abcList(), paraText("bottom")));

    expect(splitListAt({ editor, listDocIndex: 1, splitPos: itemPos(editor, 1), blockFrom: 0 })).toBe(true);

    const json = docJson(editor);

    expect(types(editor)).toEqual(["bulletList", "paragraph", "bulletList", "paragraph"]);
    expect(json.content?.[0]?.content).toHaveLength(1);
    expect(json.content?.[2]?.content).toHaveLength(2);
    expect(itemTexts(editor)).toEqual(["a", "b", "c"]);
    expect(json.content?.[1]?.content?.[0]?.text).toBe("top");
    expect(json.content?.[3]?.content?.[0]?.text).toBe("bottom");

    editor.destroy();
});

test("splitListAt works when the dragged block sits after the list", () => {
    const editor = makeDragEditor(docOf(abcList(), paraText("tail")));

    expect(splitListAt({ editor, listDocIndex: 0, splitPos: itemPos(editor, 2), blockFrom: 1 })).toBe(true);

    const json = docJson(editor);

    expect(types(editor)).toEqual(["bulletList", "paragraph", "bulletList"]);
    expect(json.content?.[0]?.content).toHaveLength(2);
    expect(json.content?.[2]?.content).toHaveLength(1);
    expect(itemTexts(editor)).toEqual(["a", "b", "c"]);

    editor.destroy();
});

test("splitListAt keeps the original start number in the second half", () => {
    const list = orderedList([orderedItem("a"), orderedItem("b"), orderedItem("c"), orderedItem("d")], 5);
    const editor = makeDragEditor(docOf(paraText("top"), list));

    expect(splitListAt({ editor, listDocIndex: 1, splitPos: itemPos(editor, 2), blockFrom: 0 })).toBe(true);

    const json = docJson(editor);

    expect(types(editor)).toEqual(["orderedList", "paragraph", "orderedList"]);
    expect(json.content?.[0]?.content).toHaveLength(2);
    expect(json.content?.[2]?.content).toHaveLength(2);
    expect(json.content?.[0]?.attrs?.start).toBe(5);
    expect(json.content?.[2]?.attrs?.start).toBe(5);

    editor.destroy();
});

test("splitListAt rejects a split before the first item and non-list targets", () => {
    const list = bulletList([orderedItem("a"), orderedItem("b")]);
    const editor = makeDragEditor(docOf(paraText("top"), list));

    expect(splitListAt({ editor, listDocIndex: 1, splitPos: itemPos(editor, 0), blockFrom: 0 })).toBe(false);
    expect(splitListAt({ editor, listDocIndex: 0, splitPos: itemPos(editor, 0), blockFrom: 1 })).toBe(false);

    editor.destroy();
});
