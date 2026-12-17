import { expect, test } from "bun:test";
import { Block } from "../components/editor/blocks/defined-blocks/blocks";
import { insertBlockAtTop } from "../lib/editor";
import { registerSlashMenu } from "../components/editor/slash-menu/slash-menu";
import { slashItems } from "../components/editor/slash-menu/slash-menu-items";
import {
    bulletList,
    docJson,
    emptyTextblockPositions,
    heading,
    headingText,
    keydown,
    listItem,
    listItemTextblockPositions,
    orderedList,
    para,
    paraText,
    subpage,
} from "./editor-test-helpers";
import { makeEditor } from "./editor-test-setup";

const Note = Block.extend({
    name: "note",
    content: "inline*",
    ghostText: "Write a note",
    parseHTML() {
        return [{ tag: "aside" }];
    },
    renderHTML({ HTMLAttributes }) {
        return ["aside", HTMLAttributes, 0];
    },
});

test("ghost text shows in the empty block with the cursor, headings always", () => {
    const emptyItem = listItem([para()]);
    const editor = makeEditor({
        type: "doc",
        content: [para(), heading(1), heading(3), bulletList([emptyItem]), orderedList([emptyItem])],
    });
    editor.view.dom.focus();
    const { dom } = editor.view;
    const positions = emptyTextblockPositions(editor.state.doc);

    expect(positions.length).toBeGreaterThanOrEqual(5);

    const [pPos, h1Pos, , ulPos] = positions as [number, number, number, number];

    editor.commands.setTextSelection(pPos);

    expect(dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Press / to insert blocks");
    expect(dom.querySelector<HTMLElement>("h1")?.dataset.ghost).toBe("Heading 1");
    expect(dom.querySelector<HTMLElement>("h3")?.dataset.ghost).toBe("Heading 3");
    expect(dom.querySelector<HTMLElement>("ul li p")?.dataset.ghost).toBeUndefined();
    expect(dom.querySelector<HTMLElement>("ol li p")?.dataset.ghost).toBeUndefined();

    editor.commands.setTextSelection(h1Pos);

    expect(dom.querySelector<HTMLElement>("h1")?.dataset.ghost).toBe("Heading 1");
    expect(dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBeUndefined();

    editor.commands.setTextSelection(ulPos);

    expect(dom.querySelector<HTMLElement>("ul li p")?.dataset.ghost).toBe("List");
    expect(dom.querySelector<HTMLElement>("ol li p")?.dataset.ghost).toBeUndefined();

    editor.commands.setTextSelection(pPos);
    editor.commands.insertContent("Hi");

    expect(dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBeUndefined();

    editor.commands.deleteRange({ from: pPos, to: pPos + 2 });

    expect(dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Press / to insert blocks");

    editor.destroy();
});

test("list items can hold a subpage as their content", () => {
    const subpageItem = listItem([subpage("home")]);
    const editor = makeEditor({ type: "doc", content: [bulletList([subpageItem])] });
    const doc = docJson(editor);

    expect(doc.content?.[0]?.content?.[0]?.content?.[0]).toEqual({ type: "subpage", attrs: { slug: "home" } });

    editor.destroy();
});

test("subpage slash action inside a list item gives the caret line its own item", () => {
    const textItem = listItem([paraText("one")]);
    const emptyItem = listItem([para()]);
    const editor = makeEditor({ type: "doc", content: [bulletList([textItem, emptyItem])] });
    registerSlashMenu(editor, "home");
    const positions = listItemTextblockPositions(editor.state.doc);

    expect(positions).toHaveLength(1);

    const [emptyItemPos] = positions as [number];
    editor.commands.setTextSelection(emptyItemPos);
    const subpageItem = slashItems("home").find((item) => item.id === "subpage");
    subpageItem?.action(editor);
    keydown(editor, "Enter");
    const items = docJson(editor).content?.[0]?.content ?? [];

    expect(items).toHaveLength(3);
    expect(items[0]?.content?.[0]?.content).toEqual([{ type: "text", text: "one" }]);
    expect(items[1]?.content?.[0]).toMatchObject({ type: "subpage" });
    expect(items[2]?.content).toEqual([{ type: "paragraph", attrs: { indent: 0 } }]);
    expect(editor.state.selection.$from.node(-1).type.name).toBe("listItem");
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});

test("Enter inside an empty list item that follows another item adds an item", () => {
    const subpageItem = listItem([subpage("home")]);
    const emptyItem = listItem([para()]);
    const editor = makeEditor({ type: "doc", content: [bulletList([subpageItem, emptyItem])] });
    const [cursorPos] = listItemTextblockPositions(editor.state.doc) as [number];
    editor.commands.setTextSelection(cursorPos);
    keydown(editor, "Enter");
    const items = docJson(editor).content?.[0]?.content ?? [];

    expect(items).toHaveLength(3);
    expect(items[2]?.content).toEqual([{ type: "paragraph", attrs: { indent: 0 } }]);
    expect(editor.state.selection.$from.node(-1).type.name).toBe("listItem");

    editor.destroy();
});

test("Enter inside a subpage list item creates a new list item below it", () => {
    const item = listItem([subpage("home"), para()]);
    const editor = makeEditor({ type: "doc", content: [bulletList([item])] });
    const [cursorPos] = listItemTextblockPositions(editor.state.doc) as [number];
    editor.commands.setTextSelection(cursorPos);
    keydown(editor, "Enter");
    const items = docJson(editor).content?.[0]?.content ?? [];

    expect(items).toHaveLength(2);
    expect(items[0]?.content?.[0]).toMatchObject({ type: "subpage" });
    expect(items[1]?.content).toEqual([{ type: "paragraph", attrs: { indent: 0 } }]);
    expect(editor.state.selection.$from.node(-1).type.name).toBe("listItem");
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});

test("ghost text uses the block's ghostText property", () => {
    const editor = makeEditor({ type: "doc", content: [{ type: "note" }] }, [Note]);
    editor.view.dom.focus();
    editor.commands.setTextSelection(1);

    expect(editor.view.dom.querySelector<HTMLElement>("aside")?.dataset.ghost).toBe("Write a note");

    editor.destroy();
});

test("heading ghost text stays after the cursor leaves its block", () => {
    const editor = makeEditor({ type: "doc", content: [heading(1), para()] });
    editor.view.dom.focus();
    editor.commands.setTextSelection(1);

    expect(editor.view.dom.querySelector<HTMLElement>("h1")?.dataset.ghost).toBe("Heading 1");

    editor.commands.setTextSelection(4);

    expect(editor.view.dom.querySelector<HTMLElement>("h1")?.dataset.ghost).toBe("Heading 1");

    editor.view.dom.blur();

    expect(editor.view.dom.querySelector<HTMLElement>("h1")?.dataset.ghost).toBeUndefined();

    editor.destroy();
});

test("ghost text disappears when the editor loses focus", () => {
    const editor = makeEditor({ type: "doc", content: [para(), para()] });
    editor.view.dom.focus();
    editor.commands.setTextSelection(1);

    expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Press / to insert blocks");

    editor.view.dom.blur();

    expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBeUndefined();

    editor.view.dom.focus();

    expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Press / to insert blocks");

    editor.destroy();
});

test("insertBlockAtTop pushes existing blocks down and puts the cursor in the new block", () => {
    const editor = makeEditor({ type: "doc", content: [headingText(1, "Old top"), para()] });
    insertBlockAtTop(editor);
    const doc = docJson(editor);

    expect(doc.content?.[0]).toEqual({ type: "paragraph", attrs: { indent: 0 } });
    expect(doc.content?.[1]?.type).toBe("heading");
    expect(doc.content?.[1]?.content?.[0]?.text).toBe("Old top");
    expect(doc.content?.[2]?.type).toBe("paragraph");
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});
