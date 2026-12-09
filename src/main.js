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
import existingQuestions from "./data/questions.json";
import laborStandardsQuestions from "./data/labor-standards-act.questions.generated.json";
import escapeRooms from "./data/escape-rooms.json";
import "./style.css";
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

// Preserve the original question records and load the generated Labor Standards Act bank.
// Older records have no format field, so infer single-choice from their four options.
const existingOptionExplanations = {
  "labor-standards-act-quiz-article-1-para-2": {
    B: "勞動條件即使經雙方同意，也不得低於《勞動基準法》所定最低標準。",
    C: "本法設定的是最低標準，勞雇雙方可以約定較有利的勞動條件。",
    D: "勞動條件由勞雇雙方議定，且不得低於本法最低標準，並非由雇主單方決定。",
  },
  "labor-standards-act-quiz-article-2-1": {
    A: "曾提供服務仍不足以符合第 2 條第 1 款；該款還要求受僱從事工作並獲致工資。",
    C: "是否屬於本法所稱勞工，應依第 2 條第 1 款的受僱、工作及工資要件判斷，不能只看契約名稱。",
    D: "第 2 條第 1 款包含獲致工資的要件，無償志願服務不符合該款定義。",
  },
};
const allQuestions = [
  ...existingQuestions.map((question) => ({
    ...question,
    optionExplanations:
      question.optionExplanations ?? existingOptionExplanations[question.id],
    legalBasis: question.legalBasis ?? [`勞動基準法${question.article}`],
    format:
      question.format ??
      (Array.isArray(question.options) && question.options.length === 4
        ? "single-choice"
        : "unknown"),
  })),
  ...laborStandardsQuestions,
];
// Keep interview records available for reading older local quiz history, while
// exposing only single-choice questions in the current quiz experience.
const questions = allQuestions.filter((question) => question.format === "single-choice");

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
  ...cards.filter(isFullArticleCard),
].filter(
  (card, index, source) =>
    source.findIndex(
      (candidate) =>
        candidate.id === card.id ||
        (candidate.lawId === card.lawId && candidate.article === card.article),
    ) === index,
);

const lawCards = laws
  .map((law, index) => {
    const cardCount = articleCards.filter((card) => card.lawId === law.id).length;
    const questionCount = questions.filter(
      (question) => question.lawId === law.id,
    ).length;

    return `
      <a class="law-card" href="#flashcards?law=${encodeURIComponent(law.id)}" aria-label="進入${escapeHtml(law.name)}字卡">
        <div class="law-card__top">
          <span class="law-card__number">${String(index + 1).padStart(2, "0")}</span>
          <span class="law-card__icon" aria-hidden="true">${["§", "↗", "✳", "◉", "▤", "⇄", "⌂"][index % 7]}</span>
        </div>
        <h3>${escapeHtml(law.name)}</h3>
        <div class="law-card__meta">
          <span>字卡 ${cardCount} 張</span>
          <span class="meta-dot" aria-hidden="true"></span>
          <span>題目 ${questionCount} 題</span>
        </div>
      </a>
    `;

  })
  .join("");

