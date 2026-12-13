export type ManifestEntry = {
	slug: string;
	title: string;
	parent: string | null;
};

export function breadcrumbTrail(
	manifest: ManifestEntry[],
	slug: string,
): ManifestEntry[] {
	const bySlug = new Map(manifest.map((entry) => [entry.slug, entry]));
	const trail: ManifestEntry[] = [];
	const seen = new Set<string>();
	let current = bySlug.get(slug);
	while (current && !seen.has(current.slug)) {
		seen.add(current.slug);
		trail.unshift(current);
		current = current.parent ? bySlug.get(current.parent) : undefined;
	}
	if (trail.length > 0) return trail;
	return [{ slug, title: slug, parent: null }];
}
