import { sleep } from "bun";
import { expect, test } from "bun:test";
import { getContent, getPageList, getTitle, setPageList } from "../lib/store";
import { isSlashMenuOpen, registerSlashMenu } from "../components/editor/slash-menu/slash-menu";
import { slashItems } from "../components/editor/slash-menu/slash-menu-items";
import { docJson, keydown, typeSlash, typeTextInput } from "./editor-test-helpers";
import { domDocument, makeEditor } from "./editor-test-setup";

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
        const itemTitles = popup?.querySelectorAll(".slash-item-title") ?? [];
        const filteredTitles = Array.from(itemTitles, (node) => node.textContent);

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
