import { expect, test } from "bun:test";
import { filterSlashItems, slashItems } from "../components/slash-menu/slash-menu";
import { filterPageChoices } from "../components/slash-menu/page-picker";
import { getManifest, setManifest, setTitle } from "../lib/store";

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

test("filterPageChoices always puts new page first and filters existing pages by title", () => {
    const previous = getManifest();
    setManifest([
        { slug: "about", title: "About", parent: null },
        { slug: "projects", title: "Projects", parent: null },
    ]);
    try {
        expect(filterPageChoices("").map((choice) => choice.title)).toEqual(["New page", "About", "Projects"]);
        expect(filterPageChoices("", "about").map((choice) => choice.title)).toEqual(["New page", "Projects"]);
        expect(filterPageChoices("pro").map((choice) => choice.title)).toEqual(["New page", "Projects"]);
        expect(filterPageChoices("zzz").map((choice) => choice.title)).toEqual(["New page"]);

        setTitle("about", "Renamed");

        expect(filterPageChoices("").map((choice) => choice.title)).toEqual(["New page", "Renamed", "Projects"]);
        expect(filterPageChoices("renamed")[1]?.slug).toBe("about");
    } finally {
        setManifest(previous);
    }
});
