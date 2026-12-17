import { beforeEach, expect, test } from "bun:test";
import { NodeSelection } from "@tiptap/pm/state";
import { registerBlockClipboard } from "../components/editor/clipboard/block-clipboard";
import { markSelected } from "../components/editor/selection/block-selection";
import { keydown } from "./editor-test-helpers";
import { makeEditor } from "./selection-rect-test-helpers";
import { domDocument, installDomGlobals } from "./editor-test-setup";

beforeEach(installDomGlobals);

function clipboard(data: Record<string, string> = {}) {
    return {
        getData: (type: string) => data[type] ?? "",
        setData: (type: string, value: string) => (data[type] = value),
        data,
    };
}

function dispatchClipboard(target: EventTarget, type: "copy" | "paste", data: ReturnType<typeof clipboard>): Event {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: data });
    target.dispatchEvent(event);
    return event;
}

function paragraph(text: string) {
    return { type: "paragraph", content: [{ type: "text", text }] };
}

function listItem(...content: object[]) {
    return { type: "listItem", content };
}

function bulletList(...items: object[]) {
    return { type: "bulletList", content: items };
}

function listItemWithText(text: string) {
    return listItem(paragraph(text));
}

function listDoc(...texts: string[]) {
    const items = texts.map(listItemWithText);
    return makeEditor({ type: "doc", content: [bulletList(...items)] });
}

interface JsonNode {
    type?: string;
    content?: JsonNode[];
    text?: string;
}

function json(editor: ReturnType<typeof makeEditor>): JsonNode {
    return editor.getJSON() as unknown as JsonNode;
}

function textblockEnd(
    node: { isTextblock: boolean; textContent: string; content: { size: number } },
    pos: number,
    text: string,
): number {
    if (node.isTextblock && node.textContent === text) {
        return pos + 1 + node.content.size;
    }
    return -1;
}

function pickEnd(current: number, next: number): number {
    if (next !== -1) {
        return next;
    }
    return current;
}

function endOfText(editor: ReturnType<typeof makeEditor>, text: string): number {
    let found = -1;
    editor.state.doc.descendants((node, pos) => {
        found = pickEnd(found, textblockEnd(node, pos, text));
    });
    return found;
}

function copyBlocks(source: ReturnType<typeof makeEditor>, indices: number[]): ReturnType<typeof clipboard> {
    markSelected(source, indices);
    const data = clipboard();
    const stop = registerBlockClipboard(source);
    dispatchClipboard(domDocument.body, "copy", data);
    stop();
    return data;
}

function pasteBlocks(target: ReturnType<typeof makeEditor>, data: ReturnType<typeof clipboard>, at: number): void {
    const stop = registerBlockClipboard(target);
    target.commands.setTextSelection(at);
    dispatchClipboard(target.view.dom, "paste", data);
    stop();
}

test("pasting a list item into a list item adds a sibling item", () => {
    const source = listDoc("Alpha");
    const data = copyBlocks(source, [0]);
    const target = listDoc("Target", "Second");

    pasteBlocks(target, data, endOfText(target, "Target"));

    expect(json(target).content?.[0]?.content?.map((item) => item.content?.[0]?.content?.[0]?.text)).toEqual([
        "Target",
        "Alpha",
        "Second",
    ]);

    target.destroy();
    source.destroy();
});

test.each([
    ["bulletList", "paragraph"],
    ["orderedList", "paragraph"],
    ["bulletList", "bulletList"],
    ["orderedList", "orderedList"],
] as const)("Enter after pasting a %s ending in a page into a %s adds a marked item", (type, into) => {
    const page = { type: "subpage", attrs: { slug: "s" } };
    const source = makeEditor({
        type: "doc",
        content: [{ type, content: [listItemWithText("Alpha"), listItem(page)] }],
    });
    const destination: JsonNode = { type: into };
    if (into !== "paragraph") {
        destination.content = [listItemWithText("Target")];
    }
    const target = makeEditor({ type: "doc", content: [destination] });
    try {
        const at = Math.max(1, endOfText(target, "Target"));
        pasteBlocks(target, copyBlocks(source, [0, 1]), at);
        keydown(target, "Enter");

        const lastItems = json(target).content?.[0]?.content?.slice(-3) ?? [];
        const types = lastItems.map((item) => item.content?.[0]?.type);

        expect(types).toEqual(["paragraph", "subpage", "paragraph"]);
        expect(target.state.selection.$from.node(-2).type.name).toBe(type);
    } finally {
        target.destroy();
        source.destroy();
    }
});

