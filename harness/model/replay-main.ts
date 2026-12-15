import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { argv, write } from "bun";
import { err, out } from "../site-common";
import { launchBrowser } from "../browser-launch";
import { encodeVideo } from "../site-video";
import { allFiles, generateTraces, selectedFiles, serve, traceDir, traceFiles } from "./replay-fixtures";
import { replayAt } from "./replay";
import type { BrowserSession, Recording, Session } from "./replay-types";

interface FrameRecorder {
    dir: string;
    frames: { file: string; at: number }[];
}

async function captureFrameTo(recorder: FrameRecorder, jpeg: Buffer, atMs: number): Promise<void> {
    const frame = join(recorder.dir, `frame-${String(recorder.frames.length).padStart(5, "0")}.jpg`);
    await write(frame, jpeg);
    recorder.frames.push({ file: frame, at: atMs });
}

async function recordDuringReplay({ browser, video, url, selected }: Recording): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), "page-frames-"));
    const frames: { file: string; at: number }[] = [];
    const recorder: FrameRecorder = { dir, frames };
    await browser.startScreencast((jpeg, at) => captureFrameTo(recorder, jpeg, at));
    let failure: unknown = null;
    try {
        await replayAt({ browser, url, selected, pauseMs: 900 }, 0);
    } catch (error) {
        failure = error;
    }
    await browser.stopScreencast();
    await encodeVideo(video, frames);
    out(`video ${video} (${frames.length} frames)`);
    await rm(dir, { recursive: true, force: true });
    if (failure !== null) {
        throw failure;
    }
}

async function replayWithVideo({ browser, url, selected, video }: BrowserSession): Promise<void> {
    if (video === null) {
        await replayAt({ browser, url, selected, pauseMs: 0 }, 0);
        return;
    }
    await recordDuringReplay({ browser, video, url, selected });
}

async function replaySession(session: Session): Promise<void> {
    const browser = await launchBrowser();
    try {
        await replayWithVideo({ ...session, browser });
    } finally {
        await browser.close();
    }
    out(`Replayed ${session.selected.length} of ${session.count} Quint traces in Chromium`);
}

async function serveReplays(selected: string[], video: string | null, count: number): Promise<void> {
    const { vite, url } = await serve();
    try {
        await replaySession({ url, selected, video, count });
    } finally {
        await vite.close();
    }
}

async function runTraces(paths: string[], video: string | null, dir: string | null): Promise<void> {
    await generateTraces(dir);
    const generated = await traceFiles(dir, paths);
    if (generated.length === 0) {
        throw new Error("Quint produced no traces");
    }
    const files = allFiles(generated, dir);
    const selected = selectedFiles(video, paths, files);
    await serveReplays(selected, video, files.length);
}

async function cleanupTraces(dir: string | null, passed: boolean): Promise<void> {
    if (dir === null) {
        return;
    }
    if (passed) {
        await rm(dir, { recursive: true, force: true });
        return;
    }
    err(`Traces retained at ${dir}`);
}

async function replayMain(paths: string[], video: string | null): Promise<void> {
    const dir = await traceDir(paths);
    let passed = false;
    try {
        await runTraces(paths, video, dir);
        passed = true;
    } finally {
        await cleanupTraces(dir, passed);
    }
}

function launch(): void {
    const args = argv.slice(2);
    let video: string | null = null;
    const videoAt = args.indexOf("--video");
    if (videoAt !== -1) {
        video = args[videoAt + 1] ?? null;
        args.splice(videoAt, 2);
    }
    replayMain(args, video);
}

if (import.meta.main) {
    launch();
}
