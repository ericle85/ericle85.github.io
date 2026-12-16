import { editor } from "./replay-fixtures";
import type { PerformContext, Point } from "./replay-types";

async function initHelloAction({ browser, url }: PerformContext): Promise<void> {
    await browser.navigate(`${url}/hello`);
}

async function clickBelowLastBlockAction({ browser }: PerformContext): Promise<void> {
    const point = (await browser.eval(`(() => {
        const editor = document.querySelector(${JSON.stringify(editor)});
        if (!editor) throw new Error("no editor");
        const last = editor.lastElementChild;
        if (!last) throw new Error("no blocks");
        const box = editor.getBoundingClientRect();
        const lastBox = last.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: lastBox.bottom + 30 };
    })()`)) as Point;
    await browser.mouseDown(point.x, point.y);
    await browser.mouseUp(point.x, point.y);
}

export { clickBelowLastBlockAction, initHelloAction };
