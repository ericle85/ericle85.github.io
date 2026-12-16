import assert from "node:assert/strict";
import type { Browser } from "../browser";
import type { PerformContext, Point } from "./replay-types";

async function center(browser: Browser, selector: string): Promise<Point> {
    return (await browser.eval(`(() => {
    const { left, top, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
})()`)) as Point;
}

async function modifiedClick(browser: Browser, selector: string, modifiers: number): Promise<void> {
    const { x, y } = await center(browser, selector);
    await browser.hover(x, y, modifiers);
    await browser.mouseDown(x, y, modifiers);
    await browser.mouseUp(x, y, modifiers);
}

async function selectionInputAction({ browser, state }: PerformContext): Promise<void> {
    if (state.arg === "focusAlpha") {
        await browser.click(".tiptap > p:nth-child(2)");
        return;
    }
    if (state.arg === "rangeToGap") {
        await modifiedClick(browser, ".tiptap > p:nth-child(5)", 8);
        return;
    }
    if (state.arg === "toggleBeta") {
        await modifiedClick(browser, ".tiptap > p:nth-child(3)", 12);
        return;
    }
    await browser.press(state.arg);
}

async function escapeOutsideAction({ browser }: PerformContext): Promise<void> {
    await browser.click("body", 0.95, 0.5);
    await browser.press("Escape");
}

async function cancelDragWithEscapeAction({ browser }: PerformContext): Promise<void> {
    const row = await center(browser, ".tiptap > p:nth-child(2)");
    await browser.hover(row.x, row.y);
    const handle = await center(browser, ".drag-handle");
    const target = await center(browser, ".tiptap > p:nth-child(5)");
    await browser.mouseDown(handle.x, handle.y);
    await browser.hover(target.x, target.y + 7);
    const hasPreview =
        "Array.from(document.querySelectorAll('.drag-ghost')).some(el => el.getClientRects().length > 0)";
    try {
        assert.equal(await browser.eval(hasPreview), true);
        await browser.press("Escape");
        assert.equal(await browser.eval(hasPreview), false);
    } finally {
        await browser.mouseUp(target.x, target.y + 7);
    }
}

export { cancelDragWithEscapeAction, escapeOutsideAction, selectionInputAction };
