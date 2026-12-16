module page {
  type Page = { title: str, blocks: List[str] }
  type State = {
    home: Page, child: Page, hasChild: bool, linkLabel: str, route: str, next: str,
    editing: bool, query: str, active: int, menu: List[str],
    op: str, arg: str
  }

  var s: State

  pure val blank = "P:"
  pure val first = "P:Alpha"
  pure val second = "P:Beta"
  pure val flatList = "UL[LI[P:One],LI[P:Two]]"
  pure val reverseList = "UL[LI[P:Two],LI[P:One]]"
  pure val nestedList = "UL[LI[P:One,UL[LI[P:Two]]]]"
  pure val gap = "P:Gap"
  pure val other = "UL[LI[P:Three]]"
  pure val extended = "UL[LI[P:One],LI[P:Two],LI[P:]]"
  pure val nestedReverse = "UL[LI[P:Two,UL[LI[P:One]]]]"
  pure val link = "A:untitled-1"
  pure val options = List("Text", "Heading 1", "Heading 2", "Heading 3", "Bullet List", "Numbered List", "Divider", "Page")
  pure val headings = List("Heading 1", "Heading 2", "Heading 3")
  pure val blocks = Map(
    "Text" -> blank, "Heading 1" -> "H1:", "Heading 2" -> "H2:", "Heading 3" -> "H3:",
    "Bullet List" -> "UL[LI[P:]]", "Numbered List" -> "OL[LI[P:]]",
    "Divider" -> "HR:", "Page" -> link
  )
  pure val seed: State = {
    home: { title: "Home", blocks: List(blank, first, second, other, gap, flatList, blank) },
    child: { title: "Untitled", blocks: List(blank) },
    hasChild: false, linkLabel: "Untitled", route: "home", next: "", editing: false,
    query: "", active: -1, menu: List(), op: "init", arg: ""
  }

  pure def choices(query: str): List[str] =
    if (query == "/") options else if (query == "/heading") headings else List()

  val current = if (s.route == "home") s.home else s.child
  val doc = current.blocks
  val front = doc.head()
  val menu = choices(s.query)
  val closed = s.query == ""
  val ready = s.editing and closed
  val atHome = s.route == "home"
  val canOpen = ready and front == blank

  pure def subpageLabel(title: str): str = if (title == "") "Untitled" else title

  action init = s' = seed
  action change(op: str, arg: str, state: State): bool =
    s' = state.with("op", op).with("arg", arg).with("menu", choices(state.query))
      .with("linkLabel", subpageLabel(state.child.title))

  pure def updatePage(state: State, page: Page): State =
    if (state.route == "home") state.with("home", page) else state.with("child", page)

  def withDoc(state: State, content: List[str]): State =
    updatePage(state, current.with("blocks", content))

  def replace(block: str): State = withDoc(s, doc.replaceAt(0, block))

  pure def hideMenu(state: State): State = state.with("query", "").with("active", -1)
  pure def go(state: State, route: str, forward: str): State =
    hideMenu(state).with("route", route).with("editing", false).with("next", forward)

  action toggle = all {
    s.route != "missing",
    change("toggle", "", hideMenu(s).with("editing", not(s.editing)))
  }
  action escape = all {
    s.editing,
    change(if (closed) "escapeOutside" else "escape", "", hideMenu(s).with("editing", not(closed)))
  }

  action rename = all {
    ready,
    current.title != "Renamed",
    change("rename", "Renamed", updatePage(s, current.with("title", "Renamed")))
  }
  action titleEnter = all {
    ready, doc.length() < 10,
    change("titleEnter", "", withDoc(s, List(blank).concat(doc)))
  }
  action typeText = all {
    ready, front == blank,
    change("typeText", "x", replace("P:x"))
  }
  action backspace = all {
    ready, front.in(Set("P:x", "P:/")),
    change("backspace", "", replace(blank))
  }
  action split = all {
    ready, front == "P:x", doc.length() < 10,
    change("split", "", withDoc(s, List("P:x", blank).concat(doc.tail())))
  }
  action readOnly = all {
    not(s.editing), s.route != "missing",
    change("readOnly", "z", s)
  }

  action open = all {
    canOpen,
    change("open", "/", replace("P:/").with("query", "/").with("active", 0))
  }
  action filterMenu(query: str): bool = {
    val matches = if (query == "heading") List("P:/heading", "/heading") else List("P:/zzz", "/zzz")
    val count = choices(matches[1]).length()
    all {
      s.query == "/",
      change("filter", query, replace(matches[0]).with("query", matches[1]).with("active",
        if (count == 0) 0 else if (s.active >= count) count - 1 else s.active))
    }
  }
  action arrow(delta: int): bool = all {
    menu.length() > 0,
    change("arrow", if (delta == 1) "ArrowDown" else "ArrowUp",
      s.with("active", (s.active + delta + menu.length()) % menu.length()))
  }
  action choose(via: str, option: str): bool = all {
    menu.indices().exists(i => menu[i] == option and (via == "chooseClick" or s.active == i)),
    option != "Page" or (atHome and not(s.hasChild) and doc.length() == 7 and doc[1] == first),
    option != "Divider" or (atHome and doc.length() == 7 and doc[1] == first),
    change(via, option, hideMenu(replace(blocks.get(option))).with("hasChild", s.hasChild or option == "Page"))
  }

  action follow = all {
    atHome, s.hasChild, closed,
    change("follow", "", go(s, "untitled-1", ""))
  }
  action crumb = all {
    s.route == "untitled-1", closed,
    change("crumb", "", go(s, "home", ""))
  }
  action back = all {
    s.route == "untitled-1", closed,
    change("back", "", go(s, "home", "untitled-1"))
  }
  action forward = all {
    atHome, s.next == "untitled-1", closed,
    change("forward", "", go(s, "untitled-1", ""))
  }
  action missing = all {
    s.route != "missing",
    change("missing", "", go(seed, "missing", ""))
  }
  action home = all {
    s.route == "missing",
    change("home", "", go(s, "home", ""))
  }
  action reload = all {
    atHome,
    change("reload", "", seed)
  }
  action direct = all {
    atHome,
    change("direct", "", seed)
  }

  action dragBlock = {
    val i = doc.length() - 6
    all {
      ready, atHome,
      change("dragBlock", "", withDoc(s, doc.replaceAt(i, doc[i + 1]).replaceAt(i + 1, doc[i])))
    }
  }

  action listAction(op: str): bool = {
    val i = doc.length() - 2
    val last = doc[i]
    val flat = last == flatList or last == reverseList
    all {
      ready, atHome,
      any {
        all {
          flat, op == "dragItem",
          change(op, "", withDoc(s, doc.replaceAt(i, if (last == flatList) reverseList else flatList)))
        },
        all {
          flat, op == "indent",
          change(op, "", withDoc(s, doc.replaceAt(i, if (last == flatList) nestedList else nestedReverse)))
        },
        all {
          last.in(Set(nestedList, nestedReverse)), op == "outdent",
          change(op, "", withDoc(s, doc.replaceAt(i, if (last == nestedList) flatList else reverseList)))
        },
        all {
          last == flatList, op == "listEnter",
          change(op, "", withDoc(s, doc.replaceAt(i, extended)))
        },
        all {
          last == extended, op == "listEnterEmpty",
          change(op, "", withDoc(s, doc.replaceAt(i, "UL[LI[P:One],LI[P:Two],LI[P:],LI[P:]]")))
        },
        all {
          last == flatList, op == "crossList", doc[i - 2] == other,
          change(op, "", withDoc(s, doc.replaceAt(i, "UL[LI[P:One]]").replaceAt(i - 2, "UL[LI[P:Two],LI[P:Three]]")))
        },
        all {
          last == flatList, op == "extractItem", doc.length() < 10, front == blank,
          change(op, "", withDoc(s, List("UL[LI[P:Two]]").concat(doc.replaceAt(i, "UL[LI[P:One]]"))))
        }
      }
    }
  }
  action cancelDrag = all {
    ready, atHome,
    change("cancelDrag", "", s)
  }

  action step = any {
    toggle, escape, rename, titleEnter, typeText, backspace, split, readOnly, open,
    filterMenu("heading"), filterMenu("zzz"), arrow(-1), arrow(1),
    all { nondet option = options.indices().oneOf(); choose("chooseClick", options[option]) },
    all { menu.length() > 0, choose("chooseEnter", menu[s.active]) },
    follow, crumb, back, forward, missing, home, reload, direct,
    dragBlock, listAction("dragItem"), listAction("indent"), listAction("outdent"), cancelDrag,
    listAction("listEnter"), listAction("listEnterEmpty"), listAction("crossList"), listAction("extractItem")
  }

  val invariant = all {
    not(s.editing) implies closed,
    menu.length() > 0 implies s.active >= 0 and s.active < menu.length(),
    doc.length() > 0 and doc.length() <= 10,
    s.route == "untitled-1" implies s.hasChild,
    s.home.blocks.indices().exists(i => s.home.blocks[i] == link) == s.hasChild,
    not(closed) implies doc.head().in(Set("P:/", "P:/heading", "P:/zzz"))
  }

  run subpageTest = init.then(toggle).then(open).then(arrow(-1))
    .then(choose("chooseEnter", "Page")).then(follow).then(toggle).then(rename)
    .then(back).then(forward).expect(s.route == "untitled-1" and current.title == "Renamed" and not(s.editing))

  run escapeTest = init.then(toggle).then(open).then(filterMenu("zzz"))
    .then(escape).expect(s.editing and closed)
    .then(escape).expect(not(s.editing) and front == "P:/zzz")

  run editingTest = init.then(readOnly).then(toggle).then(rename)
    .then(titleEnter).then(typeText).then(split).then(backspace).then(toggle).then(reload)
    .then(missing).then(home).then(direct).expect(s.home == seed.home)

  run draggingTest = init.then(toggle).then(cancelDrag).then(dragBlock)
    .then(listAction("dragItem")).then(listAction("indent")).then(listAction("outdent"))
    .expect(doc == List(blank, second, first, other, gap, reverseList, blank))

  run headingTest = init.then(toggle).then(open).then(filterMenu("heading")).then(arrow(1))
    .then(choose("chooseEnter", "Heading 2"))
    .then(titleEnter).then(open).then(filterMenu("heading")).then(choose("chooseClick", "Heading 1"))
    .then(titleEnter).then(open).then(choose("chooseClick", "Heading 3"))

  run listsTest = init.then(toggle).then(open).then(choose("chooseEnter", "Text"))
    .then(open).then(choose("chooseClick", "Bullet List")).then(titleEnter)
    .then(open).then(choose("chooseClick", "Numbered List"))

  run dividerTest = init.then(toggle).then(open).then(choose("chooseClick", "Divider"))

  run breadcrumbsTest = init.then(toggle).then(open).then(choose("chooseClick", "Page"))
    .then(follow).then(toggle).then(typeText).then(crumb).then(follow).expect(front == "P:x")

  run listEnterTest = init.then(toggle).then(listAction("listEnter"))
    .then(listAction("listEnterEmpty")).expect(invariant)

  run listDraggingTest = init.then(toggle).then(listAction("crossList")).then(reload)
    .then(toggle).then(listAction("extractItem")).expect(invariant)

  run closeMenuTest = init.then(toggle).then(open).then(toggle).then(toggle)
    .then(escape).expect(not(s.editing) and closed)

  action clearTitle = all {
    ready,
    change("clearTitle", "", updatePage(s, current.with("title", "")))
  }

  action focusTitle = all {
    s.editing, not(closed),
    change("focusTitle", "", hideMenu(s))
  }

  action tryEditMissing = all {
    s.route == "missing",
    change("tryEditMissing", "", s)
  }

  run blankSubpageProbe = init.then(toggle).then(open).then(choose("chooseClick", "Page"))
    .then(follow).then(toggle).then(clearTitle).then(crumb).expect(s.child.title == "" and s.hasChild and s.linkLabel == "Untitled")

  run blurSlashTest = init.then(toggle).then(open).then(focusTitle)
    .then(escape).expect(not(s.editing))

  run editMissingProbe = init.then(missing).then(tryEditMissing)
    .expect(s.route == "missing" and not(s.editing))

  action grabBeta = all {
    ready, atHome, doc == seed.home.blocks,
    change("grabBeta", "", s)
  }

  action insertDuringDrag = all {
    s.op == "grabBeta",
    change("insertDuringDrag", "", withDoc(s, List(blank).concat(doc)))
  }

  action releaseAfterEdit = all {
    s.op == "insertDuringDrag",
    change("releaseAfterEdit", "", s)
  }

  run editDuringDragProbe = init.then(toggle).then(grabBeta).then(insertDuringDrag)
    .then(releaseAfterEdit).expect(doc == List(blank).concat(seed.home.blocks))
}
