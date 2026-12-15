import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

type CdpMessage = {
	id?: number;
	method?: string;
	params?: Record<string, unknown>;
	error?: { message: string };
	result?: unknown;
};

type Pending = {
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
};

const COMMAND_TIMEOUT_MS = 15_000;

const KEY_DEFINITIONS: Record<
	string,
	{ key: string; code: string; keyCode: number; text?: string; shift?: boolean }
> = {
	Enter: { key: "Enter", code: "Enter", keyCode: 13, text: "\r" },
	Escape: { key: "Escape", code: "Escape", keyCode: 27 },
	Backspace: { key: "Backspace", code: "Backspace", keyCode: 8 },
	Delete: { key: "Delete", code: "Delete", keyCode: 46 },
	Space: { key: " ", code: "Space", keyCode: 32, text: " " },
	ArrowUp: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
	ArrowDown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
	ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
	ArrowRight: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
	Tab: { key: "Tab", code: "Tab", keyCode: 9 },
	"Shift-Tab": { key: "Tab", code: "Tab", keyCode: 9, shift: true },
};

export type Browser = {
	navigate(url: string): Promise<void>;
	eval(expression: string): Promise<unknown>;
	click(selector: string, fx?: number, fy?: number): Promise<void>;
	hover(x: number, y: number): Promise<void>;
	mouseDown(x: number, y: number): Promise<void>;
	mouseUp(x: number, y: number): Promise<void>;
	type(text: string): Promise<void>;
	press(key: string): Promise<void>;
	startScreencast(
		onFrame: (jpeg: Buffer, atMs: number) => Promise<void> | void,
	): Promise<void>;
	stopScreencast(): Promise<void>;
	waitFor(selector: string, timeoutMs?: number): Promise<void>;
	shot(file: string): Promise<void>;
	close(): Promise<void>;
};

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findHeadlessShell(): Promise<string> {
	const root = join(homedir(), "Library", "Caches", "ms-playwright");
	if (!existsSync(root)) {
		throw new Error(`no playwright browser cache found at ${root}`);
	}
	const dirs = (await readdir(root)).sort().reverse();
	for (const dir of dirs) {
		for (const arch of ["arm64", "x64"]) {
			const candidate = join(
				root,
				dir,
				`chrome-headless-shell-mac-${arch}`,
				"chrome-headless-shell",
			);
			if (existsSync(candidate)) return candidate;
		}
	}
	throw new Error("chrome-headless-shell not found in playwright cache");
}

async function freePort(): Promise<number> {
	const server = Bun.serve({ port: 0, fetch: () => new Response("ok") });
	const port = server.port;
	server.stop();
	if (port === undefined) throw new Error("could not allocate a port");
	return port;
}

export async function launchBrowser(): Promise<Browser> {
	const binary = await findHeadlessShell();
	const userDataDir = await mkdtemp(join(tmpdir(), "site-browser-"));
	const port = await freePort();
	const proc = Bun.spawn(
		[
			binary,
			`--remote-debugging-port=${port}`,
			`--user-data-dir=${userDataDir}`,
			"--no-first-run",
			"--disable-gpu",
			"--hide-scrollbars",
			"--window-size=1280,900",
			"about:blank",
		],
		{ stdout: "ignore", stderr: "ignore" },
	);

	const startDeadline = Date.now() + 15_000;
	let up = false;
	while (Date.now() < startDeadline) {
		const res = await fetch(`http://127.0.0.1:${port}/json/version`).catch(
			() => null,
		);
		if (res?.ok) {
			up = true;
			break;
		}
		await sleep(100);
	}
	if (!up) {
		proc.kill();
		await rm(userDataDir, { recursive: true, force: true });
		throw new Error("headless shell did not start within 15s");
	}

	const putRes = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
		method: "PUT",
	}).catch(() => null);
	const targetRes =
		putRes?.ok === true
			? putRes
			: await fetch(`http://127.0.0.1:${port}/json/new?about:blank`);
	const target = (await targetRes.json()) as { webSocketDebuggerUrl?: string };
	if (!target.webSocketDebuggerUrl) {
		proc.kill();
		await rm(userDataDir, { recursive: true, force: true });
		throw new Error("could not create a browser tab target");
	}

	const ws = new WebSocket(target.webSocketDebuggerUrl);
	const dispose = async () => {
		proc.kill();
		await proc.exited;
		await rm(userDataDir, { recursive: true, force: true });
	};
	try {
		let timer: ReturnType<typeof setTimeout> | undefined;
		await new Promise<void>((resolve, reject) => {
			const fail = () => reject(new Error("websocket connect to tab failed"));
			ws.onopen = () => resolve();
			ws.onerror = fail;
			ws.onclose = fail;
			timer = setTimeout(fail, COMMAND_TIMEOUT_MS);
		}).finally(() => clearTimeout(timer));
		return await attachBrowser(ws, dispose);
	} catch (error) {
		ws.close();
		await dispose();
		throw error;
	}
}

