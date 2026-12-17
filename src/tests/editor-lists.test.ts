import { expect, test } from "bun:test";
import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { slashItems } from "../components/editor/slash-menu/slash-menu-items";
import {
    blockPosition,
    bulletList,
    docJson,
    itemTexts,
    keydown,
    listItem,
    middleParagraph,
    orderedItem,
    orderedList,
    paraText,
    subpage,
    typeListMarker,
} from "./editor-test-helpers";
import { makeEditor } from "./editor-test-setup";

interface TextblockSearch {
    text: string;
    pos: number;
}

function noteTextblock(search: TextblockSearch, node: PMNode, pos: number): void {
    if (node.isTextblock && node.textContent === search.text) {
        search.pos = pos;
    }
}

function textblockCaretPosition(editor: Editor, text: string): number {
    const search: TextblockSearch = { text, pos: 0 };
    editor.state.doc.descendants((node, pos) => noteTextblock(search, node, pos));
    return search.pos + 2;
}

test("Enter on a page block inside a list item creates a new list item below it", () => {
    const list = bulletList([listItem([subpage("home")]), listItem([paraText("two")])]);
    const editor = makeEditor({ type: "doc", content: [list] });
    editor.commands.setTextSelection(1);
    keydown(editor, "ArrowDown");

    expect(editor.state.selection instanceof NodeSelection).toBe(true);

    keydown(editor, "Enter");
    const items = docJson(editor).content?.[0]?.content ?? [];

    expect(items).toHaveLength(3);
    expect(items[0]?.content?.[0]).toMatchObject({ type: "subpage" });
    expect(items[1]?.content).toEqual([{ type: "paragraph", attrs: { indent: 0 } }]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});

test("deleting the last block in a list item removes the empty item", () => {
    const list = orderedList([listItem([subpage("home")])]);
    const editor = makeEditor({ type: "doc", content: [paraText("hello"), list] });
    const subpagePos = blockPosition(editor.state.doc, "subpage");
    editor.view.dispatch(editor.state.tr.delete(subpagePos, subpagePos + 1));
    const content = docJson(editor).content ?? [];

    expect(content).toHaveLength(1);
    expect(content[0]?.type).toBe("paragraph");

    editor.destroy();
});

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

test("divider in the middle of a bullet list splits the list", () => {
    const list = bulletList([
        listItem([paraText("apple")]),
        listItem([paraText("banana")]),
        listItem([paraText("cherry")]),
    ]);
    const editor = makeEditor({ type: "doc", content: [list] });
    editor.commands.setTextSelection(textblockCaretPosition(editor, "banana"));
    slashItems("home")
        .find((item) => item.id === "divider")
        ?.action(editor);
    const content = docJson(editor).content ?? [];
    const lists = content.filter((block) => block.type === "bulletList");

    expect(content.filter((block) => block.type === "horizontalRule")).toHaveLength(1);
    expect(lists).toHaveLength(2);
    expect(itemTexts(lists[0]?.content ?? [])).toEqual(["apple", "banana"]);
    expect(itemTexts(lists[1]?.content ?? [])).toEqual(["cherry"]);
    expect(editor.state.selection.$from.parent.textContent).toBe("cherry");

    editor.destroy();
});

test("divider in the middle of a numbered list splits the list", () => {
    const list = orderedList([orderedItem("one"), orderedItem("two"), orderedItem("three")]);
    const editor = makeEditor({ type: "doc", content: [list] });
    editor.commands.setTextSelection(textblockCaretPosition(editor, "two"));
    slashItems("home")
        .find((item) => item.id === "divider")
        ?.action(editor);
    const content = docJson(editor).content ?? [];
    const lists = content.filter((block) => block.type === "orderedList");

    expect(content.filter((block) => block.type === "horizontalRule")).toHaveLength(1);
    expect(lists).toHaveLength(2);
    expect(itemTexts(lists[0]?.content ?? [])).toEqual(["one", "two"]);
    expect(itemTexts(lists[1]?.content ?? [])).toEqual(["three"]);
    expect(editor.state.selection.$from.parent.textContent).toBe("three");

    editor.destroy();
});

test("text slash action mid-paragraph inserts a new paragraph below with the caret in it", () => {
    const editor = makeEditor({ type: "doc", content: [paraText("hello")] });
    editor.commands.setTextSelection(4);
    slashItems("home")
        .find((item) => item.id === "text")
        ?.action(editor);
    const content = docJson(editor).content ?? [];

    expect(content).toHaveLength(2);
    expect(content[0]?.content?.[0]?.text).toBe("hello");
    expect(content[1]).toEqual({ type: "paragraph", attrs: { indent: 0 } });
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.depth).toBe(1);
    expect(editor.state.selection.$from.index(0)).toBe(1);

    editor.destroy();
});

test("bullet list slash action mid-paragraph inserts a new list below with the caret in it", () => {
    const editor = makeEditor({ type: "doc", content: [paraText("hello")] });
    editor.commands.setTextSelection(4);
    slashItems("home")
        .find((item) => item.id === "bulletList")
        ?.action(editor);
    const content = docJson(editor).content ?? [];

    expect(content).toHaveLength(3);
    expect(content[0]?.content?.[0]?.text).toBe("hello");
    expect(content[1]?.type).toBe("bulletList");
    expect(content[1]?.content?.[0]?.content?.[0]?.type).toBe("paragraph");
    expect(content[2]).toEqual({ type: "paragraph", attrs: { indent: 0 } });
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.node(-1).type.name).toBe("listItem");
    expect(editor.state.selection.$from.node(-2).type.name).toBe("bulletList");

    editor.destroy();
});

test("numbered list slash action mid-paragraph inserts a new list below with the caret in it", () => {
    const editor = makeEditor({ type: "doc", content: [paraText("hello")] });
    editor.commands.setTextSelection(4);
    slashItems("home")
        .find((item) => item.id === "numberedList")
        ?.action(editor);
    const content = docJson(editor).content ?? [];

    expect(content).toHaveLength(3);
    expect(content[0]?.content?.[0]?.text).toBe("hello");
    expect(content[1]?.type).toBe("orderedList");
    expect(content[1]?.content?.[0]?.content?.[0]?.type).toBe("paragraph");
    expect(content[2]).toEqual({ type: "paragraph", attrs: { indent: 0 } });
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.node(-2).type.name).toBe("orderedList");

    editor.destroy();
});

test("text, bullet and numbered slash actions convert an empty paragraph in place", () => {
    for (const [id, expected] of [
        ["text", "paragraph"],
        ["bulletList", "bulletList"],
        ["numberedList", "orderedList"],
    ] as const) {
        const editor = makeEditor();
        const item = slashItems("home").find((entry) => entry.id === id);

        item?.action(editor);
        const content = docJson(editor).content ?? [];

        expect(content[0]?.type).toBe(expected);
        expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

        editor.destroy();
    }
});
