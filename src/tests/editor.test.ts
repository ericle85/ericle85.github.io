import { sleep } from "bun";
import { expect, test } from "bun:test";
import { TextSelection } from "@tiptap/pm/state";
import { Block } from "../components/blocks/block";
import { getContent, getPageList, getTitle, setPageList } from "../lib/store";
import { insertBlockAtTop } from "../lib/editor";
import { isSlashMenuOpen, registerSlashMenu } from "../components/slash-menu/slash-menu";
import { slashItems } from "../components/slash-menu/slash-menu-items";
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
    typeSlash,
    typeTextInput,
} from "./editor-test-helpers";
import { domDocument, domWindow, makeEditor } from "./editor-test-setup";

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

test("editor schema accepts and round-trips subpage nodes", () => {
    const editor = makeEditor({ type: "doc", content: [para(), subpage("untitled-1")] });
    const doc = docJson(editor);

    expect(doc.content?.[1]).toEqual({ type: "subpage", attrs: { slug: "untitled-1" } });

    editor.destroy();
});

test("typing / opens the slash menu popup with items", async () => {
    const editor = makeEditor();
    registerSlashMenu(editor, "home");
    await typeSlash(editor);
    const popup = domDocument.querySelector(".slash-menu");

    expect(popup).not.toBeNull();
    expect(popup?.querySelectorAll(".slash-item")).toHaveLength(slashItems("home").length);
    expect(isSlashMenuOpen()).toBe(true);

    editor.destroy();

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(isSlashMenuOpen()).toBe(false);
});

test("clicking after a stale / in existing text does not open the popup", async () => {
    const editor = makeEditor({ type: "doc", content: [paraText("a / b")] });
    registerSlashMenu(editor, "home");
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 4)));
    await sleep(50);

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(isSlashMenuOpen()).toBe(false);

    editor.destroy();
});

test("pasting / does not open the popup", async () => {
    const editor = makeEditor();
    registerSlashMenu(editor, "home");
    editor.commands.focus();
    editor.view.dispatch(editor.state.tr.insertText("/").setMeta("uiEvent", "paste").setMeta("paste", true));
    await sleep(50);

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(isSlashMenuOpen()).toBe(false);

    editor.destroy();
});

test("deleting characters around an existing / does not open the popup", async () => {
    const editor = makeEditor({ type: "doc", content: [paraText("a / b")] });
    registerSlashMenu(editor, "home");
    editor.view.dispatch(editor.state.tr.delete(4, 5));
    await sleep(50);

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(isSlashMenuOpen()).toBe(false);

    editor.destroy();
});

test("redoing a typed / does not open the popup", async () => {
    const editor = makeEditor();
    registerSlashMenu(editor, "home");
    await typeSlash(editor);

    expect(domDocument.querySelector(".slash-menu")).not.toBeNull();

    editor.commands.undo();
    await sleep(50);
    editor.commands.redo();
    await sleep(50);

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(isSlashMenuOpen()).toBe(false);

    editor.destroy();
});

test("typing /query filters the popup, arrows move, enter applies", async () => {
    const editor = makeEditor();
    registerSlashMenu(editor, "home");
    await typeSlash(editor);
    editor.commands.insertContentAt({ from: editor.state.selection.from, to: editor.state.selection.from }, "head");
    await sleep(50);
    const popup = domDocument.querySelector(".slash-menu");

    expect(popup).not.toBeNull();
    expect(popup?.querySelectorAll(".slash-item")).toHaveLength(3);

    keydown(editor, "ArrowDown");

    expect(popup?.querySelectorAll(".slash-item.active .slash-item-title")[0]?.textContent).toBe("Heading 2");

    keydown(editor, "Enter");
    await sleep(50);

    expect(editor.isActive("heading", { level: 2 })).toBe(true);
    expect(editor.getText().trim()).toBe("");
    expect(domDocument.querySelector(".slash-menu")).toBeNull();

    editor.destroy();
});

