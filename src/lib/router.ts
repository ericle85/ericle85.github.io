import { useEffect, useState } from "react";
import { ensureLoaded, getPageList, pageHref, resolvePagePath } from "./store";

const listeners = new Set<() => void>();

function pageIdFromPathname(pathname: string): string {
    const parts = pathname.split("/").filter((part) => part !== "");
    const pageId = parts.join("/");
    if (pageId === "") {
        return "home";
    }
    return pageId;
}

function navigate(pageId: string): void {
    globalThis.history.pushState({ pageId }, "", pageHref(pageId));
    for (const listener of listeners) {
        listener();
    }
}

function readPageIdFromAddress(): string {
    const savedPageId = globalThis.history.state?.pageId;
    const isValidPageId = typeof savedPageId === "string" && getPageList().some((page) => page.slug === savedPageId);

    if (isValidPageId) {
        return savedPageId;
    }

    const pageId = resolvePagePath(pageIdFromPathname(globalThis.location.pathname));

    globalThis.history.replaceState({ pageId }, "");
    return pageId;
}

function replacePageUrl(pageId: string): void {
    const { history, location } = globalThis;
    const correctPath = pageHref(pageId);
    const addressMatchesPage = history.state?.pageId === pageId;
    const pathIsOutdated = location.pathname !== correctPath;
    if (!addressMatchesPage || !pathIsOutdated) {
        return;
    }
    history.replaceState(history.state, "", correctPath + location.search + location.hash);
}

function watchAddressChanges(update: () => void): () => void {
    globalThis.addEventListener("popstate", update);
    listeners.add(update);
    return () => {
        globalThis.removeEventListener("popstate", update);
        listeners.delete(update);
    };
}

interface AddressTracking {
    isTracking: boolean;
    stopWatching: (() => void) | null;
}

async function startAddressTracking(tracking: AddressTracking, update: () => void): Promise<void> {
    await ensureLoaded();
    if (!tracking.isTracking) {
        return;
    }
    tracking.stopWatching = watchAddressChanges(update);
    update();
}

function trackAddress(update: () => void): () => void {
    const tracking: AddressTracking = { isTracking: true, stopWatching: null };
    startAddressTracking(tracking, update);
    return () => {
        tracking.isTracking = false;
        tracking.stopWatching?.();
    };
}

function usePageId(): string | null {
    const [knownPageId, setKnownPageId] = useState<string | null>(null);
    useEffect(() => trackAddress(() => setKnownPageId(readPageIdFromAddress())), []);
    return knownPageId;
}

export { pageIdFromPathname, navigate, replacePageUrl, usePageId };
