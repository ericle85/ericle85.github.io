import { expect, test } from "bun:test";
import { NodeSelection } from "@tiptap/pm/state";
import { insertSubpageLink } from "../components/editor/slash-menu/subpage-insert";
import { keydown, listItem, para } from "./editor-test-helpers";
import { makeEditor } from "./editor-test-setup";

test.each(["orderedList", "bulletList"])(
    "Backspace after a page in %s selects the page without joining in a blank line",
    (type) => {
        const editor = makeEditor({ type: "doc", content: [{ type, content: [listItem([para()])] }] });
        editor.commands.setTextSelection(3);
        insertSubpageLink(editor, "home");

        keydown(editor, "Backspace");
        keydown(editor, "Backspace");

        const { doc, selection } = editor.state;

        expect(doc.childCount).toBe(2);
        expect(doc.firstChild?.firstChild?.childCount).toBe(1);
        expect(selection).toBeInstanceOf(NodeSelection);
        expect(doc.nodeAt(selection.from)?.type.name).toBe("subpage");

        keydown(editor, "Backspace");

        expect(editor.state.doc.firstChild?.type.name).toBe("paragraph");

        editor.destroy();
    },
);
