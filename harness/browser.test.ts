import { expect, test } from "bun:test";
import { attachBrowser } from "./browser";

async function mockBrowser(reply: (method: string) => object | undefined) {
	const socket = {
		readyState: WebSocket.OPEN as number,
		onclose: () => {},
		onmessage: (_event: { data: string }) => {},
		emit(message: object) {
			this.onmessage({ data: JSON.stringify(message) });
		},
		send(data: string) {
			const { id, method } = JSON.parse(data);
			const result = reply(method);
			if (result) this.emit({ id, result });
		},
		close() {
			this.readyState = WebSocket.CLOSED;
			this.onclose();
		},
	};
	const browser = await attachBrowser(
		socket as unknown as WebSocket,
		async () => {},
	);
	return { browser, socket };
}

test("navigation rejects a Chromium load error", async () => {
	const { browser } = await mockBrowser((method) =>
		method === "Page.navigate"
			? { errorText: "net::ERR_NAME_NOT_RESOLVED" }
			: { result: { value: "complete" } },
	);
	await expect(browser.navigate("https://unavailable.invalid")).rejects.toThrow(
		"net::ERR_NAME_NOT_RESOLVED",
	);
});

test("browser commands reject on disconnect and honor the wait deadline", async () => {
	const { browser, socket } = await mockBrowser((method) =>
		method === "Runtime.evaluate" ? undefined : {},
	);
	await expect(browser.waitFor("body", 10)).rejects.toThrow("timed out");
	const pending = browser.eval("1");
	socket.close();
	await expect(pending).rejects.toThrow("disconnected");
	await expect(browser.eval("2")).rejects.toThrow("disconnected");
});

test("stopping a screencast waits for frame writes and reports failures", async () => {
	const { browser, socket } = await mockBrowser(() => ({}));
	const write = Promise.withResolvers<void>();
	await browser.startScreencast(() => write.promise);
	socket.emit({
		method: "Page.screencastFrame",
		params: { sessionId: 1, data: "AQ==" },
	});

	let stopped = false;
	const result = browser.stopScreencast().finally(() => {
		stopped = true;
	});
	await Bun.sleep(0);
	const stoppedBeforeWrite = stopped;
	write.reject(new Error("frame write failed"));
	await expect(result).rejects.toThrow("frame write failed");
	expect(stoppedBeforeWrite).toBe(false);
});
