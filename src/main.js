import laws from "./data/laws.json";
import cards from "./data/cards.json";
import generatedLawCards from "./data/labor-standards-act.generated.json";
import generatedSafetyLawCards from "./data/occupational-safety-and-health-act.generated.json";
import generatedPensionLawCards from "./data/labor-pension-act.generated.json";
import generatedUnionLawCards from "./data/labor-union-act.generated.json";
import generatedCollectiveAgreementLawCards from "./data/collective-agreement-act.generated.json";
import generatedLaborDisputeLawCards from "./data/act-for-settlement-of-labor-management-disputes.generated.json";
import generatedLaborInsuranceLawCards from "./data/labor-insurance-act.generated.json";
import generatedEmployeeWelfareFundLawCards from "./data/employee-welfare-fund-act.generated.json";
import generatedLaborIncidentLawCards from "./data/labor-incident-act.generated.json";
import laborStandardsQuestions from "./data/labor-standards-act.questions.generated.json";
import escapeRooms from "./data/escape-rooms.json";
import escapeGuard from "./data/escape-guard.json";
import "./style.css";
import "./home.css";
import { initFlashcards } from "./flashcards.js";
import { initQuiz } from "./quiz.js";
import { initDashboard } from "./dashboard.js";
import { initEscapeRoom } from "./escape.js";

const app = document.querySelector("#app");

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[character];
  });

const isFullArticleCard = (card) =>
  card.cardType === "article" &&
  typeof card.articleText === "string" &&
  card.articleText.trim().length > 0;

// Interview records stay in the list so older local quiz history can still be read,
// but only single-choice questions appear in the quiz itself.
const allQuestions = laborStandardsQuestions;
const questions = allQuestions.filter((question) => ["single-choice", "multi-choice"].includes(question.format));

// Prefer the XML-generated records while preserving the original cards.json.
const articleCards = [
  ...generatedLawCards,
  ...generatedSafetyLawCards,
  ...generatedPensionLawCards,
  ...generatedUnionLawCards,
  ...generatedCollectiveAgreementLawCards,
  ...generatedLaborDisputeLawCards,
  ...generatedLaborInsuranceLawCards,
  ...generatedEmployeeWelfareFundLawCards,
  ...generatedLaborIncidentLawCards,
  ...cards.filter(isFullArticleCard),
].filter(
  (card, index, source) =>
    source.findIndex(
      (candidate) =>
        candidate.id === card.id ||
        (candidate.lawId === card.lawId && candidate.article === card.article),
    ) === index,
);

const lawRows = laws
  .map((law) => {
    const cardCount = articleCards.filter((card) => card.lawId === law.id).length;
    const note = law.id === "labor-standards-act"
      ? '<mark class="toc-row__mark">人人必懂！</mark>'
        : "";

    return `
      <li>
        <a class="toc-row" href="#flashcards?law=${encodeURIComponent(law.id)}" aria-label="進入${escapeHtml(law.name)}字卡，共 ${cardCount} 條">
          <span class="toc-row__name">${escapeHtml(law.name)}${note}</span>
          <span class="toc-row__dots" aria-hidden="true"></span>
          <span class="toc-row__count">${cardCount} 條</span>
        </a>
      </li>
    `;
  })
  .join("");

const totalArticles = articleCards.length;

// Exam-favourite pairs that are easy to mix up. Each note links to the law it quotes.
const LSA = "labor-standards-act";
const PENSION = "labor-pension-act";
const cardLink = (lawId, articleNumber, label) => ({
  href: `#flashcards?law=${lawId}&card=${lawId}-article-${articleNumber}`,
  label,
});

