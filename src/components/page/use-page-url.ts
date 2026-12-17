import { useEffect } from "react";
import { replacePageUrl } from "../../lib/router";
import { pageHref } from "../../lib/store";

function usePageUrl(pageId: string, ready: boolean): void {
    const href = pageHref(pageId);
    useEffect(() => {
        if (ready) {
            replacePageUrl(pageId, href);
        }
    }, [ready, pageId, href]);
}

export { usePageUrl };
