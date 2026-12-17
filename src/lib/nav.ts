interface ManifestEntry {
    slug: string;
    path?: string;
    title: string;
    parent: string | null;
}

function parentEntry(bySlug: Map<string, ManifestEntry>, current: ManifestEntry): ManifestEntry | null {
    if (current.parent === null) {
        return null;
    }
    return bySlug.get(current.parent) ?? null;
}

function breadcrumbTrail(manifest: ManifestEntry[], slug: string): ManifestEntry[] {
    const bySlug = new Map(manifest.map((entry): [string, ManifestEntry] => [entry.slug, entry]));
    const trail: ManifestEntry[] = [];
    const seen = new Set<string>();
    let current: ManifestEntry | null = bySlug.get(slug) ?? null;
    while (current !== null && !seen.has(current.slug)) {
        seen.add(current.slug);
        trail.unshift(current);
        current = parentEntry(bySlug, current);
    }
    if (trail.length > 0) {
        return trail;
    }
    return [{ slug, title: slug, parent: null }];
}

export { breadcrumbTrail };
export type { ManifestEntry };
