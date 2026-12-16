import assert from "node:assert/strict";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { env, spawnSync } from "bun";
import { createServer } from "vite";

const root = resolve(import.meta.dir, "../..");
const editor = ".tiptap";
const top = `${editor} > :first-child`;
const edit = ".edit-btn";
const title = ".page-title";
const anchor = '[data-subpage="untitled-1"]';
const list = `${editor} > ul:nth-last-child(2)`;
const secondItem = `${list} > li:nth-child(2)`;
const pair = `${editor} > p:nth-last-child(6)`;
const handleVisible = ".drag-handle:not([style*='display: none'])";

function paragraph(text = ""): { type: string; content?: { type: string; text: string }[] } {
    if (text) {
        return { type: "paragraph", content: [{ type: "text", text }] };
    }
    return { type: "paragraph" };
}

function listItem(text: string): { type: string; content: ReturnType<typeof paragraph>[] } {
    return { type: "listItem", content: [paragraph(text)] };
}

const bulletList = (...items: string[]) => ({ type: "bulletList", content: items.map(listItem) });

const orderedList = (...items: string[]) => ({ type: "orderedList", content: items.map(listItem) });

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

const olistItems = ["One", "Two", "Three"].map(listItem);

const olistFixture = {
    type: "doc",
    content: [paragraph("Gap"), { type: "orderedList", content: olistItems }],
};

const dmergeFixture = {
    type: "doc",
    content: [bulletList("One", "Two"), paragraph("Gap"), bulletList("Three", "Four")],
};

const dmergeOlistFixture = {
    type: "doc",
    content: [orderedList("One", "Two"), paragraph("Gap"), orderedList("Three", "Four")],
};

const helloFixture = {
    type: "doc",
    content: [paragraph("Hello")],
};

const nestedFixture = {
    type: "doc",
    content: [
        {
            type: "orderedList",
            content: [
                {
                    type: "listItem",
                    content: [
                        paragraph("item 1"),
                        {
                            type: "orderedList",
                            content: [{ type: "listItem", content: [paragraph("item 2"), orderedList("item 2a")] }],
                        },
                    ],
                },
                listItem("item 3"),
            ],
        },
        paragraph(),
    ],
};

const MANIFEST_FIXTURE = [
    { slug: "home", title: "Home", parent: null },
    { slug: "hello", title: "Hello", parent: "home" },
    { slug: "olist", title: "Olist", parent: "home" },
    { slug: "dmerge", title: "Dmerge", parent: "home" },
    { slug: "dmerge-ol", title: "DmergeOl", parent: "home" },
    { slug: "nested", title: "Nested", parent: "home" },
];

const PAGES_FIXTURES: Record<string, unknown> = {
    "/pages/home.json": fixture,
    "/pages/hello.json": helloFixture,
    "/pages/olist.json": olistFixture,
    "/pages/dmerge.json": dmergeFixture,
    "/pages/dmerge-ol.json": dmergeOlistFixture,
    "/pages/nested.json": nestedFixture,
};

function fixtureData(url: string): unknown {
    if (url === "/pages/index.json") {
        return MANIFEST_FIXTURE;
    }
    return PAGES_FIXTURES[url] ?? null;
}

interface FixtureResponse {
    statusCode: number;
    setHeader: (name: string, value: string) => void;
    end: (body: string) => void;
}

function statusCodeFor(data: unknown): number {
    if (data) {
        return 200;
    }
    return 404;
}

function fixtureMiddleware(req: { url?: string }, res: FixtureResponse, next: () => void): void {
    const url = req.url ?? "";
    if (!url.startsWith("/pages/")) {
        next();
        return;
    }
    const data = fixtureData(url);
    res.statusCode = statusCodeFor(data);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
}

const fixturePlugin = {
    name: "quint-fixture",
    configureServer: (server: { middlewares: { use: (handler: typeof fixtureMiddleware) => void } }) => {
        server.middlewares.use(fixtureMiddleware);
    },
};

interface ServeResult {
    vite: { close: () => Promise<void> };
    url: string;
}

async function serve(): Promise<ServeResult> {
    const vite = await createServer({
        root,
        server: { host: "127.0.0.1", port: 0 },
        plugins: [fixturePlugin],
    });
    try {
        await vite.listen();
        const address = vite.httpServer?.address();
        assert.ok(address && typeof address === "object", "Vite did not bind a port");
        return { vite, url: `http://127.0.0.1:${address.port}` };
    } catch (error) {
        await vite.close();
        throw error;
    }
}

const splitTrace = join(import.meta.dir, "traces/split-olist.json");
const mergeTrace = join(import.meta.dir, "traces/merge-olist.json");
const deleteTrace = join(import.meta.dir, "traces/delete-merge.json");
const deleteOlTrace = join(import.meta.dir, "traces/delete-merge-olist.json");
const rectSelectTrace = join(import.meta.dir, "traces/rect-select.json");
const dragReorderTrace = join(import.meta.dir, "traces/drag-reorder.json");
const nestedSelectTrace = join(import.meta.dir, "traces/nested-select.json");
const selectionInputTrace = join(import.meta.dir, "traces/selection-input.json");
const clickBelowTrace = join(import.meta.dir, "traces/click-below.json");

function quint(command: "test" | "run", args: string[]): void {
    const result = spawnSync(["quint", command, join(import.meta.dir, "page.qnt"), "--backend=typescript", ...args], {
        stdout: "inherit",
        stderr: "inherit",
    });
    assert.equal(result.exitCode, 0, `Quint ${command} failed`);
}

async function generateTraces(dir: string | null): Promise<void> {
    if (!dir) {
        return;
    }
    quint("test", ["--max-samples=1", `--out-itf=${dir}/case-{test}-{seq}.json`]);
    const runArgs = [
        "--invariant=invariant",
        "--max-steps=24",
        "--max-samples=12",
        "--n-traces=12",
        `--seed=${env.QUINT_SEED ?? "42"}`,
        "--verbosity=1",
        `--out-itf=${dir}/sample-{seq}.json`,
    ];
    quint("run", runArgs);
}

async function traceDir(paths: string[]): Promise<string | null> {
    if (paths.length > 0) {
        return null;
    }
    return mkdtemp(join(tmpdir(), "page-quint-"));
}

async function traceFiles(dir: string | null, paths: string[]): Promise<string[]> {
    if (!dir) {
        return paths;
    }
    const names = await readdir(dir);
    return names
        .filter((name) => name.endsWith(".json"))
        .sort()
        .map((name) => join(dir, name));
}

function allFiles(generated: string[], dir: string | null): string[] {
    if (!dir) {
        return generated;
    }
    return [
        ...generated,
        splitTrace,
        mergeTrace,
        deleteTrace,
        deleteOlTrace,
        rectSelectTrace,
        dragReorderTrace,
        nestedSelectTrace,
        selectionInputTrace,
        clickBelowTrace,
    ];
}

function selectedFiles(video: string | null, paths: string[], files: string[]): string[] {
    if (video !== null && paths.length === 0) {
        return [splitTrace, mergeTrace];
    }
    return files;
}

export {
    allFiles,
    anchor,
    clickBelowTrace,
    deleteOlTrace,
    deleteTrace,
    edit,
    editor,
    generateTraces,
    handleVisible,
    list,
    mergeTrace,
    pair,
    quint,
    rectSelectTrace,
    secondItem,
    selectedFiles,
    serve,
    splitTrace,
    title,
    top,
    traceDir,
    traceFiles,
};
