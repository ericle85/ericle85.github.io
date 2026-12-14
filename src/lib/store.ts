import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "./nav";

const EMPTY_DOC: JSONContent = {
	type: "doc",
	content: [{ type: "paragraph" }],
};

let manifest: ManifestEntry[] = [];
let loadPromise: Promise<void> | null = null;
let untitledCount = 0;
const docs = new Map<string, JSONContent>();
const listeners = new Set<() => void>();

function notify(): void {
	for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function getManifest(): ManifestEntry[] {
	return manifest;
}

export function setManifest(entries: ManifestEntry[]): void {
	manifest = entries;
	notify();
}

export function getTitle(slug: string): string {
	return manifest.find((entry) => entry.slug === slug)?.title ?? slug;
}

export function getDoc(slug: string): JSONContent | undefined {
	return docs.get(slug);
}

export function setDoc(slug: string, doc: JSONContent): void {
	docs.set(slug, doc);
}

export function setTitle(slug: string, title: string): void {
	manifest = manifest.some((entry) => entry.slug === slug)
		? manifest.map((entry) =>
				entry.slug === slug ? { ...entry, title } : entry,
			)
		: [...manifest, { slug, title, parent: null }];
	notify();
}

export function hasDoc(slug: string): boolean {
	return docs.has(slug);
}

function nextUntitledSlug(): string {
	do {
		untitledCount += 1;
	} while (
		docs.has(`untitled-${untitledCount}`) ||
		manifest.some((entry) => entry.slug === `untitled-${untitledCount}`)
	);
	return `untitled-${untitledCount}`;
}

export function addPage(parent: string | null): ManifestEntry {
	const slug = nextUntitledSlug();
	const entry: ManifestEntry = { slug, title: "Untitled", parent };
	manifest = [...manifest, entry];
	docs.set(slug, structuredClone(EMPTY_DOC));
	notify();
	return entry;
}

async function loadManifest(): Promise<void> {
	try {
		const response = await fetch("/pages/index.json");
		if (response.ok) manifest = await response.json();
	} catch {
		manifest = [];
	}
	notify();
}

export function ensureLoaded(): Promise<void> {
	if (!loadPromise) loadPromise = loadManifest();
	return loadPromise;
}

export async function loadDoc(slug: string): Promise<boolean> {
	if (docs.has(slug)) return true;
	try {
		const response = await fetch(`/pages/${slug}.json`);
		if (!response.ok) return false;
		docs.set(slug, await response.json());
		return true;
	} catch {
		return false;
	}
}
