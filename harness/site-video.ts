import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, write } from "bun";
import type { Browser } from "./browser";
import { launchBrowser } from "./browser-launch";
import { out } from "./site-common";
import { runStep } from "./site-steps";

interface Frame {
    file: string;
    at: number;
}

function frameConcatLines(frame: Frame, nextAt: number): string[] {
    const duration = Math.max(0.04, (nextAt - frame.at) / 1000);
    return [`file '${frame.file}'`, `duration ${duration.toFixed(3)}`];
}

function concatLines(frames: Frame[]): string[] {
    const lines = frames.flatMap((frame, index) => frameConcatLines(frame, frames[index + 1]?.at ?? frame.at + 500));
    const last = frames.at(-1);
    if (!last) {
        return lines;
    }
    return [...lines, `file '${last.file}'`];
}

function ffmpegArgs(concat: string, outPath: string): string[] {
    return [
        "ffmpeg",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concat,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "23",
        "-movflags",
        "+faststart",
        outPath,
    ];
}

async function encodeVideo(outPath: string, frames: Frame[]): Promise<void> {
    const last = frames.at(-1);
    if (!last) {
        throw new Error("screencast captured no frames");
    }
    const concat = join(tmpdir(), `site-concat-${Date.now()}.txt`);
    await write(concat, concatLines(frames).join("\n"));
    const proc = spawn(ffmpegArgs(concat, outPath), { stdout: "ignore", stderr: "pipe" });
    const code = await proc.exited;
    await rm(concat, { force: true });
    if (code !== 0) {
        const detail = await new Response(proc.stderr).text();
        throw new Error(`ffmpeg failed: ${detail.slice(-500)}`);
    }
}

interface ScreencastCapture {
    frames: Frame[];
    dir: string;
}

async function captureFrame(capture: ScreencastCapture, jpeg: Buffer, atMs: number): Promise<void> {
    const name = `frame-${String(capture.frames.length).padStart(5, "0")}.jpg`;
    const file = join(capture.dir, name);
    await write(file, jpeg);
    capture.frames.push({ file, at: atMs });
}

async function runSteps(browser: Browser, steps: string[], index: number): Promise<void> {
    const step = steps[index] ?? null;
    if (step === null) {
        return;
    }
    await runStep(browser, step);
    await runSteps(browser, steps, index + 1);
}

async function runWithVideo(browser: Browser, video: string, steps: string[]): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), "site-frames-"));
    const capture: ScreencastCapture = { frames: [], dir };
    try {
        await browser.startScreencast((jpeg, at) => captureFrame(capture, jpeg, at));
        await runSteps(browser, steps, 0);
        await browser.stopScreencast();
        await encodeVideo(video, capture.frames);
        out(`video ${video} (${capture.frames.length} frames)`);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

interface RunPlan {
    browser: Browser;
    url: string;
    steps: string[];
    video: string | null;
}

async function dispatchRun(plan: RunPlan): Promise<void> {
    if (plan.video !== null) {
        await runWithVideo(plan.browser, plan.video, plan.steps);
        return;
    }
    await runSteps(plan.browser, plan.steps, 0);
}

async function performRun(plan: RunPlan): Promise<void> {
    try {
        await plan.browser.navigate(plan.url);
        await dispatchRun(plan);
    } finally {
        await plan.browser.close();
    }
}

async function runCommand(url: string, steps: string[], video: string | null): Promise<void> {
    if (!url) {
        throw new Error("run needs a url");
    }
    const browser = await launchBrowser();
    await performRun({ browser, url, steps, video });
}

export { runCommand, encodeVideo };
