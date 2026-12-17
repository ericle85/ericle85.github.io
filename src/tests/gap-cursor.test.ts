import { expect, test } from "bun:test";
import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { GhostText } from "../components/blocks/ghost-text";
import { baseExtensions } from "../lib/extensions";
import { para, subpage } from "./editor-test-helpers";
import { domDocument } from "./editor-test-setup";

const arrowCodes = { ArrowUp: 38, ArrowDown: 40 };

function pressArrow(editor: Editor, key: keyof typeof arrowCodes, repeat = false): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        key,
        code: key,
        keyCode: arrowCodes[key],
        repeat,
        bubbles: true,
        cancelable: true,
    });
    editor.view.dom.dispatchEvent(event);
    return event;
}

test("arrow keys move between page blocks without wrapping or leaving stale pointer hover", () => {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    const editor = new Editor({
        element,
        extensions: [...baseExtensions, GhostText],
        content: { type: "doc", content: [subpage("a"), subpage("b"), para()] },
    });

    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 1)));
    pressArrow(editor, "ArrowUp");

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(0);
    expect((editor.view.dom.children[0] as HTMLElement).classList.contains("selected-block")).toBe(true);

    expect(pressArrow(editor, "ArrowUp", true).defaultPrevented).toBe(true);
    expect(editor.state.selection.from).toBe(0);

    pressArrow(editor, "ArrowDown");

    expect(editor.state.selection.from).toBe(1);
    expect(domDocument.documentElement.classList.contains("hide-cursor")).toBe(true);

    editor.view.dom.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));

    expect(domDocument.documentElement.classList.contains("hide-cursor")).toBe(false);

    editor.destroy();
});
