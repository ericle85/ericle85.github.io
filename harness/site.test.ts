import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("sandbox commands protect the manifest and catch invalid page files", async () => {
	const root = join(import.meta.dir, "..");
	const fixture = mkdtempSync(join(tmpdir(), "site-test-"));
	try {
		for (const dir of ["harness", "pages", "src"]) {
			cpSync(join(root, dir), join(fixture, dir), { recursive: true });
		}
		symlinkSync(join(root, "node_modules"), join(fixture, "node_modules"));
		const run = (...args: string[]) =>
			Bun.spawnSync([process.execPath, "harness/site.ts", ...args], {
				cwd: fixture,
				stderr: "pipe",
			});
		const pages = join(fixture, ".sandbox", "pages");
		const reserved = run("new", "index");
		expect(reserved.exitCode).toBe(1);
		expect(reserved.stderr.toString()).toContain("reserved slug: index");
		expect(run("block", "add", "index", "text").exitCode).toBe(1);
		expect(existsSync(pages)).toBe(false);

		expect(run("list").exitCode).toBe(0);
		const manifest = Bun.file(join(pages, "index.json"));
		const original = await manifest.text();
		expect(run("new", "index").exitCode).toBe(1);
		expect(await manifest.text()).toBe(original);

		expect(run("new", "team/index").exitCode).toBe(0);
		expect(run("check").exitCode).toBe(0);
		await Bun.write(join(pages, "home.json"), '{"type":"paragraph"}');
		await Bun.write(join(pages, "team/orphan.json"), '{"type":"doc"}');
		symlinkSync("../home.json", join(pages, "team", "linked.json"));
		const check = run("check");
		expect(check.exitCode).toBe(1);
		expect(check.stderr.toString()).toContain('expected "doc" at the root');
		expect(check.stderr.toString()).toContain(
			'orphan page file "team/orphan.json"',
		);
		expect(check.stderr.toString()).toContain(
			'orphan page file "team/linked.json"',
		);
	} finally {
		rmSync(fixture, { recursive: true, force: true });
	}
});
