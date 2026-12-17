import { useEffect, useState } from "react";
import type { Disposer } from "../../lib/dom";
import { readPageIdFromAddress, watchAddressChanges } from "../../lib/router";
import { ensureLoaded } from "../../lib/store";

interface AddressTracking {
    isTracking: boolean;
    stopWatching: Disposer | null;
}

async function startAddressTracking(tracking: AddressTracking, update: () => void): Promise<void> {
    await ensureLoaded();
    if (!tracking.isTracking) {
        return;
    }
    tracking.stopWatching = watchAddressChanges(update);
    update();
}

function trackAddress(update: () => void): Disposer {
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

export { usePageId };
