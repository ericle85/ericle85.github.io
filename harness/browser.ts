import { sleep, write } from "bun";
import {
    COMMAND_TIMEOUT_MS,
    createCdp,
    disconnectPending,
    evalJs,
    mouseCommand,
    request,
    sendCommand,
    type CdpContext,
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

async function pollReadyState(context: CdpContext, url: string, deadline: number): Promise<void> {
    if (Date.now() >= deadline) {
        throw new Error(`page did not finish loading: ${url}`);
    }
    const waitMs = Math.min(100, Math.max(0, deadline - Date.now()));
    await sleep(waitMs);
    const state = await evalJs(context, "document.readyState", deadline - Date.now());
    if (state === "complete") {
        return;
    }
    await pollReadyState(context, url, deadline);
}

async function navigatePage(context: CdpContext, url: string): Promise<void> {
    const result = await sendCommand(context, request("Page.navigate", { url }));
    const { errorText } = result;
    if (typeof errorText === "string" && errorText) {
        throw new Error(`could not navigate to ${url}: ${errorText}`);
    }
    await pollReadyState(context, url, Date.now() + COMMAND_TIMEOUT_MS);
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

async function clickAt(context: CdpContext, target: ClickTarget): Promise<void> {
    const point = (await evalJs(context, clickExpression(target))) as { x: number; y: number };
    await mouseCommand(context, "mouseMoved", point);
    await mouseCommand(context, "mousePressed", point);
    await mouseCommand(context, "mouseReleased", point);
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

async function pressKey(context: CdpContext, key: string): Promise<void> {
    const definition = KEY_DEFINITIONS[key] ?? null;
    if (!definition) {
        throw new Error(`unsupported key: ${key}`);
    }
    await sendCommand(context, request("Input.dispatchKeyEvent", keyDownParams(definition)));
    await sendCommand(context, request("Input.dispatchKeyEvent", keyUpParams(definition)));
}

async function pollSelector(context: CdpContext, selector: string, deadline: number): Promise<void> {
    if (Date.now() >= deadline) {
        throw new Error(`timed out waiting for ${selector}`);
    }
    const found = await evalJs(
        context,
        `Boolean(document.querySelector(${JSON.stringify(selector)}))`,
        deadline - Date.now(),
    );
    if (found) {
        return;
    }
    const waitMs = Math.min(100, Math.max(0, deadline - Date.now()));
    await sleep(waitMs);
    await pollSelector(context, selector, deadline);
}

async function waitForSelector(context: CdpContext, selector: string, timeoutMs: number): Promise<void> {
    await pollSelector(context, selector, Date.now() + timeoutMs);
}

async function shotFile(context: CdpContext, file: string): Promise<void> {
    const result = await sendCommand(context, request("Page.captureScreenshot", { format: "png" }));
    const data = result.data as string | null;
    if (!data) {
        throw new Error("screenshot returned no data");
    }
    await write(file, Buffer.from(data, "base64"));
}

async function sendScreencastStart(context: CdpContext): Promise<void> {
    const params: Record<string, unknown> = {
        format: "jpeg",
        quality: 80,
        maxWidth: 1280,
        maxHeight: 900,
        everyNthFrame: 1,
    };
    await sendCommand(context, request("Page.startScreencast", params));
}

async function startScreencast(context: CdpContext, onFrame: FrameHandler): Promise<void> {
    if (context.onFrame) {
        throw new Error("screencast already started");
    }
    context.frameFailure = null;
    context.onFrame = onFrame;
    try {
        await sendScreencastStart(context);
    } catch (error) {
        context.onFrame = null;
        throw error;
    }
}

async function stopScreencast(context: CdpContext): Promise<void> {
    try {
        await sendCommand(context, request("Page.stopScreencast"));
    } finally {
        context.onFrame = null;
        await (context.drain ?? Promise.resolve());
    }
    if (context.frameFailure) {
        throw context.frameFailure.error;
    }
}

async function closeBrowser(context: CdpContext): Promise<void> {
    context.onFrame = null;
    disconnectPending(context);
    context.ws.close();
    await (context.drain ?? Promise.resolve());
    await context.dispose();
}

async function insertText(context: CdpContext, text: string): Promise<void> {
    await sendCommand(context, request("Input.insertText", { text }));
}

function buildBrowser(context: CdpContext): Browser {
    return {
        navigate: (url: string) => navigatePage(context, url),
        eval: (expression: string) => evalJs(context, expression),
        click: (selector: string, fx = 0.5, fy = 0.5) => clickAt(context, { selector, fx, fy }),
        hover: (x, y, modifiers) => mouseCommand(context, "mouseMoved", { x, y, modifiers }),
        mouseDown: (x, y, modifiers) => mouseCommand(context, "mousePressed", { x, y, modifiers }),
        mouseUp: (x, y, modifiers) => mouseCommand(context, "mouseReleased", { x, y, modifiers }),
        type: (text: string) => insertText(context, text),
        press: (key: string) => pressKey(context, key),
        startScreencast: (onFrame: FrameHandler) => startScreencast(context, onFrame),
        stopScreencast: () => stopScreencast(context),
        waitFor: (selector: string, timeoutMs = 5000) => waitForSelector(context, selector, timeoutMs),
        shot: (file: string) => shotFile(context, file),
        close: () => closeBrowser(context),
    };
}

async function attachBrowser(ws: WebSocket, dispose: () => Promise<void>): Promise<Browser> {
    const context = createCdp(ws, dispose);
    await sendCommand(context, request("Page.enable"));
    const metrics: Record<string, unknown> = {
        width: 1280,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
    };
    await sendCommand(context, request("Emulation.setDeviceMetricsOverride", metrics));
    return buildBrowser(context);
}

export { attachBrowser, type Browser };
