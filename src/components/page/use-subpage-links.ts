import { useEffect } from "react";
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

function useSubpageLinks(): void {
    useEffect(() => {
        document.addEventListener("click", handleSubpageClick);
        document.addEventListener("mousedown", handleSubpageMousedown, true);
        return () => {
            document.removeEventListener("click", handleSubpageClick);
            document.removeEventListener("mousedown", handleSubpageMousedown, true);
        };
    }, []);
}

export { useSubpageLinks, handleSubpageMousedown };
