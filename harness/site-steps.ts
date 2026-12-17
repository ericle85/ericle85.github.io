import { sleep } from "bun";
import type { Browser } from "./browser";
import { out } from "./site-common";

interface StepContext {
    browser: Browser;
    step: string;
}

type StepAction = (context: StepContext, args: string) => Promise<void>;

function splitWords(args: string): string[] {
    return args.split(/\s+/u).filter((word) => word !== "");
}

function numberOrDefault(raw: string | undefined, fallback: number): number {
    if (!raw) {
        return fallback;
    }
    return Number(raw);
}

function requiredPart(part: string | undefined, message: string): string {
    if (!part) {
        throw new Error(message);
    }
    return part;
}

async function clickAction(context: StepContext, args: string): Promise<void> {
    const parts = splitWords(args);
    const selector = requiredPart(parts.at(0), `click needs a selector: ${context.step}`);
    await context.browser.click(selector, numberOrDefault(parts.at(1), 0.5), numberOrDefault(parts.at(2), 0.5));
    out(`click ${selector}`);
}

async function typeAction(context: StepContext, args: string): Promise<void> {
    if (!args) {
        throw new Error(`type needs text: ${context.step}`);
    }
    await context.browser.type(args);
    out(`type ${args}`);
}

async function pressAction(context: StepContext, args: string): Promise<void> {
    const parts = splitWords(args);
    const key = requiredPart(parts.at(0), `press needs a key: ${context.step}`);
    await context.browser.press(key);
    out(`press ${key}`);
}

async function shotAction(context: StepContext, args: string): Promise<void> {
    const parts = splitWords(args);
    const file = requiredPart(parts.at(0), `shot needs a file: ${context.step}`);
    await context.browser.shot(file);
    out(`shot ${file}`);
}

async function waitAction(_ctx: StepContext, args: string): Promise<void> {
    await sleep(Number(args));
}

async function waitForAction(context: StepContext, args: string): Promise<void> {
    const parts = splitWords(args);
    const selector = requiredPart(parts.at(0), `waitfor needs a selector: ${context.step}`);
    await context.browser.waitFor(selector, numberOrDefault(parts.at(1), 5000));
    out(`waitfor ${selector}`);
}

async function evaluateAction(context: StepContext, args: string): Promise<void> {
    const result = await context.browser.eval(args);
    out(JSON.stringify(result));
}

const stepActions: Record<string, StepAction> = {
    click: clickAction,
    type: typeAction,
    press: pressAction,
    shot: shotAction,
    wait: waitAction,
    waitfor: waitForAction,
    eval: evaluateAction,
};

async function runStep(browser: Browser, step: string): Promise<void> {
    const space = step.indexOf(" ");
    let command = step;
    let args = "";
    if (space !== -1) {
        command = step.slice(0, space);
        args = step.slice(space + 1).trim();
    }
    const action = stepActions[command];
    if (!action) {
        throw new Error(`unknown step: ${step} (click, press, shot, wait, waitfor, eval)`);
    }
    await action({ browser, step }, args);
}

export { runStep };
