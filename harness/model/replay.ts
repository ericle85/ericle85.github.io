import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { type Browser, launchBrowser } from "../browser";
import { encodeVideo } from "../site";

type Page = { title: string; blocks: string[] };
type State = {
	home: Page;
	child: Page;
	linkLabel: string;
	route: string;
	editing: boolean;
	menu: string[];
	active: { "#bigint": string };
	op: string;
	arg: string;
};
type Trace = { states: { s: State }[] };

const root = resolve(import.meta.dir, "../..");
const editor = ".tiptap";
const top = `${editor} > :first-child`;
const edit = ".edit-btn";
const title = ".page-title";
const anchor = '[data-subpage="untitled-1"]';
const list = `${editor} > ul:nth-last-child(2)`;
const secondItem = `${list} > li:nth-child(2)`;
const pair = `${editor} > p:nth-last-child(6)`;
const paragraph = (text = "") => ({
	type: "paragraph",
	...(text ? { content: [{ type: "text", text }] } : {}),
});
const bulletList = (...items: string[]) => ({
	type: "bulletList",
	content: items.map((text) => ({
		type: "listItem",
		content: [paragraph(text)],
	})),
});
const orderedList = (...items: string[]) => ({
	type: "orderedList",
	content: items.map((text) => ({
		type: "listItem",
		content: [paragraph(text)],
	})),
});
const fixture = {
	type: "doc",
	content: [
		paragraph(),
		paragraph("Alpha"),
		paragraph("Beta"),
		bulletList("Three"),
		paragraph("Gap"),
		bulletList("One", "Two"),
		paragraph(),
	],
};
const olistFixture = {
	type: "doc",
	content: [
		paragraph("Gap"),
		{
			type: "orderedList",
			content: ["One", "Two", "Three"].map((text) => ({
				type: "listItem",
				content: [paragraph(text)],
			})),
		},
	],
};
const dmergeFixture = {
	type: "doc",
	content: [
		bulletList("One", "Two"),
		paragraph("Gap"),
		bulletList("Three", "Four"),
	],
};
const dmergeOlistFixture = {
	type: "doc",
	content: [
		orderedList("One", "Two"),
		paragraph("Gap"),
		orderedList("Three", "Four"),
	],
};
const splitTrace = join(import.meta.dir, "traces/split-olist.json");
const mergeTrace = join(import.meta.dir, "traces/merge-olist.json");
const deleteTrace = join(import.meta.dir, "traces/delete-merge.json");
const deleteOlTrace = join(import.meta.dir, "traces/delete-merge-olist.json");

async function serve() {
	const vite = await createServer({
		root,
		server: { host: "127.0.0.1", port: 0 },
		plugins: [
			{
				name: "quint-fixture",
				configureServer(server) {
					server.middlewares.use((req, res, next) => {
						if (!req.url?.startsWith("/pages/")) return next();
						const data =
							req.url === "/pages/index.json"
								? [
										{ slug: "home", title: "Home", parent: null },
										{ slug: "olist", title: "Olist", parent: "home" },
										{ slug: "dmerge", title: "Dmerge", parent: "home" },
										{ slug: "dmerge-ol", title: "DmergeOl", parent: "home" },
									]
								: req.url === "/pages/home.json"
									? fixture
									: req.url === "/pages/olist.json"
										? olistFixture
										: req.url === "/pages/dmerge.json"
											? dmergeFixture
											: req.url === "/pages/dmerge-ol.json"
												? dmergeOlistFixture
												: undefined;
						res.statusCode = data ? 200 : 404;
						res.setHeader("Content-Type", "application/json");
						res.end(JSON.stringify(data ?? null));
					});
				},
			},
		],
	});
	try {
		await vite.listen();
		const address = vite.httpServer?.address();
		assert(address && typeof address === "object", "Vite did not bind a port");
		return { vite, url: `http://127.0.0.1:${address.port}` };
	} catch (error) {
		await vite.close();
		throw error;
	}
}

type Point = { x: number; y: number };
async function center(browser: Browser, selector: string): Promise<Point> {
	return (await browser.eval(`(() => {
		const element = document.querySelector(${JSON.stringify(selector)});
		if (!element) throw new Error("Missing drag target: " + ${JSON.stringify(selector)});
		const { left, top, width, height } = element.getBoundingClientRect();
		return { x: left + width / 2, y: top + height / 2 };
	})()`)) as Point;
}

