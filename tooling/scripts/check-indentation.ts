import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

function indentationViolation(line: string, index: number): number[] {
    const [leading] = line.match(/^[ \t]*/u) || [""];
    if (leading.length > 8 || leading.includes("\t")) {
        return [index + 1];
    }
    return [];
}

function excessiveIndentation(source: string): number[] {
    return source.split("\n").flatMap(indentationViolation);
}

function isCodeFile(file: string): boolean {
    return file === ".githooks/pre-push" || /\.(?:ts|tsx|js|jsx|mts|cts|mjs|cjs|py|rs|sh)$/u.test(file);
}

function violationsIn(file: string): string[] {
    if (!isCodeFile(file)) {
        return [];
    }
    if (!existsSync(file)) {
        return [];
    }
    return excessiveIndentation(readFileSync(file, "utf8")).map(function (line) {
        return `${file}:${line}`;
    });
}

const files: string[] = [];
if (import.meta.main) {
    files.push(...execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"]).toString().split("\0"));
}
const violations = files.flatMap(violationsIn);
if (violations.length > 0) {
    throw new Error(`Code exceeds two indentation levels: ${violations.join(", ")}`);
}

export { excessiveIndentation, isCodeFile, violationsIn };
