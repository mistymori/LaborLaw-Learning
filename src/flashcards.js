import "./flashcards.css";
import { renderArticleParagraphs } from "./article-text.js";
import articleTopics from "./data/article-topics.json";

const FAVORITES_KEY = "labor-law-learning:favorites:v1";
// cardId → "known" | "review", set from the buttons under a flipped card.
const MASTERY_KEY = "labor-law-learning:flashcard-mastery:v1";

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

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function readFavorites() {
  const saved = readJson(FAVORITES_KEY, []);
  return new Set(Array.isArray(saved) ? saved : []);
}

function readMastery() {
  const saved = readJson(MASTERY_KEY, {});
  return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
}

function isFullArticleCard(card) {
  const type = card.cardType ?? card.type;
  const hasText =
    typeof card.articleText === "string" && card.articleText.trim().length > 0;
  const hasTitle =
    typeof card.articleTitle === "string" && card.articleTitle.trim().length > 0;

  if (type === "question" || type === "quiz") return false;
  if (["article", "full-article", "law-article"].includes(type)) {
    return hasText;
  }

  return hasText && hasTitle && !card.question && !card.answer;
}

// "labor-standards-act-article-84-1" → "84-1"
const articleNumber = (card) => card.id.split("-article-")[1] ?? "";
const topicOf = (card) => articleTopics[card.lawId]?.[articleNumber(card)] ?? "";

// Everyday words people search with, mapped to the wording the statutes use.
const SEARCH_ALIASES = {
  特休: ["特別休假"],
  加班: ["延長工作時間", "延長工時", "加班"],
  年終: ["年終", "獎金"],
  勞保: ["勞工保險"],
  勞退: ["勞工退休金", "退休金"],
  職災: ["職業災害"],
  競業: ["競業禁止"],
  例休: ["例假", "休息日"],
  解僱: ["終止契約", "終止勞動契約"],
  開除: ["終止契約", "終止勞動契約"],
  離職: ["終止契約", "終止勞動契約", "離職"],
  薪水: ["工資"],
  薪資: ["工資"],
  工時: ["工作時間"],
  罷工: ["罷工"],
};

const normalize = (text) => String(text ?? "").replace(/\s+/g, "").toLowerCase();

