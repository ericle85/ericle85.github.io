import { sleep } from "bun";
import { expect, test } from "bun:test";
import { attachBrowser, type Browser } from "./browser";

interface MockSocket {
    readyState: number;
    onclose: () => null;
    onmessage: (event: { data: string }) => null;
    reply: (method: string) => object | null;
    emit: (message: object) => void;
    send: (data: string) => void;
    close: () => void;
}

interface VoidResolver {
    promise: Promise<void>;
    resolve: (value?: void | PromiseLike<void>) => void;
    reject: (reason?: unknown) => void;
}

function sendMockData(socket: MockSocket, data: string) {
    const { id, method } = JSON.parse(data);
    const result = socket.reply(method);
    if (result) {
        socket.emit({ id, result });
    }
}

function closeMockSocket(socket: MockSocket) {
    socket.readyState = WebSocket.CLOSED;
    socket.onclose();
}

function makeMockSocket(reply: (method: string) => object | null): MockSocket {
    const socket: MockSocket = {
        readyState: WebSocket.OPEN as number,
        onclose: () => null,
        onmessage: () => null,
        reply,
        emit: (message: object) => socket.onmessage({ data: JSON.stringify(message) }),
        send: (data: string) => sendMockData(socket, data),
        close: () => closeMockSocket(socket),
    };
    return socket;
}

async function noopDispose(): Promise<void> {
    // The mock socket holds no real resources that need releasing
}

async function mockBrowser(reply: (method: string) => object | null) {
    const socket = makeMockSocket(reply);
    const browser = await attachBrowser(socket as unknown as WebSocket, noopDispose);
    return { browser, socket };
}

function navigationReply(method: string): object | null {
    if (method === "Page.navigate") {
        return { errorText: "net::ERR_NAME_NOT_RESOLVED" };
    }
    return { result: { value: "complete" } };
}

function commandReply(method: string): object | null {
    if (method === "Runtime.evaluate") {
        return null;
    }
    return {};
}

async function trackStop(browser: Browser, state: { stopped: boolean }): Promise<void> {
    try {
        await browser.stopScreencast();
    } finally {
        state.stopped = true;
    }
}

test("navigation rejects a Chromium load error", async () => {
    const { browser } = await mockBrowser(navigationReply);

    await expect(browser.navigate("https://unavailable.invalid")).rejects.toThrow("net::ERR_NAME_NOT_RESOLVED");
});

test("browser commands reject on disconnect and honor the wait deadline", async () => {
    const { browser, socket } = await mockBrowser(commandReply);

    await expect(browser.waitFor("body", 10)).rejects.toThrow("timed out");

    const pending = browser.eval("1");
    socket.close();

    await expect(pending).rejects.toThrow("disconnected");
    await expect(browser.eval("2")).rejects.toThrow("disconnected");
});

test("stopping a screencast waits for frame writes and reports failures", async () => {
    const { browser, socket } = await mockBrowser(() => ({}));
    const write: VoidResolver = Promise.withResolvers();
    await browser.startScreencast(() => write.promise);
    socket.emit({
        method: "Page.screencastFrame",
        params: { sessionId: 1, data: "AQ==" },
    });

    const state = { stopped: false };
    const result = trackStop(browser, state);
    await sleep(0);
    const stoppedBeforeWrite = state.stopped;
    write.reject(new Error("frame write failed"));

    await expect(result).rejects.toThrow("frame write failed");
    expect(stoppedBeforeWrite).toBe(false);
});
