import { rmSync } from "node:fs";
import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "../src/lib/nav";
import * as store from "../src/lib/store";
import { renderDoc } from "./dom";
import { assertSlug, ensureSandbox, flag, out, pagePath, type Flags } from "./site-common";
import {
    findSubpageSlugs,
    loadSandbox,
    paragraph,
    readDoc,
    readManifest,
    resetSandbox,
    writeDoc,
    writeManifest,
} from "./site-files";

async function cmdList(): Promise<void> {
    ensureSandbox();
    const manifest = await readManifest();
    out(JSON.stringify(manifest, null, 2));
}

async function cmdNew(slug: string, flags: Flags): Promise<void> {
    assertSlug(slug);
    ensureSandbox();
    const manifest = await readManifest();
    if (manifest.some((entry) => entry.slug === slug)) {
        throw new Error(`page already exists: ${slug}`);
    }
    const title = flag(flags, "title") ?? "Untitled";
    const parent = flag(flags, "parent");
    await writeManifest([...manifest, { slug, title, parent }]);
    await writeDoc(slug, { type: "doc", content: [paragraph(null)] });
    out(`created ${slug} (${title})`);
}

async function findReferrers(slug: string): Promise<string[]> {
    const { docs } = await loadSandbox();
    return [...docs.entries()].filter(([, doc]) => findSubpageSlugs(doc).includes(slug)).map(([pageSlug]) => pageSlug);
}

async function cmdRm(slug: string): Promise<void> {
    assertSlug(slug);
    const manifest = await readManifest();
    if (!manifest.some((entry) => entry.slug === slug)) {
        throw new Error(`no such page: ${slug}`);
    }
    await writeManifest(manifest.filter((entry) => entry.slug !== slug));
    rmSync(pagePath(slug), { force: true });
    const referrers = await findReferrers(slug);
    if (referrers.length > 0) {
        out(`warning: still linked from ${referrers.join(", ")}`);
    }
    out(`removed ${slug}`);
}

function renamedEntry(entry: ManifestEntry, slug: string, title: string): ManifestEntry {
    if (entry.slug === slug) {
        return { ...entry, title };
    }
    return entry;
}

async function cmdTitle(slug: string, title: string): Promise<void> {
    if (!title) {
        throw new Error("title is required");
    }
    const manifest = await readManifest();
    if (!manifest.some((entry) => entry.slug === slug)) {
        throw new Error(`no such page: ${slug}`);
    }
    const next = manifest.map((entry) => renamedEntry(entry, slug, title));
    await writeManifest(next);
    out(`${slug} -> ${title}`);
}

async function cmdDoc(slug: string): Promise<void> {
    const doc = await readDoc(slug);
    if (!doc) {
        throw new Error(`no such page: ${slug}`);
    }
    out(JSON.stringify(doc, null, 2));
}

async function renderTarget(target: string, docs: Map<string, JSONContent>, asText: boolean): Promise<string> {
    const doc = docs.get(target);
    if (!doc) {
        throw new Error(`no such page: ${target}`);
    }
    const rendered = await renderDoc(doc);
    if (asText) {
        return `--- ${target} ---\n${rendered.text}`;
    }
    return `--- ${target} ---\n${rendered.html}`;
}

async function cmdRender(slug: string | null, flags: Flags): Promise<void> {
    ensureSandbox();
    const { manifest, docs } = await loadSandbox();
    store.setManifest(manifest);
    for (const [pageSlug, doc] of docs) {
        store.setDoc(pageSlug, doc);
    }
    let targets = manifest.map((entry) => entry.slug);
    if (slug !== null) {
        targets = [slug];
    }
    const asText = flags.has("text");
    const outputs = await Promise.all(targets.map((target) => renderTarget(target, docs, asText)));
    for (const output of outputs) {
        out(output);
    }
}

async function cmdReset(): Promise<void> {
    resetSandbox();
    out("sandbox reset from pages/");
}

export { cmdDoc, cmdList, cmdNew, cmdRender, cmdReset, cmdRm, cmdTitle };
