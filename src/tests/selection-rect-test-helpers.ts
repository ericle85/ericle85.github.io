import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { BlockSelection } from "../components/editor/block-selection";
import { Text } from "../components/blocks/text";
import { Header } from "../components/blocks/header";
import { ListItem } from "../components/blocks/list";
import { Divider } from "../components/blocks/divider";
import { Subpage } from "../components/blocks/subpage";
import { domDocument } from "./editor-test-setup";

function paragraph(text: string) {
    return {
        type: "paragraph",
        content: [{ type: "text", text }],
    };
}

function docContent() {
    return {
        type: "doc",
        content: ["a", "b", "c"].map(paragraph),
    };
}

function makeEditor(content: object = docContent()): Editor {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    return new Editor({
        element,
        extensions: [
            StarterKit.configure({
                paragraph: false,
                heading: false,
                listItem: false,
                horizontalRule: false,
            }),
            Text,
            Header,
            ListItem,
            Divider,
            Subpage,
            BlockSelection,
        ],
        content,
    });
}

function rectFor(index: number): DOMRect {
    return { left: 0, right: 100, top: index * 20, bottom: index * 20 + 20 } as DOMRect;
}

function fakeRects(editor: Editor): void {
    const children = [...editor.view.dom.children];
    for (const [index, child] of children.entries()) {
        (child as HTMLElement).getBoundingClientRect = () => rectFor(index);
    }
    editor.view.dom.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 60 }) as DOMRect;
}

function texts(editor: Editor): string[] {
    return [...editor.view.dom.children].map((el) => el.textContent ?? "");
}

interface MouseOptions {
    type: string;
    x: number;
    y: number;
    target: EventTarget;
    buttons?: number;
}

function mouse(options: MouseOptions): MouseEvent {
    const event = new MouseEvent(options.type, {
        bubbles: true,
        cancelable: true,
        clientX: options.x,
        clientY: options.y,
        buttons: options.buttons ?? 0,
    });
    options.target.dispatchEvent(event);
    return event;
}

function rectSelect(editor: Editor, y0: number, y1: number): void {
    mouse({ type: "mousedown", x: 200, y: y0, target: domDocument.body });
    mouse({ type: "mousemove", x: 50, y: y1, target: domDocument });
    mouse({ type: "mouseup", x: 50, y: y1, target: domDocument });
}

function pressBackspace(): void {
    domDocument.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));
}

export { fakeRects, makeEditor, mouse, pressBackspace, rectSelect, texts };
