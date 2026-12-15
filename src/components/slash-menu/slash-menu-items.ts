import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { addPage } from "../../lib/store";

interface SlashItem {
    id: string;
    title: string;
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

function textItem(): SlashItem {
    return {
        id: "text",
        title: "Text",
        action: (editor) => editor.chain().focus().setParagraph().run(),
    };
}

function headingItem(level: 1 | 2 | 3): SlashItem {
    return {
        id: `heading${level}`,
        title: `Heading ${level}`,
        action: (editor) => editor.chain().focus().setHeading({ level }).run(),
    };
}

function bulletListItem(): SlashItem {
    return {
        id: "bulletList",
        title: "Bullet List",
        action: (editor) => editor.chain().focus().toggleBulletList().run(),
    };
}

function numberedListItem(): SlashItem {
    return {
        id: "numberedList",
        title: "Numbered List",
        action: (editor) => editor.chain().focus().toggleOrderedList().run(),
    };
}

function dividerItem(): SlashItem {
    return {
        id: "divider",
        title: "Divider",
        action: (editor) => editor.chain().focus().setHorizontalRule().run(),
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