async function drag(
	browser: Browser,
	source: string,
	target: string,
	moves: boolean,
) {
	const from = await center(browser, source);
	await browser.hover(from.x, from.y);
	await browser.waitFor(".drag-handle:not([style*='display: none'])");
	const handle = await center(browser, ".drag-handle");
	const to = await center(browser, target);
	await browser.mouseDown(handle.x, handle.y);
	await browser.hover(to.x, to.y);
	const visible = (selector: string) =>
		`Boolean(document.querySelector(${JSON.stringify(selector)})?.getClientRects().length)`;
	try {
		assert.equal(await browser.eval(visible(".drag-ghost")), true);
		assert.equal(await browser.eval(visible(".drop-indicator")), moves);
	} finally {
		await browser.mouseUp(to.x, to.y);
	}
	assert.equal(await browser.eval(visible(".drag-ghost")), false);
	assert.equal(await browser.eval(visible(".drop-indicator")), false);
}

async function perform(
	browser: Browser,
	url: string,
	state: State,
	before: State | undefined,
) {
	const { op, arg } = state;
	const pressAt = async (selector: string, key: string) => {
		await browser.click(selector, 0.95);
		if (selector !== title) {
			await browser.eval(
				`getSelection().setPosition(document.querySelector(${JSON.stringify(selector)}), document.querySelector(${JSON.stringify(selector)}).childNodes.length)`,
			);
		}
		await browser.press(key);
	};
	switch (op) {
		case "initOlist":
			return browser.navigate(`${url}/olist`);
		case "initDmerge":
			return browser.navigate(`${url}/dmerge`);
		case "initDmergeOl":
			return browser.navigate(`${url}/dmerge-ol`);
		case "deleteBetween": {
			await browser.click(`${editor} > p`);
			await browser.eval(`(() => {
				const p = document.querySelector(".tiptap > p");
				const range = document.createRange();
				range.selectNodeContents(p);
				const sel = getSelection();
				sel.removeAllRanges();
				sel.addRange(range);
			})()`);
			await browser.press("Backspace");
			return browser.press("Delete");
		}
		case "splitListDrag": {
			const from = (await browser.eval(`(() => {
				const el = Array.from(document.querySelectorAll(".tiptap > p")).find(p => p.textContent === "Gap");
				if (!el) throw new Error("no Gap block");
				const { left, top, width, height } = el.getBoundingClientRect();
				return { x: left + width / 2, y: top + height / 2 };
			})()`)) as Point;
			await browser.hover(from.x, from.y);
			await browser.waitFor(".drag-handle:not([style*='display: none'])");
			const handle = await center(browser, ".drag-handle");
			await browser.mouseDown(handle.x, handle.y);
			const to = (await browser.eval(`(() => {
				const list = document.querySelector(".tiptap > ol");
				if (!list || list.children.length < 2) throw new Error("no ordered list");
				const rect = list.children[1].getBoundingClientRect();
				return { x: rect.left + 20, y: rect.top - 2 };
			})()`)) as Point;
			await browser.hover(to.x, to.y);
			await browser.mouseUp(to.x, to.y);
			return;
		}
		case "mergeDrag":
			return drag(browser, `${editor} > p`, `${editor} > ol`, true);
		case "init":
			return browser.navigate(url);
		case "missing":
			return browser.navigate(`${url}/missing`);
		case "direct":
			return browser.navigate(`${url}/home/`);
		case "reload":
			return browser.navigate(String(await browser.eval("location.href")));
		case "tryEditMissing":
		case "toggle":
			return browser.click(edit);
		case "escape":
			return browser.press("Escape");
		case "focusTitle":
			return browser.click(title);
		case "clearTitle":
		case "rename":
			await browser.click(title);
			await browser.eval("document.activeElement.select()");
			return arg ? browser.type(arg) : browser.press("Backspace");
		case "titleEnter":
			return pressAt(title, "Enter");
		case "readOnly":
		case "typeText":
		case "open":
			await browser.click(top, 0.95);
			return browser.type(arg);
		case "backspace":
			return pressAt(top, "Backspace");
		case "split":
			return pressAt(top, "Enter");
		case "filter":
			return browser.type(arg);
		case "arrow":
			return browser.press(arg);
		case "chooseEnter":
			return browser.press("Enter");
		case "chooseClick": {
			const index = before?.menu.indexOf(arg) ?? -1;
			assert(index >= 0, `No slash option: ${arg}`);
			return browser.click(`.slash-item:nth-child(${index + 1})`);
		}
		case "follow":
			return browser.click(`${editor} ${anchor}`);
		case "crumb":
			return browser.click(".breadcrumbs a");
		case "home":
			return browser.click(".app > p a");
		case "back":
			await browser.eval("history.back()");
			return;
		case "forward":
			await browser.eval("history.forward()");
			return;
		case "grabBeta": {
			await browser.click(title);
			const from = await center(browser, `${pair} + p`);
			await browser.hover(from.x, from.y);
			await browser.waitFor(".drag-handle:not([style*='display: none'])");
			const handle = await center(browser, ".drag-handle");
			await browser.mouseDown(handle.x, handle.y);
			return;
		}
		case "insertDuringDrag":
			return browser.press("Enter");
		case "releaseAfterEdit": {
			const to = await center(browser, top);
			await browser.hover(to.x, to.y);
			return browser.mouseUp(to.x, to.y);
		}
		case "dragBlock":
			return drag(browser, `${pair} + p`, pair, true);
		case "cancelDrag":
			return drag(browser, pair, pair, false);
		case "dragItem":
			return drag(
				browser,
				`${list} > li:nth-child(2)`,
				`${list} > li:first-child`,
				true,
			);
		case "crossList":
			return drag(
				browser,
				secondItem,
				`${editor} > ul:nth-last-child(4) > li`,
				true,
			);
		case "extractItem":
			return drag(browser, secondItem, top, true);
		case "listEnter":
			return pressAt(`${secondItem} > p`, "Enter");
		case "listEnterEmpty":
			return pressAt(`${list} > li:last-child > p`, "Enter");
		case "indent":
			return pressAt(`${list} > li:nth-child(2) > p`, "Tab");
		case "outdent":
			return pressAt(`${list} li li > p`, "Shift-Tab");
		default:
			throw new Error(`Unknown Quint action: ${op}`);
	}
}

