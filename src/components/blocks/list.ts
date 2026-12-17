import type { Command, Editor } from "@tiptap/core";
import { ListItem as TiptapListItem } from "@tiptap/extension-list";
import type { Node } from "@tiptap/pm/model";
import {
    NodeSelection,
    Plugin,
    PluginKey,
    Selection,
    TextSelection,
    type Transaction,
    type EditorState,
} from "@tiptap/pm/state";

const listGhostText = "List";

function isListType(name: string): boolean {
    return name === "bulletList" || name === "orderedList";
}

function emptyListItem(node: Node): boolean {
    return node.type.name === "listItem" && node.childCount === 0;
}

function emptyList(node: Node): boolean {
    if (!isListType(node.type.name)) {
        return false;
    }
    return node.childCount === 0 || [...node.children].every(emptyListItem);
}

function noteEmptyRange(ranges: [number, number][], node: Node, pos: number): void {
    if (emptyList(node) || emptyListItem(node)) {
        ranges.push([pos, node.nodeSize]);
    }
}

function pruneEmptyLists(state: EditorState): Transaction | null {
    const { doc, tr } = state;
    const ranges: [number, number][] = [];
    doc.descendants((node, pos) => {
        noteEmptyRange(ranges, node, pos);
    });
    for (const [pos, size] of ranges.sort((a, b) => b[0] - a[0])) {
        tr.delete(pos, pos + size);
    }
    if (!tr.docChanged) {
        return null;
    }
    return tr;
}

function selectPageBeforeParagraph(editor: Editor, pos: number): boolean {
    const { doc, tr } = editor.state;
    const boundary = doc.resolve(pos);
    if (!isListType(boundary.nodeBefore?.type.name ?? "")) {
        return false;
    }
    const previous = Selection.findFrom(boundary, -1);
    if (!(previous instanceof NodeSelection) || previous.node.type.name !== "subpage") {
        return false;
    }
    const end = pos + boundary.nodeAfter!.nodeSize;
    if (end < doc.content.size) {
        tr.delete(pos, end);
    }
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, previous.from)));
    return true;
}

function listBackspace(editor: Editor): boolean {
    const { state } = editor;
    const { $from, empty } = state.selection;
    if (!empty) {
        return false;
    }
    if ($from.parent.type.name !== "paragraph" || $from.parent.content.size > 0) {
        return false;
    }
    if ($from.depth === 1) {
        return selectPageBeforeParagraph(editor, $from.before());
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

function insertChildCommand(pos: number, parent: Node, child: Node): Command {
    return ({ tr, dispatch }) => {
        tr.insert(pos, parent.type.create(null, [child]));
        tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 2)));
        dispatch?.(tr);
        return true;
    };
}

function listEnter(editor: Editor): boolean {
    const { state } = editor;
    const { $from } = state.selection;
    if (state.selection instanceof NodeSelection && $from.parent.type.name === "listItem") {
        const paragraph = state.schema.nodes.paragraph!.create();
        return editor.commands.command(insertChildCommand($from.after(), $from.parent, paragraph));
    }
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
    return editor.commands.command(insertChildCommand($from.after(), item, $from.parent.type.create()));
}

function listShortcuts(editor: Editor): Record<string, () => boolean> {
    return {
        Backspace: () => listBackspace(editor),
        Enter: () => listEnter(editor),
        Tab: () => editor.commands.sinkListItem("listItem"),
        "Shift-Tab": () => editor.commands.liftListItem("listItem"),
    };
}

function emptyListPlugin(): Plugin {
    return new Plugin({
        key: new PluginKey("emptyListPrune"),
        appendTransaction: (_transactions, _oldState, newState) => pruneEmptyLists(newState),
    });
}

const ListItem = TiptapListItem.extend({
    content: "paragraph? block*",
    addKeyboardShortcuts() {
        return listShortcuts(this.editor);
    },
    addProseMirrorPlugins() {
        return [emptyListPlugin()];
    },
});

export { isListType, ListItem, listGhostText };