// Exam-favourite pairs that are easy to mix up. Each note links to the exact article cards it quotes.
const confusingPairs = [
  {
    color: "yellow",
    title: "第 11 條 vs. 第 12 條",
    body: "11 條是資遣：要預告、要給資遣費。12 條是懲戒解僱：不經預告，依第 18 條也不給資遣費。",
    links: [cardLink(LSA, 11, "勞基法第 11 條"), cardLink(LSA, 12, "第 12 條"), cardLink(LSA, 18, "第 18 條")],
  },
  {
    color: "pink",
    title: "舊制 vs. 新制資遣費",
    body: "舊制每滿 1 年給 1 個月平均工資（勞基法第 17 條）；新制每滿 1 年給 1/2 個月，最高 6 個月（勞退條例第 12 條）。",
    links: [cardLink(LSA, 17, "勞基法第 17 條"), cardLink(PENSION, 12, "勞退條例第 12 條")],
  },
  {
    color: "mint",
    title: "曠工 3 日 vs. 6 日",
    body: "「繼續」曠工 3 日，或「一個月內」曠工達 6 日，雇主才得依第 12 條不經預告終止契約。",
    links: [cardLink(LSA, 12, "勞基法第 12 條")],
  },
  {
    color: "blue",
    title: "預告期間 10／20／30 日",
    body: "年資 3 個月以上未滿 1 年：10 日；1 年以上未滿 3 年：20 日；3 年以上：30 日（第 16 條）。",
    links: [cardLink(LSA, 16, "勞基法第 16 條")],
  },
  {
    color: "yellow",
    title: "平均工資 ≠ 月薪",
    body: "平均工資是事由發生當日前 6 個月內的工資總額，除以該期間的總日數（第 2 條第 4 款）。",
    links: [cardLink(LSA, 2, "勞基法第 2 條")],
  },
];

// Fail loudly during development if a note points at a card that does not exist.
const knownCardIds = new Set(articleCards.map((card) => card.id));
for (const note of confusingPairs) {
  for (const link of note.links) {
    const cardId = new URLSearchParams(link.href.split("?")[1]).get("card");
    if (!knownCardIds.has(cardId)) console.warn(`Sticky note links to a missing card: ${cardId}`);
  }
}

const stickyNotes = confusingPairs
  .map((note) => `
    <article class="sticky sticky--${note.color}">
      <h3>${escapeHtml(note.title)}</h3>
      <p>${escapeHtml(note.body)}</p>
      <p class="sticky__links">翻條文：${note.links
        .map((link) => `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`)
        .join("<span aria-hidden=\"true\">・</span>")}</p>
    </article>
  `)
  .join("");

