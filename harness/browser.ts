import { sleep, write } from "bun";
import {
    COMMAND_TIMEOUT_MS,
    createCdp,
    disconnectPending,
    evalJs,
    mouseCommand,
    request,
    sendCommand,
    type CdpCtx,
    type FrameHandler,
} from "./browser-cdp";

interface KeyDefinition {
    key: string;
    code: string;
    keyCode: number;
    text?: string;
    modifiers?: number;
    commands?: string[];
}

const KEY_DEFINITIONS: Record<string, KeyDefinition> = {
    Enter: { key: "Enter", code: "Enter", keyCode: 13, text: "\r" },
    Escape: { key: "Escape", code: "Escape", keyCode: 27 },
    Backspace: { key: "Backspace", code: "Backspace", keyCode: 8 },
    Delete: { key: "Delete", code: "Delete", keyCode: 46 },
    Space: { key: " ", code: "Space", keyCode: 32, text: " " },
    ArrowUp: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
    ArrowDown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
    "Shift-ArrowDown": { key: "ArrowDown", code: "ArrowDown", keyCode: 40, modifiers: 8 },
    "Shift-ArrowUp": { key: "ArrowUp", code: "ArrowUp", keyCode: 38, modifiers: 8 },
    ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
    ArrowRight: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
    Tab: { key: "Tab", code: "Tab", keyCode: 9 },
    "Shift-Tab": { key: "Tab", code: "Tab", keyCode: 9, modifiers: 8 },
    "Meta-a": { key: "a", code: "KeyA", keyCode: 65, modifiers: 4 },
    "Meta-c": { key: "c", code: "KeyC", keyCode: 67, modifiers: 4, commands: ["copy"] },
    "Meta-v": { key: "v", code: "KeyV", keyCode: 86, modifiers: 4, commands: ["paste"] },
};

interface Browser {
    navigate: (url: string) => Promise<void>;
    eval: (expression: string) => Promise<unknown>;
    click: (selector: string, fx?: number, fy?: number) => Promise<void>;
    hover: (x: number, y: number, modifiers?: number) => Promise<void>;
    mouseDown: (x: number, y: number, modifiers?: number) => Promise<void>;
    mouseUp: (x: number, y: number, modifiers?: number) => Promise<void>;
    type: (text: string) => Promise<void>;
    press: (key: string) => Promise<void>;
    startScreencast: (onFrame: FrameHandler) => Promise<void>;
    stopScreencast: () => Promise<void>;
    waitFor: (selector: string, timeoutMs?: number) => Promise<void>;
    shot: (file: string) => Promise<void>;
    close: () => Promise<void>;
}

interface ClickTarget {
    selector: string;
    fx: number;
    fy: number;
}

async function pollReadyState(ctx: CdpCtx, url: string, deadline: number): Promise<void> {
    if (Date.now() >= deadline) {
        throw new Error(`page did not finish loading: ${url}`);
    }
    const waitMs = Math.min(100, Math.max(0, deadline - Date.now()));
    await sleep(waitMs);
    const state = await evalJs(ctx, "document.readyState", deadline - Date.now());
    if (state === "complete") {
        return;
    }
    await pollReadyState(ctx, url, deadline);
}

async function navigatePage(ctx: CdpCtx, url: string): Promise<void> {
    const result = await sendCommand(ctx, request("Page.navigate", { url }));
    const { errorText } = result;
    if (typeof errorText === "string" && errorText) {
        throw new Error(`could not navigate to ${url}: ${errorText}`);
    }
    await pollReadyState(ctx, url, Date.now() + COMMAND_TIMEOUT_MS);
}

function clickExpression(target: ClickTarget): string {
    const json = JSON.stringify(target.selector);
    return `(() => {
        const element = document.querySelector(${json});
        if (!element) throw new Error("no element matches " + ${json});
        const rect = element.getBoundingClientRect();
        return { x: rect.left + rect.width * ${target.fx}, y: rect.top + rect.height * ${target.fy} };
    })()`;
}

async function clickAt(ctx: CdpCtx, target: ClickTarget): Promise<void> {
    const point = (await evalJs(ctx, clickExpression(target))) as { x: number; y: number };
    await mouseCommand(ctx, "mouseMoved", point);
    await mouseCommand(ctx, "mousePressed", point);
    await mouseCommand(ctx, "mouseReleased", point);
}

function keyBase(definition: KeyDefinition): Record<string, unknown> {
    return {
        key: definition.key,
        code: definition.code,
        windowsVirtualKeyCode: definition.keyCode,
        nativeVirtualKeyCode: definition.keyCode,
        modifiers: definition.modifiers ?? 0,
    };
}

function keyDownParams(definition: KeyDefinition): Record<string, unknown> {
    return { type: "keyDown", ...keyBase(definition), text: definition.text, commands: definition.commands };
}