test("pasting a page link into a list item adds a bulleted link item", () => {
    const source = makeEditor({ type: "doc", content: [{ type: "subpage", attrs: { slug: "s" } }] });
    const data = copyBlocks(source, [0]);
    const target = listDoc("Target", "Second");

    pasteBlocks(target, data, endOfText(target, "Target"));

    const list = json(target).content?.[0];

    expect(list?.type).toBe("bulletList");
    expect(list?.content?.map((item) => item.content?.[0]?.type)).toEqual(["paragraph", "subpage", "paragraph"]);
    expect(target.view.dom.querySelectorAll("ul > li")).toHaveLength(3);

    target.destroy();
    source.destroy();
});

test("pasting a divider into a list item splits the list around it", () => {
    const source = makeEditor({ type: "doc", content: [{ type: "horizontalRule" }] });
    const data = copyBlocks(source, [0]);
    const target = listDoc("Target", "Second");

    pasteBlocks(target, data, endOfText(target, "Target"));

    const types = json(target)
        .content?.slice(0, 3)
        .map((node) => node.type);

    expect(types).toEqual(["bulletList", "horizontalRule", "bulletList"]);
    expect(json(target).content?.[0]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("Target");
    expect(json(target).content?.[2]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("Second");

    target.destroy();
    source.destroy();
});

test("pasting a page link leaves a text cursor instead of selecting the link", () => {
    const source = makeEditor({ type: "doc", content: [{ type: "subpage", attrs: { slug: "s" } }] });
    const data = copyBlocks(source, [0]);
    const target = makeEditor({ type: "doc", content: [{ type: "paragraph" }] });

    pasteBlocks(target, data, 1);

    expect(target.state.selection instanceof NodeSelection).toBe(false);
    expect(target.view.dom.querySelector(".selected-block")).toBeNull();

    target.destroy();
    source.destroy();
});

test("pasting multiple blocks into a list splits it and merges matching lists", () => {
    const list = bulletList(listItemWithText("Alpha"), listItemWithText("Beta"));
    const source = makeEditor({ type: "doc", content: [list, { type: "horizontalRule" }] });
    const data = copyBlocks(source, [0, 1, 2]);
    const target = listDoc("Target", "Second");

    pasteBlocks(target, data, endOfText(target, "Target"));

    const types = json(target)
        .content?.slice(0, 3)
        .map((node) => node.type);

    expect(types).toEqual(["bulletList", "horizontalRule", "bulletList"]);
    expect(json(target).content?.[0]?.content?.map((item) => item.content?.[0]?.content?.[0]?.text)).toEqual([
        "Target",
        "Alpha",
        "Beta",
    ]);

    target.destroy();
    source.destroy();
});

test("pasting a mixed list and page link into a list leaves a text cursor", () => {
    const linkList = bulletList(listItem({ type: "subpage", attrs: { slug: "s" } }));
    const source = makeEditor({ type: "doc", content: [bulletList(listItemWithText("Alpha")), linkList] });
    const data = copyBlocks(source, [0, 1]);
    const target = listDoc("Target", "Second");

    pasteBlocks(target, data, endOfText(target, "Target"));

    expect(target.state.selection instanceof NodeSelection).toBe(false);
    expect(target.view.dom.querySelector(".selected-block")).toBeNull();

    target.destroy();
    source.destroy();
});
