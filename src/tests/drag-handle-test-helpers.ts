import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Divider } from "../components/blocks/divider";
import { Header } from "../components/blocks/header";
import { bulletList, docJson, orderedItem, paraText } from "./editor-test-helpers";
import { domDocument } from "./editor-test-setup";
import { ListItem } from "../components/blocks/list";
import { Subpage } from "../components/blocks/subpage";
import { Text } from "../components/blocks/text";

type DocJson = ReturnType<typeof docJson>;

function isListName(name: string): boolean {
    return name === "bulletList" || name === "orderedList";
}

function dragExtensions() {
    return [
        StarterKit.configure({ paragraph: false, heading: false, listItem: false, horizontalRule: false }),
        Text,
        Header,
        ListItem,
        Divider,
        Subpage,
    ];
}

function makeDragEditor(content: object): Editor {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    return new Editor({ element, extensions: dragExtensions(), content });
}

function docOf(...children: object[]): object {
    return { type: "doc", content: children };
}

function textDoc(...values: string[]): object {
    return { type: "doc", content: values.map((text) => paraText(text)) };
}

function bulletListDoc(...lists: string[][]): object {
    return { type: "doc", content: lists.map((items) => bulletList(items.map((text) => orderedItem(text)))) };
}

function types(editor: Editor): string[] {
    return docJson(editor).content?.map((node) => node.type ?? "") ?? [];
}

function texts(editor: Editor): string[] {
    return docJson(editor).content?.map((node) => node.content?.[0]?.text ?? "") ?? [];
}

function itemTextsOfList(list: DocJson): string[] {
    return list.content?.map((item) => item.content?.[0]?.content?.[0]?.text ?? "") ?? [];
}

function textOfText(child: PMNode): string {
    if (!child.isText) {
        return "";
    }
    return child.text ?? "";
}

function textOf(node: PMNode): string {
    let text = "";
    node.descendants((child) => {
        text += textOfText(child);
    });
    return text;
}

function itemPositionsOf(child: PMNode, pos: number): number[] {
    if (!isListName(child.type.name)) {
        return [];
    }
    let cursor = pos + 1;
    return child.children.map((item) => {
        const offset = cursor;
        cursor += item.nodeSize;
        return offset;
    });
}

function posBefore(doc: PMNode, index: number): number {
    return doc.children.slice(0, index).reduce((sum, child) => sum + child.nodeSize, 0);
}

function itemPos(editor: Editor, index: number): number {
    const { doc } = editor.state;
    const positions = doc.children.flatMap((child, i) => itemPositionsOf(child, posBefore(doc, i)));
    return positions[index] as number;
}

function itemText(doc: DocJson, listIndex: number, itemIndex: number): string {
    return doc.content?.[listIndex]?.content?.[itemIndex]?.content?.[0]?.content?.[0]?.text ?? "";
}

function nestedListTypeOf(list: DocJson, itemIndex: number): string {
    return list.content?.[itemIndex]?.content?.[1]?.type ?? "";
}

function nestedChildTextOf(list: DocJson, itemIndex: number): string {
    return list.content?.[itemIndex]?.content?.[1]?.content?.[0]?.content?.[0]?.content?.[0]?.text ?? "";
}

function itemTexts(editor: Editor): string[] {
    return editor.state.doc.children
        .filter((child) => isListName(child.type.name))
        .flatMap((list) => list.children.map(textOf));
}

function blockEl(editor: Editor, index: number): HTMLElement | null {
    return editor.view.dom.children.item(index) as HTMLElement | null;
}

function listOfItems(editor: Editor): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const li of editor.view.dom.querySelectorAll("li")) {
        out.push(li as HTMLElement);
    }
    return out;
}

function mouse(target: EventTarget, type: string, clientY: number): void {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY }));
}

function moveDoc(y: number): void {
    domDocument.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientY: y }));
}

function pressHandle(handle: Element | null): void {
    handle?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
}

function rectFor(box: { top: number; bottom: number }): DOMRect {
    return {
        left: 0,
        right: 100,
        top: box.top,
        bottom: box.bottom,
        width: 100,
        height: box.bottom - box.top,
    } as DOMRect;
}

function setRectBox(el: Element | null | undefined, box: { top: number; bottom: number } | null): void {
    if (!el || !box) {
        return;
    }
    el.getBoundingClientRect = () => rectFor(box);
}

function applyRects(els: (Element | null)[], rects: { top: number; bottom: number }[]): void {
    for (const [i, el] of els.entries()) {
        setRectBox(el, rects[i] ?? null);
    }
}

function requireBlock(el: HTMLElement | null): HTMLElement {
    if (!el) {
        throw new Error("expected the block");
    }
    return el;
}

export {
    applyRects,
    blockEl,
    bulletListDoc,
    docOf,
    itemPos,
    itemText,
    itemTexts,
    itemTextsOfList,
    listOfItems,
    makeDragEditor,
    mouse,
    moveDoc,
    nestedChildTextOf,
    nestedListTypeOf,
    pressHandle,
    requireBlock,
    setRectBox,
    textDoc,
    texts,
    types,
};
