#!/usr/bin/env bun
import { cpSync, existsSync, rmSync, statSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "../src/lib/nav";
import * as store from "../src/lib/store";
import { type Browser, launchBrowser } from "./browser";
import { makeEditor, renderDoc, validateDoc } from "./dom";

const ROOT = join(import.meta.dir, "..");
const SANDBOX_DIR = join(ROOT, ".sandbox");
const SANDBOX_PAGES = join(SANDBOX_DIR, "pages");
const REAL_PAGES = join(ROOT, "pages");
const MANIFEST_PATH = join(SANDBOX_PAGES, "index.json");

type Flags = Map<string, string[]>;

function flag(flags: Flags, name: string): string | undefined {
	return flags.get(name)?.[0];
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv: string[]): { positional: string[]; flags: Flags } {
	const positional: string[] = [];
	const flags: Flags = new Map();
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv.at(i);
		if (arg === undefined) continue;
		if (arg.startsWith("--")) {
			const name = arg.slice(2);
			const value = argv.at(i + 1);
			if (value === undefined || value.startsWith("--")) {
				flags.set(name, [...(flags.get(name) ?? []), ""]);
			} else {
				flags.set(name, [...(flags.get(name) ?? []), value]);
				i += 1;
			}
		} else {
			positional.push(arg);
		}
	}
	return { positional, flags };
}

function ensureSandbox(): void {
	if (!existsSync(SANDBOX_PAGES)) {
		cpSync(REAL_PAGES, SANDBOX_PAGES, { recursive: true });
	}
}

function assertSlug(slug: string): void {
	if (slug === "index") throw new Error("reserved slug: index");
	if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(slug)) {
		throw new Error(`invalid slug: ${slug}`);
	}
}

function pagePath(slug: string): string {
	return join(SANDBOX_PAGES, `${slug}.json`);
}

async function readManifest(): Promise<ManifestEntry[]> {
	const file = Bun.file(MANIFEST_PATH);
	if (!(await file.exists())) return [];
	return (await file.json()) as ManifestEntry[];
}

async function writeManifest(manifest: ManifestEntry[]): Promise<void> {
	await Bun.write(MANIFEST_PATH, JSON.stringify(manifest, null, "\t"));
}

async function readDoc(slug: string): Promise<JSONContent | undefined> {
	const file = Bun.file(pagePath(slug));
	if (!(await file.exists())) return undefined;
	return (await file.json()) as JSONContent;
}

async function writeDoc(slug: string, doc: JSONContent): Promise<void> {
	await Bun.write(pagePath(slug), JSON.stringify(doc, null, "\t"));
}

async function loadSandbox(): Promise<{
	manifest: ManifestEntry[];
	docs: Map<string, JSONContent>;
}> {
	const manifest = await readManifest();
	const docs = new Map<string, JSONContent>();
	for (const entry of manifest) {
		const doc = await readDoc(entry.slug);
		if (doc) docs.set(entry.slug, doc);
	}
	return { manifest, docs };
}

function findSubpageSlugs(doc: JSONContent): string[] {
	const slugs: string[] = [];
	const visit = (node: JSONContent): void => {
		if (node.type === "subpage" && typeof node.attrs?.slug === "string") {
			slugs.push(node.attrs.slug);
		}
		for (const child of node.content ?? []) visit(child);
	};
	visit(doc);
	return slugs;
}

function textContent(text: string | undefined): JSONContent["content"] {
	return text ? [{ type: "text", text }] : undefined;
}