app.innerHTML = `
  <header class="site-header">
    <a class="brand" href="#top" aria-label="條條記首頁">
      <span class="brand__mark" aria-hidden="true">
        <svg viewBox="0 0 48 48" focusable="false">
          <rect x="7" y="4" width="34" height="40" rx="6" fill="#F5A45D" />
          <rect x="7" y="4" width="7" height="40" rx="3" fill="#E08A3F" />
          <g fill="#FFF3E6"><rect x="18" y="13" width="17" height="2.6" rx="1.3" /><rect x="18" y="20" width="17" height="2.6" rx="1.3" /><rect x="18" y="27" width="11" height="2.6" rx="1.3" /></g>
          <path d="M31 4 h6 v15 l-3 -2.6 l-3 2.6 z" fill="#D9473B" />
        </svg>
      </span>
      <span class="brand__text">
        <strong>條條記</strong>
        <small>勞動法令學習筆記</small>
      </span>
    </a>
    <nav class="top-nav" aria-label="主要導覽">
      <a href="#laws">法令目錄</a>
      <a href="#flashcards">字卡學習</a>
      <a href="#quiz">練習測驗</a>
      <a href="#escape">密室逃脫</a>
    </nav>
  </header>

  <main id="top">
    <div id="homePage" class="desk">
    <section class="desk-hero page-shell" aria-labelledby="hero-title">
      <div class="desk-hero__copy">
        <p class="handnote">今天也有乖乖背法條 <span class="handnote__check" aria-hidden="true">✓</span></p>
        <h1 class="desk-hero__title" id="hero-title">我的勞動法令<span class="highlight">筆記</span></h1>
        <p class="desk-hero__story">
          當我發現勞動法令條文又多又像，讀了又忘……
          所以我把全國法規資料庫的原文整理成字卡、練習題，還有一間要靠法條才逃得出去的辦公室。
        </p>
        <p class="desk-hero__facts">
          <span><strong>${laws.length}</strong> 部法令</span>
          <span><strong>${totalArticles}</strong> 條條文</span>
          <span><strong>${questions.length}</strong> 道練習題</span>
        </p>
        <div class="desk-hero__actions">
          <a class="button button--primary" href="#quiz">做一回練習題</a>
          <a class="button button--paper" href="#flashcards">翻開字卡</a>
        </div>
        <a class="desk-hero__escape" href="#escape">或者，直接挑戰密室逃脫「最後一個下班的人」<span aria-hidden="true">→</span></a>
      </div>

      <div class="notebook" id="laws" aria-labelledby="laws-title">
        <span class="notebook__clip" aria-hidden="true"></span>
        <h2 class="notebook__title" id="laws-title">目錄</h2>
        <ol class="toc">${lawRows}</ol>
        <aside class="sticky sticky--yellow sticky--pinned">
          點法令名稱，就能直接翻到那一部的字卡！
        </aside>
      </div>
    </section>

    <section class="section page-shell" aria-labelledby="confusing-title">
      <div class="section-heading section-heading--desk">
        <h2 id="confusing-title"><span class="highlight">最容易搞混</span>的 5 組觀念</h2>
        <p class="section-description">讀到第三遍還是會混在一起的，我都寫成便利貼貼在這裡。</p>
      </div>
      <div class="sticky-board">${stickyNotes}</div>
    </section>

    <section class="section page-shell" aria-labelledby="study-title">
      <div class="section-heading section-heading--desk">
        <h2 id="study-title">三種讀法</h2>
        <p class="section-description">先背、再練、最後實戰。</p>
      </div>
      <div class="method-grid">
        <a class="index-card" href="#flashcards">
          <span class="index-card__step">先背</span>
          <h3>法條字卡</h3>
          <p>正面只看法令和條號，先在心裡回想，再翻面對照原文。可以收藏難記的條文。</p>
          <span class="index-card__go">翻開字卡 →</span>
        </a>
        <a class="index-card" href="#quiz">
          <span class="index-card__step">再練</span>
          <h3>練習測驗</h3>
          <p>依難度和題型挑題，每個選項都有解說，答錯的題目可以回頭複習。</p>
          <span class="index-card__go">開始練習 →</span>
        </a>
        <a class="index-card index-card--night" href="#escape">
          <span class="door-lock" aria-hidden="true">
            <span class="door-lock__screen"><i></i><i></i><i></i><i></i></span>
            <span class="door-lock__keys">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "✱", "0", "#"].map((key) => `<b>${key}</b>`).join("")}</span>
            <span class="door-lock__led"></span>
            <span class="door-lock__handle"></span>
          </span>
          <span class="index-card__step">實戰・密室逃脫</span>
          <h3>最後一個下班的人</h3>
          <p>加班到晚上九點，大門自動上鎖，警衛又剛好去買晚餐。用法條解決人資案件，湊齊警衛的電話號碼，才能下班。</p>
          <span class="index-card__go">進入密室 →</span>
        </a>
      </div>
    </section>

    <section class="section page-shell" id="progress" aria-labelledby="progress-title" hidden>
      <div class="section-heading section-heading--desk">
        <h2 id="progress-title">我的讀書紀錄</h2>
        <p class="section-description">紀錄只存在這台裝置的瀏覽器裡。</p>
      </div>
      <div id="learningDashboard"></div>
    </section>

    </div>
    <section id="flashcardsPage" class="flashcards-page" hidden></section>
    <section id="quizPage" class="quiz-route" hidden></section>
    <section id="escapePage" class="escape-route" hidden></section>
  </main>

  <footer class="site-footer page-shell">
    <span>由一位從職安轉人資的學習者整理・最後更新 2026 年 12 月</span>
    <span>條文來源：<a class="source-link" href="https://law.moj.gov.tw/" target="_blank" rel="noopener noreferrer">全國法規資料庫</a></span>
  </footer>
`;


const flashcardsPage = app.querySelector("#flashcardsPage");
const quizPage = app.querySelector("#quizPage");
const escapePage = app.querySelector("#escapePage");
const flashcardController = initFlashcards({
  root: flashcardsPage,
  laws,
  cards: articleCards,
});
const dashboardController = initDashboard({
  root: app.querySelector("#learningDashboard"),
  onHasRecords: (hasRecords) => {
    app.querySelector("#progress").hidden = !hasRecords;
  },
  questions: allQuestions,
  cards: articleCards,
});
initQuiz({ root: quizPage, questions, historyQuestions: allQuestions });
const escapeController = initEscapeRoom({ root: escapePage, rooms: escapeRooms, guard: escapeGuard });

