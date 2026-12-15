import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import type { Editor, JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "../src/lib/nav";
import { makeEditor, validateDoc } from "./dom";
import { ensureSandbox, err, errorMessage, out, SANDBOX_PAGES } from "./site-common";
import { findSubpageSlugs, paragraph, readDoc, readManifest } from "./site-files";

function schemaIssuesFor(entry: ManifestEntry, doc: JSONContent, editor: Editor): string[] {
    try {
        validateDoc(editor, doc);
    } catch (error) {
        return [`page "${entry.slug}" failed schema validation: ${errorMessage(error)}`];
    }
    return [];
}

function linkIssuesFor(entry: ManifestEntry, doc: JSONContent, slugs: Set<string>): string[] {
    return findSubpageSlugs(doc)
        .filter((ref) => !slugs.has(ref))
        .map((ref) => `page "${entry.slug}" links to missing page "${ref}"`);
}

async function checkEntry(entry: ManifestEntry, slugs: Set<string>, editor: Editor): Promise<string[]> {
    const doc = await readDoc(entry.slug);
    if (!doc) {
        return [`manifest entry "${entry.slug}" has no page file`];
    }
    const schemaIssues = schemaIssuesFor(entry, doc, editor);
    if (schemaIssues.length > 0) {
        return schemaIssues;
    }
    return linkIssuesFor(entry, doc, slugs);
}

async function checkEntries(manifest: ManifestEntry[], slugs: Set<string>): Promise<string[]> {
    const editor = await makeEditor({ type: "doc", content: [paragraph(null)] });
    try {
        const results = await Promise.all(manifest.map((entry) => checkEntry(entry, slugs, editor)));
        return results.flat();
    } finally {
        editor.destroy();
    }
}

async function checkOrphans(slugs: Set<string>): Promise<string[]> {
    const entries = await readdir(SANDBOX_PAGES, { recursive: true, withFileTypes: true });
    const files = entries
        .filter((entry) => entry.name.endsWith(".json"))
        .filter((entry) => entry.isFile() || entry.isSymbolicLink())
        .map((entry) => relative(SANDBOX_PAGES, join(entry.parentPath, entry.name)))
        .filter((name) => name !== "index.json");
    return files
        .filter((name) => !slugs.has(name.slice(0, -5)))
        .map((name) => `orphan page file "${name}" is not in the manifest`);
}

function followsToCycle(slug: string, manifest: ManifestEntry[], seen: Set<string>): boolean {
    if (seen.has(slug)) {
        return true;
    }
    seen.add(slug);
    const parent = manifest.find((candidate) => candidate.slug === slug)?.parent;
    if (!parent) {
        return false;
    }
    return followsToCycle(parent, manifest, seen);
}

function parentIssues(entry: ManifestEntry, manifest: ManifestEntry[], slugs: Set<string>): string[] {
    const issues: string[] = [];
    if (entry.parent !== null && !slugs.has(entry.parent)) {
        issues.push(`page "${entry.slug}" has unknown parent "${entry.parent}"`);
    }
    if (followsToCycle(entry.slug, manifest, new Set())) {
        issues.push(`breadcrumb cycle involving "${entry.slug}"`);
    }
    return issues;
}

function checkParents(manifest: ManifestEntry[], slugs: Set<string>): string[] {
    return manifest.flatMap((entry) => parentIssues(entry, manifest, slugs));
}

async function collectCheckIssues(): Promise<string[]> {
    const manifest = await readManifest();
    const slugs = new Set(manifest.map((entry) => entry.slug));
    const entryIssues = await checkEntries(manifest, slugs);
    const orphanIssues = await checkOrphans(slugs);
    const parentIssuesList = checkParents(manifest, slugs);
    return [...entryIssues, ...orphanIssues, ...parentIssuesList];
}

async function cmdCheck(): Promise<void> {
    ensureSandbox();
    const issues = await collectCheckIssues();
    if (issues.length === 0) {
        out("ok: sandbox content is consistent");
        return;
    }
    for (const issue of issues) {
        err(`- ${issue}`);
    }
    process.exitCode = 1;
}

export { cmdCheck };
