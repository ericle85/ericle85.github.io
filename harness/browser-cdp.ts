const COMMAND_TIMEOUT_MS = 15_000;

interface CdpMessage {
    id: number | null;
    method: string | null;
    params: Record<string, unknown> | null;
    error: { message: string } | null;
    result: unknown;
}

interface Pending {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
}

interface CdpRequest {
    method: string;
    params: Record<string, unknown>;
    timeoutMs: number;
}

interface FrameEntry {
    params: Record<string, unknown>;
    at: number;
}

type FrameHandler = (jpeg: Buffer, atMs: number) => Promise<void> | void;

interface FrameFailure {
    error: unknown;
}

interface CdpContext {
    ws: WebSocket;
    dispose: () => Promise<void>;
    nextId: number;
    pending: Map<number, Pending>;
    timers: Map<number, ReturnType<typeof setTimeout>>;
    onFrame: FrameHandler | null;
    frames: FrameEntry[];
    draining: boolean;
    drain: Promise<void> | null;
    frameFailure: FrameFailure | null;
}

interface ExceptionDetails {
    exception?: { description?: string };
    text?: string;
}

interface InnerResult {
    value?: unknown;
}

interface Point {
    x: number;
    y: number;
    modifiers?: number;
}

function disconnectPending(context: CdpContext): void {
    for (const entry of context.pending.values()) {
        entry.reject(new Error("browser websocket disconnected"));
    }
}

function parseMessage(rawMessage: string): CdpMessage {
    const message = JSON.parse(rawMessage) as CdpMessage;
    const { id: rawId, method: rawMethod } = message;
    let id: number | null = null;
    if (typeof rawId === "number") {
        id = rawId;
    }
    let method: string | null = null;
    if (typeof rawMethod === "string") {
        method = rawMethod;
    }
    return {
        id,
        method,
        params: message.params ?? null,
        error: message.error ?? null,
        result: message.result,
    };
}

function request(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs: number = COMMAND_TIMEOUT_MS,
): CdpRequest {
    return { method, params, timeoutMs };
}

function sendCommand(context: CdpContext, command: CdpRequest): Promise<Record<string, unknown>> {
    if (context.ws.readyState !== WebSocket.OPEN) {
        throw new Error("browser websocket disconnected");
    }
    context.nextId += 1;
    const id = context.nextId;
    const ticket = Promise.withResolvers<Record<string, unknown>>();
    context.pending.set(id, {
        resolve: (value: unknown) => ticket.resolve((value ?? {}) as Record<string, unknown>),
        reject: ticket.reject,
    });
    const timer = setTimeout(() => {
        context.pending.delete(id);
        context.timers.delete(id);
        ticket.reject(new Error(`browser command timed out: ${command.method}`));
    }, command.timeoutMs);
    context.timers.set(id, timer);
    context.ws.send(JSON.stringify({ id, method: command.method, params: command.params }));
    return ticket.promise;
}

async function evalJs(
    context: CdpContext,
    expression: string,
    timeoutMs: number = COMMAND_TIMEOUT_MS,
): Promise<unknown> {
    const result = await sendCommand(
        context,
        request("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, timeoutMs),
    );
    const details = result.exceptionDetails as ExceptionDetails | null;
    if (details) {
        throw new Error(details.exception?.description ?? details.text ?? "evaluate failed");
    }
    const inner = result.result as InnerResult | null;
    return inner?.value;
}

type MouseType = "mouseMoved" | "mousePressed" | "mouseReleased";

function mouseParams(type: MouseType, point: Point): Record<string, unknown> {
    const params: Record<string, unknown> = { type, x: point.x, y: point.y, modifiers: point.modifiers ?? 0 };
    if (type !== "mouseMoved") {
        params.button = "left";
        params.clickCount = 1;
    }
    if (type === "mousePressed") {
        params.buttons = 1;
        return params;
    }
    params.buttons = 0;
    return params;
}

async function mouseCommand(context: CdpContext, type: MouseType, point: Point): Promise<void> {
    await sendCommand(context, request("Input.dispatchMouseEvent", mouseParams(type, point)));
}

async function deliverFrame(context: CdpContext, entry: FrameEntry): Promise<void> {
    if (context.frameFailure || !context.onFrame) {
        return;
    }
    await context.onFrame(Buffer.from(String(entry.params.data), "base64"), entry.at);
}

async function processFrame(context: CdpContext, entry: FrameEntry): Promise<void> {
    try {
        await sendCommand(context, request("Page.screencastFrameAck", { sessionId: entry.params.sessionId }));
        await deliverFrame(context, entry);
    } catch (error) {
        context.frameFailure ??= { error };
    }
}

async function runDrain(context: CdpContext): Promise<void> {
    const entry = context.frames.shift() ?? null;
    if (!entry) {
        context.draining = false;
        return;
    }
    await processFrame(context, entry);
    await runDrain(context);
}

function enqueueFrame(context: CdpContext, entry: FrameEntry): void {
    context.frames.push(entry);
    if (context.draining) {
        return;
    }
    context.draining = true;
    context.drain = runDrain(context);
}

function settle(context: CdpContext, id: number): void {
    context.pending.delete(id);
    const timer = context.timers.get(id) ?? null;
    if (timer) {
        clearTimeout(timer);
    }
    context.timers.delete(id);
}

function handleReply(context: CdpContext, id: number, message: CdpMessage): void {
    const entry = context.pending.get(id) ?? null;
    if (!entry) {
        return;
    }
    settle(context, id);
    if (message.error) {
        entry.reject(new Error(message.error.message));
        return;
    }
    entry.resolve(message.result ?? {});
}

function handleEventMessage(context: CdpContext, message: CdpMessage): void {
    if (message.method === "Page.screencastFrame" && context.onFrame) {
        enqueueFrame(context, { params: message.params ?? {}, at: Date.now() });
    }
}

function handleSocketMessage(context: CdpContext, rawMessage: string): void {
    const message = parseMessage(rawMessage);
    if (message.id === null) {
        handleEventMessage(context, message);
        return;
    }
    handleReply(context, message.id, message);
}

function createCdp(ws: WebSocket, dispose: () => Promise<void>): CdpContext {
    const context: CdpContext = {
        ws,
        dispose,
        nextId: 0,
        pending: new Map(),
        timers: new Map(),
        onFrame: null,
        frames: [],
        draining: false,
        drain: null,
        frameFailure: null,
    };
    ws.onclose = () => {
        disconnectPending(context);
    };
    ws.onerror = () => {
        disconnectPending(context);
    };
    ws.onmessage = (event) => {
        handleSocketMessage(context, String(event.data));
    };
    return context;
}

export {
    COMMAND_TIMEOUT_MS,
    createCdp,
    disconnectPending,
    evalJs,
    mouseCommand,
    request,
    sendCommand,
    type CdpContext,
    type FrameHandler,
    type MouseType,
    type Point,
};
