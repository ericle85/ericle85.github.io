import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { file, serve, spawnSync } from "bun";
import { ensureSandbox, flag, out, ROOT, SANDBOX_PAGES, type Flags } from "./site-common";

const PAGE_PATH_RE = /^[a-z0-9-]+(?:\/[a-z0-9-]+)*\.json$/iu;

interface ServeResult {
    port: number;
    url: string;
    stop: () => void;
}

function htmlResponse(dist: string): Response {
    return new Response(file(join(dist, "index.html")));
}

function tryStat(filePath: string): { isFile: () => boolean } | null {
    try {
        return statSync(filePath);
    } catch {
        return null;
    }
}

async function pageFileResponse(name: string): Promise<Response> {
    if (!PAGE_PATH_RE.test(name)) {
        return new Response("bad path", { status: 400 });
    }
    const pageFile = file(join(SANDBOX_PAGES, name));
    if (await pageFile.exists()) {
        return new Response(pageFile);
    }
    return new Response("not found", { status: 404 });
}

function distResponse(dist: string, pathname: string): Response {
    const filePath = join(dist, pathname);
    if (!filePath.startsWith(`${dist}/`)) {
        return new Response("bad path", { status: 400 });
    }
    const stat = tryStat(filePath);
    if (stat?.isFile()) {
        return new Response(file(filePath));
    }
    if (!pathname.includes(".")) {
        return htmlResponse(dist);
    }
    return new Response("not found", { status: 404 });
}

async function routeRequest(dist: string, req: Request): Promise<Response> {
    const pathname = decodeURIComponent(new URL(req.url).pathname);
    if (pathname === "/") {
        return htmlResponse(dist);
    }
    if (pathname.startsWith("/pages/")) {
        return pageFileResponse(pathname.slice("/pages/".length));
    }
    return distResponse(dist, pathname);
}

function serveHandler(dist: string): (req: Request) => Promise<Response> {
    return (req: Request) => routeRequest(dist, req);
}

function buildIfNeeded(): void {
    const dist = join(ROOT, "dist");
    if (existsSync(join(dist, "index.html"))) {
        return;
    }
    out("dist/ missing, running build...");
    const build = spawnSync(["bun", "run", "build"], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
    if (build.exitCode !== 0) {
        throw new Error("build failed");
    }
}

async function startServe(port = 4173): Promise<ServeResult> {
    ensureSandbox();
    buildIfNeeded();
    const dist = join(ROOT, "dist");
    const server = serve({ port, fetch: serveHandler(dist) });
    const boundPort = server.port ?? null;
    if (boundPort === null) {
        throw new Error("could not bind a port");
    }
    return {
        port: boundPort,
        url: `http://localhost:${boundPort}`,
        stop: () => server.stop(true),
    };
}

async function serveCommand(flags: Flags): Promise<void> {
    const portRaw = flag(flags, "port") ?? "4173";
    const { url } = await startServe(Number(portRaw));
    out(`serving ${url} (pages from ${SANDBOX_PAGES})`);
}

export { serveCommand, startServe };
