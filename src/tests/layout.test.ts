import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";

function loadStyles() {
    const window = new Window({ url: "http://localhost/" });
    const style = window.document.createElement("style");
    style.textContent = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    window.document.head.append(style);
    window.document.body.innerHTML =
        '<div class="app"><input class="page-title"><div class="ProseMirror"><h1>Title</h1><p>Text</p><a data-subpage="a">A</a><a data-subpage="b">B</a><ul><li>Item</li></ul></div></div>';
    const rules = [...window.document.styleSheets[0]!.cssRules] as unknown as {
        selectorText?: string;
        style: CSSStyleDeclaration;
    }[];
    return { window, rules };
}

function pixels(value: string): number {
    return Number(value.replace("px", ""));
}

function hasSelector(rule: { selectorText?: string }, selector: string): boolean {
    return rule.selectorText?.split(",").some((part) => part.trim() === selector) ?? false;
}

function ruleStyle(
    rules: { selectorText?: string; style: CSSStyleDeclaration }[],
    selector: string,
): CSSStyleDeclaration {
    const rule =
        rules.find((candidate) => candidate.selectorText?.trim() === selector) ??
        rules.find((candidate) => hasSelector(candidate, selector));
    if (!rule) {
        throw new Error(`missing rule: ${selector}`);
    }
    return rule.style;
}

test("block boxes sit flush against the center div walls without moving text", () => {
    const { window, rules } = loadStyles();
    const { document } = window;
    const app = window.getComputedStyle(document.querySelector(".app")!);
    const title = window.getComputedStyle(document.querySelector(".page-title")!);
    const block = window.getComputedStyle(document.querySelector(".ProseMirror p")!);
    const heading = window.getComputedStyle(document.querySelector(".ProseMirror h1")!);
    const wallLeft = pixels(ruleStyle(rules, ".app::before").left);
    const wallRightInset = pixels(ruleStyle(rules, ".app::after").right);

    const contentWidth = pixels(app.maxWidth);
    const leftPadding = pixels(app.paddingLeft);
    const rightPadding = pixels(app.paddingRight);
    const outerWidth = contentWidth + leftPadding + rightPadding;
    const blockWidth = outerWidth - wallLeft - wallRightInset;

    expect(app.position).toBe("relative");
    expect(outerWidth).toBe(654);
    expect(wallLeft).toBe(4);
    expect(wallRightInset).toBe(4);
    expect(blockWidth).toBe(646);
    expect(leftPadding).toBe(wallLeft);
    expect(rightPadding).toBe(wallRightInset);

    for (const style of [title, block, heading]) {
        expect(pixels(style.paddingLeft)).toBe(6);
        expect(pixels(style.paddingRight)).toBe(20);
        expect(wallLeft + pixels(style.paddingLeft)).toBe(10);
        expect(outerWidth - wallRightInset - pixels(style.paddingRight)).toBe(630);
    }
});

test("list rows and ghost placeholders keep their text inset", () => {
    const { window, rules } = loadStyles();
    const { document } = window;
    const li = window.getComputedStyle(document.querySelector(".ProseMirror > ul > li")!);
    const bullet = ruleStyle(rules, ".ProseMirror > ul > li::before");
    const ghost = ruleStyle(rules, ".ProseMirror > [data-ghost]::before");

    expect(li.paddingLeft).toBe("calc(22.4px + 6px)");
    expect(pixels(li.paddingRight)).toBe(20);
    expect(pixels(bullet.left)).toBe(6);
    expect(pixels(ghost.left)).toBe(6);
});

test("page blocks stack on their own lines", () => {
    const { window, rules } = loadStyles();
    const subpage = ruleStyle(rules, "a[data-subpage]");

    expect(subpage.display).toBe("block");
    expect(window.getComputedStyle(window.document.querySelector("a[data-subpage]")!).display).toBe("block");
});

test("page block hover applies only while the pointer is visible", () => {
    const { rules } = loadStyles();
    const hover = ruleStyle(rules, ":where(:root:not(.hide-cursor)) a[data-subpage]:hover");

    expect(hover.background).not.toBe("");
    expect(rules.some((rule) => hasSelector(rule, "a[data-subpage]:hover"))).toBe(false);
});
