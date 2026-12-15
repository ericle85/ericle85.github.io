import { file, spawnSync, write } from "bun";
import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function runSandbox(fixture: string, args: string[]) {
    return spawnSync([process.execPath, "harness/site.ts", ...args], { cwd: fixture, stderr: "pipe" });
}

function copyFixtures(root: string, fixture: string) {
    for (const dir of ["harness", "pages", "src"]) {
        cpSync(join(root, dir), join(fixture, dir), { recursive: true });
    }
}

async function assertSandboxBehavior(root: string, fixture: string) {
    copyFixtures(root, fixture);
    symlinkSync(join(root, "node_modules"), join(fixture, "node_modules"));
    const run = (...args: string[]) => runSandbox(fixture, args);
    const pages = join(fixture, ".sandbox", "pages");
    const reserved = run("new", "index");

    expect(reserved.exitCode).toBe(1);
    expect(reserved.stderr.toString()).toContain("reserved slug: index");
    expect(run("block", "add", "index", "text").exitCode).toBe(1);
    expect(existsSync(pages)).toBe(false);

    expect(run("list").exitCode).toBe(0);

    const manifest = file(join(pages, "index.json"));
    const original = await manifest.text();

    expect(run("new", "index").exitCode).toBe(1);
    expect(await manifest.text()).toBe(original);

    expect(run("new", "team/index").exitCode).toBe(0);
    expect(run("check").exitCode).toBe(0);

    await write(join(pages, "home.json"), '{"type":"paragraph"}');
    await write(join(pages, "team/orphan.json"), '{"type":"doc"}');
    symlinkSync("../home.json", join(pages, "team", "linked.json"));
    const check = run("check");

    expect(check.exitCode).toBe(1);
    expect(check.stderr.toString()).toContain('expected "doc" at the root');
    expect(check.stderr.toString()).toContain('orphan page file "team/orphan.json"');
    expect(check.stderr.toString()).toContain('orphan page file "team/linked.json"');
}

test("sandbox commands protect the manifest and catch invalid page files", async () => {
    const root = join(import.meta.dir, "..");
    const fixture = mkdtempSync(join(tmpdir(), "site-test-"));
    try {
        await assertSandboxBehavior(root, fixture);
    } finally {
        rmSync(fixture, { recursive: true, force: true });
    }
});
