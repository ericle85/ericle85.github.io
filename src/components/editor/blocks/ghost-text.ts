import { type Editor, Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type Selection, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { pagePickerState } from "../slash-menu/page-picker";
import { type BlockGhostText, blockPropertiesOf } from "./defined-blocks/blocks";

function ghostTextFor(node: PMNode, parent: PMNode | null): string | null {
    const { ghostText } = node.type.spec as { ghostText?: BlockGhostText };
    if (typeof ghostText === "function") {
        return ghostText(node, parent);
    }
    return ghostText ?? null;
}

function selectionInsideBlock(node: PMNode, position: number, selection: Selection): boolean {
    return selection.$from.pos >= position && selection.$from.pos <= position + node.nodeSize;
}

interface GhostTarget {
    node: PMNode;
    position: number;
    parent: PMNode | null;
    selection: Selection;
}

function ghostDecorationFor(target: GhostTarget, pickerPosition: number): Decoration | null {
    const { node, position, parent, selection } = target;
    if (!node.isTextblock || node.content.size > 0) {
        return null;
    }
    if (position === pickerPosition) {
        return Decoration.node(position, position + node.nodeSize, { "data-ghost": "Page" });
    }
    const properties = blockPropertiesOf(node);
    if (!properties?.keepGhostTextVisible && !selectionInsideBlock(node, position, selection)) {
        return null;
    }
    const ghostText = ghostTextFor(node, parent);
    if (ghostText === null) {
        return null;
    }
    return Decoration.node(position, position + node.nodeSize, { "data-ghost": ghostText });
}

interface GhostSearch {
    decorations: Decoration[];
    selection: Selection;
    pickerPosition: number;
}

function noteGhostDecoration(
    search: GhostSearch,
    node: PMNode,
    context: { position: number; parent: PMNode | null },
): void {
    const decoration = ghostDecorationFor(
        { node, position: context.position, parent: context.parent, selection: search.selection },
        search.pickerPosition,
    );
    if (decoration) {
        search.decorations.push(decoration);
    }
}

function createGhostDecorations(doc: PMNode, selection: Selection, pickerPosition: number): DecorationSet {
    if (!(selection instanceof TextSelection)) {
        return DecorationSet.empty;
    }
    const search: GhostSearch = { decorations: [], selection, pickerPosition };
    doc.descendants((node, position, parent) => noteGhostDecoration(search, node, { position, parent }));
    return DecorationSet.create(doc, search.decorations);
}

function focusedGhostDecorations(editor: Editor, doc: PMNode, selection: Selection): DecorationSet {
    if (!editor.isFocused) {
        return DecorationSet.empty;
    }
    const picker = pagePickerState(editor.state);
    let pickerPosition = -1;
    if (picker?.active) {
        pickerPosition = picker.blockPos;
    }
    return createGhostDecorations(doc, selection, pickerPosition);
}

function ghostTextPlugin(editor: Editor): Plugin {
    return new Plugin({
        key: new PluginKey("ghostText"),
        props: { decorations: ({ doc, selection }) => focusedGhostDecorations(editor, doc, selection) },
    });
}

const GhostText = Extension.create({
    name: "ghostText",

    addProseMirrorPlugins() {
        return [ghostTextPlugin(this.editor)];
    },
});

export { GhostText };
