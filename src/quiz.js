import "./quiz.css";

const STORAGE_KEY = "labor-law-learning:quiz-progress:v1";
const MAX_HISTORY = 30;
const MAX_PAUSED = 10;
const ROUND_SIZE = 10;

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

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

const CHOICE_FORMATS = new Set(["single-choice", "multi-choice"]);
const isChoice = (question) => CHOICE_FORMATS.has(question?.format);
const isMulti = (question) => question?.format === "multi-choice";
// Single-choice answers are a letter, multi-choice answers a list of letters.
const answerList = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const answerLabel = (value) => answerList(value).join("、");
const isCorrectAnswer = (question, selected) =>
  [...answerList(selected)].sort().join() === [...answerList(question.correctAnswer)].sort().join();

const difficultyLabels = { easy: "基礎", medium: "中等", hard: "進階" };
const defaultFilters = { format: "single-choice", category: "all", difficulty: "all" };

function readSavedData() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return {
      currentSession: value?.currentSession ?? null,
      history: Array.isArray(value?.history) ? value.history : [],
      pausedSessions: Array.isArray(value?.pausedSessions) ? value.pausedSessions : [],
      viewMode: value?.viewMode ?? "test",
      reviewQuestionId: value?.reviewQuestionId ?? null,
      reviewSelectedOption: value?.reviewSelectedOption ?? null,
      reviewSubmitted: value?.reviewSubmitted === true,
    };
  } catch {
    return {
      currentSession: null,
      history: [],
      pausedSessions: [],
      viewMode: "test",
      reviewQuestionId: null,
      reviewSelectedOption: null,
      reviewSubmitted: false,
    };
  }
}

function copySession(session) {
  return JSON.parse(JSON.stringify(session));
}

function getSessionSummary(session, questionById) {
  const sessionQuestions = session.questionIds
    .map((id) => questionById.get(id))
    .filter(Boolean);
  const singleChoice = sessionQuestions.filter(isChoice);
  const interviews = sessionQuestions.filter((question) => question.format === "interview");
  const answeredSingle = singleChoice.filter((question) => session.answers?.[question.id]);
  const correct = answeredSingle.filter((question) => session.answers[question.id].isCorrect).length;
  const wrong = answeredSingle.filter((question) => !session.answers[question.id].isCorrect).length;
  const completedInterviews = interviews.filter((question) => session.interviewDone?.[question.id]).length;
  const answered = answeredSingle.length + completedInterviews;
  const accuracy = answeredSingle.length ? Math.round((correct / answeredSingle.length) * 100) : null;
  return {
    total: sessionQuestions.length,
    answered,
    correct,
    wrong,
    unanswered: sessionQuestions.length - answered,
    accuracy,
    answeredSingle: answeredSingle.length,
  };
}

