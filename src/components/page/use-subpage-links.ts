import { useEffect } from "react";
import { combineDisposers, listen, listenCapture } from "../../lib/dom";
import { navigate } from "../../lib/router";

function handleSubpageClick(event: MouseEvent) {
    const { target } = event;
    if (!(target instanceof HTMLElement)) {
        return;
    }
    const anchor = target.closest<HTMLElement>("a[data-subpage]");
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
    const { target } = event;
    if (target instanceof HTMLElement && target.closest("a[data-subpage]")) {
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
