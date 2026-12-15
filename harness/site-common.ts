import { cpSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const SANDBOX_PAGES = join(ROOT, ".sandbox", "pages");
const REAL_PAGES = join(ROOT, "pages");
const MANIFEST_PATH = join(SANDBOX_PAGES, "index.json");
const SLUG_RE = /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/u;

type Flags = Map<string, string[]>;

interface ParsedArgs {
    positional: string[];
    flags: Flags;
}

interface ArgParseState {
    positional: string[];
    flags: Flags;
}

function flag(flags: Flags, name: string): string | null {
    return flags.get(name)?.[0] ?? null;
}

function out(text: string): void {
    process.stdout.write(`${text}\n`);
}

function err(text: string): void {
    process.stderr.write(`${text}\n`);
}

function errorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }
    return String(error);
}

function appendFlag(flags: Flags, name: string, value: string): void {
    flags.set(name, [...(flags.get(name) ?? []), value]);
}

function parseFlagValue(args: string[], index: number, flags: Flags): number {
    const name = (args[index] ?? "").slice(2);
    const next = args[index + 1] ?? null;
    if (next !== null && !next.startsWith("--")) {
        appendFlag(flags, name, next);
        return index + 2;
    }
    appendFlag(flags, name, "");
    return index + 1;
}

function parseToken(args: string[], index: number, state: ArgParseState): number {
    const arg = args[index] ?? "";
    if (arg.startsWith("--")) {
        return parseFlagValue(args, index, state.flags);
    }
    state.positional.push(arg);
    return index + 1;
}

function parseArgs(args: string[]): ParsedArgs {
    const state: ArgParseState = { positional: [], flags: new Map() };
    let index = 0;
    while (index < args.length) {
        index = parseToken(args, index, state);
    }
    return state;
}

function ensureSandbox(): void {
    if (!existsSync(SANDBOX_PAGES)) {
        cpSync(REAL_PAGES, SANDBOX_PAGES, { recursive: true });
    }
}

function pagePath(slug: string): string {
    return join(SANDBOX_PAGES, `${slug}.json`);
}

function assertSlug(slug: string): void {
    if (slug === "index") {
        throw new Error("reserved slug: index");
    }
    if (!SLUG_RE.test(slug)) {
        throw new Error(`invalid slug: ${slug}`);
    }
}

export {
    assertSlug,
    ensureSandbox,
    err,
    errorMessage,
    flag,
    MANIFEST_PATH,
    out,
    pagePath,
    parseArgs,
    ROOT,
    SANDBOX_PAGES,
    type Flags,
    type ParsedArgs,
};