function buildBlock(kind: string, target: string, flags: Flags): JSONContent {
	const text = flag(flags, "text");
	switch (kind) {
		case "text":
			return { type: "paragraph", content: textContent(text) };
		case "heading1":
		case "heading2":
		case "heading3":
			return {
				type: "heading",
				attrs: { level: Number(kind.slice(-1)) },
				content: textContent(text),
			};
		case "bulletList":
		case "numberedList": {
			const items = flags.get("item") ?? [];
			if (items.length === 0) {
				throw new Error(`${kind} needs at least one --item`);
			}
			return {
				type: kind === "bulletList" ? "bulletList" : "orderedList",
				content: items.map((item) => ({
					type: "listItem",
					content: [{ type: "paragraph", content: textContent(item) }],
				})),
			};
		}
		case "divider":
			return { type: "horizontalRule" };
		case "subpage":
			if (!target) throw new Error("subpage needs a target slug argument");
			return { type: "subpage", attrs: { slug: target } };
		default:
			throw new Error(
				`unknown block kind: ${kind} (text, heading1, heading2, heading3, bulletList, numberedList, divider, subpage)`,
			);
	}
}

async function cmdList(): Promise<void> {
	ensureSandbox();
	console.log(JSON.stringify(await readManifest(), null, 2));
}

async function cmdNew(slug: string, flags: Flags): Promise<void> {
	assertSlug(slug);
	ensureSandbox();
	const manifest = await readManifest();
	if (manifest.some((entry) => entry.slug === slug)) {
		throw new Error(`page already exists: ${slug}`);
	}
	const title = flag(flags, "title") ?? "Untitled";
	const parent = flag(flags, "parent") ?? null;
	await writeManifest([...manifest, { slug, title, parent }]);
	await writeDoc(slug, { type: "doc", content: [{ type: "paragraph" }] });
	console.log(`created ${slug} (${title})`);
}

async function cmdRm(slug: string): Promise<void> {
	assertSlug(slug);
	const manifest = await readManifest();
	if (!manifest.some((entry) => entry.slug === slug)) {
		throw new Error(`no such page: ${slug}`);
	}
	await writeManifest(manifest.filter((entry) => entry.slug !== slug));
	rmSync(pagePath(slug), { force: true });
	const { docs } = await loadSandbox();
	const referrers = [...docs.entries()]
		.filter(([, doc]) => findSubpageSlugs(doc).includes(slug))
		.map(([pageSlug]) => pageSlug);
	if (referrers.length > 0) {
		console.log(`warning: still linked from ${referrers.join(", ")}`);
	}
	console.log(`removed ${slug}`);
}

async function cmdTitle(slug: string, title: string): Promise<void> {
	if (!title) throw new Error("title is required");
	const manifest = await readManifest();
	if (!manifest.some((entry) => entry.slug === slug)) {
		throw new Error(`no such page: ${slug}`);
	}
	await writeManifest(
		manifest.map((entry) =>
			entry.slug === slug ? { ...entry, title } : entry,
		),
	);
	console.log(`${slug} -> ${title}`);
}

async function cmdDoc(slug: string): Promise<void> {
	const doc = await readDoc(slug);
	if (!doc) throw new Error(`no such page: ${slug}`);
	console.log(JSON.stringify(doc, null, 2));
}

async function cmdBlockAdd(
	slug: string,
	kind: string,
	target: string,
	flags: Flags,
): Promise<void> {
	assertSlug(slug);
	ensureSandbox();
	const doc = await readDoc(slug);
	if (!doc) throw new Error(`no such page: ${slug}`);
	const json = flag(flags, "json");
	const block =
		json !== undefined
			? (JSON.parse(json) as JSONContent)
			: buildBlock(kind, target, flags);
	if (block.type === "subpage") {
		const manifest = await readManifest();
		const ref = typeof block.attrs?.slug === "string" ? block.attrs.slug : "";
		if (!manifest.some((entry) => entry.slug === ref)) {
			throw new Error(`subpage target not in manifest: ${ref}`);
		}
	}
	const content = [...(doc.content ?? [])];
	const at = flag(flags, "at");
	if (at !== undefined) {
		const index = Number(at);
		if (!Number.isInteger(index) || index < 0 || index > content.length) {
			throw new Error(`invalid --at: ${at}`);
		}
		content.splice(index, 0, block);
	} else {
		content.push(block);
	}
	const next: JSONContent = { type: "doc", content };
	const editor = await makeEditor({
		type: "doc",
		content: [{ type: "paragraph" }],
	});
	try {
		validateDoc(editor, next);
	} finally {
		editor.destroy();
	}
	await writeDoc(slug, next);
	console.log(`added block to ${slug}`);
}

