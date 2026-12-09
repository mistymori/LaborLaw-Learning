import "./escape.css";

const STORAGE_KEY = "labor-law-learning:escape-room:v1";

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

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} 分 ${String(seconds).padStart(2, "0")} 秒`;
}

// 全國法規資料庫 pcode → this site's law id, so an article link can open its flashcard.
const LAW_ID_BY_PCODE = {
  N0030001: "labor-standards-act",
  N0020001: "labor-union-act",
  N0020006: "collective-agreement-act",
  N0020007: "act-for-settlement-of-labor-management-disputes",
  N0050001: "labor-insurance-act",
  N0030020: "labor-pension-act",
  N0040001: "employee-welfare-fund-act",
  B0010064: "labor-incident-act",
  N0060001: "occupational-safety-and-health-act",
};

function flashcardHref(sourceUrl) {
  try {
    const url = new URL(sourceUrl);
    const lawId = LAW_ID_BY_PCODE[url.searchParams.get("pcode") ?? url.searchParams.get("PCode")];
    const article = url.searchParams.get("flno");
    if (!lawId || !article) return null;
    return `#flashcards?law=${lawId}&card=${lawId}-article-${article}&from=escape`;
  } catch {
    return null;
  }
}

// "翻字卡" stays on this site; "原文 ↗" opens 全國法規資料庫 in a new tab.
function lawLinks(sourceUrl, label = "翻字卡") {
  const card = flashcardHref(sourceUrl);
  return `<span class="law-links">
    ${card ? `<a class="law-links__card" href="${escapeHtml(card)}">${label}</a>` : ""}
    <a class="law-links__source" href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">原文 <span aria-hidden="true">↗</span></a>
  </span>`;
}

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

const PUZZLES_PER_RUN = 4;

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Each visit draws 4 cases from the room's pool and shuffles every case's options,
// so the drawer code (the drawn cases' digits in order) changes from run to run.
function createRun(room) {
  const drawn = shuffle(room.puzzles).slice(0, PUZZLES_PER_RUN);
  return {
    roomId: room.id,
    puzzleIds: drawn.map((puzzle) => puzzle.id),
    optionOrder: Object.fromEntries(drawn.map((puzzle) => [puzzle.id, shuffle(puzzle.options.map((option) => option.id))])),
    stage: "intro",
    puzzleIndex: 0,
    mistakes: 0,
    wrongOptions: [],
    solved: false,
    startedAt: null,
    finishedAt: null,
    reviewed: [],
  };
}

// The cases drawn for this run, in play order. Runs saved before the draw existed
// fall back to the room's first cases in their original order.
function runPuzzles(room, run) {
  const ids = run.puzzleIds ?? room.puzzles.slice(0, PUZZLES_PER_RUN).map((puzzle) => puzzle.id);
  return ids.map((id) => room.puzzles.find((puzzle) => puzzle.id === id)).filter(Boolean);
}

const runCode = (room, run) => runPuzzles(room, run).map((puzzle) => puzzle.clue.digit).join("");

function orderedOptions(puzzle, run) {
  const order = run.optionOrder?.[puzzle.id];
  if (!order) return puzzle.options;
  return order.map((id) => puzzle.options.find((option) => option.id === id)).filter(Boolean);
}

// Older data numbers its titles ("案件 01｜…"); the number now comes from the draw.
const caseName = (puzzle) => puzzle.caseTitle.replace(/^案件\s*\d+｜/, "");

const GUARD_QUESTIONS_PER_CALL = 4;

// The phone call: four of the guard's questions, options shuffled. Each answer earns
// one digit of the front-door code.
function createCall(guard) {
  const drawn = shuffle(guard.questions).slice(0, GUARD_QUESTIONS_PER_CALL);
  return {
    stage: "talk",
    questionIds: drawn.map((question) => question.id),
    optionOrder: Object.fromEntries(drawn.map((question) => [question.id, shuffle(question.options.map((option) => option.id))])),
    index: 0,
    mistakes: 0,
    wrongOptions: [],
    solved: false,
    startedAt: Date.now(),
    finishedAt: null,
  };
}

