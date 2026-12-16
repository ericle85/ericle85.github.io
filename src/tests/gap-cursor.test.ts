import { expect, test } from "bun:test";
import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { GhostText } from "../components/blocks/ghost-text";
import { baseExtensions } from "../lib/extensions";
import { para, subpage } from "./editor-test-helpers";
import { domDocument } from "./editor-test-setup";

test("arrow up from a page block selects the page block above instead of a gap cursor", () => {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    const editor = new Editor({
        element,
        extensions: [...baseExtensions, GhostText],
        content: { type: "doc", content: [subpage("a"), subpage("b"), para()] },
    });

    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 1)));
    editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowUp", code: "ArrowUp", keyCode: 38, bubbles: true, cancelable: true }),
    );

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(0);
    expect((editor.view.dom.children[0] as HTMLElement).classList.contains("selected-block")).toBe(true);

    editor.destroy();
});
