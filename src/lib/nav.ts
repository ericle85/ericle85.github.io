interface PageEntry {
    slug: string;
    path?: string;
    title: string;
    parent: string | null;
}

function findParent(entriesById: Map<string, PageEntry>, current: PageEntry): PageEntry | null {
    if (current.parent === null) {
        return null;
    }
    return entriesById.get(current.parent) ?? null;
}

function breadcrumbs(pageList: PageEntry[], pageId: string): PageEntry[] {
    const entriesById = new Map(pageList.map((entry): [string, PageEntry] => [entry.slug, entry]));
    const crumbs: PageEntry[] = [];
    const seen = new Set<string>();
    let current: PageEntry | null = entriesById.get(pageId) ?? null;
    while (current !== null && !seen.has(current.slug)) {
        seen.add(current.slug);
        crumbs.unshift(current);
        current = findParent(entriesById, current);
    }
    if (crumbs.length > 0) {
        return crumbs;
    }
    return [{ slug: pageId, title: pageId, parent: null }];
}

export { breadcrumbs };
export type { PageEntry };
