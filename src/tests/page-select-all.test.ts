import { beforeEach, expect, test } from "bun:test";
import { handlePageSelectAll } from "../components/page-keydown";
import { domDocument, domWindow, installDomGlobals } from "./editor-test-setup";

beforeEach(() => {
    installDomGlobals();
    domDocument.body.innerHTML = "";
    domWindow.getSelection()?.removeAllRanges();
});

function contentWithChrome(): HTMLElement {
    const button = domDocument.createElement("button");
    button.textContent = "✏️";
    const content = domDocument.createElement("div");
    content.innerHTML = "<h1>Title</h1><p>Body</p>";
    domDocument.body.append(button, content);
    return content;
}

function keydown(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
    return new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
}

test("cmd+a selects only the page content", () => {
    const content = contentWithChrome();
    const event = keydown(domDocument.body, { key: "a", metaKey: true });

    expect(handlePageSelectAll(event, content)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(domWindow.getSelection()?.toString()).toBe("TitleBody");
});

test("cmd+a is ignored while typing in an input", () => {
    const content = contentWithChrome();
    const input = domDocument.createElement("input");
    domDocument.body.append(input);

    let handled = true;
    input.addEventListener("keydown", (event) => {
        handled = handlePageSelectAll(event, content);
    });
    input.dispatchEvent(keydown(input, { key: "a", metaKey: true }));

    expect(handled).toBe(false);
});

test("cmd+a works when focus is in non-editable page content", () => {
    const content = contentWithChrome();
    const editable = domDocument.createElement("div");
    editable.contentEditable = "false";
    content.append(editable);
    let handled = false;
    editable.addEventListener("keydown", (event) => {
        handled = handlePageSelectAll(event, content);
    });
    editable.dispatchEvent(keydown(editable, { key: "a", metaKey: true }));

    expect(handled).toBe(true);
});

test("plain a is ignored", () => {
    const content = contentWithChrome();

    expect(handlePageSelectAll(keydown(domDocument.body, { key: "a" }), content)).toBe(false);
});
