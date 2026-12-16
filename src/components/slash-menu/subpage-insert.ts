import type { Editor } from "@tiptap/core";
import type { Node as PMNode, ResolvedPos } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";

interface SubpageTarget {
    slug: string;
    pos: number;
}

function applyCaretSelection(tr: Transaction, liPos: number, dispatch: ((tr: Transaction) => void) | null): void {
    if (!dispatch) {
        return;
    }
    tr.setSelection(TextSelection.near(tr.doc.resolve(liPos + 4)));
    dispatch(tr);
}

function isMergeableCaretLine(li: PMNode): boolean {
    return (
        li.childCount === 2 &&
        li.firstChild?.type.name === "subpage" &&
        li.lastChild?.type.name === "paragraph" &&
        li.lastChild.content.size === 0
    );
}

function insertCaretIntoListItem(editor: Editor, li: PMNode, liPos: number): void {
    const caretLine = li.lastChild!.type;
    editor.commands.command(({ tr, dispatch }) => {
        tr.delete(liPos + 2, liPos + 4);
        tr.insert(liPos + 2, li.type.create(null, [caretLine.create()]));
        applyCaretSelection(tr, liPos, dispatch ?? null);
        return true;
    });
}

function mergeCaretIntoListItem(editor: Editor, $after: ResolvedPos, liDepth: number): boolean {
    const li = $after.node(liDepth);
    if (!isMergeableCaretLine(li)) {
        return false;
    }
    insertCaretIntoListItem(editor, li, $after.before(liDepth));
    return true;
}

function markSubpage(node: PMNode, at: number, target: SubpageTarget): void {
    if (target.pos !== -1 || node.type.name !== "subpage" || node.attrs.slug !== target.slug) {
        return;
    }
    target.pos = at;
}

function findSubpagePos(editor: Editor, slug: string): number {
    const target: SubpageTarget = { slug, pos: -1 };
    editor.state.doc.descendants((node, at) => markSubpage(node, at, target));
    return target.pos;
}

function listItemDepthAt($after: ResolvedPos): number {
    const depths = Array.from({ length: $after.depth }, (_, index) => $after.depth - index);
    return depths.find((depth) => $after.node(depth).type.name === "listItem") ?? -1;
}

function insertSubpageLink(editor: Editor, slug: string): void {
    editor.chain().focus().insertContent({ type: "subpage", attrs: { slug } }).run();
    const pos = findSubpagePos(editor, slug);
    if (pos === -1) {
        return;
    }
    const after = pos + 1;
    if (!editor.state.doc.nodeAt(after)?.isTextblock) {
        editor.chain().insertContentAt(after, { type: "paragraph" }).run();
    }
    const $after = editor.state.doc.resolve(after);
    const liDepth = listItemDepthAt($after);
    if (liDepth > 0 && mergeCaretIntoListItem(editor, $after, liDepth)) {
        return;
    }
    editor.commands.setTextSelection(after + 1);
}

export { insertSubpageLink };
