import { expect, test } from "bun:test";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { docJson, itemTexts, orderedItem, orderedList, paraText } from "./editor-test-helpers";
import { makeEditor } from "./editor-test-setup";

function deleteRemovedBlock(tr: Transaction, pos: number, node: PMNode): number {
    if (node.textContent === "remove") {
        tr.delete(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize));
    }
    return pos + node.nodeSize;
}

test("merging two pairs of lists keeps the caret offset in the second pair", () => {
    const content = [
        orderedList([orderedItem("one")], 5),
        paraText("remove"),
        orderedList([orderedItem("two")]),
        paraText("keep"),
        orderedList([orderedItem("three")], 9),
        paraText("remove"),
        orderedList([orderedItem("four")]),
        paraText("tail"),
    ];
    const editor = makeEditor({ type: "doc", content });
    const { doc, tr } = editor.state;
    const end = doc.content.size - doc.lastChild!.nodeSize;
    const caret = end - doc.resolve(end).nodeBefore!.nodeSize + 3;
    doc.children.reduce((pos, node) => deleteRemovedBlock(tr, pos, node), 0);
    tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(caret)));
    editor.view.dispatch(tr);

    const lists = docJson(editor).content?.filter((node) => node.type === "orderedList") ?? [];

    expect(lists.map((node) => node.attrs?.start)).toEqual([5, 9]);
    expect(lists.map((node) => itemTexts(node.content ?? []))).toEqual([
        ["one", "two"],
        ["three", "four"],
    ]);
    expect(editor.state.selection.$from.parent.textContent).toBe("four");
    expect(editor.state.selection.$from.parentOffset).toBe(0);

    editor.destroy();
});
