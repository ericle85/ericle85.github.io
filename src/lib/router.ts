import { useEffect, useState } from "react";
import { ensureLoaded, getManifest, pageHref, resolvePagePath } from "./store";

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

function navigate(pageSlug: string): void {
    globalThis.history.pushState({ pageSlug }, "", pageHref(pageSlug));
    for (const listener of listeners) {
        listener();
    }
}

function readPageSlug(): string {
    const savedSlug = globalThis.history.state?.pageSlug;
    if (typeof savedSlug === "string" && getManifest().some((entry) => entry.slug === savedSlug)) {
        return savedSlug;
    }
    const pageSlug = resolvePagePath(slugFromPathname(globalThis.location.pathname));
    globalThis.history.replaceState({ pageSlug }, "");
    return pageSlug;
}

function replacePageUrl(slug: string, href: string): void {
    const { history, location } = globalThis;
    if (history.state?.pageSlug === slug && location.pathname !== href) {
        history.replaceState(history.state, "", href + location.search + location.hash);
    }
}

function useCurrentPageId(): string | null {
    const [slug, setSlug] = useState<string | null>(null);
    useEffect(() => {
        let active = true;
        const update = () => setSlug(readPageSlug());
        const start = async () => {
            await ensureLoaded();
            if (!active) {
                return;
            }
            globalThis.addEventListener("popstate", update);
            listeners.add(update);
            update();
        };
        start();
        return () => {
            active = false;
            globalThis.removeEventListener("popstate", update);
            listeners.delete(update);
        };
    }, []);
    return slug;
}

export { slugFromPathname, navigate, replacePageUrl, useCurrentPageId };
