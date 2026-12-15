import type { Editor } from "@tiptap/core";
import { ListItem as TiptapListItem } from "@tiptap/extension-list";
import { TextSelection } from "@tiptap/pm/state";

const listGhostText = "List";

function listBackspace(editor: Editor): boolean {
    const { state } = editor;
    const { $from, empty } = state.selection;
    if (!empty) {
        return false;
    }
    if ($from.parent.type.name !== "paragraph" || $from.parent.content.size > 0) {
        return false;
    }
    const itemDepth = $from.depth - 1;
    if (itemDepth < 0 || $from.node(itemDepth).type.name !== "listItem") {
        return false;
    }
    if ($from.node(itemDepth).childCount !== 1) {
        return false;
    }
    if ($from.index(itemDepth) !== 0) {
        return false;
    }
    return editor.commands.liftListItem("listItem");
}

function listEnter(editor: Editor): boolean {
    const { state } = editor;
    const { $from } = state.selection;
    const childBlock =
        $from.depth >= 2 &&
        $from.node(-1).type.name === "listItem" &&
        $from.parent.type.name === "paragraph" &&
        $from.index(-1) > 0;
    if (!childBlock && editor.commands.splitListItem("listItem")) {
        return true;
    }
    if ($from.depth < 2) {
        return false;
    }
    const item = $from.node(-1);
    if (
        item.type.name !== "listItem" ||
        item.childCount < 1 ||
        $from.parent.type.name !== "paragraph" ||
        $from.parent.content.size > 0 ||
        $from.indexAfter(-1) !== item.childCount ||
        (item.childCount === 1 && $from.before($from.depth - 1) <= $from.before($from.depth - 2) + 1)
    ) {
        return false;
    }
    return editor.commands.command(({ tr, dispatch }) => {
        const pos = $from.after();
        tr.insert(pos, item.type.create(null, [$from.parent.type.create()]));
        tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 2)));
        dispatch?.(tr);
        return true;
    });
}

function listShortcuts(editor: Editor): Record<string, () => boolean> {
    return {
        Backspace: () => listBackspace(editor),
        Enter: () => listEnter(editor),
        Tab: () => editor.commands.sinkListItem("listItem"),
        "Shift-Tab": () => editor.commands.liftListItem("listItem"),
    };
}

const ListItem = TiptapListItem.extend({
    content: "paragraph? block*",
    addKeyboardShortcuts() {
        return listShortcuts(this.editor);
    },
});

export { ListItem, listGhostText };
