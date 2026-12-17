import { expect, test } from "bun:test";
import { filterSlashItems, slashItems } from "../components/editor/slash-menu/slash-menu";
import { filterPageChoices, openPagePicker } from "../components/editor/slash-menu/page-picker";
import { insertSubpageLink } from "../components/editor/slash-menu/subpage-insert";
import { keydown, para, paraText, subpage } from "./editor-test-helpers";
import { domDocument, makeEditor } from "./editor-test-setup";
import { getPageList, setPageList, setTitle } from "../lib/store";

test("filterSlashItems filters by title, case-insensitive", () => {
    const items = slashItems("home");

    expect(filterSlashItems(items, "")).toHaveLength(items.length);
    expect(filterSlashItems(items, "head").map((item) => item.id)).toEqual(["heading1", "heading2", "heading3"]);
    expect(filterSlashItems(items, "PAGE").map((item) => item.id)).toEqual(["subpage"]);
    expect(filterSlashItems(items, "zzz")).toHaveLength(0);
});

test("slashItems includes the core block set", () => {
    const ids = slashItems("home").map((item) => item.id);
    for (const id of ["text", "heading1", "heading2", "heading3", "bulletList", "numberedList", "divider", "subpage"]) {
        expect(ids).toContain(id);
    }
});

test("filterPageChoices always puts new page first and filters existing pages by title", () => {
    const previous = getPageList();
    setPageList([
        { slug: "about", title: "About", parent: null },
        { slug: "projects", title: "Projects", parent: null },
    ]);
    try {
        expect(filterPageChoices("").map((choice) => choice.title)).toEqual(["New page", "About", "Projects"]);
        expect(filterPageChoices("", "about").map((choice) => choice.title)).toEqual(["New page", "Projects"]);
        expect(filterPageChoices("pro").map((choice) => choice.title)).toEqual(["New page", "Projects"]);
        expect(filterPageChoices("zzz").map((choice) => choice.title)).toEqual(["New page"]);

        setTitle("about", "Renamed");

        expect(filterPageChoices("").map((choice) => choice.title)).toEqual(["New page", "Renamed", "Projects"]);
        expect(filterPageChoices("renamed")[1]?.slug).toBe("about");
    } finally {
        setPageList(previous);
    }
});

test("inserting a second link to a page puts the caret after the new link", () => {
    const editor = makeEditor({ type: "doc", content: [subpage("home"), paraText("after first"), para()] });
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    insertSubpageLink(editor, "home");

    expect(editor.state.doc.children.filter((node) => node.type.name === "subpage")).toHaveLength(2);
    expect(editor.state.selection.from).toBe(editor.state.doc.content.size - 1);
    expect(editor.state.selection.$from.parent.textContent).toBe("");

    editor.destroy();
});

test("Enter selects the displayed page even if the manifest changes while the picker is open", () => {
    const previous = getPageList();
    const editor = makeEditor();
    try {
        setPageList([{ slug: "about", title: "About", parent: null }]);
        openPagePicker(editor, "home");
        keydown(editor, "ArrowDown");

        expect(domDocument.querySelector(".slash-item.active")?.textContent).toBe("About");

        setPageList([{ slug: "projects", title: "Projects", parent: null }]);
        keydown(editor, "Enter");

        expect(editor.state.doc.firstChild?.attrs.slug).toBe("about");
    } finally {
        editor.destroy();
        setPageList(previous);
    }
});
