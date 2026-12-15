import { readFileSync, readdirSync } from "node:fs";
import { createScanner, LanguageVariant, SyntaxKind } from "typescript/unstable/ast";

function hasComment(source: string, filename: string): boolean {
    if (filename.endsWith(".css")) {
        return source.includes("/*");
    }
    const scanner = createScanner(false, LanguageVariant.Standard, source);
    let token = scanner.scan();
    while (
        token !== SyntaxKind.EndOfFile &&
        token !== SyntaxKind.SingleLineCommentTrivia &&
        token !== SyntaxKind.MultiLineCommentTrivia
    ) {
        token = scanner.scan();
    }
    return token !== SyntaxKind.EndOfFile;
}

function isSourceFile(file: string): boolean {
    return /\.(?:ts|tsx|js|jsx|css)$/u.test(file);
}

function filesIn(directory: string): string[] {
    const files = readdirSync(directory, { recursive: true }).map(String).filter(isSourceFile);
    return files.map(function (file) {
        return `${directory}/${file}`;
    });
}

function sourceFiles(): string[] {
    return filesIn("src");
}

const files: string[] = [];
if (import.meta.main) {
    files.push(...sourceFiles());
}
const violations = files.filter(function (file) {
    return hasComment(readFileSync(file, "utf8"), file);
});
if (violations.length > 0) {
    throw new Error(`Comments are not allowed in source files: ${violations.join(", ")}`);
}

export { hasComment };
