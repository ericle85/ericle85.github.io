import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { serve, sleep, spawn, type Subprocess } from "bun";
import { COMMAND_TIMEOUT_MS } from "./browser-cdp";
import { attachBrowser, type Browser } from "./browser";

interface TabTarget {
    webSocketDebuggerUrl?: string;
}

interface ConnectTicket {
    promise: Promise<void>;
    resolve: () => void;
    reject: (reason: unknown) => void;
}

async function fetchOrNull(url: string, init?: RequestInit): Promise<Response | null> {
    try {
        return await fetch(url, init);
    } catch {
        return null;
    }
}

async function waitForDevtools(port: number, deadline: number): Promise<boolean> {
    if (Date.now() >= deadline) {
        return false;
    }
    const response = await fetchOrNull(`http://127.0.0.1:${port}/json/version`);
    if (response && response.ok) {
        return true;
    }
    await sleep(100);
    return waitForDevtools(port, deadline);
}

async function tabTargetUrl(port: number): Promise<string | null> {
    const url = `http://127.0.0.1:${port}/json/new?about:blank`;
    const putRes = await fetchOrNull(url, { method: "PUT" });
    let targetRes = putRes;
    if (!targetRes || !targetRes.ok) {
        targetRes = await fetch(url);
    }
    const body = await targetRes.json();
    const target = body as TabTarget;
    return target.webSocketDebuggerUrl ?? null;
}

async function connectTab(ws: WebSocket): Promise<void> {
    const ticket: ConnectTicket = Promise.withResolvers();
    const timer = setTimeout(() => {
        ticket.reject(new Error("websocket connect to tab failed"));
    }, COMMAND_TIMEOUT_MS);
    ws.onopen = () => {
        clearTimeout(timer);
        ticket.resolve();
    };
    ws.onerror = () => {
        clearTimeout(timer);
        ticket.reject(new Error("websocket connect to tab failed"));
    };
    ws.onclose = () => {
        clearTimeout(timer);
        ticket.reject(new Error("websocket connect to tab failed"));
    };
    await ticket.promise;
}

async function killAndRemove(proc: Subprocess, userDataDir: string): Promise<void> {
    proc.kill();
    await rm(userDataDir, { recursive: true, force: true });
}

function spawnBrowser(binary: string, port: number, userDataDir: string): Subprocess {
    const args = [
        binary,
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${userDataDir}`,
        "--no-first-run",
        "--disable-gpu",
        "--hide-scrollbars",
        "--window-size=1280,900",
        "about:blank",
    ];
    return spawn(args, { stdout: "ignore", stderr: "ignore" });
}

async function freePort(): Promise<number> {
    const server = serve({ port: 0, fetch: () => new Response("ok") });
    const { port } = server;
    server.stop();
    if (typeof port !== "number") {
        throw new TypeError("could not allocate a port");
    }
    return port;
}

const ARCHS = ["arm64", "x64"];

function compareDesc(a: string, b: string): number {
    if (a === b) {
        return 0;
    }
    if (a < b) {
        return 1;
    }
    return -1;
}

function shellPathsIn(root: string, dir: string): string[] {
    return ARCHS.map((arch) => join(root, dir, `chrome-headless-shell-mac-${arch}`, "chrome-headless-shell"));
}

function findShellPath(root: string, dirs: string[]): string | null {
    const candidates = dirs.flatMap((dir) => shellPathsIn(root, dir));
    return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

async function findHeadlessShell(): Promise<string> {
    const root = join(homedir(), "Library", "Caches", "ms-playwright");
    if (!existsSync(root)) {
        throw new Error(`no playwright browser cache found at ${root}`);
    }
    const entries = await readdir(root);
    const dirs = entries.sort(compareDesc);
    const found = findShellPath(root, dirs);
    if (!found) {
        throw new Error("chrome-headless-shell not found in playwright cache");
    }
    return found;
}

async function launchBrowser(): Promise<Browser> {
    const binary = await findHeadlessShell();
    const userDataDir = await mkdtemp(join(tmpdir(), "site-browser-"));
    const port = await freePort();
    const proc = spawnBrowser(binary, port, userDataDir);
    const started = await waitForDevtools(port, Date.now() + COMMAND_TIMEOUT_MS);
    if (!started) {
        await killAndRemove(proc, userDataDir);
        throw new Error("headless shell did not start within 15s");
    }
    const targetUrl = await tabTargetUrl(port);
    if (!targetUrl) {
        await killAndRemove(proc, userDataDir);
        throw new Error("could not create a browser tab target");
    }
    const ws = new WebSocket(targetUrl);
    const dispose = () => killAndRemove(proc, userDataDir);
    try {
        await connectTab(ws);
        return await attachBrowser(ws, dispose);
    } catch (error) {
        ws.close();
        await dispose();
        throw error;
    }
}

export { launchBrowser };
