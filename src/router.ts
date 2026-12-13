import { useEffect, useState } from "react";

export function slugFromPathname(pathname: string): string {
	const trimmed = pathname.replace(/\/+$/, "");
	const slug = trimmed.replace(/^\//, "");
	return slug === "" ? "home" : slug;
}

const listeners = new Set<() => void>();

export function navigate(slug: string): void {
	window.history.pushState(null, "", slug === "home" ? "/" : `/${slug}`);
	for (const listener of listeners) listener();
}

export function useSlug(): string {
	const [slug, setSlug] = useState(() =>
		slugFromPathname(window.location.pathname),
	);
	useEffect(() => {
		const update = () => setSlug(slugFromPathname(window.location.pathname));
		window.addEventListener("popstate", update);
		listeners.add(update);
		return () => {
			window.removeEventListener("popstate", update);
			listeners.delete(update);
		};
	}, []);
	return slug;
}