export function initFlashcards({ root, laws, cards }) {
  const articleCards = cards.filter(isFullArticleCard);
  const state = {
    lawId: "all",
    onlyFavorites: false,
    onlyUnlearned: false,
    query: "",
    listOpen: false,
    favoriteIds: readFavorites(),
    mastery: readMastery(),
    currentIndex: 0,
    isFlipped: false,
  };

  root.innerHTML = `
    <section class="study-page page-shell" aria-labelledby="study-title">
      <a class="study-back-link" href="#top"><span aria-hidden="true">←</span> 返回首頁</a>
      <div class="study-heading">
        <div>
          <p class="section-kicker">法條字卡</p>
          <h1 id="study-title">翻一張，記一條</h1>
          <p class="section-description">看著主旨，先在心裡說出答案，再翻面對照原文。</p>
        </div>
        <div class="study-total" id="studyTotal" aria-live="polite"></div>
      </div>

      <div class="study-filters">
        <label class="filter-label" for="lawFilter">選擇法令分類</label>
        <select id="lawFilter" class="law-filter">
          <option value="all">全部法令</option>
          ${laws.map((law) => `<option value="${escapeHtml(law.id)}">${escapeHtml(law.name)}</option>`).join("")}
        </select>
        <div class="study-filter-toggles">
          <button class="favorite-filter" id="unlearnedFilter" type="button" aria-pressed="false" data-action="toggle-unlearned">
            <span aria-hidden="true">◎</span>
            <span>只看還沒記住</span>
          </button>
          <button class="favorite-filter" id="favoriteFilter" type="button" aria-pressed="false" data-action="toggle-favorites">
            <span aria-hidden="true">☆</span>
            <span>只看收藏</span>
            <span class="favorite-filter__count" id="favoriteCount">0</span>
          </button>
        </div>
      </div>

      <div class="study-progress-row">
        <span id="knownLabel" aria-live="polite"></span>
        <div class="study-progress-track" role="progressbar" aria-label="已記住的字卡" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0">
          <span id="studyProgressBar"></span>
        </div>
        <span id="reviewLabel"></span>
      </div>

      <div class="flashcard-list-block" id="flashcardListBlock">
        <div class="flashcard-list-heading">
          <label class="flashcard-search">
            <span aria-hidden="true">⌕</span>
            <input id="flashcardSearch" type="search" placeholder="搜尋：特休、資遣、38…" aria-label="搜尋條號或關鍵字" />
          </label>
          <button class="flashcard-list-toggle" type="button" data-action="toggle-list" aria-expanded="false" aria-controls="flashcardList">
            <span id="flashcardListCount"></span> <span class="flashcard-list-toggle__label">展開條號清單</span>
          </button>
        </div>
        <div id="flashcardList" class="flashcard-list" hidden></div>
      </div>
      <div id="flashcardContent"></div>
    </section>
  `;

  const lawFilter = root.querySelector("#lawFilter");
  const searchInput = root.querySelector("#flashcardSearch");
  const content = root.querySelector("#flashcardContent");

  function matchesQuery(card) {
    const query = normalize(state.query);
    if (!query) return true;
    const terms = [query, ...(SEARCH_ALIASES[query] ?? []).map(normalize)];
    const number = articleNumber(card);
    // A bare number matches the article number exactly ("38" finds 第 38 條, not 第 138 條).
    if (/^\d+(-\d+)?$/.test(query)) return number === query;
    const haystack = normalize(`${topicOf(card)} ${card.article} ${card.articleText}`);
    return terms.some((term) => haystack.includes(term));
  }

  // Cards of the chosen law, before the search and the two toggles narrow them.
  const lawCards = () => articleCards.filter((card) => state.lawId === "all" || card.lawId === state.lawId);

  function getVisibleCards() {
    return lawCards().filter((card) =>
      (!state.onlyFavorites || state.favoriteIds.has(card.id)) &&
      (!state.onlyUnlearned || state.mastery[card.id] !== "known") &&
      matchesQuery(card));
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 若瀏覽器不允許 localStorage，紀錄仍會保留在目前頁面的狀態中。
    }
  }

  function renderList(visibleCards) {
    return visibleCards
      .map((item, index) => {
        const status = state.mastery[item.id];
        const topic = topicOf(item);
        return `
        <button class="flashcard-list-item ${status ? `is-${status}` : ""}" type="button" data-action="select-card" data-card-index="${index}" aria-current="${index === state.currentIndex}">
          <span class="flashcard-list-item__article">${escapeHtml(item.lawName)}${status === "known" ? ' <b aria-label="已記住">✓</b>' : status === "review" ? ' <b aria-label="再複習">↻</b>' : ""}</span>
          <span class="flashcard-list-item__question">${escapeHtml(item.article)}${topic ? `｜${escapeHtml(topic)}` : ""}</span>
        </button>`;
      })
      .join("");
  }

  function render() {
    const visibleCards = getVisibleCards();
    if (state.currentIndex >= visibleCards.length) state.currentIndex = Math.max(0, visibleCards.length - 1);
    const card = visibleCards[state.currentIndex] ?? null;
    const total = visibleCards.length;
    const current = card ? state.currentIndex + 1 : 0;

    // Progress counts the whole law (or all laws), not just the filtered view.
    const scope = lawCards();
    const known = scope.filter((item) => state.mastery[item.id] === "known").length;
    const toReview = scope.filter((item) => state.mastery[item.id] === "review").length;
    root.querySelector("#knownLabel").innerHTML = `已記住 <strong>${known}</strong>／${scope.length}`;
    root.querySelector("#reviewLabel").textContent = toReview ? `再複習 ${toReview} 張` : "";
    const progressbar = root.querySelector('[role="progressbar"]');
    progressbar.setAttribute("aria-valuemax", String(scope.length));
    progressbar.setAttribute("aria-valuenow", String(known));
    root.querySelector("#studyProgressBar").style.width = `${scope.length ? (known / scope.length) * 100 : 0}%`;

    root.querySelector("#studyTotal").textContent = `共 ${total} 張`;
    root.querySelector("#favoriteCount").textContent = String(articleCards.filter((item) => state.favoriteIds.has(item.id)).length);
    for (const [id, on, icon] of [["#favoriteFilter", state.onlyFavorites, state.onlyFavorites ? "★" : "☆"], ["#unlearnedFilter", state.onlyUnlearned, state.onlyUnlearned ? "◉" : "◎"]]) {
      const button = root.querySelector(id);
      button.setAttribute("aria-pressed", String(on));
      button.querySelector("[aria-hidden]").textContent = icon;
    }

    // The list stays folded unless opened, or while a search is narrowing it.
    const listOpen = state.listOpen || Boolean(state.query);
    const list = root.querySelector("#flashcardList");
    list.hidden = !listOpen;
    list.innerHTML = listOpen ? renderList(visibleCards) : "";
    const toggle = root.querySelector('[data-action="toggle-list"]');
    toggle.setAttribute("aria-expanded", String(listOpen));
    toggle.querySelector(".flashcard-list-toggle__label").textContent = listOpen ? "收起清單" : "展開條號清單";
    root.querySelector("#flashcardListCount").textContent = `${total} 張`;

    if (!card) {
      const message = state.query
        ? `找不到「${state.query}」相關的條文，換個關鍵字試試。`
        : state.onlyUnlearned
          ? "這個分類的字卡你都記住了！"
          : state.onlyFavorites
            ? "目前沒有已收藏的整條法規字卡。"
            : "這個法令分類目前沒有整條法規字卡。";
      content.innerHTML = `
        <div class="study-empty">
          <span class="study-empty__icon" aria-hidden="true">${state.onlyUnlearned && !state.query ? "✓" : "§"}</span>
          <h2>沒有符合條件的字卡</h2>
          <p>${escapeHtml(message)}</p>
          <button class="button button--primary" type="button" data-action="show-all">瀏覽全部字卡</button>
        </div>
      `;
      return;
    }

    const isFavorite = state.favoriteIds.has(card.id);
    const status = state.mastery[card.id];
    const topic = topicOf(card);
    // A stamp on both faces, so a remembered card is obvious the moment it comes round again.
    const stamp = status === "known"
      ? '<span class="flashcard-stamp is-known">✓ 已記住</span>'
      : status === "review" ? '<span class="flashcard-stamp is-review">↻ 再複習</span>' : "";
    const lawName = laws.find((law) => law.id === card.lawId)?.name ?? card.lawName;

    content.innerHTML = `
      <article class="study-card-area">
        <div class="study-card-topline">
          <span class="study-card-law">${escapeHtml(lawName)} <span aria-hidden="true">/</span> ${escapeHtml(card.article)}
            ${status === "known" ? '<span class="study-card-status is-known">已記住</span>' : status === "review" ? '<span class="study-card-status is-review">再複習</span>' : ""}</span>
          <button
            class="favorite-button ${isFavorite ? "is-favorite" : ""}"
            type="button"
            data-action="toggle-favorite"
            aria-pressed="${isFavorite}"
            aria-label="${isFavorite ? "取消收藏" : "收藏這張字卡"}"
          >
            <span aria-hidden="true">${isFavorite ? "★" : "☆"}</span>
            <span>${isFavorite ? "已收藏" : "收藏字卡"}</span>
          </button>
        </div>

        <div class="flashcard-row">
        <button class="side-nav side-nav--prev" type="button" data-action="previous" aria-label="上一條" ${current <= 1 ? "disabled" : ""}>←</button>
        <button
          class="flashcard-stage ${state.isFlipped ? "is-flipped" : ""} ${status ? `is-${status}` : ""}"
          type="button"
          data-action="flip"
          aria-pressed="${state.isFlipped}"
          aria-label="${escapeHtml(lawName)} ${escapeHtml(card.article)}${topic ? ` ${escapeHtml(topic)}` : ""}，點擊翻面閱讀法條原文"
        >
          <span class="flashcard-stage__inner">
            <span class="flashcard-face flashcard-face--front" aria-hidden="${state.isFlipped}">
              ${stamp}
              <span class="flashcard-law-name">${escapeHtml(lawName)}</span>
              <span class="flashcard-article">${escapeHtml(card.article)}</span>
              ${topic ? `<span class="flashcard-topic">${escapeHtml(topic)}</span>
              <span class="flashcard-recall">先想想這條規定了什麼，再翻面對答案</span>` : ""}
            </span>
            <span class="flashcard-face flashcard-face--back" aria-hidden="${!state.isFlipped}">
              ${stamp}
              <span class="flashcard-face__top">
                <span class="flashcard-index">${topic ? escapeHtml(topic) : `ANSWER ${String(current).padStart(2, "0")}`}</span>
              </span>
              <span class="flashcard-article-text">${renderArticleParagraphs(card.articleText)}</span>
              <span class="flashcard-flip-hint"><span aria-hidden="true">↻</span> 點擊卡片返回提示</span>
            </span>
          </span>
        </button>
        <button class="side-nav side-nav--next" type="button" data-action="next" aria-label="下一條" ${current >= total ? "disabled" : ""}>→</button>
        </div>

        <div class="mastery-row ${state.isFlipped ? "is-visible" : ""}">
          <span class="mastery-row__ask">${state.isFlipped ? "剛剛有想起來嗎？" : "翻面對完答案，再標記有沒有記住"}</span>
          <button class="mastery-button mastery-button--review ${status === "review" ? "is-active" : ""}" type="button" data-action="mark" data-status="review">↻ 再複習</button>
          <button class="mastery-button mastery-button--known ${status === "known" ? "is-active" : ""}" type="button" data-action="mark" data-status="known">✓ 記住了</button>
        </div>

        <div class="study-card-footer">
          <a class="source-link" href="${escapeHtml(card.sourceUrl)}" target="_blank" rel="noopener noreferrer">
            查看官方法規來源 <span aria-hidden="true">↗</span>
          </a>
          <span>法規版本：${escapeHtml(card.lawVersion)}</span>
        </div>

        <div class="study-card-controls" aria-label="字卡導覽">
          <button class="control-button control-button--secondary" type="button" data-action="previous" ${current <= 1 ? "disabled" : ""}>
            <span aria-hidden="true">←</span> 上一條
          </button>
          <span class="control-progress">${current} <i>/</i> ${total}</span>
          <button class="control-button control-button--primary" type="button" data-action="next" ${current >= total ? "disabled" : ""}>
            下一條 <span aria-hidden="true">→</span>
          </button>
        </div>
      </article>
    `;
  }

  let toastTimer = null;
  function showToast(message, kind) {
    let toast = root.querySelector(".mastery-toast");
    if (!toast) {
      toast = document.createElement("p");
      toast.className = "mastery-toast";
      toast.setAttribute("role", "status");
      root.append(toast);
    }
    toast.textContent = message;
    toast.className = `mastery-toast is-${kind} is-visible`;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2200);
  }

  function resetPosition() {
    state.currentIndex = 0;
    state.isFlipped = false;
  }

  lawFilter.addEventListener("change", () => {
    state.lawId = lawFilter.value;
    resetPosition();
    render();
  });

  searchInput.addEventListener("input", () => {
    state.query = searchInput.value.trim();
    resetPosition();
    render();
  });

  root.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    const action = target?.dataset.action;
    if (!action) return;

    if (action === "flip") {
      state.isFlipped = !state.isFlipped;
      const stage = content.querySelector(".flashcard-stage");
      stage.classList.toggle("is-flipped", state.isFlipped);
      stage.setAttribute("aria-pressed", String(state.isFlipped));
      stage.querySelector(".flashcard-face--front").setAttribute("aria-hidden", String(state.isFlipped));
      stage.querySelector(".flashcard-face--back").setAttribute("aria-hidden", String(!state.isFlipped));
      const mastery = content.querySelector(".mastery-row");
      mastery.querySelector(".mastery-row__ask").textContent = state.isFlipped ? "剛剛有想起來嗎？" : "翻面對完答案，再標記有沒有記住";
      mastery.classList.toggle("is-visible", state.isFlipped);
      return;
    } else if (action === "mark") {
      const visible = getVisibleCards();
      const card = visible[state.currentIndex];
      if (!card) return;
      state.mastery[card.id] = target.dataset.status;
      save(MASTERY_KEY, state.mastery);
      const scope = lawCards();
      const known = scope.filter((item) => state.mastery[item.id] === "known").length;
      showToast(target.dataset.status === "known"
        ? `✓ ${card.article}記住了・已記住 ${known}／${scope.length}`
        : `↻ ${card.article}放進再複習`, target.dataset.status);
      state.isFlipped = false;
      // Move on. In "還沒記住" view a card marked known drops out, so the same index is already the next card.
      const dropsOut = state.onlyUnlearned && target.dataset.status === "known";
      if (!dropsOut && state.currentIndex < visible.length - 1) state.currentIndex += 1;
    } else if (action === "select-card") {
      const selectedIndex = Number(target.dataset.cardIndex);
      if (Number.isInteger(selectedIndex) && selectedIndex >= 0 && selectedIndex < getVisibleCards().length) {
        state.currentIndex = selectedIndex;
        state.isFlipped = false;
      }
    } else if (action === "toggle-favorite") {
      const card = getVisibleCards()[state.currentIndex];
      if (!card) return;
      if (state.favoriteIds.has(card.id)) state.favoriteIds.delete(card.id);
      else state.favoriteIds.add(card.id);
      save(FAVORITES_KEY, [...state.favoriteIds]);
    } else if (action === "toggle-favorites") {
      state.onlyFavorites = !state.onlyFavorites;
      resetPosition();
    } else if (action === "toggle-unlearned") {
      state.onlyUnlearned = !state.onlyUnlearned;
      resetPosition();
    } else if (action === "toggle-list") {
      state.listOpen = !(state.listOpen || Boolean(state.query));
      if (!state.listOpen && state.query) {
        state.query = "";
        searchInput.value = "";
      }
    } else if (action === "previous" && state.currentIndex > 0) {
      state.currentIndex -= 1;
      state.isFlipped = false;
    } else if (action === "next" && state.currentIndex < getVisibleCards().length - 1) {
      state.currentIndex += 1;
      state.isFlipped = false;
    } else if (action === "show-all") {
      state.onlyFavorites = false;
      state.onlyUnlearned = false;
      state.query = "";
      searchInput.value = "";
      resetPosition();
    } else {
      return;
    }

    render();
  });

  // Phones: swipe the card left / right for the next / previous article.
  let touchStart = null;
  content.addEventListener("touchstart", (event) => {
    if (!event.target.closest(".flashcard-stage")) return;
    touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }, { passive: true });
  content.addEventListener("touchend", (event) => {
    if (!touchStart) return;
    const dx = event.changedTouches[0].clientX - touchStart.x;
    const dy = event.changedTouches[0].clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    content.querySelector(`.study-card-controls [data-action="${dx < 0 ? "next" : "previous"}"]:not(:disabled)`)?.click();
  });

  render();

  return {
    // Open a law's deck; with cardId, jump straight to that article's card.
    // Returns true when the requested card was found.
    setLaw(lawId, cardId = null) {
      state.lawId = laws.some((law) => law.id === lawId) ? lawId : "all";
      lawFilter.value = state.lawId;
      resetPosition();
      let found = false;
      if (cardId) {
        state.onlyFavorites = false;
        state.onlyUnlearned = false;
        state.query = "";
        searchInput.value = "";
        const index = getVisibleCards().findIndex((card) => card.id === cardId);
        if (index >= 0) {
          state.currentIndex = index;
          found = true;
        }
      }
      render();
      return found;
    },
  };
}
