import { type Editor, Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type Selection, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { BlockGhostText } from "./block";
import { headerGhostText } from "./header";
import { listGhostText } from "./list";
import { textGhostText } from "./text";
import { pagePickerState } from "../slash-menu/page-picker";

const blockGhostTexts: Record<string, BlockGhostText> = {
    paragraph: textGhostText,
    heading: headerGhostText,
    listItem: listGhostText,
};

function blockGhost(node: PMNode, parent: PMNode | null): string | null {
    const specGhost = (node.type.spec as { ghostText?: BlockGhostText }).ghostText;
    const ghostText = specGhost ?? (parent && blockGhostTexts[parent.type.name]) ?? blockGhostTexts[node.type.name];
    if (typeof ghostText === "function") {
        return ghostText(node, parent);
    }
    return ghostText ?? null;
}

function withinSelection(node: PMNode, pos: number, selection: Selection): boolean {
    return selection.$from.pos >= pos && selection.$from.pos <= pos + node.nodeSize;
}

interface GhostTarget {
    node: PMNode;
    pos: number;
    parent: PMNode | null;
    selection: Selection;
}

function ghostDecoration(target: GhostTarget, pickerPos: number): Decoration | null {
    const { node, pos, parent, selection } = target;
    if (!node.isTextblock || node.content.size > 0) {
        return null;
    }
    if (pos === pickerPos) {
        return Decoration.node(pos, pos + node.nodeSize, { "data-ghost": "Page" });
    }
    if (node.type.name !== "heading" && !withinSelection(node, pos, selection)) {
        return null;
    }
    const ghost = blockGhost(node, parent);
    if (ghost === null) {
        return null;
    }
    return Decoration.node(pos, pos + node.nodeSize, { "data-ghost": ghost });
}

function createGhostDecorations(doc: PMNode, selection: Selection, pickerPos: number): DecorationSet {
    if (!(selection instanceof TextSelection)) {
        return DecorationSet.empty;
    }
    const found: Decoration[] = [];
    doc.descendants((node, pos, parent) => {
        const decoration = ghostDecoration({ node, pos, parent, selection }, pickerPos);
        if (decoration) {
            found.push(decoration);
        }
    });
    return DecorationSet.create(doc, found);
}

function focusedGhostDecorations(editor: Editor, doc: PMNode, selection: Selection): DecorationSet {
    if (!editor.isFocused) {
        return DecorationSet.empty;
    }
    const picker = pagePickerState(editor.state);
    let pickerPos = -1;
    if (picker?.active) {
        pickerPos = picker.blockPos;
    }
    return createGhostDecorations(doc, selection, pickerPos);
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