async function cmdRender(
	slug: string | undefined,
	flags: Flags,
): Promise<void> {
	ensureSandbox();
	const { manifest, docs } = await loadSandbox();
	store.setManifest(manifest);
	for (const [pageSlug, doc] of docs) store.setDoc(pageSlug, doc);
	const targets = slug ? [slug] : manifest.map((entry) => entry.slug);
	const asText = flags.has("text");
	for (const target of targets) {
		const doc = docs.get(target);
		if (!doc) throw new Error(`no such page: ${target}`);
		const rendered = await renderDoc(doc);
		console.log(`--- ${target} ---`);
		console.log(asText ? rendered.text : rendered.html);
	}
}

async function cmdCheck(): Promise<void> {
	ensureSandbox();
	const issues: string[] = [];
	const manifest = await readManifest();
	const slugs = new Set(manifest.map((entry) => entry.slug));
	const editor = await makeEditor({
		type: "doc",
		content: [{ type: "paragraph" }],
	});
	try {
		for (const entry of manifest) {
			const doc = await readDoc(entry.slug);
			if (!doc) {
				issues.push(`manifest entry "${entry.slug}" has no page file`);
				continue;
			}
			try {
				validateDoc(editor, doc);
			} catch (error) {
				issues.push(
					`page "${entry.slug}" failed schema validation: ${errorMessage(error)}`,
				);
				continue;
			}
			for (const ref of findSubpageSlugs(doc)) {
				if (!slugs.has(ref)) {
					issues.push(`page "${entry.slug}" links to missing page "${ref}"`);
				}
			}
		}
	} finally {
		editor.destroy();
	}

	for (const entry of await readdir(SANDBOX_PAGES, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (!entry.name.endsWith(".json")) continue;
		if (!entry.isFile() && !entry.isSymbolicLink()) continue;
		const file = relative(SANDBOX_PAGES, join(entry.parentPath, entry.name));
		if (file === "index.json") continue;
		const slug = file.slice(0, -5);
		if (!slugs.has(slug)) {
			issues.push(`orphan page file "${file}" is not in the manifest`);
		}
	}

	for (const entry of manifest) {
		if (entry.parent !== null && !slugs.has(entry.parent)) {
			issues.push(`page "${entry.slug}" has unknown parent "${entry.parent}"`);
		}
		const seen = new Set<string>();
		let current: string | null = entry.slug;
		while (current !== null && !seen.has(current)) {
			seen.add(current);
			current =
				manifest.find((candidate) => candidate.slug === current)?.parent ??
				null;
		}
		if (current !== null) {
			issues.push(`breadcrumb cycle involving "${entry.slug}"`);
		}
	}

	if (issues.length === 0) {
		console.log("ok: sandbox content is consistent");
		return;
	}
	for (const issue of issues) console.error(`- ${issue}`);
	process.exitCode = 1;
}

export function resetSandbox(): void {
	rmSync(SANDBOX_PAGES, { recursive: true, force: true });
	ensureSandbox();
}

async function cmdReset(): Promise<void> {
	resetSandbox();
	console.log("sandbox reset from pages/");
}

function htmlResponse(dist: string): Response {
	return new Response(Bun.file(join(dist, "index.html")));
}

export async function startServe(
	port = 4173,
): Promise<{ port: number; url: string; stop: () => void }> {
	ensureSandbox();
	const dist = join(ROOT, "dist");
	if (!existsSync(join(dist, "index.html"))) {
		console.log("dist/ missing, running build...");
		const build = Bun.spawnSync(["bun", "run", "build"], {
			cwd: ROOT,
			stdout: "inherit",
			stderr: "inherit",
		});
		if (build.exitCode !== 0) throw new Error("build failed");
	}
	const server = Bun.serve({
		port,
		async fetch(req) {
			const pathname = decodeURIComponent(new URL(req.url).pathname);
			if (pathname === "/") return htmlResponse(dist);
			if (pathname.startsWith("/pages/")) {
				const name = pathname.slice("/pages/".length);
				if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)*\.json$/i.test(name)) {
					return new Response("bad path", { status: 400 });
				}
				const file = Bun.file(join(SANDBOX_PAGES, name));
				if (await file.exists()) return new Response(file);
				return new Response("not found", { status: 404 });
			}
			const filePath = join(dist, pathname);
			if (!filePath.startsWith(`${dist}/`)) {
				return new Response("bad path", { status: 400 });
			}
			let stat: { isFile(): boolean } | null = null;
			try {
				stat = statSync(filePath);
			} catch {
				stat = null;
			}
			if (stat?.isFile()) return new Response(Bun.file(filePath));
			if (!pathname.includes(".")) return htmlResponse(dist);
			return new Response("not found", { status: 404 });
		},
	});
	if (server.port === undefined) throw new Error("could not bind a port");
	return {
		port: server.port,
		url: `http://localhost:${server.port}`,
		stop: () => server.stop(true),
	};
}

