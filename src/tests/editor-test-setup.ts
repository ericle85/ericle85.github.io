import { Editor, type AnyExtension } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Window } from "happy-dom";
import { Divider } from "../components/blocks/divider";
import { GhostText } from "../components/blocks/ghost-text";
import { Header } from "../components/blocks/header";
import { ListItem } from "../components/blocks/list";
import { Subpage } from "../components/blocks/subpage";
import { Text } from "../components/blocks/text";
import { mergeAdjacentLists } from "../lib/extensions";

const domWindow = new Window({
    url: "http://localhost/",
}) as unknown as Window & typeof globalThis;

const domDocument = domWindow.document as unknown as Document;

const domGlobals: Record<string, unknown> = {
    window: domWindow,
    document: domDocument,
    navigator: domWindow.navigator,
    Element: domWindow.Element,
    HTMLElement: domWindow.HTMLElement,
    HTMLAnchorElement: domWindow.HTMLAnchorElement,
    Text: domWindow.Text,
    DocumentFragment: domWindow.DocumentFragment,
    DOMRect: domWindow.DOMRect,
    Node: domWindow.Node,
    Event: domWindow.Event,
    ClipboardEvent: domWindow.ClipboardEvent,
    KeyboardEvent: domWindow.KeyboardEvent,
    MouseEvent: domWindow.MouseEvent,
    getComputedStyle: domWindow.getComputedStyle.bind(domWindow),
    getSelection: () => domWindow.getSelection(),
};

function installDomGlobals(): void {
    for (const [key, value] of Object.entries(domGlobals)) {
        Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    }
    globalThis.requestAnimationFrame = domWindow.requestAnimationFrame.bind(domWindow);
    globalThis.cancelAnimationFrame = domWindow.cancelAnimationFrame.bind(domWindow);
}

installDomGlobals();

function starterKitConfig() {
    return StarterKit.configure({
        paragraph: false,
        heading: false,
        listItem: false,
        horizontalRule: false,
        trailingNode: { notAfter: ["heading"] },
    });
}

function testExtensions(extra: AnyExtension[]) {
    return [starterKitConfig(), Text, Header, ListItem, Divider, Subpage, GhostText, mergeAdjacentLists, ...extra];
}

function makeEditor(content: object | null = null, extra: AnyExtension[] = []): Editor {
    const element = domDocument.createElement("div");
    domDocument.body.append(element);
    return new Editor({
        element,
        extensions: testExtensions(extra),
        content: content ?? { type: "doc", content: [{ type: "paragraph" }] },
    });
}

export { domDocument, domWindow, installDomGlobals, makeEditor };
