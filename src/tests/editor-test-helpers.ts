import { sleep } from "bun";
import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

function keydown(editor: Editor, key: string): boolean {
    return editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

async function typeSlash(editor: Editor): Promise<void> {
    editor.commands.focus();
    editor.commands.insertContentAt({ from: editor.state.selection.from, to: editor.state.selection.from }, "/");
    await sleep(50);
}

function typeTextInput(editor: Editor, text: string): void {
    const { from } = editor.state.selection;
    const apply = () => editor.state.tr;
    editor.view.someProp("handleTextInput", (handler) => handler(editor.view, from, from, text, apply));
}

async function typeListMarker(editor: Editor, marker: string): Promise<void> {
    editor.commands.focus();
    editor.commands.insertContentAt({ from: 1, to: 1 }, marker, { applyInputRules: true });
    await sleep(50);
}

function orderedItem(text: string): object {
    return { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

function para(): object {
    return { type: "paragraph" };
}

function paraText(text: string): object {
    return { type: "paragraph", content: [{ type: "text", text }] };
}

function heading(level: number): object {
    return { type: "heading", attrs: { level } };
}

function headingText(level: number, text: string): object {
    return { type: "heading", attrs: { level }, content: [{ type: "text", text }] };
}

function subpage(slug: string): object {
    return { type: "subpage", attrs: { slug } };
}

function listItem(content: object[]): object {
    return { type: "listItem", content };
}

function bulletList(content: object[]): object {
    return { type: "bulletList", content };
}

function orderedList(content: object[], start: number | null = null): object {
    if (start === null) {
        return { type: "orderedList", content };
    }
    return { type: "orderedList", attrs: { start }, content };
}

interface DocEntry {
    node: PMNode;
    pos: number;
    parent: PMNode | null;
}

interface JsonNode {
    type?: string;
    attrs?: Record<string, unknown> | null;
    content?: JsonNode[];
    text?: string;
}

function docJson(editor: Editor): JsonNode {
    return structuredClone(editor.getJSON()) as unknown as JsonNode;
}

function itemTexts(items: JsonNode[]): (string | undefined)[] {
    return items.map((item) => item.content?.[0]?.content?.[0]?.text);
}

function docEntries(doc: PMNode): DocEntry[] {
    const entries: DocEntry[] = [];
    doc.descendants((node, pos, parent) => {
        entries.push({ node, pos, parent });
    });
    return entries;
}

function topLevelEntries(doc: PMNode): DocEntry[] {
    const entries: DocEntry[] = [];
    let pos = 0;
    for (let i = 0; i < doc.childCount; i += 1) {
        const child = doc.child(i);
        entries.push({ node: child, pos, parent: doc });
        pos += child.nodeSize;
    }
    return entries;
}

function isEmptyTextblock(node: PMNode): boolean {
    return node.isTextblock && node.content.size === 0;
}

function emptyTextblockPositions(doc: PMNode): number[] {
    return docEntries(doc)
        .filter((entry) => isEmptyTextblock(entry.node))
        .map((entry) => entry.pos + 1);
}

function isListItemTextblock(entry: DocEntry): boolean {
    return entry.parent !== null && entry.parent.type.name === "listItem" && isEmptyTextblock(entry.node);
}

function listItemTextblockPositions(doc: PMNode): number[] {
    return docEntries(doc)
        .filter(isListItemTextblock)
        .map((entry) => entry.pos + 1);
}

function isMiddleParagraph(node: PMNode): boolean {
    return node.type.name === "paragraph" && node.textContent === "middle";
}

function blockPosition(doc: PMNode, name: string): number {
    return docEntries(doc).find((entry) => entry.node.type.name === name)?.pos ?? -1;
}

function middleParagraph(doc: PMNode): { pos: number; size: number } {
    const match = topLevelEntries(doc).find((entry) => isMiddleParagraph(entry.node)) ?? null;
    if (match === null) {
        return { pos: -1, size: 0 };
    }
    return { pos: match.pos, size: match.node.nodeSize };
}

export {
    keydown,
    typeSlash,
    typeTextInput,
    typeListMarker,
    orderedItem,
    docJson,
    itemTexts,
    para,
    paraText,
    heading,
    headingText,
    subpage,
    listItem,
    bulletList,
    orderedList,
    emptyTextblockPositions,
    listItemTextblockPositions,
    blockPosition,
    middleParagraph,
};
