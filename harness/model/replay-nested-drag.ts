import assert from "node:assert/strict";
import type { Browser } from "../browser";
import type { PerformContext, Point } from "./replay-types";

interface RowPoint extends Point {
    left: number;
    top: number;
    bottom: number;
}

async function rowPoint(browser: Browser, text: string, selector = ".tiptap li > p"): Promise<RowPoint> {
    return (await browser.eval(`(() => {
    const row = [...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent === ${JSON.stringify(text)});
    const { left, top, bottom, width } = row.getBoundingClientRect();
    return { x: left + width / 2, y: (top + bottom) / 2, left, top, bottom };
})()`)) as RowPoint;
}

async function hoverHandle(browser: Browser, row: RowPoint): Promise<Point> {
    await browser.hover(row.x, row.y);
    const handle = (await browser.eval(`(() => {
    const { left, top, width, height } = document.querySelector(".drag-handle").getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
})()`)) as Point;
    assert.ok(handle.y >= row.top && handle.y <= row.bottom);
    return handle;
}

async function preview(
    browser: Browser,
    from: Point,
    { to, expected }: { to: Point; expected: string[] },
): Promise<void> {
    await browser.mouseDown(from.x, from.y);
    try {
        await browser.hover(to.x, to.y);
        const visibleBlocks = "document.querySelectorAll(\".drag-ghost[style*='display: block'] > *\")";
        assert.deepEqual(await browser.eval(`Array.from(${visibleBlocks}, (el) => el.textContent)`), expected);
    } finally {
        await browser.mouseUp(to.x, to.y);
    }
}

async function dragNestedChildAction({ browser }: PerformContext): Promise<void> {
    const parent = await rowPoint(browser, "item 1");
    const child = await rowPoint(browser, "item 2");
    const grandchild = await rowPoint(browser, "item 2a");
    const after = await rowPoint(browser, "item 3");
    const parentHandle = await hoverHandle(browser, parent);
    await preview(browser, parentHandle, {
        to: { x: parentHandle.x + 2, y: parentHandle.y },
        expected: ["item 1item 2item 2a", "item 3", ""],
    });
    const deepHandle = await hoverHandle(browser, grandchild);
    const childHandle = await hoverHandle(browser, child);
    assert.ok(parentHandle.x < childHandle.x && childHandle.x < deepHandle.x);
    assert.ok(Math.abs(child.left - childHandle.x - (parent.left - parentHandle.x)) < 1);
    assert.ok(Math.abs(grandchild.left - deepHandle.x - (child.left - childHandle.x)) < 1);
    await preview(browser, childHandle, { to: { x: after.x, y: after.y + 6 }, expected: ["item 2item 2a"] });
}

async function dropAtDepthAction({ browser, state }: PerformContext): Promise<void> {
    const from = await hoverHandle(browser, await rowPoint(browser, "item 3"));
    const copy = state.arg === "copy";
    const to = await rowPoint(browser, "item 2a");
    const modifiers = Number(copy);
    let y = to.top + 2;
    let { x } = to;
    if (copy) {
        y = to.bottom - 2;
        x = from.x - 24;
    }
    await browser.mouseDown(from.x, from.y);
    await browser.hover(x, y, modifiers);
    await browser.mouseUp(x, y, modifiers);
}

async function createNestedListAction({ browser }: PerformContext): Promise<void> {
    const from = await hoverHandle(browser, await rowPoint(browser, "item 2"));
    const to = await rowPoint(browser, "item 3", ".tiptap > ol > li > p");
    await browser.mouseDown(from.x, from.y);
    await browser.hover(to.left + 8, to.bottom - 2);
    await browser.mouseUp(to.left + 8, to.bottom - 2);
}

async function edgeScrollAction({ browser }: PerformContext): Promise<void> {
    const edge = Number(
        await browser.eval('document.querySelector(".tiptap").style.minHeight = "220vh"; innerHeight - 2'),
    );
    const from = await hoverHandle(browser, await rowPoint(browser, "item 3", ".tiptap > ol > li > p"));
    await browser.mouseDown(from.x, from.y);
    await browser.hover(from.x, edge);
    const scrolled = await browser.eval(
        "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(scrollY))))",
    );
    await browser.mouseUp(from.x, edge);
    assert.ok(Number(scrolled) > 0);
}

async function selectAllBlocksAction({ browser }: PerformContext): Promise<void> {
    await browser.click("body", 0.95, 0.5);
    assert.equal(await browser.eval("document.activeElement === document.body"), true);
    await browser.press("Meta-a");
    assert.equal(await browser.eval("getSelection().toString()"), "");
}

export { createNestedListAction, dragNestedChildAction, dropAtDepthAction, edgeScrollAction, selectAllBlocksAction };