const observe = `(() => {
	const editor = document.querySelector(".tiptap");
	const title = document.querySelector(".page-title");
	const print = (node) => {
		if (node.matches("ul, ol, li")) {
			return node.tagName + "[" + Array.from(node.children, print).join(",") + "]";
		}
		return node.tagName + ":" + (node.dataset.subpage ?? node.textContent);
	};
	const slug = location.pathname.replace(/^\\/|\\/+$/g, "") || "home";
	return {
		slug,
		notFound: Boolean(document.querySelector(".app > p > a")),
		editing: Boolean(document.querySelector('.edit-btn[aria-label="done editing"]')),
		editable: editor?.contentEditable ?? null,
		title: title?.value ?? title?.textContent ?? null,
		blocks: editor ? Array.from(editor.children, print) : null,
		crumbs: Array.from(document.querySelectorAll(".breadcrumbs a, .breadcrumbs [aria-current]"), el => el.textContent),
		menu: Array.from(document.querySelectorAll(".slash-item"), el => el.textContent),
		menuOpen: Boolean(document.querySelector(".slash-menu")),
		active: Array.from(document.querySelectorAll(".slash-item")).findIndex(el => el.classList.contains("active")),
		linkTitle: editor?.querySelector('[data-subpage]')?.textContent ?? null,
		titleEnterGhost: editor?.firstElementChild?.getAttribute("data-ghost") ?? null
	};
})()`;

async function check(browser: Browser, state: State) {
	const page =
		state.route === "missing"
			? null
			: state.route === "home"
				? state.home
				: state.child;
	const expected = {
		slug: state.route,
		notFound: !page,
		editing: state.editing,
		editable: page ? String(state.editing) : null,
		title: page?.title ?? null,
		blocks: page?.blocks ?? null,
		crumbs: !page
			? [state.route]
			: state.route === "home"
				? [page.title]
				: [state.home.title, page.title],
		menu: state.menu,
		menuOpen: Number(state.active["#bigint"]) >= 0,
		active: state.menu.length ? Number(state.active["#bigint"]) : -1,
		linkTitle: page?.blocks.includes("A:untitled-1")
			? (state.linkLabel ?? state.child.title)
			: null,
		...(state.op === "titleEnter"
			? { titleEnterGhost: "Press / to insert blocks" }
			: {}),
	};
	const deadline = Date.now() + 2_000;
	for (;;) {
		const snapshot = await browser.eval(observe);
		try {
			assert(
				snapshot && typeof snapshot === "object",
				"Missing browser snapshot",
			);
			const actual = Object.fromEntries(
				Object.keys(expected).map((key) => [key, Reflect.get(snapshot, key)]),
			);
			assert.deepEqual(actual, expected);
			return;
		} catch (error) {
			if (Date.now() >= deadline) throw error;
			await Bun.sleep(25);
		}
	}
}

