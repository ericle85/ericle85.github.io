import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode, NodeType, ResolvedPos } from "@tiptap/pm/model";
import { type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { addPage } from "../../lib/store";

interface SlashItem {
    id: string;
    title: string;
    hint?: string;
    action: (editor: Editor) => void;
}

interface SubpageTarget {
    slug: string;
    pos: number;
}

function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return items;
    }
    return items.filter((item) => item.title.toLowerCase().includes(needle));
}

function isCurrentTextblockEmpty(editor: Editor): boolean {
    return editor.state.selection.$from.parent.content.size === 0;
}

function insertBlockBelowCurrent(editor: Editor, node: ProseMirrorNode): void {
    const { state } = editor;
    const { $from } = state.selection;
    const pos = $from.after($from.depth);
    const tr = state.tr.insert(pos, node);
    if (node.isTextblock) {
        tr.setSelection(TextSelection.create(tr.doc, pos + 1));
    } else {
        const afterPos = pos + node.nodeSize;
        tr.insert(afterPos, state.schema.nodes.paragraph!.create());
        tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1), 1));
    }
    editor.view.dispatch(tr);
}

interface ListSplitContext {
    listDepth: number;
    itemDepth: number;
}

function findListSplitContext($from: ResolvedPos): ListSplitContext | null {
    const itemDepth = $from.depth - 1;
    if ($from.node(itemDepth).type.name !== "listItem") {
        return null;
    }
    const listDepth = itemDepth - 1;
    const { name: listName } = $from.node(listDepth).type;
    if (listName !== "bulletList" && listName !== "orderedList") {
        return null;
    }
    return { listDepth, itemDepth };
}

function ensureParagraphAfter(state: EditorState, tr: Transaction, pos: number): void {
    if (tr.doc.nodeAt(pos)?.type.name !== "paragraph") {
        tr.insert(pos, state.schema.nodes.paragraph!.create());
    }
}

function insertDividerSplittingList(editor: Editor, dividerType: NodeType, ctx: ListSplitContext): void {
    const { state } = editor;
    const { $from } = state.selection;
    const listPos = $from.before(ctx.listDepth);
    const listNode = $from.node(ctx.listDepth);
    const itemEnd = $from.after(ctx.itemDepth);
    const contentEnd = listPos + listNode.nodeSize - 1;
    const { tr } = state;
    if (itemEnd < contentEnd) {
        const slice = state.doc.slice(itemEnd, contentEnd);
        tr.delete(itemEnd, contentEnd);
        const afterList = itemEnd + 1;
        const divider = dividerType.create();
        tr.insert(afterList, divider);
        tr.insert(afterList + divider.nodeSize, listNode.type.create(null, slice.content));
        tr.setSelection(TextSelection.near(tr.doc.resolve(afterList + divider.nodeSize + 3)));
    } else {
        const listEnd = listPos + listNode.nodeSize;
        const divider = dividerType.create();
        tr.insert(listEnd, divider);
        const afterDivider = listEnd + divider.nodeSize;
        ensureParagraphAfter(state, tr, afterDivider);
        tr.setSelection(TextSelection.near(tr.doc.resolve(afterDivider + 1)));
    }
    editor.view.dispatch(tr);
}

function insertDividerBelow(editor: Editor, dividerType: NodeType): void {
    const ctx = findListSplitContext(editor.state.selection.$from);
    if (ctx) {
        insertDividerSplittingList(editor, dividerType, ctx);
        return;
    }
    insertBlockBelowCurrent(editor, dividerType.create());
}

function textItem(): SlashItem {
    return {
        id: "text",
        title: "Text",
        action: (editor) => {
            if (isCurrentTextblockEmpty(editor)) {
                editor.chain().focus().setParagraph().run();
                return;
            }
            insertBlockBelowCurrent(editor, editor.state.schema.nodes.paragraph!.create());
        },
    };
}

