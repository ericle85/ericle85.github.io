type Disposer = () => void;

interface ListenerRequest<EventType extends Event> {
    target: EventTarget;
    type: string;
    handler: (event: EventType) => void;
    capture: boolean;
}

function addListener<EventType extends Event>(request: ListenerRequest<EventType>): Disposer {
    const { target, type, handler, capture } = request;
    const listener = handler as EventListener;
    target.addEventListener(type, listener, capture);
    return () => target.removeEventListener(type, listener, capture);
}

function listen<EventType extends Event>(
    target: EventTarget,
    type: string,
    handler: (event: EventType) => void,
): Disposer {
    return addListener({ target, type, handler, capture: false });
}

function listenCapture<EventType extends Event>(
    target: EventTarget,
    type: string,
    handler: (event: EventType) => void,
): Disposer {
    return addListener({ target, type, handler, capture: true });
}

function runDisposers(disposers: Disposer[]): void {
    for (const dispose of disposers) {
        dispose();
    }
}

function combineDisposers(...disposers: Disposer[]): Disposer {
    return () => runDisposers(disposers);
}

function createOverlay(className: string): HTMLElement {
    const element = document.createElement("div");
    element.className = className;
    element.style.display = "none";
    document.body.append(element);
    return element;
}

function removeAll(elements: Element[]): void {
    for (const element of elements) {
        element.remove();
    }
}

function removeElements(...elements: Element[]): Disposer {
    return () => removeAll(elements);
}

export { combineDisposers, createOverlay, listen, listenCapture, removeElements };
export type { Disposer };