async function replay(
	browser: Browser,
	url: string,
	path: string,
	pauseMs = 0,
) {
	const { states } = (await Bun.file(path).json()) as Trace;
	assert(
		states.length > 1 && states[0]?.s.op.startsWith("init"),
		`Not a page trace: ${path}`,
	);
	for (const [index, { s }] of states.entries()) {
		try {
			await perform(browser, url, s, states[index - 1]?.s);
			if (pauseMs) await Bun.sleep(pauseMs);
			await check(browser, s);
		} catch (error) {
			throw new Error(
				`${path}, step ${index}: ${s.op} ${s.arg}\n${String(error)}`,
				{ cause: error },
			);
		}
	}
}

function quint(command: "test" | "run", ...args: string[]) {
	const result = Bun.spawnSync(
		[
			"quint",
			command,
			join(import.meta.dir, "page.qnt"),
			"--backend=typescript",
			...args,
		],
		{
			stdout: "inherit",
			stderr: "inherit",
		},
	);
	assert.equal(result.exitCode, 0, `Quint ${command} failed`);
}

async function main(paths: string[], video?: string) {
	const dir = paths.length
		? undefined
		: await mkdtemp(join(tmpdir(), "page-quint-"));
	let passed = false;
	try {
		if (dir) {
			quint(
				"test",
				"--max-samples=1",
				`--out-itf=${dir}/case-{test}-{seq}.json`,
			);
			quint(
				"run",
				"--invariant=invariant",
				"--max-steps=24",
				"--max-samples=12",
				"--n-traces=12",
				`--seed=${process.env.QUINT_SEED ?? "42"}`,
				"--verbosity=1",
				`--out-itf=${dir}/sample-{seq}.json`,
			);
		}
		const generated = dir
			? (await readdir(dir))
					.filter((file) => file.endsWith(".json"))
					.sort()
					.map((file) => join(dir, file))
			: paths;
		assert(generated.length, "Quint produced no traces");
		const files = dir
			? [...generated, splitTrace, mergeTrace, deleteTrace, deleteOlTrace]
			: generated;
		const selected = video && !paths.length ? [splitTrace, mergeTrace] : files;
		const { vite, url } = await serve();
		try {
			const browser = await launchBrowser();
			const frames: { file: string; at: number }[] = [];
			let frameDir = "";
			try {
				if (video) frameDir = await mkdtemp(join(tmpdir(), "page-frames-"));
				if (video) {
					await browser.startScreencast(async (jpeg, at) => {
						const file = join(
							frameDir,
							`frame-${String(frames.length).padStart(5, "0")}.jpg`,
						);
						await Bun.write(file, jpeg);
						frames.push({ file, at });
					});
				}
				try {
					for (const path of selected) {
						await replay(browser, url, path, video ? 900 : 0);
					}
				} finally {
					if (video) {
						await browser.stopScreencast();
						await encodeVideo(video, frames);
						console.log(`video ${video} (${frames.length} frames)`);
					}
				}
			} finally {
				await browser.close();
				if (frameDir) await rm(frameDir, { recursive: true, force: true });
			}
		} finally {
			await vite.close();
		}
		passed = true;
		console.log(
			`Replayed ${selected.length} of ${files.length} Quint traces in Chromium`,
		);
	} finally {
		if (dir && passed) await rm(dir, { recursive: true, force: true });
		if (dir && !passed) console.error(`Traces retained at ${dir}`);
	}
}

const argv = Bun.argv.slice(2);
const videoAt = argv.indexOf("--video");
const video = videoAt >= 0 ? argv[videoAt + 1] : undefined;
if (videoAt >= 0) argv.splice(videoAt, 2);

await main(argv, video);