app.innerHTML = `
  <header class="site-header">
    <a class="brand" href="#top" aria-label="勞工法令互動學習平台首頁">
      <span class="brand__mark" aria-hidden="true">勞</span>
      <span class="brand__text">
        <strong>勞工法令互動學習平台</strong>
        <small>LABOR LAW LEARNING</small>
      </span>
    </a>
    <nav class="top-nav" aria-label="主要導覽">
      <a href="#laws">法令分類</a>
      <a href="#flashcards">字卡學習</a>
      <a href="#quiz">練習測驗</a>
      <a href="#escape">密室逃脫</a>
      <a href="#progress">學習進度</a>
    </nav>
    <span class="header-note"><span class="status-dot"></span> 個人學習空間</span>
  </header>

  <main id="top">
    <div id="homePage">
    <section class="hero page-shell" aria-labelledby="hero-title">
      <div class="hero__copy">
        <h1 class="hero__title" id="hero-title">讓複雜的法令，<br /><span>變得簡單好學。</span></h1>
        <p class="hero__description">
          從法條記憶到題目練習，用清楚的分類和短回合複習，建立自己的勞動法令知識。
        </p>
        <div class="hero__actions">
          <a class="button button--primary" href="#flashcards">
            開始字卡學習 <span aria-hidden="true">↓</span>
          </a>
          <a class="text-link" href="#study">看看學習方式 <span aria-hidden="true">↘</span></a>
        </div>
        <div class="hero__caption">
          <span class="caption-spark" aria-hidden="true">✳</span>
          先回想，再翻面。每天累積一點熟悉。
        </div>
      </div>

      <section class="progress-section progress-section--hero" id="progress" aria-labelledby="progress-title">
        <div class="progress-card progress-card--dashboard">
          <div class="progress-section__heading">
            <p class="section-kicker">YOUR LEARNING JOURNEY</p>
            <h2 id="progress-title">學習進度，從這裡開始累積。</h2>
            <p>完成字卡與練習後，這裡將呈現你的學習紀錄。</p>
          </div>
          <div id="learningDashboard"></div>
        </div>
      </section>
      <span class="hero__decoration hero__decoration--one" aria-hidden="true"></span>
      <span class="hero__decoration hero__decoration--two" aria-hidden="true"></span>
    </section>

    <section class="section page-shell" id="laws" aria-labelledby="laws-title">
      <div class="section-heading">
        <div>
          <p class="section-kicker">CHOOSE A LAW</p>
          <h2 id="laws-title">從哪一部法令開始？</h2>
          <p class="section-description">選擇想學習的分類，循序熟悉重要法規。</p>
        </div>
        <span class="section-count"><strong>${laws.length}</strong> 個學習分類</span>
      </div>
      <div class="law-grid">
        ${lawCards}
      </div>
    </section>

    <section class="section section--compact page-shell" aria-labelledby="escape-promo-title">
      <div class="escape-promo">
        <div class="escape-promo__copy">
          <span class="escape-promo__icon" aria-hidden="true">🔐</span>
          <div>
            <p class="section-kicker">NEW・ESCAPE ROOM</p>
            <h2 id="escape-promo-title">勞基法密室逃脫</h2>
            <p>你被鎖在辦公室裡了。用法條解決人資案件，找齊密碼才能離開。</p>
          </div>
        </div>
        <a class="button button--primary" href="#escape">進入密室 <span aria-hidden="true">→</span></a>
      </div>
    </section>

    <section class="section section--compact page-shell" id="study" aria-labelledby="study-title">
      <div class="section-heading">
        <div>
          <p class="section-kicker">YOUR STUDY TOOLS</p>
          <h2 id="study-title">選擇一種學習方式</h2>
          <p class="section-description">熟記、練習、回顧，逐步建立穩固的法令概念。</p>
        </div>
      </div>
      <div class="feature-grid">
        <article class="feature-card feature-card--featured">
          <span class="feature-icon feature-icon--orange" aria-hidden="true">↻</span>
          <div class="feature-card__body">
            <span class="feature-label">記憶練習</span>
            <h3>字卡學習</h3>
            <p>從問題開始回想，再查看法條依據與白話說明。</p>
          </div>
          <span class="coming-soon">即將推出</span>
        </article>
        <article class="feature-card">
          <span class="feature-icon feature-icon--peach" aria-hidden="true">✓</span>
          <div class="feature-card__body">
            <span class="feature-label">檢視理解</span>
            <h3>選擇題練習</h3>
            <p>透過四選一題目，檢查自己是否掌握法令重點。</p>
          </div>
          <span class="coming-soon">即將推出</span>
        </article>
        <article class="feature-card">
          <span class="feature-icon feature-icon--sand" aria-hidden="true">⤴</span>
          <div class="feature-card__body">
            <span class="feature-label">加強記憶</span>
            <h3>錯題複習</h3>
            <p>回顧答錯的題目，讓容易混淆的概念更清楚。</p>
          </div>
          <span class="coming-soon">即將推出</span>
        </article>
      </div>
    </section>

    </div>
    <section id="flashcardsPage" class="flashcards-page" hidden></section>
    <section id="quizPage" class="quiz-route" hidden></section>
    <section id="escapePage" class="escape-route" hidden></section>
  </main>

  <footer class="site-footer page-shell">
    <span>勞工法令互動學習平台</span>
    <span>以官方法規資料為學習依據・持續整理中</span>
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
  questions: allQuestions,
  cards: articleCards,
});
initQuiz({ root: quizPage, questions, historyQuestions: allQuestions });
initEscapeRoom({ root: escapePage, rooms: escapeRooms });

function updatePageRoute() {
  const showFlashcards = window.location.hash.startsWith("#flashcards");
  const showQuiz = window.location.hash.startsWith("#quiz");
  const showEscape = window.location.hash.startsWith("#escape");
  app.querySelector("#homePage").hidden = showFlashcards || showQuiz || showEscape;
  flashcardsPage.hidden = !showFlashcards;
  quizPage.hidden = !showQuiz;
  escapePage.hidden = !showEscape;

  if (showFlashcards) {
    const routeQuery = window.location.hash.split("?")[1] ?? "";
    const selectedLawId = new URLSearchParams(routeQuery).get("law");
    flashcardController.setLaw(selectedLawId);
    window.requestAnimationFrame(() => {
      flashcardsPage.scrollIntoView({ block: "start" });
    });
  } else if (showQuiz) {
    window.requestAnimationFrame(() => {
      quizPage.scrollIntoView({ block: "start" });
    });
  } else if (showEscape) {
    window.requestAnimationFrame(() => {
      escapePage.scrollIntoView({ block: "start" });
    });
  } else {
    dashboardController.refresh();
  }
}

window.addEventListener("hashchange", updatePageRoute);
updatePageRoute();
