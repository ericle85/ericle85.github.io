const assert = require("assert");
const { parseMd } = require("./markdown.js");

const md = [
  "# T",
  "",
  "a paragraph",
  "",
  "## heading two",
  "",
  "### heading three",
  "",
  "- bullet one",
  "- bullet two",
  "",
  "1. first",
  "2. second",
  "",
  "- [ ] open task",
  "- [x] done task",
  "",
  "> a quote",
  "",
  "```",
  "code line",
  "more code",
  "```",
  "",
  "![alt](img.png)",
  "",
  "---",
  "",
].join("\n");

const p = parseMd(md);
assert.equal(p.title, "T");
assert.deepEqual(
  p.blocks.map((b) => b.type),
  [
    "para", "h2", "h3", "bullet", "bullet", "numbered", "numbered",
    "todo", "todo", "quote", "code", "image", "divider",
  ],
);
assert.equal(p.blocks[7].checked, false);
assert.equal(p.blocks[8].checked, true);

assert.deepEqual(parseMd(""), { title: "", blocks: [] });

console.log("ok — parseMd parses blocks");