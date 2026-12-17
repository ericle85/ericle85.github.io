import { useEffect } from "react";
import { replacePageUrl } from "../../lib/router";

function replacePageUrlIfReady(pageId: string, ready: boolean): void {
    if (ready) {
        replacePageUrl(pageId);
    }
}

function usePageUrl(pageId: string, ready: boolean): void {
    useEffect(() => replacePageUrlIfReady(pageId, ready), [ready, pageId]);
}

export { usePageUrl };