let lastRoute = "";
function updatePageRoute() {
  const previousRoute = lastRoute;
  lastRoute = window.location.hash;
  const showFlashcards = window.location.hash.startsWith("#flashcards");
  const showQuiz = window.location.hash.startsWith("#quiz");
  const showEscape = window.location.hash.startsWith("#escape");
  app.querySelector("#homePage").hidden = showFlashcards || showQuiz || showEscape;
  flashcardsPage.hidden = !showFlashcards;
  quizPage.hidden = !showQuiz;
  escapePage.hidden = !showEscape;
  document.body.classList.toggle("escape-mode", showEscape);
  // Mark the nav link of the page being shown (the home page marks none).
  const currentRoute = showFlashcards ? "#flashcards" : showQuiz ? "#quiz" : showEscape ? "#escape" : null;
  for (const link of app.querySelectorAll(".top-nav a")) {
    if (link.getAttribute("href") === currentRoute) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }

  if (showFlashcards) {
    const routeQuery = window.location.hash.split("?")[1] ?? "";
    const routeParams = new URLSearchParams(routeQuery);
    const openedCard = flashcardController.setLaw(routeParams.get("law"), routeParams.get("card"));
    // Opened from the escape room: the back link returns to the game, not the home page.
    const backLink = flashcardsPage.querySelector(".study-back-link");
    const fromEscape = routeParams.get("from") === "escape";
    const fromQuiz = routeParams.get("from") === "quiz";
    backLink.href = fromEscape ? "#escape?resume" : fromQuiz ? "#quiz" : "#top";
    backLink.innerHTML = `<span aria-hidden="true">←</span> ${fromEscape ? "回到密室" : fromQuiz ? "回到測驗" : "返回首頁"}`;
    backLink.classList.toggle("is-escape", fromEscape);
    // The page scrolls to the card, so also float a return button in the lower left.
    let floatingReturn = flashcardsPage.querySelector(".escape-return");
    if ((fromEscape || fromQuiz) && !floatingReturn) {
      floatingReturn = document.createElement("a");
      floatingReturn.className = "escape-return";
      flashcardsPage.append(floatingReturn);
    }
    if (floatingReturn) {
      floatingReturn.hidden = !(fromEscape || fromQuiz);
      floatingReturn.href = fromEscape ? "#escape?resume" : "#quiz";
      floatingReturn.innerHTML = `<span aria-hidden="true">←</span> ${fromEscape ? "回到密室" : "回到測驗"}`;
      floatingReturn.classList.toggle("escape-return--quiz", fromQuiz);
    }
    flashcardsPage.classList.toggle("has-floating-return", fromEscape || fromQuiz);
    window.requestAnimationFrame(() => {
      // A link to one article lands on the card itself, not the top of the deck.
      const target = openedCard ? flashcardsPage.querySelector("#flashcardContent") : flashcardsPage;
      const floating = flashcardsPage.querySelector(".escape-return:not([hidden])");
      // Jump instantly when the floating button is up, so its overlap can be measured.
      target.scrollIntoView({ block: "start", behavior: floating ? "instant" : "smooth" });
      // Keep the card's own prev/next buttons clear of the floating return button.
      const controls = flashcardsPage.querySelector(".study-card-controls");
      if (openedCard && floating && controls) {
        const overlap = controls.getBoundingClientRect().bottom - floating.getBoundingClientRect().top + 10;
        if (overlap > 0) window.scrollBy({ top: overlap, behavior: "instant" });
      }
    });
  } else if (showQuiz) {
    window.requestAnimationFrame(() => {
      // Coming back from a flashcard: land on the question card, not the page top.
      const cameFromCard = previousRoute.startsWith("#flashcards") && previousRoute.includes("from=quiz");
      const target = cameFromCard ? quizPage.querySelector(".quiz-card") ?? quizPage : quizPage;
      target.scrollIntoView({ block: "start" });
    });
  } else if (showEscape) {
    if (window.location.hash.startsWith("#escape?resume")) escapeController.resume();
    else escapeController.showMap();
    window.requestAnimationFrame(() => {
      escapePage.scrollIntoView({ block: "start" });
    });
  } else {
    dashboardController.refresh();
  }
}

window.addEventListener("hashchange", updatePageRoute);
updatePageRoute();
