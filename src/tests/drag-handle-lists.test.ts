import { expect, test } from "bun:test";
import { bulletList, docJson, listItem, orderedItem, orderedList, paraText } from "./editor-test-helpers";
import { moveListItem, moveListItemToNewList } from "../components/editor/drag-handle/drag-handle-moves";
import {
    bulletListDoc,
    docOf,
    itemPos,
    itemText,
    itemTexts,
    itemTextsOfList,
    makeDragEditor,
    nestedChildTextOf,
    nestedListTypeOf,
    types,
} from "./drag-handle-test-helpers";

function childItem(): object {
    return listItem([paraText("child")]);
}

function nestedList(): object {
    return bulletList([childItem()]);
}

function nestedParentItem(): object {
    return listItem([paraText("parent"), nestedList()]);
}

function siblingItem(): object {
    return listItem([paraText("sibling")]);
}

function abcItems(): object[] {
    return [orderedItem("a"), orderedItem("b"), orderedItem("c")];
}

function oneToThree(): object[] {
    return [orderedItem("one"), orderedItem("two"), orderedItem("three")];
}

test("moveListItem reorders items within a list", () => {
    const editor = makeDragEditor(bulletListDoc(["a", "b", "c"]));

    expect(moveListItem({ editor, fromPos: itemPos(editor, 0), targetPos: itemPos(editor, 2), after: true })).toBe(
        true,
    );
    expect(itemTexts(editor)).toEqual(["b", "c", "a"]);
    expect(moveListItem({ editor, fromPos: itemPos(editor, 0), targetPos: itemPos(editor, 2), after: true })).toBe(
        true,
    );
    expect(itemTexts(editor)).toEqual(["c", "a", "b"]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});

test("moveListItem moves an item into another list of the same type", () => {
    const editor = makeDragEditor(bulletListDoc(["a", "b"], ["x", "y"]));

    expect(moveListItem({ editor, fromPos: itemPos(editor, 0), targetPos: itemPos(editor, 3), after: true })).toBe(
        true,
    );

    expect(itemTexts(editor)).toEqual(["b", "x", "y", "a"]);
    expect(types(editor).filter((name) => name === "bulletList")).toHaveLength(2);

    editor.destroy();
});

test("moveListItem removes a list left empty by the move", () => {
    const editor = makeDragEditor(bulletListDoc(["a"], ["x", "y"]));

    expect(moveListItem({ editor, fromPos: itemPos(editor, 0), targetPos: itemPos(editor, 2), after: true })).toBe(
        true,
    );

    expect(docJson(editor).content).toHaveLength(1);
    expect(docJson(editor).content?.[0]?.type).toBe("bulletList");
    expect(itemTexts(editor)).toEqual(["x", "y", "a"]);

    editor.destroy();
});

test("moving a list item carries its nested list with it", () => {
    const list = bulletList([nestedParentItem(), siblingItem()]);
    const editor = makeDragEditor(docOf(list));

    expect(moveListItem({ editor, fromPos: itemPos(editor, 1), targetPos: itemPos(editor, 0), after: false })).toBe(
        true,
    );

    const first = docJson(editor).content?.[0] ?? {};

    expect(itemTextsOfList(first)).toEqual(["sibling", "parent"]);
    expect(nestedListTypeOf(first, 1)).toBe("bulletList");
    expect(nestedChildTextOf(first, 1)).toBe("child");

    editor.destroy();
});

test("moveListItemToNewList extracts an item into a new list of the same type", () => {
    const list = bulletList(abcItems());
    const editor = makeDragEditor(docOf(paraText("para"), list, paraText("tail")));

    expect(moveListItemToNewList(editor, itemPos(editor, 1), 2)).toBe(true);

    const json = docJson(editor);

    expect(types(editor)).toEqual(["paragraph", "bulletList", "bulletList", "paragraph"]);
    expect(itemTextsOfList(json.content?.[1] ?? {})).toEqual(["a", "c"]);
    expect(itemText(json, 2, 0)).toBe("b");

    editor.destroy();
});

test("moveListItemToNewList removes the source list when the move empties it", () => {
    const only = listItem([paraText("only")]);
    const list = bulletList([only]);
    const editor = makeDragEditor(docOf(paraText("para"), list, paraText("tail")));

    expect(moveListItemToNewList(editor, itemPos(editor, 0), 3)).toBe(true);

    const json = docJson(editor);

    expect(types(editor)).toEqual(["paragraph", "paragraph", "bulletList"]);
    expect(itemText(json, 2, 0)).toBe("only");

    editor.destroy();
});

test("moveListItemToNewList carries nested blocks with the extracted item", () => {
    const list = bulletList([nestedParentItem(), siblingItem()]);
    const editor = makeDragEditor(docOf(paraText("para"), list));

    expect(moveListItemToNewList(editor, itemPos(editor, 0), 2)).toBe(true);

    const json = docJson(editor);
    const extracted = json.content?.[2] ?? {};

    expect(types(editor)).toEqual(["paragraph", "bulletList", "bulletList"]);
    expect(itemTextsOfList(json.content?.[1] ?? {})).toEqual(["sibling"]);
    expect(itemTextsOfList(extracted)).toEqual(["parent"]);
    expect(nestedListTypeOf(extracted, 0)).toBe("bulletList");
    expect(nestedChildTextOf(extracted, 0)).toBe("child");

    editor.destroy();
});

test("moveListItemToNewList keeps the ordered-list type", () => {
    const list = orderedList(oneToThree(), 1);
    const editor = makeDragEditor(docOf(paraText("para"), list));

    expect(moveListItemToNewList(editor, itemPos(editor, 1), 2)).toBe(true);

    const json = docJson(editor);

    expect(types(editor)).toEqual(["paragraph", "orderedList", "orderedList"]);
    expect(itemTextsOfList(json.content?.[1] ?? {})).toEqual(["one", "three"]);
    expect(itemText(json, 2, 0)).toBe("two");

    editor.destroy();
});
