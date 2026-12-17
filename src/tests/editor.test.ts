import { sleep } from "bun";
import { expect, test } from "bun:test";
import { TextSelection } from "@tiptap/pm/state";
import { isSlashMenuOpen, registerSlashMenu } from "../components/editor/slash-menu/slash-menu";
import { slashItems } from "../components/editor/slash-menu/slash-menu-items";
import { docJson, keydown, para, paraText, subpage, typeSlash } from "./editor-test-helpers";
import { domDocument, domWindow, makeEditor } from "./editor-test-setup";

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