export async function attachBrowser(
	ws: WebSocket,
	dispose: () => Promise<void>,
): Promise<Browser> {
	let nextId = 1;
	const pending = new Map<number, Pending>();
	let onScreencastFrame:
		| ((params: Record<string, unknown>) => void)
		| undefined;
	const disconnect = () => {
		for (const entry of pending.values()) {
			entry.reject(new Error("browser websocket disconnected"));
		}
	};
	ws.onclose = disconnect;
	ws.onerror = disconnect;
	ws.onmessage = (event) => {
		const message = JSON.parse(String(event.data)) as CdpMessage;
		if (message.id === undefined) {
			if (message.method === "Page.screencastFrame") {
				onScreencastFrame?.(message.params ?? {});
			}
			return;
		}
		const entry = pending.get(message.id);
		if (!entry) return;
		pending.delete(message.id);
		if (message.error) entry.reject(new Error(message.error.message));
		else entry.resolve(message.result);
	};

	const send = (
		method: string,
		params: Record<string, unknown> = {},
		timeoutMs = COMMAND_TIMEOUT_MS,
	): Promise<Record<string, unknown>> => {
		const id = nextId++;
		let timer: ReturnType<typeof setTimeout> | undefined;
		return new Promise<Record<string, unknown>>((resolve, reject) => {
			if (ws.readyState !== WebSocket.OPEN) {
				throw new Error("browser websocket disconnected");
			}
			timer = setTimeout(
				() => reject(new Error(`browser command timed out: ${method}`)),
				timeoutMs,
			);
			pending.set(id, {
				resolve: (value) => resolve((value ?? {}) as Record<string, unknown>),
				reject,
			});
			ws.send(JSON.stringify({ id, method, params }));
		}).finally(() => {
			clearTimeout(timer);
			pending.delete(id);
		});
	};

	const mouse = (
		type: "mouseMoved" | "mousePressed" | "mouseReleased",
		x: number,
		y: number,
	): Promise<Record<string, unknown>> =>
		send("Input.dispatchMouseEvent", {
			type,
			x,
			y,
			button: type === "mouseMoved" ? undefined : "left",
			buttons: type === "mousePressed" ? 1 : 0,
			clickCount: type === "mouseMoved" ? undefined : 1,
		});

	const evalJs = async (
		expression: string,
		timeoutMs?: number,
	): Promise<unknown> => {
		const result = await send(
			"Runtime.evaluate",
			{ expression, returnByValue: true, awaitPromise: true },
			timeoutMs,
		);
		const details = result.exceptionDetails as
			| { exception?: { description?: string }; text?: string }
			| undefined;
		if (details) {
			throw new Error(
				details.exception?.description ?? details.text ?? "evaluate failed",
			);
		}
		const inner = result.result as { value?: unknown } | undefined;
		return inner?.value;
	};

	await send("Page.enable");
	await send("Emulation.setDeviceMetricsOverride", {
		width: 1280,
		height: 900,
		deviceScaleFactor: 1,
		mobile: false,
	});

	let frameQueue = Promise.resolve();
	let frameFailure: { error: unknown } | undefined;

	return {
		async navigate(url: string) {
			const { errorText } = await send("Page.navigate", { url });
			if (typeof errorText === "string" && errorText) {
				throw new Error(`could not navigate to ${url}: ${errorText}`);
			}
			const deadline = Date.now() + COMMAND_TIMEOUT_MS;
			while (Date.now() < deadline) {
				await sleep(Math.min(100, Math.max(0, deadline - Date.now())));
				const state = await evalJs(
					"document.readyState",
					deadline - Date.now(),
				);
				if (state === "complete") return;
			}
			throw new Error(`page did not finish loading: ${url}`);
		},
		eval: evalJs,
		async click(selector: string, fx = 0.5, fy = 0.5) {
			const point = (await evalJs(
				`(() => {
					const element = document.querySelector(${JSON.stringify(selector)});
					if (!element) throw new Error("no element matches " + ${JSON.stringify(selector)});
					const rect = element.getBoundingClientRect();
					return { x: rect.left + rect.width * ${fx}, y: rect.top + rect.height * ${fy} };
				})()`,
			)) as { x: number; y: number };
			await mouse("mouseMoved", point.x, point.y);
			await mouse("mousePressed", point.x, point.y);
			await mouse("mouseReleased", point.x, point.y);
		},
		async hover(x, y) {
			await mouse("mouseMoved", x, y);
		},
		async mouseDown(x, y) {
			await mouse("mousePressed", x, y);
		},
		async mouseUp(x, y) {
			await mouse("mouseReleased", x, y);
		},
		async type(text: string) {
			await send("Input.insertText", { text });
		},
		async startScreencast(onFrame) {
			if (onScreencastFrame) {
				throw new Error("screencast already started");
			}
			frameFailure = undefined;
			onScreencastFrame = (params) => {
				const at = Date.now();
				frameQueue = frameQueue
					.then(async () => {
						await send("Page.screencastFrameAck", {
							sessionId: params.sessionId,
						});
						if (!frameFailure) {
							await onFrame(Buffer.from(params.data as string, "base64"), at);
						}
					})
					.catch((error: unknown) => {
						frameFailure ??= { error };
					});
			};
			await send("Page.startScreencast", {
				format: "jpeg",
				quality: 80,
				maxWidth: 1280,
				maxHeight: 900,
				everyNthFrame: 1,
			}).catch((error: unknown) => {
				onScreencastFrame = undefined;
				throw error;
			});
		},
		async stopScreencast() {
			await send("Page.stopScreencast").finally(() => {
				onScreencastFrame = undefined;
				return frameQueue;
			});
			if (frameFailure) throw frameFailure.error;
		},
		async press(key: string) {
			const definition = KEY_DEFINITIONS[key];
			if (!definition) {
				throw new Error(`unsupported key: ${key}`);
			}
			const base = {
				key: definition.key,
				code: definition.code,
				windowsVirtualKeyCode: definition.keyCode,
				nativeVirtualKeyCode: definition.keyCode,
				...(definition.shift ? { modifiers: 8 } : {}),
			};
			await send("Input.dispatchKeyEvent", {
				type: "keyDown",
				...base,
				text: definition.text,
			});
			await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
		},
		async waitFor(selector: string, timeoutMs = 5_000) {
			const deadline = Date.now() + timeoutMs;
			while (Date.now() < deadline) {
				const found = await evalJs(
					`Boolean(document.querySelector(${JSON.stringify(selector)}))`,
					deadline - Date.now(),
				);
				if (found) return;
				await sleep(Math.min(100, Math.max(0, deadline - Date.now())));
			}
			throw new Error(`timed out waiting for ${selector}`);
		},
		async shot(file: string) {
			const result = await send("Page.captureScreenshot", { format: "png" });
			const data = result.data as string | undefined;
			if (!data) throw new Error("screenshot returned no data");
			await Bun.write(file, Buffer.from(data, "base64"));
		},
		async close() {
			onScreencastFrame = undefined;
			disconnect();
			ws.close();
			await frameQueue;
			await dispose();
		},
	};
}
