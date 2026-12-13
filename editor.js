if (typeof document !== "undefined") init();

function init() {
  if (!localStorage.getItem("ghToken")) location.replace("index.html");
  const name = new URLSearchParams(location.search).get("page") || "home";
  let page = { title: "", blocks: [] };

  const $ = (id) => document.getElementById(id);
  const $title = $("title");

  $title.addEventListener("input", () => {
    page.title = $title.textContent;
  });

  async function load() {
    const r = await fetch(`pages/${name}.md`);
    if (!r.ok) {
      alert(`could not load pages/${name}.md`);
      return;
    }
    page = parseMd(await r.text());
    $title.textContent = page.title;
  }
  load();
}