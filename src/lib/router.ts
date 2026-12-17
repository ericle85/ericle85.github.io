import { combineDisposers, listen, type Disposer } from "./dom";
import { getPageList, pageHref, resolvePagePath } from "./store";

const listeners = new Set<() => void>();

function pageIdFromPathname(pathname: string): string {
    const parts = pathname.split("/").filter((part) => part !== "");
    const pageId = parts.join("/");
    if (pageId === "") {
        return "home";
    }
    return pageId;
}

function notifyAddressListeners(): void {
    for (const listener of listeners) {
        listener();
    }
}

function navigate(pageId: string): void {
    globalThis.history.pushState({ pageId }, "", pageHref(pageId));
    notifyAddressListeners();
}

function isKnownPageId(pageId: unknown): pageId is string {
    return typeof pageId === "string" && getPageList().some((page) => page.slug === pageId);
}

function readPageIdFromAddress(): string {
    const savedPageId = globalThis.history.state?.pageId;
    if (isKnownPageId(savedPageId)) {
        return savedPageId;
    }
    const pageId = resolvePagePath(pageIdFromPathname(globalThis.location.pathname));
    globalThis.history.replaceState({ pageId }, "");
    return pageId;
}

function replacePageUrl(pageId: string): void {
    const { history, location } = globalThis;
    const correctPath = pageHref(pageId);
    if (history.state?.pageId !== pageId || location.pathname === correctPath) {
        return;
    }
    history.replaceState(history.state, "", correctPath + location.search + location.hash);
}

function watchAddressChanges(update: () => void): Disposer {
    listeners.add(update);
    const stopListening = listen(globalThis, "popstate", update);
    return combineDisposers(stopListening, () => {
        listeners.delete(update);
    });
}

export { navigate, pageIdFromPathname, readPageIdFromAddress, replacePageUrl, watchAddressChanges };
