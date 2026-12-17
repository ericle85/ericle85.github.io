import assert from "node:assert/strict";
import { file, sleep } from "bun";
import type { Browser } from "../browser";
import { perform } from "./replay-actions";
import { anchor, editor } from "./replay-fixtures";
import type { Page, ReplayRun, ReplaySession, State, Trace } from "./replay-types";

const observe = `(() => {
    const editor = document.querySelector(".tiptap");
    const title = document.querySelector(".page-title");
    const print = (node) => {
        const isList = node.matches("ul, ol, li");
        if (isList) return node.tagName + "[" + Array.from(node.children, print).join(",") + "]";
        return node.tagName + ":" + (node.dataset.subpage ?? node.textContent);
    };
    const slug = history.state?.pageSlug ?? (location.pathname.replace(/^\\/|\\/+$/g, "") || "home");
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
        titleEnterGhost: editor?.firstElementChild?.getAttribute("data-ghost") ?? null,
        selected: editor
            ? Array.from(editor.querySelectorAll(".selected-block"), el => el.textContent)
            : null
    };
})()`;

function expectedPage(state: State): Page | null {
    if (state.route === "missing") {
        return null;
    }
    if (state.route === "home") {
        return state.home;
    }
    return state.child;
}

function editableFor(page: Page | null, editing: boolean): string | null {
    if (!page) {
        return null;
    }
    return String(editing);
}

function expectedCrumbs(state: State, page: Page | null): string[] {
    if (!page) {
        return [state.route];
    }
    if (state.route === "home") {
        return [page.title];
    }
    return [state.home.title, page.title];
}

function expectedLinkTitle(state: State, page: Page | null): string | null {
    if (!page?.blocks.includes("A:untitled-1")) {
        return null;
    }
    return state.linkLabel ?? state.child.title;
}

function activeIndex(state: State): number {
    if (state.menu.length === 0) {
        return -1;
    }
    return Number(state.active["#bigint"]);
}

function buildExpected(state: State, childSlug: string): Record<string, unknown> {
    const page = expectedPage(state);
    const expected: Record<string, unknown> = {
        slug: state.route.replace(/^untitled-1$/u, childSlug),
        notFound: !page,
        editing: state.editing,
        editable: editableFor(page, state.editing),
        title: page?.title ?? null,
        blocks: page?.blocks.map((block) => block.replace(/^A:untitled-1$/u, `A:${childSlug}`)) ?? null,
        crumbs: expectedCrumbs(state, page),
        menu: state.menu,
        menuOpen: Number(state.active["#bigint"]) >= 0,
        active: activeIndex(state),
        linkTitle: expectedLinkTitle(state, page),
    };
    if (state.op === "titleEnter") {
        expected.titleEnterGhost = "Press / to insert blocks";
    }
    if (state.selected) {
        expected.selected = state.selected;
    }
    return expected;
}

async function retryOrThrow(error: unknown, deadline: number): Promise<void> {
    if (Date.now() < deadline) {
        await sleep(25);
        return;
    }
    throw error;
}

async function checkSnapshot(browser: Browser, expected: Record<string, unknown>, deadline: number): Promise<void> {
    const snapshot = await browser.eval(observe);
    try {
        assert.ok(snapshot && typeof snapshot === "object", "Missing browser snapshot");
        const actual = Object.fromEntries(Object.keys(expected).map((key) => [key, Reflect.get(snapshot, key)]));
        assert.deepEqual(actual, expected);
        return;
    } catch (error) {
        await retryOrThrow(error, deadline);
    }
    await checkSnapshot(browser, expected, deadline);
}

async function readChildSlug(browser: Browser): Promise<string> {
    const selector = `${editor} ${anchor}`;
    await browser.waitFor(selector);
    const slug = await browser.eval(`document.querySelector(${JSON.stringify(selector)}).dataset.subpage`);
    assert.equal(typeof slug, "string");
    assert.match(String(slug), /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u);
    return String(slug);
}

async function pauseIfNeeded(pauseMs: number): Promise<void> {
    if (pauseMs > 0) {
        await sleep(pauseMs);
    }
}

async function observePageCreation(run: ReplayRun, state: State): Promise<void> {
    if (state.arg === "Page" && (state.op === "chooseEnter" || state.op === "chooseClick")) {
        run.childSlug = await readChildSlug(run.browser);
    }
}

async function replayOne(run: ReplayRun, state: State, index: number): Promise<void> {
    try {
        await perform({ browser: run.browser, url: run.url, state, before: run.states[index - 1] ?? null });
        await pauseIfNeeded(run.pauseMs);
        await observePageCreation(run, state);
        await checkSnapshot(run.browser, buildExpected(state, run.childSlug), Date.now() + 2000);
    } catch (error) {
        throw new Error(`${run.path}, step ${index}: ${state.op} ${state.arg}\n${String(error)}`, { cause: error });
    }
}

async function replayFrom(run: ReplayRun, index: number): Promise<void> {
    const state = run.states[index] ?? null;
    if (state === null) {
        return;
    }
    await replayOne(run, state, index);
    await replayFrom(run, index + 1);
}

async function replayTrace(session: ReplaySession, path: string): Promise<void> {
    const trace = await file(path).json();
    const { states } = trace as Trace;
    assert.ok(states.length > 1 && states[0]?.s.op.startsWith("init"), `Not a page trace: ${path}`);
    const run: ReplayRun = {
        browser: session.browser,
        url: session.url,
        path,
        states: states.map((entry) => entry.s),
        pauseMs: session.pauseMs,
        childSlug: "",
    };
    await replayFrom(run, 0);
}

async function replayAt(session: ReplaySession, index: number): Promise<void> {
    const path = session.selected[index] ?? null;
    if (path === null) {
        return;
    }
    await replayTrace(session, path);
    await replayAt(session, index + 1);
}

export { replayAt };
