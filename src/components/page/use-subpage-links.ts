import { useEffect } from "react";
import { combineDisposers, listen, listenCapture } from "../../lib/dom";
import { navigate } from "../../lib/router";

function subpageAnchor(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof HTMLElement)) {
        return null;
    }
    return target.closest<HTMLElement>("a[data-subpage]");
}

function handleSubpageClick(event: MouseEvent): void {
    const anchor = subpageAnchor(event.target);
    if (!anchor) {
        return;
    }
    event.preventDefault();
    const { subpage } = anchor.dataset;
    if (subpage) {
        navigate(subpage);
    }
}

function handleSubpageMousedown(event: MouseEvent): void {
    if (event.button !== 0) {
        return;
    }
    if (subpageAnchor(event.target)) {
        event.preventDefault();
    }
}

function registerSubpageLinkListeners(): () => void {
    return combineDisposers(
        listen<MouseEvent>(document, "click", handleSubpageClick),
        listenCapture<MouseEvent>(document, "mousedown", handleSubpageMousedown),
    );
}

function useSubpageLinks(): void {
    useEffect(registerSubpageLinkListeners, []);
}

export { useSubpageLinks, handleSubpageMousedown };
