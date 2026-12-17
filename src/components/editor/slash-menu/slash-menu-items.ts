import type { Editor } from "@tiptap/core";
import { insertBlockBelow } from "../blocks/block-operations";
import { openPagePicker } from "./page-picker";
import { insertDividerBelow, insertListBelowCurrent, isCurrentTextblockEmpty } from "./slash-block-insert";

interface SlashItem {
    id: string;
    title: string;
    hint?: string;
    action: (editor: Editor) => void;
}

function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return items;
    }
    return items.filter((item) => item.title.toLowerCase().includes(needle));
}

function insertText(editor: Editor): void {
    if (isCurrentTextblockEmpty(editor)) {
        editor.chain().focus().setParagraph().run();
        return;
    }
    insertBlockBelow(editor, editor.state.schema.nodes.paragraph!.create());
}

function insertHeading(editor: Editor, level: 1 | 2 | 3): void {
    if (isCurrentTextblockEmpty(editor)) {
        editor.chain().focus().setHeading({ level }).run();
        return;
    }
    insertBlockBelow(editor, editor.state.schema.nodes.heading!.create({ level }));
}

function insertBulletList(editor: Editor): void {
    if (isCurrentTextblockEmpty(editor)) {
        editor.chain().focus().toggleBulletList().run();
        return;
    }
    insertListBelowCurrent(editor, "bulletList");
}

function insertOrderedList(editor: Editor): void {
    if (isCurrentTextblockEmpty(editor)) {
        editor.chain().focus().toggleOrderedList().run();
        return;
    }
    insertListBelowCurrent(editor, "orderedList");
}

function insertDivider(editor: Editor): void {
    if (isCurrentTextblockEmpty(editor)) {
        editor.chain().focus().setHorizontalRule().run();
        return;
    }
    insertDividerBelow(editor, editor.state.schema.nodes.horizontalRule!);
}

function textItem(): SlashItem {
    return { id: "text", title: "Text", action: insertText };
}

function headingItem(level: 1 | 2 | 3): SlashItem {
    return {
        id: `heading${level}`,
        title: `Heading ${level}`,
        hint: "#".repeat(level),
        action: (editor) => insertHeading(editor, level),
    };
}

function bulletListItem(): SlashItem {
    return { id: "bulletList", title: "Bullet List", hint: "-", action: insertBulletList };
}

function numberedListItem(): SlashItem {
    return { id: "numberedList", title: "Numbered List", hint: "1.", action: insertOrderedList };
}

function dividerItem(): SlashItem {
    return { id: "divider", title: "Divider", hint: "---", action: insertDivider };
}

function subpageItem(currentSlug: string): SlashItem {
    return {
        id: "subpage",
        title: "Page",
        action: (editor) => openPagePicker(editor, currentSlug),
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
