import type { PageEntry } from "./nav";

function titleToPath(title: string): string {
    return title
        .trim()
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/gu, "-")
        .replaceAll(/^-+|-+$/gu, "");
}

function replaceMatchingEntry(entry: PageEntry, updated: PageEntry): PageEntry {
    if (entry.slug !== updated.slug) {
        return entry;
    }
    return updated;
}

export { replaceMatchingEntry, titleToPath };
