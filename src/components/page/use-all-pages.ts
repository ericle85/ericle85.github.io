import { useSyncExternalStore } from "react";
import type { PageEntry } from "../../lib/nav";
import { getPageList, hasLocalEdits, subscribe } from "../../lib/store";

function useAllPages(): { pageList: PageEntry[]; hasLocalEdits: boolean } {
    const pageList = useSyncExternalStore(subscribe, getPageList);
    const localEdits = useSyncExternalStore(subscribe, hasLocalEdits);
    return { pageList, hasLocalEdits: localEdits };
}

export { useAllPages };