function headingItem(level: 1 | 2 | 3): SlashItem {
    return {
        id: `heading${level}`,
        title: `Heading ${level}`,
        hint: "#".repeat(level),
        action: (editor) => {
            if (isCurrentTextblockEmpty(editor)) {
                editor.chain().focus().setHeading({ level }).run();
                return;
            }
            insertBlockBelowCurrent(editor, editor.state.schema.nodes.heading!.create({ level }));
        },
    };
}

function insertListBelowCurrent(editor: Editor, listName: "bulletList" | "orderedList"): void {
    const { schema } = editor.state;
    const list = schema.nodes[listName]!.create(null, [
        schema.nodes.listItem!.create(null, [schema.nodes.paragraph!.create()]),
    ]);
    insertBlockBelowCurrent(editor, list);
}

function bulletListItem(): SlashItem {
    return {
        id: "bulletList",
        title: "Bullet List",
        hint: "-",
        action: (editor) => {
            if (isCurrentTextblockEmpty(editor)) {
                editor.chain().focus().toggleBulletList().run();
                return;
            }
            insertListBelowCurrent(editor, "bulletList");
        },
    };
}

function numberedListItem(): SlashItem {
    return {
        id: "numberedList",
        title: "Numbered List",
        hint: "1.",
        action: (editor) => {
            if (isCurrentTextblockEmpty(editor)) {
                editor.chain().focus().toggleOrderedList().run();
                return;
            }
            insertListBelowCurrent(editor, "orderedList");
        },
    };
}

function dividerItem(): SlashItem {
    return {
        id: "divider",
        title: "Divider",
        hint: "---",
        action: (editor) => {
            if (isCurrentTextblockEmpty(editor)) {
                editor.chain().focus().setHorizontalRule().run();
                return;
            }
            insertDividerBelow(editor, editor.state.schema.nodes.horizontalRule!);
        },
    };
}

function applyCaretSelection(tr: Transaction, liPos: number, dispatch: ((tr: Transaction) => void) | null): void {
    if (!dispatch) {
        return;
    }
    tr.setSelection(TextSelection.near(tr.doc.resolve(liPos + 4)));
    dispatch(tr);
}

function isMergeableCaretLine(li: ProseMirrorNode): boolean {
    return (
        li.childCount === 2 &&
        li.firstChild?.type.name === "subpage" &&
        li.lastChild?.type.name === "paragraph" &&
        li.lastChild.content.size === 0
    );
}

function insertCaretIntoListItem(editor: Editor, li: ProseMirrorNode, liPos: number): void {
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

function markSubpage(node: ProseMirrorNode, at: number, target: SubpageTarget): void {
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

function listItemDepthOrMinus($after: ResolvedPos, depth: number): number {
    if ($after.node(depth).type.name === "listItem") {
        return depth;
    }
    return -1;
}

function listItemDepthAt($after: ResolvedPos): number {
    let liDepth = -1;
    for (let { depth } = $after; depth > 0 && liDepth === -1; depth -= 1) {
        liDepth = listItemDepthOrMinus($after, depth);
    }
    return liDepth;
}

function subpageAction(editor: Editor, currentSlug: string): void {
    const entry = addPage(currentSlug);
    editor
        .chain()
        .focus()
        .insertContent({ type: "subpage", attrs: { slug: entry.slug } })
        .run();
    const pos = findSubpagePos(editor, entry.slug);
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

function subpageItem(currentSlug: string): SlashItem {
    return {
        id: "subpage",
        title: "Page",
        action: (editor) => subpageAction(editor, currentSlug),
    };
}

function slashItems(currentSlug: string): SlashItem[] {
    return [
        textItem(),
        headingItem(1),
        headingItem(2),
        headingItem(3),
        bulletListItem(),
        numberedListItem(),
        dividerItem(),
        subpageItem(currentSlug),
    ];
}

export { filterSlashItems, slashItems };
export type { SlashItem };
