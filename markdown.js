function parseMd(md) {
  const lines = md.split("\n");
  const page = { title: "", blocks: [] };
  let i = 0;
  while (i < lines.length && !lines[i].startsWith("# ")) i++;
  if (i < lines.length) page.title = lines[i++].slice(2).trim();
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith("```")) {
      const buf = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); ) buf.push(lines[i++]);
      i++;
      page.blocks.push({ type: "code", text: buf.join("\n") });
      continue;
    }
    let m;
    if ((m = line.match(/^## (.*)$/))) page.blocks.push({ type: "h2", text: m[1] });
    else if ((m = line.match(/^### (.*)$/))) page.blocks.push({ type: "h3", text: m[1] });
    else if ((m = line.match(/^- \[( |x|X)\] (.*)$/)))
      page.blocks.push({ type: "todo", checked: m[1].toLowerCase() === "x", text: m[2] });
    else if ((m = line.match(/^[-*] (.*)$/))) page.blocks.push({ type: "bullet", text: m[1] });
    else if ((m = line.match(/^\d+\. (.*)$/))) page.blocks.push({ type: "numbered", text: m[1] });
    else if ((m = line.match(/^> (.*)$/))) page.blocks.push({ type: "quote", text: m[1] });
    else if (/^!\[[^\]]*\]\([^)]*\)$/.test(line)) page.blocks.push({ type: "image", text: line });
    else if (/^-{3,}$/.test(line.trim())) page.blocks.push({ type: "divider" });
    else page.blocks.push({ type: "para", text: line });
    i++;
  }
  return page;
}

if (typeof module !== "undefined") module.exports = { parseMd };