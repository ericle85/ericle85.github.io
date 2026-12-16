import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "./nav";

function slugify(title: string): string {
    return title
        .trim()
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/gu, "-")
        .replaceAll(/^-+|-+$/gu, "");
}

function resolveSlugIn(aliases: Map<string, string>, slug: string): string {
    let current = slug;
    while (aliases.has(current)) {
        current = aliases.get(current)!;
    }
    return current;
}

function renameEntry(entry: ManifestEntry, from: string, to: string): ManifestEntry {
    if (entry.slug === from) {
        return { ...entry, slug: to };
    }
    if (entry.parent === from) {
        return { ...entry, parent: to };
    }
    return entry;
}

function retitleEntry(entry: ManifestEntry, slug: string, title: string): ManifestEntry {
    if (entry.slug !== slug) {
        return entry;
    }
    return { ...entry, title };
}

function replaceSubpageSlug(node: JSONContent, from: string, to: string): JSONContent {
    if (node.type === "subpage" && node.attrs?.slug === from) {
        return { ...node, attrs: { ...node.attrs, slug: to } };
    }
    if (!node.content) {
        return node;
    }
    const children = node.content;
    const replaced = children.map((child) => replaceSubpageSlug(child, from, to));
    if (replaced.some((child, index) => child !== children[index])) {
        return { ...node, content: replaced };
    }
    return node;
}

export { slugify, resolveSlugIn, renameEntry, retitleEntry, replaceSubpageSlug };
