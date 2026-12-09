const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[character];
  });

const clausePattern = /^([一二三四五六七八九十百千]+、)(.*)$/;
const subitemPattern = /^（([一二三四五六七八九十百千]+)）(.*)$/;
const explicitItemPattern = /^(\d+(?:[、．]|\.(?!\d)))(.*)$/;

export function renderArticleParagraphs(articleText) {
  const lines = String(articleText ?? "").split(/\r?\n/);
  const groups = [];
  const events = [];
  let currentGroup = null;
  let isInsideClause = false;
  let hasExplicitItem = false;

  const startGroup = (kind, label = "") => {
    currentGroup = { kind, label, lines: [] };
    groups.push(currentGroup);
    events.push({ type: "group", value: currentGroup });
    return currentGroup;
  };

  for (const line of lines) {
    if (!line) {
      events.push({ type: "spacer" });
      continue;
    }

    const explicitItem = line.match(explicitItemPattern);
    if (explicitItem) {
      hasExplicitItem = true;
      startGroup("explicit", explicitItem[1]).lines.push({
        type: "item-content",
        text: explicitItem[2],
      });
      isInsideClause = false;
      continue;
    }

    const clause = line.match(clausePattern);
    if (clause) {
      if (!currentGroup) startGroup("implicit");
      currentGroup.lines.push({ type: "clause", label: clause[1], text: clause[2] });
      isInsideClause = true;
      continue;
    }

    const subitem = line.match(subitemPattern);
    if (subitem && isInsideClause) {
      currentGroup.lines.push({
        type: "subitem",
        label: `（${subitem[1]}）`,
        text: subitem[2],
      });
      continue;
    }

    // A plain paragraph after a clause list starts a new item candidate.
    // Consecutive unmarked paragraphs are also separate candidates.
    const continuesExplicitItem = currentGroup?.kind === "explicit" && !isInsideClause;
    if (!currentGroup || isInsideClause || !continuesExplicitItem) {
      startGroup("implicit");
    }
    currentGroup.lines.push({ type: "plain", text: line });
    isInsideClause = false;
  }

  // Number paragraphs even when there is only one, so every card lines up the same way
  // (a one-paragraph article reads "1 …" like the first 項 of a longer one).
  const inferItems = !hasExplicitItem && groups.length > 0;
  // 十一、 and later labels are three characters wide; give the whole article the wider
  // number column so every 、 lines up.
  const clauseClass = groups.some((group) =>
    group.lines.some((entry) => entry.type === "clause" && entry.label.length > 2),
  )
    ? "flashcard-paragraph--clause flashcard-paragraph--clause-wide"
    : "flashcard-paragraph--clause";
  let inferredNumber = 0;

  return events
    .map((event) => {
      if (event.type === "spacer") {
        return '<span class="flashcard-paragraph-spacer" aria-hidden="true"></span>';
      }

      const group = event.value;
      const inferredLabel = inferItems ? String(++inferredNumber) : "";
      let firstContentRendered = false;
      const needsStandaloneLabel =
        inferredLabel && group.lines[0]?.type !== "plain";
      const standaloneLabel = needsStandaloneLabel
        ? `<span class="flashcard-paragraph flashcard-paragraph--item"><span class="flashcard-paragraph-number">${inferredLabel}</span><span class="flashcard-paragraph-content"></span></span>`
        : "";

      return standaloneLabel + group.lines
        .map((entry) => {
          if (entry.type === "clause") {
            return `<span class="flashcard-paragraph ${clauseClass}"><span class="flashcard-paragraph-number">${escapeHtml(entry.label)}</span><span class="flashcard-paragraph-content">${escapeHtml(entry.text)}</span></span>`;
          }

          if (entry.type === "subitem") {
            return `<span class="flashcard-paragraph flashcard-paragraph--subitem"><span class="flashcard-paragraph-number">${escapeHtml(entry.label)}</span><span class="flashcard-paragraph-content">${escapeHtml(entry.text)}</span></span>`;
          }

          if (entry.type === "item-content") {
            return `<span class="flashcard-paragraph flashcard-paragraph--item"><span class="flashcard-paragraph-number">${escapeHtml(group.label)}</span><span class="flashcard-paragraph-content">${escapeHtml(entry.text)}</span></span>`;
          }

          if (group.kind === "explicit") {
            return `<span class="flashcard-paragraph flashcard-paragraph--plain">${escapeHtml(entry.text)}</span>`;
          }

          if (inferredLabel && !firstContentRendered) {
            firstContentRendered = true;
            return `<span class="flashcard-paragraph flashcard-paragraph--item"><span class="flashcard-paragraph-number">${inferredLabel}</span><span class="flashcard-paragraph-content">${escapeHtml(entry.text)}</span></span>`;
          }

          return `<span class="flashcard-paragraph flashcard-paragraph--plain">${escapeHtml(entry.text)}</span>`;
        })
        .join("");
    })
    .join("");
}
