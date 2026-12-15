import { expect, test } from "bun:test";
import {
    bulletList,
    docJson,
    itemTexts,
    keydown,
    middleParagraph,
    orderedItem,
    orderedList,
    paraText,
    typeListMarker,
} from "./editor-test-helpers";
import { makeEditor } from "./editor-test-setup";

test("deleting a block between two ordered lists merges them and renumbers", () => {
    const content = [
        orderedList([orderedItem("one"), orderedItem("two")], 5),
        paraText("middle"),
        orderedList([orderedItem("three"), orderedItem("four")], 1),
    ];
    const editor = makeEditor({ type: "doc", content });
    const { pos, size } = middleParagraph(editor.state.doc);
    editor.commands.setTextSelection(pos + 10);
    editor.commands.deleteRange({ from: pos, to: pos + size });
    const doc = docJson(editor);
    const lists = doc.content?.filter((node) => node.type === "orderedList") ?? [];

    expect(lists).toHaveLength(1);
    expect(lists[0]?.attrs?.start).toBe(5);
    expect(itemTexts(lists[0]?.content ?? [])).toEqual(["one", "two", "three", "four"]);
    expect(editor.state.selection.$from.node(-1)?.textContent).toBe("three");

    editor.destroy();
});

test("deleting a block between two bullet lists merges them", () => {
    const editor = makeEditor({
        type: "doc",
        content: [bulletList([orderedItem("a"), orderedItem("b")]), paraText("middle"), bulletList([orderedItem("c")])],
    });
    const { pos, size } = middleParagraph(editor.state.doc);
    editor.commands.deleteRange({ from: pos, to: pos + size });
    const doc = docJson(editor);
    const lists = doc.content?.filter((node) => node.type === "bulletList") ?? [];

    expect(lists).toHaveLength(1);
    expect(lists[0]?.content).toHaveLength(3);

    editor.destroy();
});

test("a non-deleting change does not merge adjacent lists", () => {
    const editor = makeEditor({
        type: "doc",
        content: [orderedList([orderedItem("one")]), paraText("middle"), orderedList([orderedItem("two")])],
    });
    const { pos } = middleParagraph(editor.state.doc);
    editor.commands.insertContentAt({ from: pos + 1, to: pos + 1 }, "x");
    const doc = docJson(editor);
    const lists = doc.content?.filter((node) => node.type === "orderedList") ?? [];

    expect(lists).toHaveLength(2);

    editor.destroy();
});

test("backspace on an empty bullet list item lifts it back to a text block", async () => {
    const editor = makeEditor();
    await typeListMarker(editor, "- ");

    expect(editor.state.doc.child(0).type.name).toBe("bulletList");

    keydown(editor, "Backspace");
    const doc = docJson(editor);

    expect(doc.content?.[0]?.type).toBe("paragraph");
    expect(doc.content?.[0]?.content).toBeUndefined();
    expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Press / to insert blocks");

    editor.destroy();
});

test("backspace on an empty numbered list item lifts it back to a text block", async () => {
    const editor = makeEditor();
    await typeListMarker(editor, "1. ");

    expect(editor.state.doc.child(0).type.name).toBe("orderedList");

    keydown(editor, "Backspace");
    const doc = docJson(editor);

    expect(doc.content?.[0]?.type).toBe("paragraph");
    expect(doc.content?.[0]?.content).toBeUndefined();

    editor.destroy();
});

test("backspace on a non-empty list item does not lift it out of the list", () => {
    const editor = makeEditor({ type: "doc", content: [bulletList([orderedItem("hi")])] });
    editor.commands.setTextSelection(5);
    keydown(editor, "Backspace");
    const doc = docJson(editor);

    expect(doc.content?.[0]?.type).toBe("bulletList");

    editor.destroy();
});
