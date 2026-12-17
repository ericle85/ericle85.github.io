import type { ManifestEntry } from "./nav";

function slugify(title: string): string {
    return title
        .trim()
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/gu, "-")
        .replaceAll(/^-+|-+$/gu, "");
}

function retitleEntry(entry: ManifestEntry, updated: ManifestEntry): ManifestEntry {
    if (entry.slug !== updated.slug) {
        return entry;
    }
    return updated;
}

export { retitleEntry, slugify };
