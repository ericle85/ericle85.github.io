import type { CommandProps, Editor } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import { isListType } from "../blocks/list";

interface IndentTarget {
    $from: ResolvedPos;
    indent: number;
    pos: number;
}

function selectedParagraph(props: CommandProps): IndentTarget | null {
    const { $from } = props.state.selection;
    if ($from.depth < 1 || $from.parent.type.name !== "paragraph") {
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
    if (above.type.name === "paragraph") {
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

function indentText(editor: Editor): boolean {
    return editor.commands.command(indentStep);
}

function outdentText(editor: Editor): boolean {
    return editor.commands.command(outdentStep);
}

export { indentText, outdentText };
