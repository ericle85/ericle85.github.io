import { useEffect } from "react";
import { replacePageUrl } from "../../lib/router";

function usePageUrl(pageId: string, ready: boolean): void {
    useEffect(() => {
        if (ready) {
            replacePageUrl(pageId);
        }
    }, [ready, pageId]);
}

export { usePageUrl };