async function cmdServe(flags: Flags): Promise<void> {
	const { url } = await startServe(Number(flag(flags, "port") ?? 4173));
	console.log(`serving ${url} (pages from ${SANDBOX_PAGES})`);
}

async function runStep(browser: Browser, step: string): Promise<void> {
	const space = step.indexOf(" ");
	const command = space === -1 ? step : step.slice(0, space);
	const rest = space === -1 ? "" : step.slice(space + 1).trim();
	const parts = rest.split(/\s+/).filter(Boolean);
	switch (command) {
		case "click": {
			const [selector, fx, fy] = parts;
			if (!selector) throw new Error(`click needs a selector: ${step}`);
			await browser.click(
				selector,
				fx === undefined ? 0.5 : Number(fx),
				fy === undefined ? 0.5 : Number(fy),
			);
			console.log(`click ${selector}`);
			return;
		}
		case "type": {
			if (!rest) throw new Error(`type needs text: ${step}`);
			await browser.type(rest);
			console.log(`type ${rest}`);
			return;
		}
		case "press": {
			const [key] = parts;
			if (!key) throw new Error(`press needs a key: ${step}`);
			await browser.press(key);
			console.log(`press ${key}`);
			return;
		}
		case "shot": {
			const [file] = parts;
			if (!file) throw new Error(`shot needs a file: ${step}`);
			await browser.shot(file);
			console.log(`shot ${file}`);
			return;
		}
		case "wait": {
			await sleep(Number(rest));
			return;
		}
		case "waitfor": {
			const [selector, ms] = parts;
			if (!selector) throw new Error(`waitfor needs a selector: ${step}`);
			await browser.waitFor(selector, ms === undefined ? 5_000 : Number(ms));
			console.log(`waitfor ${selector}`);
			return;
		}
		case "eval": {
			const result = await browser.eval(rest);
			console.log(JSON.stringify(result));
			return;
		}
		default:
			throw new Error(
				`unknown step: ${step} (click, press, shot, wait, waitfor, eval)`,
			);
	}
}

type Frame = { file: string; at: number };

export async function encodeVideo(out: string, frames: Frame[]): Promise<void> {
	const last = frames.at(-1);
	if (!last) throw new Error("screencast captured no frames");
	const lines: string[] = [];
	for (const [index, frame] of frames.entries()) {
		const next = frames[index + 1]?.at ?? frame.at + 500;
		const duration = Math.max(0.04, (next - frame.at) / 1000);
		lines.push(`file '${frame.file}'`, `duration ${duration.toFixed(3)}`);
	}
	lines.push(`file '${last.file}'`);
	const concat = join(tmpdir(), `site-concat-${Date.now()}.txt`);
	await Bun.write(concat, lines.join("\n"));
	const proc = Bun.spawn(
		[
			"ffmpeg",
			"-y",
			"-f",
			"concat",
			"-safe",
			"0",
			"-i",
			concat,
			"-c:v",
			"libx264",
			"-pix_fmt",
			"yuv420p",
			"-crf",
			"23",
			"-movflags",
			"+faststart",
			out,
		],
		{ stdout: "ignore", stderr: "pipe" },
	);
	const code = await proc.exited;
	await rm(concat, { force: true });
	if (code !== 0) {
		const detail = await new Response(proc.stderr).text();
		throw new Error(`ffmpeg failed: ${detail.slice(-500)}`);
	}
}