export function initEscapeRoom({ root, rooms, guard }) {
  // Night-office backdrop: drawn once, shown only while body has .escape-mode.
  if (!document.querySelector(".escape-ambience")) {
    const ambience = document.createElement("div");
    ambience.className = "escape-ambience";
    ambience.setAttribute("aria-hidden", "true");
    ambience.innerHTML = `
      <span class="escape-ambience__lamp"></span>
      <span class="escape-ambience__window">
        <span class="escape-ambience__moon"></span>
        <span class="escape-ambience__skyline"></span>
      </span>
      <span class="escape-ambience__flashlight"></span>
      <span class="escape-ambience__vignette"></span>`;
    document.body.prepend(ambience);
    const canTrack = window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)");
    window.addEventListener("pointermove", (event) => {
      if (!canTrack.matches || !document.body.classList.contains("escape-mode")) return;
      ambience.style.setProperty("--light-x", `${event.clientX}px`);
      ambience.style.setProperty("--light-y", `${event.clientY}px`);
    }, { passive: true });
  }

  const playableRooms = rooms.filter((room) => !room.locked);
  const roomById = new Map(playableRooms.map((room) => [room.id, room]));
  const saved = readSaved();
  const state = {
    run: saved.run && roomById.has(saved.run.roomId) ? saved.run : null,
    // Phase 3: the call to the guard, then the front door. onCall shows it instead of the map.
    call: saved.call && Array.isArray(saved.call.questionIds) ? saved.call : null,
    onCall: false,
    best: saved.best && typeof saved.best === "object" ? saved.best : {},
    codeInput: "",
    doorError: false,
    // Every visit starts on the room map; an unfinished run waits there to be resumed.
    onMap: true,
    // The stone-wall entrance plays each time the player walks in from elsewhere.
    showGate: false,
    gateOpening: false,
    // Index of a solved case being re-read from its clue digit, or null.
    reviewIndex: null,
    // Room whose phone digit should be "written" on the whiteboard on the next map view.
    newDigitRoomId: null,
  };

  const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Entrance, one screen: the locked front door (its code is the game's final goal)
  // and the security room beside it, door ajar, light on.
  function renderGate() {
    return `
      <div class="escape-gate ${state.gateOpening ? "is-opening" : ""}" role="dialog" aria-modal="true" aria-labelledby="gate-title" tabindex="-1">
        <div class="office-hall" aria-hidden="true">
          <span class="office-hall__light"></span>
          <svg class="office-hall__cctv" viewBox="0 0 100 70">
            <defs>
              <linearGradient id="cctv-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3F5F8" /><stop offset="1" stop-color="#B9BFC9" /></linearGradient>
              <radialGradient id="cctv-dome" cx=".38" cy=".25" r=".9"><stop offset="0" stop-color="#4A5672" /><stop offset=".45" stop-color="#1A2030" /><stop offset="1" stop-color="#07090F" /></radialGradient>
              <radialGradient id="cctv-lens"><stop offset="0" stop-color="#6F90CC" /><stop offset=".4" stop-color="#1B2538" /><stop offset="1" stop-color="#05070C" /></radialGradient>
            </defs>
            <rect x="8" y="0" width="84" height="14" rx="3" fill="url(#cctv-base)" />
            <rect x="8" y="12" width="84" height="3" fill="#8E95A1" />
            <path d="M16 15 a34 34 0 0 0 68 0 z" fill="url(#cctv-dome)" />
            <circle cx="56" cy="32" r="8" fill="url(#cctv-lens)" stroke="#0B0E16" stroke-width="2" />
            <circle cx="54" cy="30" r="1.8" fill="#fff" opacity=".6" />
            <path d="M24 20 q8 18 26 24" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".18" />
            <circle class="office-hall__cctv-rec" cx="80" cy="7.5" r="2.4" fill="#FF3B30" />
          </svg>
          <span class="office-hall__clock"><i class="h"></i><i class="m"></i></span>
          <span class="office-hall__floor"></span>
        </div>
        <div class="escape-gate__scene">
          <div class="escape-gate__copy">
            <p>勞基法密室逃脫・最後一個下班的人</p>
            <h2 id="gate-title">大門鎖住了</h2>
            <p class="escape-gate__ask">21:05，你打完卡、搭電梯到一樓，<br />才發現大門已經自動上鎖。</p>
          </div>
          <div class="lobby">
            <div class="front-door" aria-hidden="true">
              <svg class="front-door__view" viewBox="0 0 200 320" preserveAspectRatio="xMidYMax slice">
                <defs>
                  <linearGradient id="fd-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#070C22" /><stop offset=".55" stop-color="#16214A" /><stop offset="1" stop-color="#3B2F5C" />
                  </linearGradient>
                  <pattern id="fd-win-warm" width="7" height="9" patternUnits="userSpaceOnUse"><rect x="2" y="2" width="3" height="4" fill="#FFD27F" /></pattern>
                  <pattern id="fd-win-cool" width="6" height="8" patternUnits="userSpaceOnUse"><rect x="1.5" y="2" width="3" height="3" fill="#A9CBFF" opacity=".6" /></pattern>
                  <pattern id="fd-win-dim" width="9" height="10" patternUnits="userSpaceOnUse"><rect x="3" y="3" width="3" height="4" fill="#FFC872" opacity=".35" /><rect x="0" y="0" width="2" height="3" fill="#FFC872" opacity=".7" /></pattern>
                  <radialGradient id="fd-glow"><stop offset="0" stop-color="#FFE3A6" stop-opacity=".95" /><stop offset=".35" stop-color="#FFC979" stop-opacity=".35" /><stop offset="1" stop-color="#FFC979" stop-opacity="0" /></radialGradient>
                  <radialGradient id="fd-moon"><stop offset="0" stop-color="#FFF6DE" /><stop offset=".45" stop-color="#F3E6C4" /><stop offset=".5" stop-color="#F3E6C4" stop-opacity=".25" /><stop offset="1" stop-color="#F3E6C4" stop-opacity="0" /></radialGradient>
                </defs>
                <rect width="200" height="320" fill="url(#fd-sky)" />
                <g fill="#fff" opacity=".7"><circle cx="22" cy="28" r=".8" /><circle cx="64" cy="14" r=".6" /><circle cx="98" cy="40" r=".7" /><circle cx="128" cy="18" r=".5" /><circle cx="184" cy="30" r=".7" /><circle cx="46" cy="58" r=".5" /></g>
                <circle cx="154" cy="52" r="22" fill="url(#fd-moon)" />
                <g fill="#1B2348">
                  <rect x="0" y="150" width="34" height="140" /><rect x="30" y="118" width="22" height="172" /><rect x="88" y="132" width="30" height="158" />
                  <rect x="140" y="160" width="26" height="130" /><rect x="168" y="124" width="32" height="166" /><rect x="70" y="96" width="10" height="194" /><polygon points="75,70 70,96 80,96" />
                </g>
                <g>
                  <rect x="6" y="196" width="40" height="94" fill="#0F1430" /><rect x="9" y="200" width="34" height="86" fill="url(#fd-win-dim)"/>
                  <rect x="52" y="160" width="34" height="130" fill="#111735" /><rect x="55" y="165" width="28" height="122" fill="url(#fd-win-warm)"/>
                  <rect x="94" y="188" width="44" height="102" fill="#0E1330" /><rect x="97" y="192" width="38" height="95" fill="url(#fd-win-cool)"/>
                  <rect x="142" y="210" width="26" height="80" fill="#10152F" /><rect x="145" y="214" width="20" height="72" fill="url(#fd-win-dim)"/>
                  <rect x="170" y="176" width="30" height="114" fill="#0F1432" /><rect x="173" y="180" width="24" height="106" fill="url(#fd-win-warm)"/>
                </g>
                <rect y="286" width="200" height="34" fill="#0A0D1A" />
                <rect y="286" width="200" height="2" fill="#2A3150" />
                <g class="front-door__car front-door__car--red">
                  <path d="M0 302 v-4 q0 -2 2 -2 h5 l4 -4 h9 l4 4 h3 q2 0 2 2 v4 z" fill="#D8423A" />
                  <path d="M12 293 h7 l3 3 h-13 z" fill="#8FB4E8" opacity=".7" />
                  <circle cx="7" cy="302.5" r="2.2" fill="#111" /><circle cx="23" cy="302.5" r="2.2" fill="#111" />
                  <rect x="28" y="297" width="2" height="1.6" fill="#FFF3C4" /><ellipse cx="36" cy="298" rx="8" ry="2" fill="#FFF3C4" opacity=".35" />
                </g>
                <g class="front-door__car front-door__car--white">
                  <path d="M0 312 v-4 q0 -2 2 -2 h5 l4 -4 h9 l4 4 h3 q2 0 2 2 v4 z" fill="#E9ECF1" />
                  <path d="M12 303 h7 l3 3 h-13 z" fill="#7F9CC8" opacity=".75" />
                  <circle cx="7" cy="312.5" r="2.2" fill="#111" /><circle cx="23" cy="312.5" r="2.2" fill="#111" />
                  <rect x="28" y="307" width="2" height="1.6" fill="#FFF3C4" /><ellipse cx="36" cy="308" rx="8" ry="2" fill="#FFF3C4" opacity=".35" />
                </g>
                <rect x="160" y="214" width="2.2" height="76" fill="#2B3148" />
                <path d="M161 216 q0 -8 -10 -8 h-4" stroke="#2B3148" stroke-width="2" fill="none" />
                <rect x="141" y="206" width="8" height="3" rx="1.5" fill="#FFE7B0" />
                <circle cx="145" cy="212" r="26" fill="url(#fd-glow)" />
                <ellipse cx="146" cy="292" rx="26" ry="4" fill="#FFD08A" opacity=".18" />
              </svg>
              <span class="front-door__leaf"><i class="front-door__pull"></i></span>
              <span class="front-door__leaf"><i class="front-door__pull"></i></span>
              <span class="front-door__maglock"><i></i></span>
              <span class="front-door__sign">大門</span>
            </div>
            <button class="office-door__pad front-lock" type="button" data-action="try-front-door" aria-label="試試大門的密碼鎖">
              <span class="office-door__screen" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
              <span class="office-door__keys" aria-hidden="true"></span>
              <span class="office-door__led" aria-hidden="true"></span>
            </button>
            <button class="office-door" type="button" data-action="open-gate" aria-label="走進警衛室，看看有沒有人">
              <span class="office-door__frame">
                <span class="office-door__inside" aria-hidden="true"></span>
                <span class="office-door__leaf" aria-hidden="true">
                  <span class="office-door__sign">警衛室</span>
                  <span class="office-door__glass"></span>
                  <span class="office-door__handle"></span>
                </span>
              </span>
            </button>
          </div>
          <p class="front-lock__msg" role="status" aria-live="polite"></p>
          <p class="escape-gate__hint">警衛室的燈還亮著，點進去看看有沒有人 <span aria-hidden="true">→</span></p>
        </div>
        <div class="office-blackout" aria-hidden="true"></div>
        <button class="escape-gate__skip" type="button" data-action="skip-gate">跳過動畫</button>
      </div>`;
  }

  function closeGate() {
    state.showGate = false;
    state.gateOpening = false;
    document.body.classList.remove("escape-gate-active");
    render();
    root.querySelector(".escape-stage")?.focus?.();
  }

  const isInProgress = (run) => Boolean(run) && (run.stage === "puzzle" || run.stage === "door");

  // The fourth case solved opens the drawer at once: its code is the four digits just found.
  function finishRun(room, run) {
    run.stage = "result";
    run.finishedAt = Date.now();
    run.solved = false;
    run.wrongOptions = [];
    const previous = state.best[room.id];
    const duration = run.finishedAt - (run.startedAt ?? run.finishedAt);
    if (!previous || run.mistakes < previous.mistakes || (run.mistakes === previous.mistakes && duration < previous.duration)) {
      state.best[room.id] = { mistakes: run.mistakes, duration };
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ run: state.run, best: state.best, call: state.call }));
    } catch {
      // The game still works for this visit if storage is unavailable.
    }
  }

  function renderStars(mistakes) {
    const stars = mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1;
    return `<span class="escape-stars" aria-label="${stars} 顆星">${"★".repeat(stars)}<i>${"★".repeat(3 - stars)}</i></span>`;
  }

  // Security-room key board: one hook per room. Keys hang on open rooms (gold once
  // escaped); a lost-key note marks rooms that are not open yet.
  // Guard's whiteboard: 09 followed by eight blanks, one per room, filled as rooms are escaped.
  function renderWhiteboard() {
    const slots = [...rooms].sort((a, b) => a.phoneDigit.position - b.phoneDigit.position);
    const found = slots.filter((room) => state.best[room.id]).length;
    const complete = found === slots.length;
    const cell = (room) => {
      const has = Boolean(state.best[room.id]);
      const isNew = has && room.id === state.newDigitRoomId;
      return `<span class="wb-digit ${has ? "is-filled" : ""} ${isNew ? "is-new" : ""}" title="${escapeHtml(room.name)}">${has ? escapeHtml(room.phoneDigit.digit) : ""}</span>`;
    };
    const groups = [slots.slice(0, 2), slots.slice(2, 5), slots.slice(5, 8)];
    const spoken = slots.map((room) => (state.best[room.id] ? room.phoneDigit.digit : "？")).join("");

    return `
      <div class="guard-desk">
        <div class="whiteboard">
          <p class="whiteboard__line">去買晚餐，馬上回來。<br />有事打給我：</p>
          <p class="whiteboard__number" aria-label="警衛的電話：09${spoken}">
            <span class="wb-fixed" aria-hidden="true">09</span>
            ${groups.map((group) => `<span class="wb-group" aria-hidden="true">${group.map(cell).join("")}</span>`).join('<span class="wb-dash" aria-hidden="true">-</span>')}
          </p>
          <p class="whiteboard__sign">—— 警衛</p>
          <p class="whiteboard__smudge">後面的號碼被擦掉了。還好警衛有個習慣：把號碼一碼一碼，夾在各部門的文件裡。</p>
        </div>
        <div class="desk-phone ${complete ? "is-ready" : ""}">
          <span class="desk-phone__icon" aria-hidden="true">☎</span>
          <p class="desk-phone__count">已找到 <strong>${found}</strong>／${slots.length} 碼</p>
          ${complete
            ? `<button class="button button--primary" type="button" data-action="call-guard">${
              state.call?.stage === "end" ? "再看一次結局" : state.call ? "繼續通話" : "撥打給警衛"} <span aria-hidden="true">→</span></button>`
            : '<p class="desk-phone__wait">號碼湊齊，才能打給警衛。</p>'}
        </div>
      </div>`;
  }

  function renderMap() {
    const unfinished = isInProgress(state.run) && roomById.has(state.run.roomId) ? state.run : null;

    return `
      <p class="map-scene">警衛室裡空無一人，白板上留了一行字：</p>
      ${renderWhiteboard()}
      <p class="map-step"><span aria-hidden="true">↓</span> 從鑰匙板拿一把鑰匙，到那間房找出號碼</p>
      <div class="keyboard">
        <p class="keyboard__plate">警衛室・鑰匙板</p>
        <ul class="keyboard__hooks">
          ${rooms.map((room) => renderHook(room)).join("")}
        </ul>
      </div>
      ${unfinished ? `
        <p class="escape-map-restart">
          想從頭開始？
          <button class="escape-text-button" type="button" data-action="restart-room" data-room-id="${escapeHtml(unfinished.roomId)}">重新挑戰${escapeHtml(roomById.get(unfinished.roomId).name)}</button>
        </p>` : ""}`;
  }

  function renderHook(room) {
    const best = state.best[room.id];
    if (room.locked) {
      return `
        <li class="key-slot is-missing">
          <span class="key-slot__hook" aria-hidden="true"></span>
          <div class="key-slot__note">
            <span class="key-slot__lost">鑰匙遺失中</span>
            <strong>${escapeHtml(room.name)}</strong>
            <p>${escapeHtml(room.teaser)}</p>
          </div>
        </li>`;
    }
    const run = state.run;
    const resuming = isInProgress(run) && run.roomId === room.id;
    const status = resuming
      ? `繼續挑戰・案件 ${run.puzzleIndex + 1}／${PUZZLES_PER_RUN}`
      : best ? `已拿到${escapeHtml(room.document.name)} ${renderStars(best.mistakes)}` : "";
    return `
      <li class="key-slot ${best ? "is-escaped" : ""}">
        <span class="key-slot__hook" aria-hidden="true"></span>
        <button class="key-slot__key" type="button" data-action="enter-room" data-room-id="${escapeHtml(room.id)}"
          aria-label="拿下${escapeHtml(room.name)}的鑰匙${best ? "（已拿到號碼）" : ""}">
          <span class="key-shape" aria-hidden="true"><i></i></span>
          <span class="key-tag">
            <strong>${escapeHtml(room.name)}</strong>
            ${status ? `<span class="key-tag__status">${status}</span>` : ""}
          </span>
        </button>
        <p class="key-slot__teaser">${escapeHtml(room.teaser)}</p>
      </li>`;
  }

  // Found digits are buttons: tap one to re-read the case it came from.
  function renderClues(room, run, viewing = null) {
    return `
      <div class="escape-clues" aria-label="已找到的密碼線索">
        <span class="escape-clues__label">密碼線索</span>
        ${runPuzzles(room, run).map((puzzle, index) => {
          const found = index < run.puzzleIndex || (index === run.puzzleIndex && run.solved) || run.stage === "result";
          if (!found) return '<span class="escape-clue-slot">?</span>';
          return `<button class="escape-clue-slot is-found ${index === viewing ? "is-viewing" : ""}" type="button"
            data-action="review-case" data-index="${index}" aria-label="回顧案件 0${index + 1}：${escapeHtml(caseName(puzzle))}">${escapeHtml(puzzle.clue.digit)}</button>`;
        }).join("")}
        <span class="escape-clues__tip">點數字回顧案件</span>
      </div>`;
  }

  function renderIntro(room) {
    return `
      <article class="escape-panel escape-intro">
        <span class="escape-intro__icon" aria-hidden="true">${room.icon}</span>
        <p class="section-kicker">${escapeHtml(room.name)}</p>
        <h2>抽屜鎖住了。</h2>
        <p class="escape-story">${escapeHtml(room.story)}</p>
        <ul class="escape-rules">
          <li>每份案件都是一道人資實務題，答對就能拿到一個數字。</li>
          <li>答錯不會出局，會得到提示，可以再試一次。</li>
          <li>集滿 ${PUZZLES_PER_RUN} 個數字，打開抽屜，找到警衛留下的那一碼。</li>
        </ul>
        <div class="escape-actions">
          <button class="button button--primary" type="button" data-action="start">開始解謎 <span aria-hidden="true">→</span></button>
          <button class="escape-text-button" type="button" data-action="back-to-map">回警衛室</button>
        </div>
      </article>`;
  }

  // review: re-read a case already solved in this run (opened from its clue digit).
  function renderPuzzle(room, run, index = run.puzzleIndex, review = false) {
    const puzzle = runPuzzles(room, run)[index];
    const solved = review || run.solved;
    const wrongOptions = review ? [] : run.wrongOptions;
    const total = PUZZLES_PER_RUN;
    const lastWrong = wrongOptions[wrongOptions.length - 1];

    return `
      ${renderClues(room, run, review ? index : null)}
      <article class="escape-panel escape-case">
        <div class="escape-case__top">
          <span class="escape-case__title">案件 0${index + 1}｜${escapeHtml(caseName(puzzle))}</span>
          <span class="escape-case__count">${review ? "回顧・" : ""}${index + 1} / ${total}</span>
        </div>
        <p class="escape-scene">${escapeHtml(puzzle.scene)}</p>
        <h2 class="escape-question">${escapeHtml(puzzle.question)}</h2>
        <div class="escape-options" role="group" aria-label="選項">
          ${orderedOptions(puzzle, run).map((option, position) => {
            const isWrong = wrongOptions.includes(option.id);
            const isCorrect = solved && option.id === puzzle.correctAnswer;
            return `
              <button class="escape-option ${isWrong ? "is-wrong" : ""} ${isCorrect ? "is-correct" : ""}" type="button"
                data-action="answer" data-option-id="${escapeHtml(option.id)}" ${solved || isWrong ? "disabled" : ""}>
                <span class="escape-option__id">${"ABCD"[position] ?? ""}</span>
                <span>${escapeHtml(option.text)}</span>
              </button>`;
          }).join("")}
        </div>

        ${!solved && lastWrong ? `
          <div class="escape-hint" role="status">
            <strong>🔍 提示</strong>
            <p>${escapeHtml(puzzle.optionHints?.[lastWrong] ?? "再想想看，回頭看一下相關條文。")}</p>
          </div>` : ""}

        ${solved ? `
          <div class="escape-solved" role="status">
            <div class="escape-found">
              <span class="escape-found__digit">${escapeHtml(puzzle.clue.digit)}</span>
              <p><strong>找到線索！</strong>${escapeHtml(puzzle.clue.text)}</p>
            </div>
            <p class="escape-explanation">${escapeHtml(puzzle.explanation)}</p>
            <blockquote class="escape-quote">
              <span>${escapeHtml(puzzle.legalBasis)}</span>
              「${escapeHtml(puzzle.quote)}」
            </blockquote>
            <div class="escape-tip"><strong>人資實務提醒</strong><p>${escapeHtml(puzzle.practiceTip)}</p></div>
            <div class="escape-actions escape-actions--split">
              ${lawLinks(puzzle.sourceUrl, "翻這條字卡")}
              ${review
                ? `<button class="button button--primary" type="button" data-action="close-review">${run.stage === "result" ? "回到抽屜" : "回到目前的案件"} <span aria-hidden="true">→</span></button>`
                : `<button class="button button--primary" type="button" data-action="next">
                ${index + 1 < total ? "下一份案件" : "打開抽屜"} <span aria-hidden="true">→</span>
              </button>`}
            </div>
          </div>` : ""}
      </article>`;
  }

  function renderResult(room, run) {
    const duration = (run.finishedAt ?? Date.now()) - (run.startedAt ?? Date.now());
    const doc = room.document;
    const { position, digit } = room.phoneDigit;
    return `
      ${renderClues(room, run)}
      <article class="escape-panel escape-result">
        <p class="section-kicker">密碼 ${escapeHtml(runCode(room, run))}，抽屜打開了</p>
        <h2>你在抽屜裡找到一份${escapeHtml(doc.name)}</h2>
        <div class="found-doc">
          <div class="found-doc__paper">
            <span class="found-doc__title">${escapeHtml(doc.name)}</span>
            <span class="found-doc__lines" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            <span class="found-doc__stamp" aria-hidden="true">人資部</span>
          </div>
          <div class="found-doc__note" role="status">
            <span>警衛的電話</span>
            <strong>第 ${position} 碼：<b>${escapeHtml(digit)}</b></strong>
          </div>
        </div>
        ${doc.quote ? `
          <blockquote class="escape-quote found-doc__law">
            <span>${escapeHtml(doc.lawName)}</span>
            「${escapeHtml(doc.quote)}」
          </blockquote>
          <p class="found-doc__tip"><strong>人資一句話：</strong>${escapeHtml(doc.note)}
            ${lawLinks(doc.sourceUrl)}</p>` : ""}
        ${renderStars(run.mistakes)}
        <div class="escape-result__stats">
          <div><span>花費時間</span><strong>${formatDuration(duration)}</strong></div>
          <div><span>答錯次數</span><strong>${run.mistakes} 次</strong></div>
        </div>
        <div class="escape-review">
          <h3>這間房間用到的法條</h3>
          <ul>
            ${runPuzzles(room, run).map((puzzle) => `
              <li class="${run.reviewed.includes(puzzle.id) ? "needs-review" : ""}">
                <span class="escape-review__law">${escapeHtml(puzzle.legalBasis)}</span>
                ${lawLinks(puzzle.sourceUrl)}
                <span class="escape-review__status">${run.reviewed.includes(puzzle.id) ? "建議再複習" : "已掌握"}</span>
              </li>`).join("")}
          </ul>
        </div>
        <div class="escape-actions">
          <button class="button button--primary" type="button" data-action="back-to-map">帶著號碼回警衛室 <span aria-hidden="true">→</span></button>
          <button class="escape-text-button" type="button" data-action="restart">再挑戰一次</button>
        </div>
      </article>`;
  }

  const guardQuestion = (id) => guard.questions.find((question) => question.id === id);
  const callQuestions = (call) => call.questionIds.map(guardQuestion).filter(Boolean);
  const frontCode = guard.frontDoorCode;

  function renderCodeSlots(known) {
    return `
      <div class="front-code" aria-label="大門密碼：已知 ${known} 碼">
        <span class="front-code__label">大門密碼</span>
        ${[...frontCode].map((digit, index) => `<span class="${index < known ? "is-filled" : ""}">${index < known ? escapeHtml(digit) : ""}</span>`).join("")}
      </div>`;
  }

  function renderCall(call) {
    const questions = callQuestions(call);
    const question = questions[call.index];
    const known = call.index + (call.solved ? 1 : 0);
    const lastWrong = call.wrongOptions[call.wrongOptions.length - 1];
    const isLast = call.index + 1 >= questions.length;
    return `
      <div class="phone-call">
        <div class="phone-call__bar"><span class="phone-call__dot" aria-hidden="true"></span>通話中・警衛</div>
        ${call.index === 0 && !call.solved && call.wrongOptions.length === 0 ? `
          <p class="phone-call__line">「喂？……大門鎖住了？我在超商排隊結帳啦。」</p>
          <p class="phone-call__line">「大門密碼不能隨便給人。你說你是人資？那剛好，我有幾個工作上的問題一直想問。答對一題，我就告訴你一碼。」</p>` : ""}
        ${renderCodeSlots(known)}
      </div>
      <article class="escape-panel escape-case escape-case--guard">
        <div class="escape-case__top">
          <span class="escape-case__title">警衛的問題 0${call.index + 1}｜${escapeHtml(question.caseTitle)}</span>
          <span class="escape-case__count">${call.index + 1} / ${questions.length}</span>
        </div>
        <p class="escape-scene">${escapeHtml(question.scene)}</p>
        <h2 class="escape-question">${escapeHtml(question.question)}</h2>
        <div class="escape-options" role="group" aria-label="選項">
          ${orderedOptions(question, call).map((option, position) => {
            const isWrong = call.wrongOptions.includes(option.id);
            const isCorrect = call.solved && option.id === question.correctAnswer;
            return `
              <button class="escape-option ${isWrong ? "is-wrong" : ""} ${isCorrect ? "is-correct" : ""}" type="button"
                data-action="guard-answer" data-option-id="${escapeHtml(option.id)}" ${call.solved || isWrong ? "disabled" : ""}>
                <span class="escape-option__id">${"ABCD"[position] ?? ""}</span>
                <span>${escapeHtml(option.text)}</span>
              </button>`;
          }).join("")}
        </div>
        ${!call.solved && lastWrong ? `
          <div class="escape-hint" role="status">
            <strong>☎ 警衛：「欸，好像不是這樣喔……」</strong>
            <p>${escapeHtml(question.optionHints?.[lastWrong] ?? "再想想看。")}</p>
          </div>` : ""}
        ${call.solved ? `
          <div class="escape-solved" role="status">
            <div class="escape-found">
              <span class="escape-found__digit">${escapeHtml(frontCode[call.index])}</span>
              <p><strong>「答對了。」</strong>大門密碼第 ${call.index + 1} 碼是 ${escapeHtml(frontCode[call.index])}。${
                isLast ? `……欸，${escapeHtml(frontCode)}，不就是你剛剛打卡的時間嗎？` : ""}</p>
            </div>
            <p class="escape-explanation">${escapeHtml(question.explanation)}</p>
            <blockquote class="escape-quote">
              <span>${escapeHtml(question.legalBasis)}</span>
              「${escapeHtml(question.quote)}」
            </blockquote>
            <div class="escape-tip"><strong>人資實務提醒</strong><p>${escapeHtml(question.practiceTip)}</p></div>
            <div class="escape-actions escape-actions--split">
              ${lawLinks(question.sourceUrl, "翻這條字卡")}
              <button class="button button--primary" type="button" data-action="guard-next">
                ${isLast ? "掛電話，走到大門" : "下一個問題"} <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>` : ""}
      </article>`;
  }

  function renderFrontDoor() {
    return `
      ${renderCodeSlots(frontCode.length)}
      <article class="escape-panel escape-door escape-door--front ${state.doorError ? "is-error" : ""}">
        <span class="escape-door__icon" aria-hidden="true">🚪</span>
        <h2>大門密碼鎖</h2>
        <p class="escape-story">輸入警衛告訴你的四個數字。</p>
        <div class="escape-code-display" aria-live="polite" aria-label="已輸入 ${state.codeInput.length} 位數">
          ${Array.from({ length: frontCode.length }, (_, index) => `<span class="${index < state.codeInput.length ? "is-filled" : ""}">${escapeHtml(state.codeInput[index] ?? "")}</span>`).join("")}
        </div>
        ${state.doorError ? '<p class="escape-door__error" role="alert">嗶——密碼錯誤。再看一次警衛說的號碼。</p>' : ""}
        <div class="escape-keypad">
          ${["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((key) => `<button type="button" data-action="front-key" data-key="${key}">${key}</button>`).join("")}
          <button type="button" data-action="front-clear" aria-label="清除">⌫</button>
          <button type="button" data-action="front-key" data-key="0">0</button>
          <button type="button" data-action="front-submit" class="is-submit" aria-label="打開大門">開</button>
        </div>
      </article>`;
  }

  function renderEnding(call) {
    const slots = [...rooms].sort((a, b) => a.phoneDigit.position - b.phoneDigit.position);
    const roomMistakes = slots.reduce((sum, room) => sum + (state.best[room.id]?.mistakes ?? 0), 0);
    const roomStars = slots.reduce((sum, room) => {
      const mistakes = state.best[room.id]?.mistakes ?? 0;
      return sum + (mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);
    }, 0);
    return `
      <article class="escape-panel escape-ending">
        <div class="ending-door" aria-hidden="true"><span></span><span></span></div>
        <p class="section-kicker">嗶。大門打開了</p>
        <h2>你是最後一個下班的人。</h2>
        <p class="escape-story">夜風從門外吹進來。警衛提著超商的袋子走回來，朝你點了點頭：「辛苦了，人資。」</p>
        <div class="escape-result__stats">
          <div><span>收集的文件</span><strong>${slots.length} 份</strong></div>
          <div><span>房間星星</span><strong>${roomStars}／${slots.length * 3}</strong></div>
          <div><span>答錯次數</span><strong>${roomMistakes + call.mistakes} 次</strong></div>
        </div>
        <ul class="ending-docs">
          ${slots.map((room) => `<li><span aria-hidden="true">${room.icon}</span>${escapeHtml(room.document.name)}<small>${escapeHtml(room.name)}</small></li>`).join("")}
        </ul>
        <div class="escape-actions">
          <a class="button button--primary" href="#top">下班回家 <span aria-hidden="true">→</span></a>
          <button class="escape-text-button" type="button" data-action="back-to-map">回警衛室</button>
          <button class="escape-text-button" type="button" data-action="reset-all">清除進度，從頭再玩</button>
        </div>
      </article>`;
  }

  function render() {
    const run = state.run;
    const room = run ? roomById.get(run.roomId) : null;
    let body;

    if (state.onCall && state.call) {
      body = state.call.stage === "end" ? renderEnding(state.call)
        : state.call.stage === "door" ? renderFrontDoor() : renderCall(state.call);
    } else if (state.onMap || !run || !room) {
      body = `
        ${renderMap()}`;
    } else if (run.stage === "intro") {
      body = renderIntro(room);
    } else if (state.reviewIndex !== null && runPuzzles(room, run)[state.reviewIndex]) {
      body = renderPuzzle(room, run, state.reviewIndex, true);
    } else if (run.stage === "puzzle") {
      body = renderPuzzle(room, run);
    } else {
      body = renderResult(room, run);
    }

    root.innerHTML = `
      <section class="escape-page page-shell" aria-labelledby="escape-title">
        <a class="study-back-link" href="#top"><span aria-hidden="true">←</span> 返回首頁</a>
        <header class="escape-heading">
          <p class="section-kicker">勞基法密室逃脫</p>
          <h1 id="escape-title">最後一個下班的人</h1>
        </header>
        <div class="escape-stage" tabindex="-1">${body}</div>
      </section>
      ${state.showGate ? renderGate() : ""}`;
    // The newly written digit animates once.
    state.newDigitRoomId = null;
    document.body.classList.toggle("escape-gate-active", state.showGate);
    if (state.showGate && !state.gateOpening) {
      // Focus the scene itself, not the door: browsers draw a focus ring on a programmatically
      // focused button even after a tap, which looked like a stray orange frame on phones.
      // Keyboard users reach the door with one Tab.
      window.requestAnimationFrame(() => root.querySelector(".escape-gate")?.focus({ preventScroll: true }));
    }
  }

  function scrollToStage() {
    window.requestAnimationFrame(() => {
      root.querySelector(".escape-stage")?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  root.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    if (target.dataset.action === "open-gate") {
      if (state.gateOpening) return;
      state.gateOpening = true;
      root.querySelector(".escape-gate")?.classList.add("is-opening");
      // Lock pops, doors swing, camera pushes in; then the room map is waiting.
      window.setTimeout(closeGate, prefersReducedMotion() ? 0 : 1900);
      return;
    }
    if (target.dataset.action === "try-front-door") {
      // Beep, red, shake: this is the door the whole game is about opening.
      const gate = root.querySelector(".escape-gate");
      gate?.classList.remove("is-denied");
      void gate?.offsetWidth;
      gate?.classList.add("is-denied");
      const message = root.querySelector(".front-lock__msg");
      if (message) message.textContent = "嗶——密碼錯誤。得先找到大門密碼才出得去。";
      return;
    }
    if (target.dataset.action === "skip-gate") {
      closeGate();
      return;
    }
    if (target.dataset.action === "enter-room" && !target.classList.contains("is-taken") && !prefersReducedMotion()) {
      // Lift the key off its hook first, then walk into the room.
      target.classList.add("is-taken");
      window.setTimeout(() => target.click(), 520);
      return;
    }
    const action = target.dataset.action;
    const run = state.run;
    const room = run ? roomById.get(run.roomId) : null;
    // Any action leaves a case being re-read, except opening another one.
    if (action !== "review-case") state.reviewIndex = null;

    if (action === "enter-room") {
      const roomId = target.dataset.roomId;
      // Resume an unfinished run in this room; otherwise start fresh.
      if (!(isInProgress(run) && run.roomId === roomId)) state.run = createRun(roomById.get(roomId));
      // Runs saved while the drawer still had a keypad: all four cases are solved, so open it.
      if (state.run.stage === "door") finishRun(roomById.get(roomId), state.run);
      state.onMap = false;
      state.codeInput = "";
      state.doorError = false;
    } else if (action === "restart-room") {
      state.run = createRun(roomById.get(target.dataset.roomId));
      state.onMap = false;
    } else if (action === "back-to-map") {
      // Coming back with a document: write its digit on the whiteboard.
      state.newDigitRoomId = run && run.stage === "result" ? run.roomId : null;
      state.onCall = false;
      // Keep an unfinished run so the map can offer to resume it.
      if (!isInProgress(run)) state.run = null;
      state.onMap = true;
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    } else if (action === "start" && run) {
      run.stage = "puzzle";
      run.startedAt = Date.now();
      scrollToStage();
    } else if (action === "answer" && run && room && !run.solved) {
      const puzzle = runPuzzles(room, run)[run.puzzleIndex];
      const optionId = target.dataset.optionId;
      if (optionId === puzzle.correctAnswer) {
        run.solved = true;
      } else if (!run.wrongOptions.includes(optionId)) {
        run.wrongOptions.push(optionId);
        run.mistakes += 1;
        if (!run.reviewed.includes(puzzle.id)) run.reviewed.push(puzzle.id);
      }
    } else if (action === "next" && run && room) {
      if (run.puzzleIndex + 1 < runPuzzles(room, run).length) {
        run.puzzleIndex += 1;
        run.stage = "puzzle";
      } else {
        finishRun(room, run);
      }
      run.solved = false;
      run.wrongOptions = [];
      scrollToStage();
    } else if (action === "review-case" && run && room) {
      const index = Number(target.dataset.index);
      // Re-reading the case in play is just going back to it.
      state.reviewIndex = run.stage === "puzzle" && index === run.puzzleIndex ? null : index;
      scrollToStage();
    } else if (action === "close-review") {
      scrollToStage();
    } else if (action === "call-guard") {
      if (!state.call) state.call = createCall(guard);
      state.onCall = true;
      state.codeInput = "";
      state.doorError = false;
      scrollToStage();
    } else if (action === "guard-answer" && state.call && !state.call.solved) {
      const call = state.call;
      const question = callQuestions(call)[call.index];
      const optionId = target.dataset.optionId;
      if (optionId === question.correctAnswer) {
        call.solved = true;
      } else if (!call.wrongOptions.includes(optionId)) {
        call.wrongOptions.push(optionId);
        call.mistakes += 1;
      }
    } else if (action === "guard-next" && state.call) {
      const call = state.call;
      if (call.index + 1 < callQuestions(call).length) call.index += 1;
      else call.stage = "door";
      call.solved = false;
      call.wrongOptions = [];
      state.codeInput = "";
      state.doorError = false;
      scrollToStage();
    } else if (action === "front-key" && state.call) {
      if (state.codeInput.length < frontCode.length) state.codeInput += target.dataset.key;
      state.doorError = false;
    } else if (action === "front-clear") {
      state.codeInput = state.codeInput.slice(0, -1);
      state.doorError = false;
    } else if (action === "front-submit" && state.call) {
      if (state.codeInput === frontCode) {
        state.call.stage = "end";
        state.call.finishedAt = Date.now();
        scrollToStage();
      } else {
        state.doorError = true;
      }
      state.codeInput = "";
    } else if (action === "reset-all") {
      if (!window.confirm("清除所有房間的紀錄，從大門鎖住那一刻重新開始？")) return;
      state.best = {};
      state.run = null;
      state.call = null;
      state.onCall = false;
      state.onMap = true;
      state.showGate = true;
      window.scrollTo({ top: 0 });
    } else if (action === "restart" && run) {
      state.run = createRun(roomById.get(run.roomId));
    } else {
      return;
    }

    save();
    render();
  });

  // Track whether the player is using the keyboard, so the gate's focus ring stays hidden for taps.
  document.addEventListener("keydown", (event) => {
    if (event.key === "Tab" || event.key === "Enter" || event.key === " ") document.body.classList.add("using-keyboard");
  }, true);
  document.addEventListener("pointerdown", () => document.body.classList.remove("using-keyboard"), true);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.showGate && !state.gateOpening) closeGate();
  });

  render();

  return {
    refresh: render,
    // Back from a flashcard: pick up exactly where the player left off, no entrance.
    resume() {
      state.showGate = false;
      render();
    },
    showMap() {
      state.onMap = true;
      state.onCall = false;
      state.showGate = true;
      state.gateOpening = false;
      state.doorError = false;
      render();
    },
  };
}
