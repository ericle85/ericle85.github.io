import type { JSONContent } from "@tiptap/core";
import { makeEditor, validateDoc } from "./dom";
import { assertSlug, ensureSandbox, flag, out, type Flags } from "./site-common";
import { paragraph, readDoc, readManifest, writeDoc } from "./site-files";

function headingBlock(level: number, text: string | null): JSONContent {
    const node: JSONContent = { type: "heading", attrs: { level } };
    if (text) {
        node.content = [{ type: "text", text }];
    }
    return node;
}

function listItemBlock(item: string): JSONContent {
    return { type: "listItem", content: [paragraph(item)] };
}

function listBlock(kind: string, flags: Flags): JSONContent {
    const items = flags.get("item") ?? [];
    if (items.length === 0) {
        throw new Error(`${kind} needs at least one --item`);
    }
    let type = "orderedList";
    if (kind === "bulletList") {
        type = "bulletList";
    }
    return {
        type,
        content: items.map(listItemBlock),
    };
}

function subpageBlock(target: string): JSONContent {
    if (!target) {
        throw new Error("subpage needs a target slug argument");
    }
    return { type: "subpage", attrs: { slug: target } };
}

function buildBlock(kind: string, target: string, flags: Flags): JSONContent {
    const text = flag(flags, "text");
    if (kind === "text") {
        return paragraph(text);
    }
    if (kind === "heading1" || kind === "heading2" || kind === "heading3") {
        return headingBlock(Number(kind.slice(-1)), text);
    }
    if (kind === "bulletList" || kind === "numberedList") {
        return listBlock(kind, flags);
    }
    if (kind === "divider") {
        return { type: "horizontalRule" };
    }
    if (kind === "subpage") {
        return subpageBlock(target);
    }
    throw new Error(
        `unknown block kind: ${kind} (text, heading1, heading2, heading3, bulletList, numberedList, divider, subpage)`,
    );
}

interface BlockAddOptions {
    slug: string;
    kind: string;
    target: string;
    flags: Flags;
}

function blockFromArgs(options: BlockAddOptions): JSONContent {
    const json = flag(options.flags, "json");
    if (json !== null) {
        return JSON.parse(json) as JSONContent;
    }
    return buildBlock(options.kind, options.target, options.flags);
}

async function assertSubpageTarget(block: JSONContent): Promise<void> {
    if (block.type !== "subpage") {
        return;
    }
    const manifest = await readManifest();
    const slugAttr = block.attrs?.slug;
    let ref = "";
    if (typeof slugAttr === "string") {
        ref = slugAttr;
    }
    if (!manifest.some((entry) => entry.slug === ref)) {
        throw new Error(`subpage target not in manifest: ${ref}`);
    }
}

function insertBlock(doc: JSONContent, block: JSONContent, flags: Flags): JSONContent[] {
    const content = [...(doc.content ?? [])];
    const at = flag(flags, "at");
    if (at === null) {
        content.push(block);
        return content;
    }
    const index = Number(at);
    if (!Number.isInteger(index) || index < 0 || index > content.length) {
        throw new Error(`invalid --at: ${at}`);
    }
    content.splice(index, 0, block);
    return content;
}

async function validateBlock(next: JSONContent): Promise<void> {
    const editor = await makeEditor({ type: "doc", content: [paragraph(null)] });
    try {
        validateDoc(editor, next);
    } finally {
        editor.destroy();
    }
}

async function blockAddCommand(options: BlockAddOptions): Promise<void> {
    assertSlug(options.slug);
    ensureSandbox();
    const doc = await readDoc(options.slug);
    if (!doc) {
        throw new Error(`no such page: ${options.slug}`);
    }
    const block = blockFromArgs(options);
    await assertSubpageTarget(block);
    const next: JSONContent = { type: "doc", content: insertBlock(doc, block, options.flags) };
    await validateBlock(next);
    await writeDoc(options.slug, next);
    out(`added block to ${options.slug}`);
}

export {
    assertSubpageTarget,
    blockFromArgs,
    buildBlock,
    blockAddCommand,
    insertBlock,
    validateBlock,
    type BlockAddOptions,
};