function keyUpParams(definition: KeyDefinition): Record<string, unknown> {
    return { type: "keyUp", ...keyBase(definition) };
}

async function pressKey(ctx: CdpCtx, key: string): Promise<void> {
    const definition = KEY_DEFINITIONS[key] ?? null;
    if (!definition) {
        throw new Error(`unsupported key: ${key}`);
    }
    await sendCommand(ctx, request("Input.dispatchKeyEvent", keyDownParams(definition)));
    await sendCommand(ctx, request("Input.dispatchKeyEvent", keyUpParams(definition)));
}

async function pollSelector(ctx: CdpCtx, selector: string, deadline: number): Promise<void> {
    if (Date.now() >= deadline) {
        throw new Error(`timed out waiting for ${selector}`);
    }
    const found = await evalJs(
        ctx,
        `Boolean(document.querySelector(${JSON.stringify(selector)}))`,
        deadline - Date.now(),
    );
    if (found) {
        return;
    }
    const waitMs = Math.min(100, Math.max(0, deadline - Date.now()));
    await sleep(waitMs);
    await pollSelector(ctx, selector, deadline);
}

async function waitForSelector(ctx: CdpCtx, selector: string, timeoutMs: number): Promise<void> {
    await pollSelector(ctx, selector, Date.now() + timeoutMs);
}

async function shotFile(ctx: CdpCtx, file: string): Promise<void> {
    const result = await sendCommand(ctx, request("Page.captureScreenshot", { format: "png" }));
    const data = result.data as string | null;
    if (!data) {
        throw new Error("screenshot returned no data");
    }
    await write(file, Buffer.from(data, "base64"));
}

async function sendScreencastStart(ctx: CdpCtx): Promise<void> {
    const params: Record<string, unknown> = {
        format: "jpeg",
        quality: 80,
        maxWidth: 1280,
        maxHeight: 900,
        everyNthFrame: 1,
    };
    await sendCommand(ctx, request("Page.startScreencast", params));
}

async function startScreencast(ctx: CdpCtx, onFrame: FrameHandler): Promise<void> {
    if (ctx.onFrame) {
        throw new Error("screencast already started");
    }
    ctx.frameFailure = null;
    ctx.onFrame = onFrame;
    try {
        await sendScreencastStart(ctx);
    } catch (error) {
        ctx.onFrame = null;
        throw error;
    }
}

async function stopScreencast(ctx: CdpCtx): Promise<void> {
    try {
        await sendCommand(ctx, request("Page.stopScreencast"));
    } finally {
        ctx.onFrame = null;
        await (ctx.drain ?? Promise.resolve());
    }
    if (ctx.frameFailure) {
        throw ctx.frameFailure.error;
    }
}

async function closeBrowser(ctx: CdpCtx): Promise<void> {
    ctx.onFrame = null;
    disconnectPending(ctx);
    ctx.ws.close();
    await (ctx.drain ?? Promise.resolve());
    await ctx.dispose();
}

async function insertText(ctx: CdpCtx, text: string): Promise<void> {
    await sendCommand(ctx, request("Input.insertText", { text }));
}

function buildBrowser(ctx: CdpCtx): Browser {
    return {
        navigate: (url: string) => navigatePage(ctx, url),
        eval: (expression: string) => evalJs(ctx, expression),
        click: (selector: string, fx = 0.5, fy = 0.5) => clickAt(ctx, { selector, fx, fy }),
        hover: (x, y, modifiers) => mouseCommand(ctx, "mouseMoved", { x, y, modifiers }),
        mouseDown: (x, y, modifiers) => mouseCommand(ctx, "mousePressed", { x, y, modifiers }),
        mouseUp: (x, y, modifiers) => mouseCommand(ctx, "mouseReleased", { x, y, modifiers }),
        type: (text: string) => insertText(ctx, text),
        press: (key: string) => pressKey(ctx, key),
        startScreencast: (onFrame: FrameHandler) => startScreencast(ctx, onFrame),
        stopScreencast: () => stopScreencast(ctx),
        waitFor: (selector: string, timeoutMs = 5000) => waitForSelector(ctx, selector, timeoutMs),
        shot: (file: string) => shotFile(ctx, file),
        close: () => closeBrowser(ctx),
    };
}

async function attachBrowser(ws: WebSocket, dispose: () => Promise<void>): Promise<Browser> {
    const ctx = createCdp(ws, dispose);
    await sendCommand(ctx, request("Page.enable"));
    const metrics: Record<string, unknown> = {
        width: 1280,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
    };
    await sendCommand(ctx, request("Emulation.setDeviceMetricsOverride", metrics));
    return buildBrowser(ctx);
}

export { attachBrowser, type Browser };
