import { expect, test } from "bun:test";
import { filterSlashItems, slashItems } from "../components/slash-menu/slash-menu";

test("filterSlashItems filters by title, case-insensitive", () => {
    const items = slashItems("home");

    expect(filterSlashItems(items, "")).toHaveLength(items.length);
    expect(filterSlashItems(items, "head").map((item) => item.id)).toEqual(["heading1", "heading2", "heading3"]);
    expect(filterSlashItems(items, "PAGE").map((item) => item.id)).toEqual(["subpage"]);
    expect(filterSlashItems(items, "zzz")).toHaveLength(0);
});

test("slashItems includes the core block set", () => {
    const ids = slashItems("home").map((item) => item.id);
    for (const id of ["text", "heading1", "heading2", "heading3", "bulletList", "numberedList", "divider", "subpage"]) {
        expect(ids).toContain(id);
    }
});
