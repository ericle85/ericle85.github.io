import type { Editor } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { blockPropertiesOf } from "../../block-kit";
import {
    firstApplicable,
    insertBlockAfterNodeCommand,
    isEmptyParagraph,
    liftBlock,
    selectPreviousPageBlock,
    sinkBlock,
    splitBlock,
    whenApplicable,
    type BlockOperation,
} from "../../block-operations";

function isTopLevelEmptyParagraph(editor: Editor): boolean {
    return isEmptyParagraph(editor) && editor.state.selection.$from.depth === 1;
}

function canLiftEmptyListItem(editor: Editor): boolean {
    if (!isEmptyParagraph(editor)) {
        return false;
    }
    const from = editor.state.selection.$from;
    const itemDepth = from.depth - 1;
    if (itemDepth < 0 || blockPropertiesOf(from.node(itemDepth))?.kind !== "list-item") {
        return false;
    }
    return from.node(itemDepth).childCount === 1 && from.index(itemDepth) === 0;
}

function isSelectedListItem(editor: Editor): boolean {
    const { selection } = editor.state;
    if (!(selection instanceof NodeSelection)) {
        return false;
    }
    return blockPropertiesOf(selection.$from.parent)?.kind === "list-item";
}

function insertParagraphInSelectedListItem(editor: Editor): boolean {
    const { selection, schema } = editor.state;
    if (!(selection instanceof NodeSelection)) {
        return false;
    }
    const paragraph = schema.nodes.paragraph!.create();
    return editor.commands.command(
        insertBlockAfterNodeCommand(selection.$from.after(), selection.$from.parent, paragraph),
    );
}

function isTrailingChildBlock(from: ResolvedPos): boolean {
    return (
        from.depth >= 2 &&
        blockPropertiesOf(from.node(-1))?.kind === "list-item" &&
        blockPropertiesOf(from.parent)?.kind === "text" &&
        from.index(-1) > 0
    );
}

function canSplitList(editor: Editor): boolean {
    return !isTrailingChildBlock(editor.state.selection.$from);
}

function canInsertTrailingChildBlock(editor: Editor): boolean {
    const from = editor.state.selection.$from;
    if (from.depth < 2) {
        return false;
    }
    const item = from.node(-1);
    if (blockPropertiesOf(item)?.kind !== "list-item" || item.childCount < 1) {
        return false;
    }
    if (blockPropertiesOf(from.parent)?.kind !== "text" || from.parent.content.size > 0) {
        return false;
    }
    if (from.indexAfter(-1) !== item.childCount) {
        return false;
    }
    return item.childCount > 1 || from.before(from.depth - 1) > from.before(from.depth - 2) + 1;
}

function insertTrailingChildParagraph(editor: Editor): boolean {
    const from = editor.state.selection.$from;
    const item = from.node(-1);
    return editor.commands.command(insertBlockAfterNodeCommand(from.after(), item, from.parent.type.create()));
}

const handleListBackspace: BlockOperation = firstApplicable(
    whenApplicable(isTopLevelEmptyParagraph, selectPreviousPageBlock),
    whenApplicable(canLiftEmptyListItem, liftBlock),
);

const handleListEnter: BlockOperation = firstApplicable(
    whenApplicable(isSelectedListItem, insertParagraphInSelectedListItem),
    whenApplicable(canSplitList, splitBlock),
    whenApplicable(canInsertTrailingChildBlock, insertTrailingChildParagraph),
);

function listKeyboardShortcuts(editor: Editor): Record<string, () => boolean> {
    return {
        Backspace: () => handleListBackspace(editor),
        Enter: () => handleListEnter(editor),
        Tab: () => sinkBlock(editor),
        "Shift-Tab": () => liftBlock(editor),
    };
}

export { listKeyboardShortcuts };
