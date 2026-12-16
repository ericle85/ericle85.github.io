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

interface CdpCtx {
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

function disconnectPending(ctx: CdpCtx): void {
    for (const entry of ctx.pending.values()) {
        entry.reject(new Error("browser websocket disconnected"));
    }
}

function parseMessage(raw: string): CdpMessage {
    const message = JSON.parse(raw) as CdpMessage;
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

function sendCommand(ctx: CdpCtx, req: CdpRequest): Promise<Record<string, unknown>> {
    if (ctx.ws.readyState !== WebSocket.OPEN) {
        throw new Error("browser websocket disconnected");
    }
    ctx.nextId += 1;
    const id = ctx.nextId;
    const ticket = Promise.withResolvers<Record<string, unknown>>();
    ctx.pending.set(id, {
        resolve: (value: unknown) => ticket.resolve((value ?? {}) as Record<string, unknown>),
        reject: ticket.reject,
    });
    const timer = setTimeout(() => {
        ctx.pending.delete(id);
        ctx.timers.delete(id);
        ticket.reject(new Error(`browser command timed out: ${req.method}`));
    }, req.timeoutMs);
    ctx.timers.set(id, timer);
    ctx.ws.send(JSON.stringify({ id, method: req.method, params: req.params }));
    return ticket.promise;
}

async function evalJs(ctx: CdpCtx, expression: string, timeoutMs: number = COMMAND_TIMEOUT_MS): Promise<unknown> {
    const result = await sendCommand(
        ctx,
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

async function mouseCommand(ctx: CdpCtx, type: MouseType, point: Point): Promise<void> {
    await sendCommand(ctx, request("Input.dispatchMouseEvent", mouseParams(type, point)));
}

async function deliverFrame(ctx: CdpCtx, entry: FrameEntry): Promise<void> {
    if (ctx.frameFailure || !ctx.onFrame) {
        return;
    }
    await ctx.onFrame(Buffer.from(String(entry.params.data), "base64"), entry.at);
}

async function processFrame(ctx: CdpCtx, entry: FrameEntry): Promise<void> {
    try {
        await sendCommand(ctx, request("Page.screencastFrameAck", { sessionId: entry.params.sessionId }));
        await deliverFrame(ctx, entry);
    } catch (error) {
        ctx.frameFailure ??= { error };
    }
}

async function runDrain(ctx: CdpCtx): Promise<void> {
    const entry = ctx.frames.shift() ?? null;
    if (!entry) {
        ctx.draining = false;
        return;
    }
    await processFrame(ctx, entry);
    await runDrain(ctx);
}

function enqueueFrame(ctx: CdpCtx, entry: FrameEntry): void {
    ctx.frames.push(entry);
    if (ctx.draining) {
        return;
    }
    ctx.draining = true;
    ctx.drain = runDrain(ctx);
}

function settle(ctx: CdpCtx, id: number): void {
    ctx.pending.delete(id);
    const timer = ctx.timers.get(id) ?? null;
    if (timer) {
        clearTimeout(timer);
    }
    ctx.timers.delete(id);
}

function handleReply(ctx: CdpCtx, id: number, message: CdpMessage): void {
    const entry = ctx.pending.get(id) ?? null;
    if (!entry) {
        return;
    }
    settle(ctx, id);
    if (message.error) {
        entry.reject(new Error(message.error.message));
        return;
    }
    entry.resolve(message.result ?? {});
}

function handleEventMessage(ctx: CdpCtx, message: CdpMessage): void {
    if (message.method === "Page.screencastFrame" && ctx.onFrame) {
        enqueueFrame(ctx, { params: message.params ?? {}, at: Date.now() });
    }
}

function handleSocketMessage(ctx: CdpCtx, raw: string): void {
    const message = parseMessage(raw);
    if (message.id === null) {
        handleEventMessage(ctx, message);
        return;
    }
    handleReply(ctx, message.id, message);
}

function createCdp(ws: WebSocket, dispose: () => Promise<void>): CdpCtx {
    const ctx: CdpCtx = {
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
        disconnectPending(ctx);
    };
    ws.onerror = () => {
        disconnectPending(ctx);
    };
    ws.onmessage = (event) => {
        handleSocketMessage(ctx, String(event.data));
    };
    return ctx;
}

export {
    COMMAND_TIMEOUT_MS,
    createCdp,
    disconnectPending,
    evalJs,
    mouseCommand,
    request,
    sendCommand,
    type CdpCtx,
    type FrameHandler,
    type MouseType,
    type Point,
};
