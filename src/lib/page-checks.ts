import type { JSONContent } from "@tiptap/core";
import type { PageEntry } from "./nav";

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function isPageEntry(value: unknown): value is PageEntry {
    if (!isObject(value)) {
        return false;
    }
    if (typeof value.slug !== "string" || typeof value.title !== "string") {
        return false;
    }
    if (value.parent !== null && typeof value.parent !== "string") {
        return false;
    }
    if ("path" in value && value.path !== globalThis.undefined && typeof value.path !== "string") {
        return false;
    }
    return true;
}

function isPageList(value: unknown): value is PageEntry[] {
    if (!Array.isArray(value)) {
        return false;
    }
    return value.every(isPageEntry);
}

function isMark(value: unknown): boolean {
    return isObject(value) && typeof value.type === "string";
}

function hasValidMarks(value: Record<string, unknown>): boolean {
    if (!("marks" in value)) {
        return true;
    }
    return Array.isArray(value.marks) && value.marks.every(isMark);
}

function isContentNode(value: unknown): value is JSONContent {
    if (!isObject(value) || typeof value.type !== "string") {
        return false;
    }
    if ("text" in value && typeof value.text !== "string") {
        return false;
    }
    if ("attrs" in value && !isObject(value.attrs)) {
        return false;
    }
    if (!hasValidMarks(value)) {
        return false;
    }
    if (!("content" in value)) {
        return true;
    }
    return Array.isArray(value.content) && value.content.every(isContentNode);
}

function isPageContent(value: unknown): value is JSONContent {
    if (!isObject(value) || value.type !== "doc") {
        return false;
    }
    if (!("content" in value)) {
        return true;
    }
    return Array.isArray(value.content) && value.content.every(isContentNode);
}

export { isPageList, isPageContent };
