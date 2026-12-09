const QUIZ_STORAGE_KEY = "labor-law-learning:quiz-progress:v1";
const FAVORITES_STORAGE_KEY = "labor-law-learning:favorites:v1";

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

function readJsonFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { available: true, value: fallback };
    return { available: true, value: JSON.parse(raw) };
  } catch {
    return { available: false, value: fallback };
  }
}

function getUniqueSessions(quizData) {
  const byId = new Map();
  const history = Array.isArray(quizData?.history) ? quizData.history : [];
  const paused = Array.isArray(quizData?.pausedSessions)
    ? quizData.pausedSessions
    : [];

  // Keep one record per session ID. currentSession is visited last so its
  // latest saved answers win if it also appears in history.
  for (const session of [...history, ...paused, quizData?.currentSession]) {
    if (session && typeof session.id === "string" && session.id.length > 0) {
      byId.set(session.id, session);
    }
  }

  return [...byId.values()];
}

function createSessionMetrics(session, questionById) {
  const questionIds = Array.isArray(session?.questionIds)
    ? [...new Set(session.questionIds)]
    : [];
  let attempts = 0;
  let correct = 0;
  let hasSingleChoice = false;

  for (const questionId of questionIds) {
    const question = questionById.get(questionId);
    if (question?.format !== "single-choice" && question?.format !== "multi-choice") continue;
    hasSingleChoice = true;

    const answer = session.answers?.[questionId];
    if (!answer || typeof answer.isCorrect !== "boolean") continue;

    attempts += 1;
    if (answer.isCorrect) correct += 1;
  }

  return { attempts, correct, hasSingleChoice };
}

export function calculateDashboardStats({
  quizData,
  favorites,
  questions,
  cards,
}) {
  const questionById = new Map(questions.map((question) => [question.id, question]));
  const sessions = getUniqueSessions(quizData);

  let answeredCount = 0;
  let correctCount = 0;
  let completedQuizCount = 0;

  for (const session of sessions) {
    const sessionMetrics = createSessionMetrics(session, questionById);
    answeredCount += sessionMetrics.attempts;
    correctCount += sessionMetrics.correct;

    if (session.completedAt && sessionMetrics.hasSingleChoice) {
      completedQuizCount += 1;
    }
  }

  const knownCardIds = new Set(cards.map((card) => card.id));
  const favoriteCount = favorites === null
    ? null
    : Array.isArray(favorites)
      ? new Set(favorites.filter((id) => knownCardIds.has(id))).size
      : null;

  return {
    completedQuizCount,
    answeredCount,
    correctCount,
    accuracy: answeredCount
      ? Math.round((correctCount / answeredCount) * 100)
      : 0,
    favoriteCount,
    hasSubmittedAnswers: answeredCount > 0,
    hasCompletedQuiz: completedQuizCount > 0,
  };
}

function renderMetric(label, value) {
  return `
    <article class="dashboard-metric">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </article>
  `;
}

export function initDashboard({ root, questions, cards, onHasRecords = () => {} }) {
  const historicalQuestionById = new Map(
    questions.map((question) => [question.id, question]),
  );

  function render() {
    const quizRead = readJsonFromStorage(QUIZ_STORAGE_KEY, null);
    const favoritesRead = readJsonFromStorage(FAVORITES_STORAGE_KEY, []);
    const quizData = quizRead.value && typeof quizRead.value === "object"
      ? quizRead.value
      : null;
    const favoriteIds = !favoritesRead.available
      ? null
      : Array.isArray(favoritesRead.value)
        ? favoritesRead.value
        : null;

    if (!quizRead.available) {
      onHasRecords(false);
      root.innerHTML = `
        <div class="dashboard-unavailable" role="status">
          無法讀取本機測驗紀錄；儀表板未更動任何保存資料。
        </div>
      `;
      return;
    }

    const stats = calculateDashboardStats({
      quizData,
      favorites: favoriteIds,
      questions: [...historicalQuestionById.values()],
      cards,
    });

    // The home page shows this section only once there is something to show.
    onHasRecords(stats.hasSubmittedAnswers || stats.hasCompletedQuiz || Boolean(stats.favoriteCount));

    root.innerHTML = `
      <div class="learning-dashboard">
        <div class="dashboard-metrics" aria-label="學習總覽">
          ${renderMetric("完成測驗次數", String(stats.completedQuizCount))}
          ${renderMetric("累積作答題數", String(stats.answeredCount))}
          ${renderMetric("平均正確率", `${stats.accuracy}%`)}
          ${renderMetric("收藏字卡數", stats.favoriteCount === null ? "—" : String(stats.favoriteCount))}
        </div>
        ${!stats.hasCompletedQuiz && !stats.hasSubmittedAnswers
          ? '<p class="dashboard-empty" role="status">尚無測驗紀錄，完成一次測驗後就會開始累積學習數據。</p>'
          : ""}
        <p class="dashboard-data-note">統計依目前本機保存的測驗紀錄計算；已完成歷史紀錄最多保留 30 筆。未作答題目不列入作答數與正確率。</p>
      </div>
    `;
  }

  const handleStorageChange = (event) => {
    if (!event.key || [QUIZ_STORAGE_KEY, FAVORITES_STORAGE_KEY].includes(event.key)) {
      render();
    }
  };
  window.addEventListener("storage", handleStorageChange);

  render();

  return { refresh: render };
}
