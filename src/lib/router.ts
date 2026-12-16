import { useEffect, useState } from "react";

const listeners = new Set<() => void>();

function slugFromPathname(pathname: string): string {
    let trimmed = pathname;
    while (trimmed.endsWith("/")) {
        trimmed = trimmed.slice(0, -1);
    }
    if (trimmed.startsWith("/")) {
        trimmed = trimmed.slice(1);
    }
    if (trimmed === "") {
        return "home";
    }
    return trimmed;
}

function navigate(slug: string): void {
    let path = `/${slug}`;
    if (slug === "home") {
        path = "/";
    }
    globalThis.history.pushState(null, "", path);
    for (const listener of listeners) {
        listener();
    }
}

function replaceUrl(slug: string): void {
    let path = `/${slug}`;
    if (slug === "home") {
        path = "/";
    }
    if (globalThis.location.pathname === path) {
        return;
    }
    globalThis.history.replaceState(null, "", path);
}

function unsubscribe(update: () => void): void {
    globalThis.removeEventListener("popstate", update);
    listeners.delete(update);
}

function useSlug(): string {
    const [slug, setSlug] = useState(() => slugFromPathname(globalThis.location.pathname));
    useEffect(() => {
        const update = () => setSlug(slugFromPathname(globalThis.location.pathname));
        globalThis.addEventListener("popstate", update);
        listeners.add(update);
        return () => unsubscribe(update);
    }, []);
    return slug;
}

export { slugFromPathname, navigate, replaceUrl, useSlug };
