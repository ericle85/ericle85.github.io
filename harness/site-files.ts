import { rmSync } from "node:fs";
import { file, write } from "bun";
import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "../src/lib/nav";
import { ensureSandbox, MANIFEST_PATH, pagePath, SANDBOX_PAGES } from "./site-common";

function paragraph(text: string | null): JSONContent {
    if (!text) {
        return { type: "paragraph" };
    }
    return { type: "paragraph", content: [{ type: "text", text }] };
}

async function readManifest(): Promise<ManifestEntry[]> {
    const manifestFile = file(MANIFEST_PATH);
    if (!(await manifestFile.exists())) {
        return [];
    }
    return (await manifestFile.json()) as ManifestEntry[];
}

async function writeManifest(manifest: ManifestEntry[]): Promise<void> {
    await write(MANIFEST_PATH, JSON.stringify(manifest, null, "\t"));
}

async function readDoc(slug: string): Promise<JSONContent | null> {
    const docFile = file(pagePath(slug));
    if (!(await docFile.exists())) {
        return null;
    }
    return (await docFile.json()) as JSONContent;
}

async function writeDoc(slug: string, doc: JSONContent): Promise<void> {
    await write(pagePath(slug), JSON.stringify(doc, null, "\t"));
}

async function loadEntryDoc(entry: ManifestEntry, docs: Map<string, JSONContent>): Promise<void> {
    const doc = await readDoc(entry.slug);
    if (doc) {
        docs.set(entry.slug, doc);
    }
}

interface SandboxState {
    manifest: ManifestEntry[];
    docs: Map<string, JSONContent>;
}

async function loadSandbox(): Promise<SandboxState> {
    const manifest = await readManifest();
    const docs = new Map<string, JSONContent>();
    await Promise.all(manifest.map((entry) => loadEntryDoc(entry, docs)));
    return { manifest, docs };
}

function collectSubpageSlugs(node: JSONContent, slugs: string[]): void {
    if (node.type === "subpage" && typeof node.attrs?.slug === "string") {
        slugs.push(node.attrs.slug);
    }
    for (const child of node.content ?? []) {
        collectSubpageSlugs(child, slugs);
    }
}

function findSubpageSlugs(doc: JSONContent): string[] {
    const slugs: string[] = [];
    collectSubpageSlugs(doc, slugs);
    return slugs;
}

function resetSandbox(): void {
    rmSync(SANDBOX_PAGES, { recursive: true, force: true });
    ensureSandbox();
}

export {
    findSubpageSlugs,
    loadSandbox,
    paragraph,
    readDoc,
    readManifest,
    resetSandbox,
    writeDoc,
    writeManifest,
    type SandboxState,
};
