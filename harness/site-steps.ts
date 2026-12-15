import { sleep } from "bun";
import type { Browser } from "./browser";
import { out } from "./site-common";

interface StepContext {
    browser: Browser;
    step: string;
}

type StepAction = (ctx: StepContext, rest: string) => Promise<void>;

function splitWords(rest: string): string[] {
    return rest.split(/\s+/u).filter((word) => word !== "");
}

function numOr(raw: string | undefined, fallback: number): number {
    if (!raw) {
        return fallback;
    }
    return Number(raw);
}

function requirePart(part: string | undefined, message: string): string {
    if (!part) {
        throw new Error(message);
    }
    return part;
}

async function clickAction(ctx: StepContext, rest: string): Promise<void> {
    const parts = splitWords(rest);
    const selector = requirePart(parts.at(0), `click needs a selector: ${ctx.step}`);
    await ctx.browser.click(selector, numOr(parts.at(1), 0.5), numOr(parts.at(2), 0.5));
    out(`click ${selector}`);
}

async function typeAction(ctx: StepContext, rest: string): Promise<void> {
    if (!rest) {
        throw new Error(`type needs text: ${ctx.step}`);
    }
    await ctx.browser.type(rest);
    out(`type ${rest}`);
}

async function pressAction(ctx: StepContext, rest: string): Promise<void> {
    const parts = splitWords(rest);
    const key = requirePart(parts.at(0), `press needs a key: ${ctx.step}`);
    await ctx.browser.press(key);
    out(`press ${key}`);
}

async function shotAction(ctx: StepContext, rest: string): Promise<void> {
    const parts = splitWords(rest);
    const file = requirePart(parts.at(0), `shot needs a file: ${ctx.step}`);
    await ctx.browser.shot(file);
    out(`shot ${file}`);
}

async function waitAction(_ctx: StepContext, rest: string): Promise<void> {
    await sleep(Number(rest));
}

async function waitforAction(ctx: StepContext, rest: string): Promise<void> {
    const parts = splitWords(rest);
    const selector = requirePart(parts.at(0), `waitfor needs a selector: ${ctx.step}`);
    await ctx.browser.waitFor(selector, numOr(parts.at(1), 5000));
    out(`waitfor ${selector}`);
}

async function evalAction(ctx: StepContext, rest: string): Promise<void> {
    const result = await ctx.browser.eval(rest);
    out(JSON.stringify(result));
}

const stepActions: Record<string, StepAction> = {
    click: clickAction,
    type: typeAction,
    press: pressAction,
    shot: shotAction,
    wait: waitAction,
    waitfor: waitforAction,
    eval: evalAction,
};

async function runStep(browser: Browser, step: string): Promise<void> {
    const space = step.indexOf(" ");
    let command = step;
    let rest = "";
    if (space !== -1) {
        command = step.slice(0, space);
        rest = step.slice(space + 1).trim();
    }
    const action = stepActions[command];
    if (!action) {
        throw new Error(`unknown step: ${step} (click, press, shot, wait, waitfor, eval)`);
    }
    await action({ browser, step }, rest);
}

export { runStep };