async function cmdRun(
	url: string,
	steps: string[],
	video?: string,
): Promise<void> {
	if (!url) throw new Error("run needs a url");
	const browser = await launchBrowser();
	const frames: Frame[] = [];
	let frameDir = "";
	try {
		if (video) frameDir = await mkdtemp(join(tmpdir(), "site-frames-"));
		await browser.navigate(url);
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
		for (const step of steps) await runStep(browser, step);
		if (video) {
			await browser.stopScreencast();
			await encodeVideo(video, frames);
			console.log(`video ${video} (${frames.length} frames)`);
		}
	} finally {
		try {
			await browser.close();
		} finally {
			if (frameDir) await rm(frameDir, { recursive: true, force: true });
		}
	}
}

function usage(): void {
	console.log(`site - agent harness for sandboxed site content + browser

content (all operate on .sandbox/pages, seeded from pages/):
  site list                                print manifest as JSON
  site new <slug> [--title T] [--parent P] create a page
  site rm <slug>                           delete a page
  site title <slug> <title...>             rename a page
  site doc <slug>                          print page JSON
  site block add <slug> <kind> [target]    append a block
    kinds: text, heading1, heading2, heading3, bulletList,
           numberedList, divider, subpage
    flags: --text T, --item I (repeatable), --at N, --json <JSONContent>
  site render [slug] [--text]              render through the real editor schema
  site check                               audit sandbox consistency
  site reset                               reseed sandbox from pages/

browser (drives the cached playwright chrome-headless-shell via CDP):
  site serve [--port N]                    serve dist/ + sandbox pages (SPA fallback)
  site run <url> <step>... [--video F]     steps, optionally record an mp4:
    click <selector> [fx fy]               click at fraction of element box
    type <text>                            insert text as if typed
    press <Key>                            Enter, Escape, Backspace, Space, arrows, Tab
    shot <file>                            save a PNG screenshot
    wait <ms>                              pause
    waitfor <selector> [ms]                poll until element exists
    eval <js>                              run JS in the page, print result`);
}

async function main(): Promise<void> {
	const [command, ...args] = Bun.argv.slice(2);
	const { positional, flags } = parseArgs(args);
	switch (command) {
		case "list":
			await cmdList();
			return;
		case "new":
			await cmdNew(positional[0] ?? "", flags);
			return;
		case "rm":
			await cmdRm(positional[0] ?? "");
			return;
		case "title":
			await cmdTitle(positional[0] ?? "", positional.slice(1).join(" "));
			return;
		case "doc":
			await cmdDoc(positional[0] ?? "");
			return;
		case "block": {
			const [action, slug, kind, target] = positional;
			if (action !== "add") {
				throw new Error(`unknown block action: ${action ?? ""} (only "add")`);
			}
			await cmdBlockAdd(slug ?? "", kind ?? "", target ?? "", flags);
			return;
		}
		case "render":
			await cmdRender(positional[0], flags);
			return;
		case "check":
			await cmdCheck();
			return;
		case "reset":
			await cmdReset();
			return;
		case "serve":
			await cmdServe(flags);
			return;
		case "run":
			await cmdRun(
				positional[0] ?? "",
				positional.slice(1),
				flag(flags, "video"),
			);
			return;
		default:
			usage();
			if (command) process.exitCode = 1;
	}
}

if (import.meta.main) {
	main().catch((error) => {
		console.error(errorMessage(error));
		process.exitCode = 1;
	});
}
