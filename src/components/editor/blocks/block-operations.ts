import type { Command, CommandProps, Editor } from "@tiptap/core";
import type { Node as PMNode, ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { deleteSelected } from "../selection/block-selection";
import { moveRows } from "../selection/selection-row-moves";
import { blockPropertiesOf } from "./block-kit";
import { isListType } from "./defined-blocks/list/types";

type BlockOperation = (editor: Editor) => boolean;
type BlockCondition = (editor: Editor) => boolean;

function runWhen(condition: BlockCondition, operation: BlockOperation, editor: Editor): boolean {
    if (!condition(editor)) {
        return false;
    }
    return operation(editor);
}

function whenApplicable(condition: BlockCondition, operation: BlockOperation): BlockOperation {
    return (editor) => runWhen(condition, operation, editor);
}

function runFirstApplicable(operations: BlockOperation[], index: number, editor: Editor): boolean {
    if (index >= operations.length) {
        return false;
    }
    if (operations[index]!(editor)) {
        return true;
    }
    return runFirstApplicable(operations, index + 1, editor);
}

function firstApplicable(...operations: BlockOperation[]): BlockOperation {
    return (editor) => runFirstApplicable(operations, 0, editor);
}

interface IndentTarget {
    $from: ResolvedPos;
    indent: number;
    pos: number;
}

function isEmptyParagraph(editor: Editor): boolean {
    const { selection } = editor.state;
    if (!selection.empty) {
        return false;
    }
    const { $from } = selection;
    return blockPropertiesOf($from.parent)?.kind === "text" && $from.parent.content.size === 0;
}

function selectedParagraph(props: CommandProps): IndentTarget | null {
    const { $from } = props.state.selection;
    if ($from.depth < 1 || blockPropertiesOf($from.parent)?.kind !== "text") {
        return null;
    }
    return {
        $from,
        indent: $from.parent.attrs.indent ?? 0,
        pos: $from.before($from.depth),
    };
}

function blockAboveIndent($from: ResolvedPos): number | null {
    const parent = $from.node($from.depth - 1);
    const index = $from.index($from.depth - 1);
    if (index === 0) {
        return null;
    }
    const above = parent.child(index - 1);
    if (blockPropertiesOf(above)?.kind === "text") {
        return above.attrs.indent ?? 0;
    }
    if (isListType(above.type.name)) {
        return 0;
    }
    return null;
}

function applyIndent(props: CommandProps, target: IndentTarget, nextIndent: number): boolean {
    const { tr, dispatch } = props;
    tr.setNodeMarkup(target.pos, null, { ...target.$from.parent.attrs, indent: nextIndent });
    dispatch?.(tr);
    return true;
}

function indentStep(props: CommandProps): boolean {
    const target = selectedParagraph(props);
    if (!target) {
        return false;
    }
    const aboveIndent = blockAboveIndent(target.$from);
    if (aboveIndent === null || target.indent > aboveIndent) {
        return false;
    }
    return applyIndent(props, target, target.indent + 1);
}

function outdentStep(props: CommandProps): boolean {
    const target = selectedParagraph(props);
    if (!target || target.indent <= 0) {
        return false;
    }
    return applyIndent(props, target, target.indent - 1);
}

function indentBlock(editor: Editor): boolean {
    return editor.commands.command(indentStep);
}

function outdentBlock(editor: Editor): boolean {
    return editor.commands.command(outdentStep);
}

function deleteBlock(editor: Editor): boolean {
    return deleteSelected(editor);
}

function liftBlock(editor: Editor): boolean {
    return editor.commands.liftListItem("listItem");
}

function sinkBlock(editor: Editor): boolean {
    return editor.commands.sinkListItem("listItem");
}

function splitBlock(editor: Editor): boolean {
    return editor.commands.splitListItem("listItem");
}

function insertBlockBelow(editor: Editor, node: PMNode): void {
    const { state } = editor;
    const { $from } = state.selection;
    const position = $from.after($from.depth);
    const tr = state.tr.insert(position, node);
    if (node.isTextblock) {
        tr.setSelection(TextSelection.create(tr.doc, position + 1));
    } else {
        const afterPosition = position + node.nodeSize;
        tr.insert(afterPosition, state.schema.nodes.paragraph!.create());
        tr.setSelection(TextSelection.near(tr.doc.resolve(position + 1), 1));
    }
    editor.view.dispatch(tr);
}

function insertBlockAfterNodeCommand(position: number, parent: PMNode, child: PMNode): Command {
    return ({ tr, dispatch }) => {
        tr.insert(position, parent.type.create(null, [child]));
        tr.setSelection(TextSelection.near(tr.doc.resolve(position + 2)));
        dispatch?.(tr);
        return true;
    };
}

function selectPreviousPageBlock(editor: Editor): boolean {
    const { doc, tr, selection } = editor.state;
    const position = selection.$from.before();
    const boundary = doc.resolve(position);
    if (!isListType(boundary.nodeBefore?.type.name ?? "")) {
        return false;
    }
    const previous = Selection.findFrom(boundary, -1);
    if (!(previous instanceof NodeSelection) || blockPropertiesOf(previous.node)?.kind !== "page") {
        return false;
    }
    const end = position + boundary.nodeAfter!.nodeSize;
    if (end < doc.content.size) {
        tr.delete(position, end);
    }
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, previous.from)));
    return true;
}

function childPosition(doc: PMNode, index: number): number {
    return doc.children.slice(0, index).reduce((sum, child) => sum + child.nodeSize, 0);
}

interface ReorderStep {
    fromPosition: number;
    targetPosition: number;
    node: PMNode;
    mergeAdjacentLists: boolean;
}

function insertReorderedBlock(tr: Transaction, step: ReorderStep): number {
    if (step.mergeAdjacentLists) {
        tr.join(tr.mapping.map(step.fromPosition));
    }
    const at = tr.mapping.map(step.targetPosition);
    tr.insert(at, step.node);
    return at + 1;
}

function listsShouldMerge(doc: PMNode, from: number, mergeLists: boolean): boolean {
    if (!mergeLists || from <= 0 || from + 1 >= doc.childCount) {
        return false;
    }
    const left = doc.child(from - 1);
    const right = doc.child(from + 1);
    return right.type === left.type && isListType(left.type.name);
}

function reorderBlock(editor: Editor, positions: { from: number; to: number }, mergeLists: boolean): boolean {
    const { doc } = editor.state;
    const { from, to } = positions;
    if (from < 0 || from >= doc.childCount || to < 0 || to > doc.childCount || to === from || to === from + 1) {
        return false;
    }
    const step: ReorderStep = {
        fromPosition: childPosition(doc, from),
        targetPosition: childPosition(doc, to),
        node: doc.child(from),
        mergeAdjacentLists: listsShouldMerge(doc, from, mergeLists),
    };
    return moveRows(editor, [step.fromPosition], (tr) => insertReorderedBlock(tr, step));
}

function moveBlock(editor: Editor, from: number, to: number): boolean {
    return reorderBlock(editor, { from, to }, false);
}

function moveBlockMergingLists(editor: Editor, from: number, to: number): boolean {
    return reorderBlock(editor, { from, to }, true);
}

export {
    childPosition,
    deleteBlock,
    isEmptyParagraph,
    firstApplicable,
    indentBlock,
    insertBlockAfterNodeCommand,
    insertBlockBelow,
    liftBlock,
    moveBlock,
    moveBlockMergingLists,
    outdentBlock,
    selectPreviousPageBlock,
    sinkBlock,
    splitBlock,
    whenApplicable,
};
export type { BlockCondition, BlockOperation };