export function initQuiz({ root, questions, historyQuestions = questions }) {
  const questionById = new Map(historyQuestions.map((question) => [question.id, question]));
  const categories = [...new Set(questions.map((item) => item.questionType).filter(Boolean))];
  const saved = readSavedData();
  const validIds = new Set(questionById.keys());
  const activeIds = new Set(questions.map((question) => question.id));

  function getFilteredQuestions(filters) {
    return questions.filter((item) =>
      isChoice(item) &&
      (filters.category === "all" || item.questionType === filters.category) &&
      (filters.difficulty === "all" || item.difficulty === filters.difficulty),
    );
  }

  // A round draws ROUND_SIZE questions at random. Questions seen in the last two rounds
  // go to the back of the line, so back-to-back rounds rarely repeat.
  function pickRoundIds(filters) {
    const recent = new Set(
      [state?.session, ...(state?.history ?? []).slice(0, 2)]
        .filter(Boolean)
        .flatMap((session) => session.questionIds ?? []),
    );
    const shuffled = shuffle(getFilteredQuestions(filters).map((question) => question.id));
    const fresh = shuffled.filter((id) => !recent.has(id));
    const seen = shuffled.filter((id) => recent.has(id));
    return [...fresh, ...seen].slice(0, ROUND_SIZE);
  }

  function createSession(filters, questionIds = pickRoundIds(filters), kind = "round") {
    return {
      id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind,
      filters: { ...filters },
      questionIds: shuffle(questionIds),
      answers: {},
      drafts: {},
      reviewedWrongIds: [],
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
  }

  function isValidSession(session) {
    return Boolean(
      session &&
      Array.isArray(session.questionIds) &&
      session.questionIds.every((id) => validIds.has(id)) &&
      session.filters &&
      session.answers &&
      session.drafts,
    );
  }

  const isActiveSession = (session) =>
    isValidSession(session) && session.questionIds.every((id) => activeIds.has(id));
  const restoredSession = isActiveSession(saved.currentSession) ? saved.currentSession : null;
  const previousHistory = [...saved.history];
  if (isValidSession(saved.currentSession) && !isActiveSession(saved.currentSession)) {
    previousHistory.unshift(saved.currentSession);
  }
  const uniqueHistory = [...new Map(previousHistory.map((session) => [session.id, session])).values()];
  let state = null;
  state = {
    session: restoredSession ?? createSession(defaultFilters),
    history: uniqueHistory.filter((session) => isValidSession(session)),
    pausedSessions: saved.pausedSessions.filter((session) => isValidSession(session)),
    viewMode: restoredSession?.completedAt ? "report" : saved.viewMode,
    currentIndex: 0,
    reviewQuestionId: saved.reviewQuestionId,
    reviewSelectedOption: saved.reviewSelectedOption,
    reviewSubmitted: saved.reviewSubmitted,
  };

  if (!restoredSession) {
    state.viewMode = "test";
    state.reviewQuestionId = null;
    state.reviewSelectedOption = null;
    state.reviewSubmitted = false;
  }
  if (state.viewMode === "review" && !state.session.questionIds.includes(state.reviewQuestionId)) {
    state.viewMode = state.session.completedAt ? "report" : "test";
    state.reviewQuestionId = null;
  }

  root.innerHTML = `
    <section class="quiz-page-shell page-shell" aria-labelledby="quiz-title">
      <a class="quiz-back-link" href="#top">← 回到首頁</a>
      <header class="quiz-heading">
        <div>
          <p class="section-kicker">PRACTICE &amp; REVIEW</p>
          <h1 id="quiz-title">練習測驗</h1>
          <p class="section-description">每回隨機抽 ${Math.min(ROUND_SIZE, questions.length)} 題，答完立刻看解析；做完一回，可以只重練答錯的題目。</p>
        </div>
        <button class="quiz-bank-count" type="button" data-action="open-bank" aria-controls="quizBank" aria-expanded="false">題庫 ${questions.length} 題 <span aria-hidden="true">→</span></button>
      </header>

      <section class="quiz-bank" id="quizBank" hidden aria-labelledby="quiz-bank-title">
        <div class="quiz-bank__head">
          <h2 id="quiz-bank-title">題庫</h2>
          <button class="quiz-nav-button" type="button" data-action="close-bank">← 回到測驗</button>
        </div>
      <div class="quiz-filters" aria-label="題目篩選">
        <label>分類
          <select id="quizCategory">
            <option value="all">全部分類</option>
            ${categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("")}
          </select>
        </label>
        <label>難度
          <select id="quizDifficulty">
            <option value="all">全部難度</option>
            ${Object.entries(difficultyLabels).filter(([value]) => questions.some((item) => item.difficulty === value)).map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}
          </select>
        </label>
      </div>
        <div class="quiz-bank__bar">
          <span id="quizBankCount"></span>
          <button class="button button--primary" type="button" data-action="start-filtered">用這些題目出一回</button>
        </div>
        <ol class="quiz-bank__list" id="quizBankList"></ol>
      </section>
      <div id="quizContent" aria-live="polite"></div>
    </section>
  `;

  const content = root.querySelector("#quizContent");
  const categoryFilter = root.querySelector("#quizCategory");
  const difficultyFilter = root.querySelector("#quizDifficulty");
  const bank = root.querySelector("#quizBank");
  const bankButton = root.querySelector('[data-action="open-bank"]');

  // The question bank: browse question stems by category, practise one, or start a round from them.
  function renderBank() {
    const list = getFilteredQuestions(currentFilters());
    root.querySelector("#quizBankCount").textContent = `共 ${list.length} 題`;
    root.querySelector('[data-action="start-filtered"]').disabled = list.length === 0;
    root.querySelector("#quizBankList").innerHTML = list.length
      ? list.map((question) => `
          <li class="quiz-bank__item">
            <div>
              <p class="quiz-law-reference">${escapeHtml(question.lawName)} ・ ${escapeHtml(question.article)}${isMulti(question) ? ' <span class="quiz-badge quiz-badge--multi">複選</span>' : ""}</p>
              <p class="quiz-bank__question">${escapeHtml(question.question)}</p>
            </div>
            <button class="quiz-review-button" type="button" data-action="practice-one" data-question-id="${escapeHtml(question.id)}">練這一題 →</button>
          </li>`).join("")
      : '<li class="quiz-no-wrong">沒有符合條件的題目。</li>';
  }

  function setBankOpen(open) {
    bank.hidden = !open;
    content.hidden = open;
    bankButton.setAttribute("aria-expanded", String(open));
    if (open) renderBank();
    (open ? bank : root.querySelector(".quiz-heading")).scrollIntoView({ block: "start" });
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        currentSession: state.session,
        history: state.history.slice(0, MAX_HISTORY),
        pausedSessions: state.pausedSessions.slice(0, MAX_PAUSED),
        viewMode: state.viewMode,
        reviewQuestionId: state.reviewQuestionId,
        reviewSelectedOption: state.reviewSelectedOption,
        reviewSubmitted: state.reviewSubmitted,
      }));
    } catch {
      // Keep the page usable when browser storage is unavailable or full.
    }
  }

  function currentFilters() {
    return {
      format: "single-choice",
      category: categoryFilter.value,
      difficulty: difficultyFilter.value,
    };
  }

  function currentQuestion() {
    const questionId = state.viewMode === "review"
      ? state.reviewQuestionId
      : state.session.questionIds[state.currentIndex];
    return questionById.get(questionId) ?? null;
  }

  function getCurrentAnswer(question) {
    if (!question) return null;
    if (state.viewMode === "review") {
      return state.reviewSubmitted
        ? { selectedOption: state.reviewSelectedOption, isCorrect: isCorrectAnswer(question, state.reviewSelectedOption) }
        : null;
    }
    return state.session.answers[question.id] ?? null;
  }

  // Each legal basis links to that article's flashcard; the flashcard page offers a way back.
  function renderLegalBasis(question) {
    const items = (question.legalBasis ?? []).map((basis) => {
      const articleNumber = basis.match(/第\s*(\d+(?:-\d+)?)\s*條/)?.[1];
      if (!articleNumber || !question.lawId) return `<li>${escapeHtml(basis)}</li>`;
      const href = `#flashcards?law=${encodeURIComponent(question.lawId)}&card=${encodeURIComponent(`${question.lawId}-article-${articleNumber}`)}&from=quiz`;
      return `<li><a href="${href}">${escapeHtml(basis)}<span aria-hidden="true"> →</span></a></li>`;
    });
    return `
      <div class="quiz-legal-basis">
        <strong>法條依據</strong>
        <ul>${items.join("")}</ul>
        <p class="quiz-legal-basis__hint">點條號就能翻到那張字卡。</p>
      </div>
    `;
  }

  function renderOptionDetails(question, option, isAnswer) {
    const reason = question.optionExplanations?.[option.id] ??
      (isAnswer ? "正確理由請參閱本題詳細解析。" : "題庫未提供此選項的個別解析。");
    const prefix = isAnswer && !/^正確答案/.test(reason) ? "正確答案。 " : "";
    return `<span class="quiz-option__explanation">${prefix}${escapeHtml(reason)}</span>`;
  }

  function renderSingleChoice(question, current, total, review = false) {
    const answer = getCurrentAnswer(question);
    const hasResult = Boolean(answer);
    const selectedOption = review ? state.reviewSelectedOption : (answer?.selectedOption ?? state.session.drafts[question.id] ?? null);
    const selectedIds = answerList(selectedOption);
    const multi = isMulti(question);
    const isCorrect = answer?.isCorrect === true;
    const optionMarkup = question.options.map((option) => {
      const isSelected = selectedIds.includes(option.id);
      const isAnswer = answerList(question.correctAnswer).includes(option.id);
      const stateClass = hasResult
        ? `${isAnswer ? "is-correct" : isSelected ? "is-incorrect" : ""} ${multi && isAnswer && !isSelected ? "is-missed" : ""}`
        : isSelected ? "is-selected" : "";
      return `
        <label class="quiz-option ${stateClass}">
          <input type="${multi ? "checkbox" : "radio"}" name="quizAnswer" value="${escapeHtml(option.id)}" ${isSelected ? "checked" : ""} ${hasResult && !review ? "disabled" : ""}>
          <span class="quiz-option__id">${escapeHtml(option.id)}</span>
          <span class="quiz-option__body">
            <span class="quiz-option__text">${escapeHtml(option.text)}</span>
            ${hasResult && multi && isAnswer && !isSelected ? '<span class="quiz-option__missed">漏選了這一項</span>' : ""}
            ${hasResult ? renderOptionDetails(question, option, isAnswer) : ""}
          </span>
        </label>
      `;
    }).join("");
    const roundLabel = { "wrong-retry": "重練錯題・", single: "單題練習・" }[state.session.kind] ?? "";
    const progressLabel = review ? "錯題複習" : `${roundLabel}第 ${current} 題 <i>/</i> 共 ${total} 題`;
    const allAnswered = state.session.questionIds.every((id) => state.session.answers[id]);

    return `
      <article class="quiz-card">
        <div class="quiz-card__meta">
          <span class="quiz-number">${progressLabel}</span>
          ${multi ? '<span class="quiz-badge quiz-badge--multi">複選</span>' : ""}
          ${review ? '<span class="quiz-badge quiz-badge--review">複習中</span>' : ""}
        </div>
        <p class="quiz-law-reference">${escapeHtml(question.lawName)} ・ ${escapeHtml(question.article)}</p>
        <h2 class="quiz-question">${escapeHtml(question.question)}</h2>
        ${multi ? '<p class="quiz-multi-hint">選出所有正確的選項，全部選對、沒有多選才算答對。</p>' : ""}
        <form id="quizAnswerForm" class="quiz-answer-form">
          <fieldset class="quiz-options">
            <legend class="sr-only">${multi ? "請選出所有正確的答案" : "請選擇一個答案"}</legend>
            ${optionMarkup}
          </fieldset>
          ${hasResult ? `
            <section class="quiz-result ${isCorrect ? "quiz-result--correct" : "quiz-result--incorrect"}" aria-live="polite">
              <h3>${isCorrect ? "回答正確" : `回答錯誤，正確答案是 ${escapeHtml(answerLabel(question.correctAnswer))}`}</h3>
              <p>${escapeHtml(question.explanation)}</p>
            </section>
            ${renderLegalBasis(question)}
          ` : `<button class="button button--primary quiz-submit" type="submit" ${selectedIds.length ? "" : "disabled"}>${review ? "送出複習答案" : "送出答案"}</button>`}
          ${review && hasResult && !isCorrect ? '<button class="quiz-review-button quiz-review-retry" type="button" data-action="retry-review">再試一次</button>' : ""}
          <div class="quiz-navigation ${review ? "quiz-navigation--review" : ""}">
            ${review
              ? '<button class="quiz-nav-button" type="button" data-action="return-report">← 返回成績與錯題</button>'
              : `<button class="quiz-nav-button" type="button" data-action="previous" ${state.currentIndex === 0 ? "disabled" : ""}>← 上一題</button>
                 <span>${current} / ${total}</span>
                 <button class="quiz-nav-button quiz-nav-button--next" type="button" data-action="next" ${state.currentIndex >= total - 1 ? "disabled" : ""}>下一題 →</button>`}
          </div>
          ${!review ? `<button class="quiz-finish-button ${allAnswered ? "is-ready" : ""}" type="button" data-action="finish">${allAnswered ? "看這回的成績 →" : "結束這回並查看成績"}</button>` : ""}
        </form>
      </article>
      ${renderSessionHistory()}
    `;
  }

  function syncSelectedOptionStyles() {
    root.querySelectorAll(".quiz-option").forEach((option) => {
      const input = option.querySelector('input[name="quizAnswer"]');
      option.classList.toggle("is-selected", Boolean(input?.checked));
    });
  }

  function pendingWrongQuestions(session = state.session) {
    return session.questionIds
      .map((id) => questionById.get(id))
      .filter(isChoice)
      .filter((question) => session.answers?.[question.id]?.isCorrect === false)
      .filter((question) => !session.reviewedWrongIds?.includes(question.id));
  }

  function optionText(question, optionIds) {
    const options = answerList(optionIds)
      .map((id) => question.options.find((item) => item.id === id))
      .filter(Boolean);
    return options.length ? options.map((option) => `${option.id}. ${option.text}`).join("；") : "未選擇";
  }

  function renderWrongQuestions() {
    const wrong = pendingWrongQuestions();
    if (!wrong.length) {
      return `<section class="quiz-wrong-section"><h2>錯題複習</h2><p class="quiz-no-wrong">目前沒有待複習錯題，做得很好！</p></section>`;
    }
    return `
      <section class="quiz-wrong-section" aria-labelledby="quiz-wrong-title">
        <div class="quiz-history-heading"><div><p class="section-kicker">REVIEW THE MISSED QUESTIONS</p><h2 id="quiz-wrong-title">錯題複習 <span>${wrong.length}</span></h2></div></div>
        <div class="quiz-wrong-list">
          ${wrong.map((question) => {
            const answer = state.session.answers[question.id];
            return `
              <article class="quiz-wrong-item">
                <p class="quiz-law-reference">${escapeHtml(question.lawName)} ・ ${escapeHtml(question.article)}</p>
                <h3>${escapeHtml(question.question)}</h3>
                <p><strong>你的答案：</strong>${escapeHtml(optionText(question, answer.selectedOption))}</p>
                <p><strong>正確答案：</strong>${escapeHtml(optionText(question, question.correctAnswer))}</p>
                <p class="quiz-wrong-explanation">${escapeHtml(question.explanation)}</p>
                <button class="quiz-review-button" type="button" data-action="review-wrong" data-question-id="${escapeHtml(question.id)}">重新練習這一題 →</button>
              </article>
            `;
          }).join("")}
        </div>
      </section>
    `;
  }

  function renderReport() {
    const summary = getSessionSummary(state.session, questionById);
    const accuracyText = summary.accuracy === null ? "—" : `${summary.accuracy}%`;
    const pastHistory = state.history.filter((item) => item.id !== state.session.id);
    return `
      <section class="quiz-report" aria-labelledby="quiz-report-title">
        <div class="quiz-report__heading">
          <div><p class="section-kicker">CURRENT SESSION</p><h2 id="quiz-report-title">${state.session.kind === "wrong-retry" ? "錯題重練完成" : "這回完成了"}</h2><p>結果已儲存在這個瀏覽器中。</p></div>
          <div class="quiz-report__actions">
            ${pendingWrongQuestions().length ? `<button class="button button--primary" type="button" data-action="retry-wrong-round">只重練答錯的 ${pendingWrongQuestions().length} 題</button>` : ""}
            <button class="button ${pendingWrongQuestions().length ? "button--paper" : "button--primary"}" type="button" data-action="start-new">再來一回</button>
          </div>
        </div>
        <div class="quiz-score-grid">
          <div class="quiz-score-card"><span>測驗題數</span><strong>${summary.total}</strong></div>
          <div class="quiz-score-card"><span>已作答題數</span><strong>${summary.answered}</strong></div>
          <div class="quiz-score-card quiz-score-card--correct"><span>答對題數</span><strong>${summary.correct}</strong></div>
          <div class="quiz-score-card quiz-score-card--wrong"><span>答錯題數</span><strong>${summary.wrong}</strong></div>
          <div class="quiz-score-card"><span>未作答題數</span><strong>${summary.unanswered}</strong></div>
          <div class="quiz-score-card quiz-score-card--accuracy"><span>正確率</span><strong>${accuracyText}</strong><small>僅以已作答的題目計算</small></div>
        </div>
        <p class="quiz-score-note">面試問答不納入正確率；完成標記只計入已作答題數。未作答題目不會計為答錯。</p>
        ${renderWrongQuestions()}
      </section>
      ${renderHistorySection(pastHistory)}
    `;
  }

  function renderHistorySection(history = state.history.filter((item) => item.id !== state.session.id)) {
    if (!history.length) return "";
    return `
      <section class="quiz-history-section" aria-labelledby="quiz-history-title">
        <div class="quiz-history-heading"><div><p class="section-kicker">PAST SESSIONS</p><h2 id="quiz-history-title">過去的測驗紀錄</h2></div></div>
        <div class="quiz-history-list">
          ${history.map((session) => {
            const summary = getSessionSummary(session, questionById);
            const date = session.completedAt ? new Date(session.completedAt).toLocaleString("zh-TW") : new Date(session.createdAt).toLocaleString("zh-TW");
            return `<article class="quiz-history-item"><div><strong>${session.completedAt ? "已完成測驗" : "未完成測驗"}</strong><span>${escapeHtml(date)} ・ ${summary.total} 題 ・ 答對 ${summary.correct} 題</span></div><span class="quiz-history-score">${summary.accuracy === null ? "—" : `${summary.accuracy}%`}</span></article>`;
          }).join("")}
        </div>
      </section>
    `;
  }

  function renderPausedSessions() {
    const resumableSessions = state.pausedSessions.filter((session) => session.questionIds.every((id) => activeIds.has(id)));
    if (!resumableSessions.length) return "";
    return `
      <section class="quiz-history-section" aria-labelledby="quiz-paused-title">
        <div class="quiz-history-heading"><div><p class="section-kicker">SAVED SESSIONS</p><h2 id="quiz-paused-title">暫存的未完成測驗</h2></div></div>
        <div class="quiz-history-list">
          ${resumableSessions.map((session) => {
            const summary = getSessionSummary(session, questionById);
            return `<article class="quiz-history-item"><div><strong>未完成測驗</strong><span>${summary.answered} / ${summary.total} 題已完成</span></div><button class="quiz-resume-button" type="button" data-action="resume-session" data-session-id="${escapeHtml(session.id)}">繼續測驗</button></article>`;
          }).join("")}
        </div>
      </section>
    `;
  }

  function renderSessionHistory() {
    return `${renderPausedSessions()}${renderHistorySection()}`;
  }

  // A round started from the bank keeps its range; say so, with a way back to all questions.
  function renderScopeNote() {
    const { category, difficulty } = state.session.filters;
    const scoped = state.session.kind === "single" || category !== "all" || difficulty !== "all";
    if (!scoped || state.viewMode === "review") return "";
    const label = state.session.kind === "single"
      ? "從題庫挑的一題"
      : [category !== "all" ? category : "", difficulty !== "all" ? difficultyLabels[difficulty] : ""].filter(Boolean).join("・");
    return `<p class="quiz-scope-note">目前範圍：<strong>${escapeHtml(label)}</strong><button type="button" data-action="reset-scope">改回全部題目隨機一回</button></p>`;
  }

  function render() {
    if (state.viewMode === "report") {
      content.innerHTML = renderReport();
      return;
    }
    const sessionQuestions = state.session.questionIds.map((id) => questionById.get(id)).filter(Boolean);
    if (!sessionQuestions.length) {
      content.innerHTML = `<div class="quiz-empty"><h2>沒有符合條件的題目</h2><p>請調整題型、分類或難度篩選。</p></div>${renderSessionHistory()}`;
      return;
    }
    const question = currentQuestion();
    if (!question) {
      state.currentIndex = 0;
      render();
      return;
    }
    content.innerHTML = renderScopeNote() + renderSingleChoice(question, state.currentIndex + 1, sessionQuestions.length, state.viewMode === "review");
  }

  function hasSessionWork(session) {
    return Object.keys(session.answers ?? {}).length > 0;
  }

  function pauseCurrentSession() {
    if (state.session.completedAt || !hasSessionWork(state.session)) return;
    state.pausedSessions = [copySession(state.session), ...state.pausedSessions.filter((item) => item.id !== state.session.id)].slice(0, MAX_PAUSED);
  }

  function startSession(filters, questionIds, kind) {
    pauseCurrentSession();
    state.session = createSession(filters, questionIds, kind);
    state.currentIndex = 0;
    state.viewMode = "test";
    state.reviewQuestionId = null;
    state.reviewSelectedOption = null;
    state.reviewSubmitted = false;
    saveState();
    render();
  }

  function finishSession() {
    if (state.viewMode !== "test" || state.session.completedAt) return;
    state.session.completedAt = new Date().toISOString();
    state.history = [copySession(state.session), ...state.history.filter((item) => item.id !== state.session.id)].slice(0, MAX_HISTORY);
    state.viewMode = "report";
    saveState();
    render();
  }

  function beginWrongReview(questionId) {
    if (!pendingWrongQuestions().some((question) => question.id === questionId)) return;
    state.viewMode = "review";
    state.reviewQuestionId = questionId;
    state.reviewSelectedOption = null;
    state.reviewSubmitted = false;
    saveState();
    render();
  }

  function returnToReport() {
    state.viewMode = "report";
    state.reviewQuestionId = null;
    state.reviewSelectedOption = null;
    state.reviewSubmitted = false;
    saveState();
    render();
  }

  function resumeSession(sessionId) {
    const paused = state.pausedSessions.find((item) => item.id === sessionId && item.questionIds.every((id) => activeIds.has(id)));
    if (!paused) return;
    pauseCurrentSession();
    state.session = paused;
    state.pausedSessions = state.pausedSessions.filter((item) => item.id !== sessionId);
    state.currentIndex = 0;
    state.viewMode = "test";
    state.reviewQuestionId = null;
    state.reviewSelectedOption = null;
    state.reviewSubmitted = false;
    saveState();
    render();
  }

  categoryFilter.addEventListener("change", renderBank);
  difficultyFilter.addEventListener("change", renderBank);

  root.addEventListener("change", (event) => {
    if (!event.target.matches('input[name="quizAnswer"]')) return;
    const picked = event.target.type === "checkbox"
      ? [...root.querySelectorAll('input[name="quizAnswer"]:checked')].map((input) => input.value)
      : event.target.value;
    const hasPick = answerList(picked).length > 0;
    if (state.viewMode === "review") {
      if (state.reviewSubmitted) return;
      state.reviewSelectedOption = picked;
      syncSelectedOptionStyles();
      const button = root.querySelector(".quiz-submit");
      if (button) button.disabled = !hasPick;
      saveState();
      return;
    }
    const question = currentQuestion();
    if (!question || state.session.answers[question.id]) return;
    state.session.drafts[question.id] = picked;
    syncSelectedOptionStyles();
    const button = root.querySelector(".quiz-submit");
    if (button) button.disabled = !hasPick;
    saveState();
  });

  root.addEventListener("submit", (event) => {
    if (event.target.id !== "quizAnswerForm") return;
    event.preventDefault();
    const question = currentQuestion();
    if (!question) return;
    if (state.viewMode === "review") {
      if (!answerList(state.reviewSelectedOption).length) return;
      state.reviewSubmitted = true;
      if (isCorrectAnswer(question, state.reviewSelectedOption)) {
        state.session.reviewedWrongIds = [...new Set([...(state.session.reviewedWrongIds ?? []), question.id])];
        state.session.reviewedAt = { ...(state.session.reviewedAt ?? {}), [question.id]: new Date().toISOString() };
        state.viewMode = "report";
        state.reviewQuestionId = null;
        state.reviewSelectedOption = null;
        state.reviewSubmitted = false;
      }
      saveState();
      render();
      return;
    }
    if (state.session.answers[question.id]) return;
    const selectedOption = state.session.drafts[question.id];
    if (!answerList(selectedOption).length) return;
    state.session.answers[question.id] = {
      selectedOption,
      isCorrect: isCorrectAnswer(question, selectedOption),
      answeredAt: new Date().toISOString(),
    };
    delete state.session.drafts[question.id];
    saveState();
    render();
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    const question = currentQuestion();
    const sessionQuestions = state.session.questionIds;

    if (action === "open-bank") {
      setBankOpen(true);
      return;
    }
    if (action === "close-bank") {
      setBankOpen(false);
      return;
    }
    if (action === "start-filtered") {
      startSession(currentFilters());
      setBankOpen(false);
      return;
    }
    if (action === "practice-one") {
      startSession(currentFilters(), [button.dataset.questionId], "single");
      setBankOpen(false);
      return;
    }
    if (action === "reset-scope") {
      startSession(defaultFilters);
      return;
    }
    if (action === "finish") {
      finishSession();
      return;
    }
    if (action === "start-new") {
      startSession(state.session.filters);
      return;
    }
    if (action === "retry-wrong-round") {
      const wrongIds = pendingWrongQuestions().map((item) => item.id);
      if (wrongIds.length) startSession(state.session.filters, wrongIds, "wrong-retry");
      return;
    }
    if (action === "review-wrong") {
      beginWrongReview(button.dataset.questionId);
      return;
    }
    if (action === "return-report") {
      returnToReport();
      return;
    }
    if (action === "retry-review" && state.viewMode === "review") {
      state.reviewSelectedOption = null;
      state.reviewSubmitted = false;
      saveState();
      render();
      return;
    }
    if (action === "resume-session") {
      resumeSession(button.dataset.sessionId);
      return;
    }
    if (action === "previous" && state.viewMode === "test" && state.currentIndex > 0) {
      state.currentIndex -= 1;
    } else if (action === "next" && state.viewMode === "test" && state.currentIndex < sessionQuestions.length - 1) {
      state.currentIndex += 1;
    } else {
      return;
    }
    state.reviewQuestionId = null;
    state.reviewSelectedOption = null;
    state.reviewSubmitted = false;
    saveState();
    render();
  });

  render();
}
