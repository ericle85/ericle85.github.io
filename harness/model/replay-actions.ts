import assert from "node:assert/strict";
import type { Browser } from "../browser";
import { anchor, edit, editor, handleVisible, list, pair, secondItem, title, top } from "./replay-fixtures";
import { clickBelowLastBlockAction, initHelloAction } from "./replay-click-below";
import {
    createNestedListAction,
    dragNestedChildAction,
    dropAtDepthAction,
    edgeScrollAction,
    selectAllBlocksAction,
} from "./replay-nested-drag";
import { cancelDragWithEscapeAction, escapeOutsideAction, selectionInputAction } from "./replay-selection-input";
import type { PerformContext, Point } from "./replay-types";

async function center(browser: Browser, selector: string): Promise<Point> {
    return (await browser.eval(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error("Missing drag target: " + ${JSON.stringify(selector)});
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
})()`)) as Point;
}

function visibleScript(selector: string): string {
    return `Boolean(document.querySelector(${JSON.stringify(selector)})?.getClientRects().length)`;
}

function anyVisibleScript(selector: string): string {
    return `Array.from(document.querySelectorAll(${JSON.stringify(selector)})).some((el) => el.getClientRects().length > 0)`;
}

async function drag({
    browser,
    source,
    target,
    moves,
}: {
    browser: Browser;
    source: string;
    target: string;
    moves: boolean;
}): Promise<void> {
    const from = await center(browser, source);
    await browser.hover(from.x, from.y);
    await browser.waitFor(handleVisible);
    const handle = await center(browser, ".drag-handle");
    const centerOfTarget = await center(browser, target);
    const to = { x: centerOfTarget.x, y: centerOfTarget.y - 3 };
    await browser.mouseDown(handle.x, handle.y);
    await browser.hover(to.x, to.y);
    try {
        assert.equal(await browser.eval(anyVisibleScript(".drag-ghost")), true);
        assert.equal(await browser.eval(anyVisibleScript(".drop-indicator")), moves);
    } finally {
        await browser.mouseUp(to.x, to.y);
    }
    assert.equal(await browser.eval(anyVisibleScript(".drag-ghost")), false);
    assert.equal(await browser.eval(anyVisibleScript(".drop-indicator")), false);
}

function caretScript(selector: string): string {
    return `getSelection().setPosition(document.querySelector(${JSON.stringify(selector)}), document.querySelector(${JSON.stringify(selector)}).childNodes.length)`;
}

async function pressAt(browser: Browser, selector: string, key: string): Promise<void> {
    await browser.click(selector, 0.95);
    if (selector !== title) {
        await browser.eval(caretScript(selector));
    }
    await browser.press(key);
}

const selectAllScript = `(() => {
    const p = document.querySelector(".tiptap > p");
    const range = document.createRange();
    range.selectNodeContents(p);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
})()`;

const gapBlockScript = `(() => {
    const el = Array.from(document.querySelectorAll(".tiptap > p")).find(p => p.textContent === "Gap");
    if (!el) throw new Error("no Gap block");
    const { left, top, width, height } = el.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
})()`;

const olItemScript = `(() => {
    const list = document.querySelector(".tiptap > ol");
    if (!list || list.children.length < 2) throw new Error("no ordered list");
    const rect = list.children[1].getBoundingClientRect();
    return { x: rect.left + 20, y: rect.top - 2 };
})()`;

function rectSelectScript(firstText: string, lastText: string): string {
    return `(() => {
    const editor = document.querySelector(".tiptap");
    if (!editor) throw new Error("no editor");
    const blocks = Array.from(editor.querySelectorAll("p, ul, ol"));
    const first = blocks.find((el) => el.textContent === ${JSON.stringify(firstText)});
    const last = blocks.find((el) => el.textContent === ${JSON.stringify(lastText)});
    if (!first || !last) throw new Error("missing rect select blocks");
    const box = editor.getBoundingClientRect();
    const firstRect = first.getBoundingClientRect();
    const lastRect = last.getBoundingClientRect();
    return {
        x0: box.left - 40,
        y0: firstRect.top + firstRect.height / 4,
        x1: box.right + 40,
        y1: lastRect.top + lastRect.height * 0.75
    };
})()`;
}

const dragSelectedScript = `(() => {
    const editor = document.querySelector(".tiptap");
    if (!editor) throw new Error("no editor");
    const blocks = Array.from(editor.children);
    const grab = blocks.find((el) => el.textContent === "Alpha" && el.classList.contains("selected-block"));
    const last = blocks[blocks.length - 1];
    if (!grab || !last) throw new Error("missing drag blocks");
    const grabRect = grab.getBoundingClientRect();
    const lastRect = last.getBoundingClientRect();
    return {
        x: grabRect.left + grabRect.width / 2,
        y: grabRect.top + grabRect.height / 2,
        targetY: lastRect.bottom + 40
    };
})()`;

async function forwardAction({ browser }: PerformContext): Promise<void> {
    await browser.eval("history.forward()");
}

async function renameAction({ browser, state }: PerformContext): Promise<void> {
    await browser.click(title);
    await browser.eval("document.activeElement.select()");
    if (state.arg) {
        await browser.type(state.arg);
        return;
    }
    await browser.press("Backspace");
}

async function readOnlyAction({ browser, state }: PerformContext): Promise<void> {
    await browser.click(top, 0.95);
    await browser.type(state.arg);
}

async function chooseClickAction({ browser, state, before }: PerformContext): Promise<void> {
    const index = before?.menu.indexOf(state.arg) ?? -1;
    assert.ok(index >= 0, `No slash option: ${state.arg}`);
    await browser.click(`.slash-item:nth-child(${index + 1})`);
}

async function deleteBetweenAction({ browser }: PerformContext): Promise<void> {
    await browser.click(`${editor} > p`);
    await browser.eval(selectAllScript);
    await browser.press("Backspace");
    await browser.press("Delete");
}

async function splitListDragAction({ browser }: PerformContext): Promise<void> {
    const from = (await browser.eval(gapBlockScript)) as Point;
    await browser.hover(from.x, from.y);
    await browser.waitFor(handleVisible);
    const handle = await center(browser, ".drag-handle");
    await browser.mouseDown(handle.x, handle.y);
    const to = (await browser.eval(olItemScript)) as Point;
    await browser.hover(to.x, to.y);
    await browser.mouseUp(to.x, to.y);
}

async function grabBetaAction({ browser }: PerformContext): Promise<void> {
    await browser.click(title);
    const from = await center(browser, `${pair} + p`);
    await browser.hover(from.x, from.y);
    await browser.waitFor(handleVisible);
    const handle = await center(browser, ".drag-handle");
    await browser.mouseDown(handle.x, handle.y);
}

async function releaseAfterEditAction({ browser }: PerformContext): Promise<void> {
    const to = await center(browser, top);
    await browser.hover(to.x, to.y);
    await browser.mouseUp(to.x, to.y);
}

async function rectSelectAction({ browser, state }: PerformContext): Promise<void> {
    const [first, last] = state.arg.split("|");
    const script = rectSelectScript(first || "Alpha", last || "Three");
    const pts = (await browser.eval(script)) as { x0: number; y0: number; x1: number; y1: number };
    await browser.mouseDown(pts.x0, pts.y0);
    await browser.hover(pts.x1, pts.y1);
    try {
        assert.equal(await browser.eval(visibleScript(".selection-rect")), true);
    } finally {
        await browser.mouseUp(pts.x1, pts.y1);
    }
    assert.equal(await browser.eval(visibleScript(".selection-rect")), false);
}

async function dragSelectedAction({ browser }: PerformContext): Promise<void> {
    const pts = (await browser.eval(dragSelectedScript)) as { x: number; y: number; targetY: number };
    await browser.hover(pts.x, pts.y);
    const handle = await center(browser, ".drag-handle");
    await browser.mouseDown(handle.x, handle.y);
    await browser.hover(handle.x, pts.targetY);
    try {
        assert.equal(await browser.eval(anyVisibleScript(".drop-indicator")), true);
        assert.equal(await browser.eval('document.querySelectorAll(".tiptap .selected-block.dragging").length'), 3);
        const ghostBlocks = "document.querySelectorAll(\".drag-ghost[style*='display: block'] > *\")";
        assert.deepEqual(await browser.eval(`Array.from(${ghostBlocks}, (el) => el.textContent)`), [
            "Alpha",
            "Beta",
            "Three",
        ]);
    } finally {
        await browser.mouseUp(handle.x, pts.targetY);
    }
    assert.equal(await browser.eval(anyVisibleScript(".drop-indicator")), false);
    assert.equal(await browser.eval(anyVisibleScript(".tiptap .dragging")), false);
    assert.equal(await browser.eval(anyVisibleScript(".drag-ghost")), false);
}

type OpAction = (ctx: PerformContext) => Promise<void>;

const opActions: Record<string, OpAction> = {
    init: ({ browser, url }) => browser.navigate(url),
    initOlist: ({ browser, url }) => browser.navigate(`${url}/olist`),
    initDmerge: ({ browser, url }) => browser.navigate(`${url}/dmerge`),
    initDmergeOl: ({ browser, url }) => browser.navigate(`${url}/dmerge-ol`),
    initNested: ({ browser, url }) => browser.navigate(`${url}/nested`),
    initHello: initHelloAction,
    missing: ({ browser, url }) => browser.navigate(`${url}/missing`),
    direct: ({ browser, url }) => browser.navigate(`${url}/home/`),
    reload: async ({ browser }) => browser.navigate(String(await browser.eval("location.href"))),
    deleteBetween: deleteBetweenAction,
    splitListDrag: splitListDragAction,
    mergeDrag: ({ browser }) => drag({ browser, source: `${editor} > p`, target: `${editor} > ol`, moves: true }),
    tryEditMissing: ({ browser }) => browser.click(edit),
    toggle: ({ browser }) => browser.click(edit),
    escape: ({ browser }) => browser.press("Escape"),
    escapeOutside: escapeOutsideAction,
    focusTitle: ({ browser }) => browser.click(title),
    clearTitle: renameAction,
    rename: renameAction,
    titleEnter: ({ browser }) => pressAt(browser, title, "Enter"),
    readOnly: readOnlyAction,
    typeText: readOnlyAction,
    clickBelowBlock: clickBelowLastBlockAction,
    typeBelow: ({ browser, state }) => browser.type(state.arg),
    open: readOnlyAction,
    backspace: ({ browser }) => pressAt(browser, top, "Backspace"),
    split: ({ browser }) => pressAt(browser, top, "Enter"),
    filter: ({ browser, state }) => browser.type(state.arg),
    arrow: ({ browser, state }) => browser.press(state.arg),
    chooseEnter: ({ browser }) => browser.press("Enter"),
    chooseClick: chooseClickAction,
    follow: ({ browser }) => browser.click(`${editor} ${anchor}`),
    crumb: ({ browser }) => browser.click(".breadcrumbs a"),
    home: ({ browser }) => browser.click(".app > p a"),
    back: async ({ browser }) => {
        await browser.eval("history.back()");
    },
    forward: forwardAction,
    grabBeta: grabBetaAction,
    insertDuringDrag: ({ browser }) => browser.press("Enter"),
    releaseAfterEdit: releaseAfterEditAction,
    dragBlock: ({ browser }) => drag({ browser, source: `${pair} + p`, target: pair, moves: true }),
    cancelDrag: ({ browser }) => drag({ browser, source: pair, target: pair, moves: false }),
    dragItem: ({ browser }) =>
        drag({ browser, source: `${list} > li:nth-child(2)`, target: `${list} > li:first-child`, moves: true }),
    crossList: ({ browser }) =>
        drag({ browser, source: secondItem, target: `${editor} > ul:nth-last-child(4) > li`, moves: true }),
    extractItem: ({ browser }) => drag({ browser, source: secondItem, target: top, moves: true }),
    listEnter: ({ browser }) => pressAt(browser, `${secondItem} > p`, "Enter"),
    listEnterEmpty: ({ browser }) => pressAt(browser, `${list} > li:last-child > p`, "Enter"),
    indent: ({ browser }) => pressAt(browser, `${list} > li:nth-child(2) > p`, "Tab"),
    outdent: ({ browser }) => pressAt(browser, `${list} li li > p`, "Shift-Tab"),
    rectSelect: rectSelectAction,
    selectAllBlocks: selectAllBlocksAction,
    selectionInput: selectionInputAction,
    cancelDragWithEscape: cancelDragWithEscapeAction,
    dragSelected: dragSelectedAction,
    dragNestedChild: dragNestedChildAction,
    dropAtDepth: dropAtDepthAction,
    createNestedList: createNestedListAction,
    edgeScroll: edgeScrollAction,
    deleteSelected: ({ browser }) => browser.press("Backspace"),
};

async function perform(ctx: PerformContext): Promise<void> {
    const action = opActions[ctx.state.op];
    if (!action) {
        throw new Error(`Unknown Quint action: ${ctx.state.op}`);
    }
    await action(ctx);
}

export { perform };
