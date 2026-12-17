import { expect, test } from "bun:test";
import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { GhostText } from "../components/editor/blocks/ghost-text";
import { baseExtensions } from "../lib/extensions";
import { listItem, para, subpage } from "./editor-test-helpers";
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

function noteSubpagePosition(positions: number[], node: { type: { name: string } }, pos: number): void {
    if (node.type.name === "subpage") {
        positions.push(pos);
    }
}

test.each(["doc", "bulletList", "orderedList"])("page block arrow navigation does not wrap in a %s", (type) => {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    const pages = [subpage("a"), subpage("b")];
    const content = [...pages, para()];
    if (type !== "doc") {
        content.splice(0, pages.length, { type, content: pages.map((page) => listItem([page])) });
    }
    const editor = new Editor({
        element,
        extensions: [...baseExtensions, GhostText],
        content: { type: "doc", content },
    });

    const positions: number[] = [];
    editor.state.doc.descendants((node, pos) => noteSubpagePosition(positions, node, pos));
    const [first, second] = positions as [number, number];
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, second)));
    pressArrow(editor, "ArrowUp");

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(first);
    expect(editor.view.dom.querySelector<HTMLAnchorElement>("a.selected-block")?.dataset.subpage).toBe("a");

    expect(pressArrow(editor, "ArrowUp", true).defaultPrevented).toBe(true);
    expect(editor.state.selection.from).toBe(first);

    pressArrow(editor, "ArrowDown");

    expect(editor.state.selection.from).toBe(second);
    expect(domDocument.documentElement.classList.contains("hide-cursor")).toBe(true);

    editor.view.dom.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));

    expect(domDocument.documentElement.classList.contains("hide-cursor")).toBe(false);

    editor.destroy();
});