test("escape closes the menu without leaking to window listeners", async () => {
    const editor = makeEditor();
    registerSlashMenu(editor, "home");
    await typeSlash(editor);

    expect(isSlashMenuOpen()).toBe(true);

    let sawOpenAtWindow = false;
    const onWindowKeyDown = () => {
        sawOpenAtWindow = isSlashMenuOpen();
    };
    domWindow.addEventListener("keydown", onWindowKeyDown, true);
    keydown(editor, "Escape");
    domWindow.removeEventListener("keydown", onWindowKeyDown, true);

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(isSlashMenuOpen()).toBe(false);
    expect(sawOpenAtWindow).toBe(true);

    editor.destroy();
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

test("subpage slash action opens the page picker and choosing new page inserts a reference", () => {
    const editor = makeEditor();
    editor.view.dom.focus();
    registerSlashMenu(editor, "home");
    const subpageItem = slashItems("home").find((item) => item.id === "subpage");

    expect(subpageItem).toBeDefined();

    subpageItem?.action(editor);

    const popup = domDocument.querySelector(".slash-menu");

    expect(popup).not.toBeNull();
    expect(popup?.querySelector(".slash-item-title")?.textContent).toBe("New page");
    expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Page");

    keydown(editor, "Enter");

    const doc = docJson(editor);

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(JSON.stringify(doc)).toContain('"subpage"');

    const slug = String(doc.content?.[0]?.attrs?.slug ?? "");

    expect(getContent(slug)).toBeDefined();
    expect(getTitle(slug)).toBe("Untitled");
    expect(doc.content?.[1]).toEqual({ type: "paragraph", attrs: { indent: 0 } });
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");

    editor.destroy();
});

test("page picker lists pages after /page enter, filters by title, and links an existing page", async () => {
    const previous = getPageList();
    setPageList([
        { slug: "about", title: "About", parent: null },
        { slug: "projects", title: "Projects", parent: null },
    ]);
    try {
        const editor = makeEditor();
        editor.view.dom.focus();
        registerSlashMenu(editor, "home");
        await typeSlash(editor);
        editor.commands.insertContentAt({ from: editor.state.selection.from, to: editor.state.selection.from }, "page");
        await sleep(50);
        keydown(editor, "Enter");
        await sleep(20);

        const popup = domDocument.querySelector(".slash-menu");
        const titles = Array.from(popup?.querySelectorAll(".slash-item-title") ?? [], (node) => node.textContent);

        expect(titles).toEqual(["New page", "About", "Projects"]);
        expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Page");

        typeTextInput(editor, "pro");
        const filteredTitles = Array.from(
            popup?.querySelectorAll(".slash-item-title") ?? [],
            (node) => node.textContent,
        );

        expect(filteredTitles).toEqual(["New page", "Projects"]);

        keydown(editor, "ArrowDown");
        keydown(editor, "Enter");
        await sleep(20);

        const doc = docJson(editor);

        expect(domDocument.querySelector(".slash-menu")).toBeNull();
        expect(doc.content?.[0]).toMatchObject({ type: "subpage", attrs: { slug: "projects" } });
        expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Press / to insert blocks");

        editor.destroy();
    } finally {
        setPageList(previous);
    }
});

test("escape closes the page picker and keeps the caret in the block", async () => {
    const editor = makeEditor();
    editor.view.dom.focus();
    registerSlashMenu(editor, "home");
    slashItems("home")
        .find((item) => item.id === "subpage")
        ?.action(editor);

    expect(domDocument.querySelector(".slash-menu")).not.toBeNull();
    expect(isSlashMenuOpen()).toBe(true);

    keydown(editor, "Escape");

    expect(domDocument.querySelector(".slash-menu")).toBeNull();
    expect(isSlashMenuOpen()).toBe(false);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.view.dom.querySelector<HTMLElement>("p")?.dataset.ghost).toBe("Press / to insert blocks");

    editor.destroy();
});
