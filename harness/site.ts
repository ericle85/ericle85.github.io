#!/usr/bin/env bun
import { argv } from "bun";
import { cmdBlockAdd } from "./site-blocks";
import { cmdCheck } from "./site-check";
import { cmdDoc, cmdList, cmdNew, cmdRender, cmdReset, cmdRm, cmdTitle } from "./site-content";
import { cmdServe } from "./site-serve";
import { cmdRun } from "./site-video";
import { err, errorMessage, flag, out, parseArgs, type ParsedArgs } from "./site-common";

type Command = (args: ParsedArgs) => Promise<void>;

function usage(): void {
    out(`site - agent harness for sandboxed site content + browser

content (all operate on .sandbox/pages, seeded from pages/):
  site list                                print manifest as JSON
  site new <slug> [--title T] [--parent P] create a page
  site rm <slug>                           delete a page
  site title <slug> <title...>             rename a page
  site doc <slug>                          print page JSON
  site block add <slug> <kind> [target]    append a block
    kinds: text, heading1, heading2, heading3, bulletList,
      numberedList, divider, subpage
      flags: --text T, --item I (repeatable), --at N, --json <JSONContent>
  site render [slug] [--text]              render through the real editor schema
  site check                               audit sandbox consistency
  site reset                               reseed sandbox from pages/

browser (drives the cached playwright chrome-headless-shell via CDP):
  site serve [--port N]                    serve dist/ + sandbox pages (SPA fallback)
  site run <url> <step>... [--video F]     steps, optionally record an mp4:
    click <selector> [fx fy]               click at fraction of element box
    type <text>                            insert text as if typed
    press <Key>                            Enter, Escape, Backspace, Space, arrows, Tab
    shot <file>                            save a PNG screenshot
    wait <ms>                              pause
    waitfor <selector> [ms]                poll until element exists
    eval <js>                              run JS in the page, print result`);
}

async function runBlock(args: ParsedArgs): Promise<void> {
    const [action, slug, kind, target] = args.positional;
    if (action !== "add") {
        throw new Error(`unknown block action: ${action ?? ""} (only "add")`);
    }
    await cmdBlockAdd({ slug: slug ?? "", kind: kind ?? "", target: target ?? "", flags: args.flags });
}

const commands: Record<string, Command> = {
    list: () => cmdList(),
    new: (args) => cmdNew(args.positional[0] ?? "", args.flags),
    rm: (args) => cmdRm(args.positional[0] ?? ""),
    title: (args) => cmdTitle(args.positional[0] ?? "", args.positional.slice(1).join(" ")),
    doc: (args) => cmdDoc(args.positional[0] ?? ""),
    block: runBlock,
    render: (args) => cmdRender(args.positional[0] ?? null, args.flags),
    check: () => cmdCheck(),
    reset: () => cmdReset(),
    serve: (args) => cmdServe(args.flags),
    run: (args) => cmdRun(args.positional[0] ?? "", args.positional.slice(1), flag(args.flags, "video")),
};

async function dispatch(): Promise<void> {
    const [command = "", ...args] = argv.slice(2);
    const parsed = parseArgs(args);
    const handler = commands[command];
    if (handler) {
        await handler(parsed);
        return;
    }
    usage();
    if (command !== "") {
        process.exitCode = 1;
    }
}

async function main(): Promise<void> {
    try {
        await dispatch();
    } catch (error) {
        err(errorMessage(error));
        process.exitCode = 1;
    }
}

function entry(): void {
    main();
}

if (import.meta.main) {
    entry();
}
