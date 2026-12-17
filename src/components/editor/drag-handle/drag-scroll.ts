interface DragScroll {
    update: (event: MouseEvent) => void;
    stop: () => void;
}

interface ScrollState {
    pointer: MouseEvent | null;
    frame: number;
    onScroll: (event: MouseEvent) => void;
}

function scrollDelta(y: number, height: number): number {
    const edge = Math.min(64, height / 4);
    const above = Math.max(0, edge - y);
    const below = Math.max(0, y - (height - edge));
    return Math.max(-18, Math.min(18, (below - above) / 4));
}

function scrollOnce(pointer: MouseEvent, onScroll: (event: MouseEvent) => void): boolean {
    const dy = scrollDelta(pointer.clientY, window.innerHeight);
    if (dy === 0) {
        return false;
    }
    const previous = window.scrollY;
    window.scrollBy(0, dy);
    if (window.scrollY === previous) {
        return false;
    }
    onScroll(pointer);
    return true;
}

function tickScroll(state: ScrollState): void {
    state.frame = 0;
    if (state.pointer && scrollOnce(state.pointer, state.onScroll)) {
        state.frame = requestAnimationFrame(() => tickScroll(state));
    }
}

function updateScroll(state: ScrollState, event: MouseEvent): void {
    state.pointer = event;
    if (!state.frame && scrollDelta(event.clientY, window.innerHeight) !== 0) {
        state.frame = requestAnimationFrame(() => tickScroll(state));
    }
}

function stopScroll(state: ScrollState): void {
    state.pointer = null;
    cancelAnimationFrame(state.frame);
    state.frame = 0;
}

function createDragScroll(onScroll: (event: MouseEvent) => void): DragScroll {
    const state: ScrollState = { pointer: null, frame: 0, onScroll };
    return {
        update: (event) => updateScroll(state, event),
        stop: () => stopScroll(state),
    };
}

export { createDragScroll, type DragScroll };
