import { tests } from "./questions.mjs";
import {
  startAttempt,
  answer,
  toggleReview,
  remaining,
  isExpired,
  submit,
  evaluate,
  navigate,
} from "./engine.mjs";
import { attemptStore } from "./storage.mjs";
const app = document.querySelector("#app");
const store = attemptStore(() => window.localStorage);
let { attempt, error: storageError } = store.load(tests);
let screen = "home",
  activeTest = null,
  filter = "all",
  dialog = null;
const current = () => attempt.snapshot;
function save() {
  storageError = store.save(attempt);
}
const warn = () =>
  storageError
    ? '<div class="notice" role="alert">' + storageError + "</div>"
    : "";
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmt = (s) =>
  String(Math.floor(s / 60)).padStart(2, "0") +
  ":" +
  String(s % 60).padStart(2, "0");
function go(s) {
  screen = s;
  dialog = null;
  render();
  window.scrollTo({ top: 0 });
}
function expire() {
  if (attempt && attempt.submittedAt === null && isExpired(attempt)) {
    attempt = submit(attempt);
    save();
    if (screen === "test") {
      filter = "all";
      go("result");
    } else if (screen === "home") render();
  }
}
function home() {
  return `<section class="hero"><div><span class="tag">JKSSB preparation · Prototype</span><h1>Practice with purpose.<br>Prepare with confidence.</h1><p>Timed mock tests, instant results and clear explanations for Jammu & Kashmir aspirants.</p></div><div class="hero-art" aria-hidden="true"><span>✓</span><small>PRACTICE</small></div></section>
${warn()}${attempt ? `<div class="card resume"><div><b>${attempt.submittedAt !== null ? "Your latest result" : "Continue your practice"}</b><p class="muted">${esc(current().title)}</p></div><button class="btn" data-action="resume">${attempt.submittedAt !== null ? "View result" : "Resume attempt"}</button></div>` : ""}
<div class="section-head"><div><h2>Available practice tests</h2><p class="muted">Choose a mixed mock or focus on one subject.</p></div></div><div class="notice">Sample questions and configurable demo rules. This is not an official examination paper or a verified full-length JKSSB series.</div><div class="catalogue">${tests.map((t, i) => `<article class="card testcard"><span class="tag">${i === 0 ? "Mixed mock" : "Sectional"}</span><h3>${esc(t.title)}</h3><p class="muted">${esc(t.description)}</p><div class="test-meta"><span>${t.questions.length} questions</span><span>${t.minutes} min</span><span>${t.marks * t.questions.length} marks</span></div><button class="btn ${i ? "secondary" : ""}" data-action="instructions" data-id="${t.id}">View test →</button></article>`).join("")}</div>`;
}
function instructions() {
  const t = activeTest;
  return `<div class="instructions">${warn()}<button class="textbtn back" data-action="home">← All tests</button><div class="card"><span class="tag">Sample practice</span><h1>${esc(t.title)}</h1><p class="muted">${esc(t.description)}</p><div class="rulegrid">${[
    [t.questions.length, "Questions"],
    [t.minutes + " min", "Duration"],
    ["+" + t.marks, "Correct answer"],
    ["−" + t.penalty, "Incorrect answer"],
  ]
    .map(
      ([v, l]) =>
        `<div class="stat"><strong>${v}</strong><span>${l}</span></div>`,
    )
    .join(
      "",
    )}</div><h2>Before you begin</h2><ul><li>Choose one option per question. Unanswered questions receive zero marks.</li><li>You can navigate between questions, clear answers and mark them for review.</li><li>The timer starts immediately and continues if you reload the page.</li><li>When time runs out, the test submits automatically.</li><li>Your latest attempt is stored only in this browser.</li></ul>${attempt ? '<div class="notice">Starting a new attempt replaces your previous locally saved attempt.</div>' : ""}<div class="actions"><button class="btn" data-action="start">Start test</button><button class="btn outline" data-action="home">Cancel</button></div></div></div>`;
}
function testView() {
  const t = current(),
    q = t.questions[attempt.index],
    n = Object.keys(attempt.responses).length;
  return `<div class="exam-top"><div><p class="muted">Sample practice · ${esc(q.subject)}</p><h1>${esc(t.title)}</h1></div><div><small>Time remaining</small><div id="clock" class="timer">${fmt(remaining(attempt))}</div></div></div>${warn()}<div class="exam-grid"><section class="card question"><div class="qhead"><b>QUESTION ${attempt.index + 1} OF ${t.questions.length}</b><span>+${t.marks} / −${t.penalty}</span></div><h2>${esc(q.prompt)}</h2><div role="group" aria-label="Answer options" class="actions" style="display:grid">${q.options.map((o, i) => `<button class="option ${attempt.responses[q.id] === i ? "selected" : ""}" aria-pressed="${attempt.responses[q.id] === i}" data-action="answer" data-i="${i}"><span class="letter">${String.fromCharCode(65 + i)}</span><span>${esc(o)}</span></button>`).join("")}</div><div class="qactions"><button class="btn outline" data-action="prev" ${attempt.index === 0 ? "disabled" : ""}>← Previous</button><button class="btn outline" data-action="clear">Clear</button><button class="btn secondary" data-action="review">${attempt.review.includes(q.id) ? "Unmark review" : "Mark for review"}</button><button class="btn next" data-action="${attempt.index === t.questions.length - 1 ? "confirm" : "next"}">${attempt.index === t.questions.length - 1 ? "Finish test" : "Next →"}</button></div></section><aside class="card"><h3>Question navigator</h3><p class="muted">${n} of ${t.questions.length} answered</p><div class="progress"><div style="width:${(100 * n) / t.questions.length}%"></div></div><div class="palette">${t.questions.map((q, i) => `<button aria-label="Question ${i + 1}${attempt.responses[q.id] !== undefined ? ", answered" : ""}${attempt.review.includes(q.id) ? ", marked for review" : ""}" class="num ${attempt.responses[q.id] !== undefined ? "answered" : ""} ${attempt.review.includes(q.id) ? "review" : ""} ${i === attempt.index ? "current" : ""}" data-action="jump" data-i="${i}">${i + 1}</button>`).join("")}</div><div class="legend"><span><i style="background:#d7ebd4"></i>Answered</span><span><i style="background:#eee4fa"></i>Review</span><span><i style="background:#e0e6dd"></i>Unanswered</span></div><button class="btn wide" data-action="confirm">Submit test</button><button class="textbtn wide" data-action="home">Save & leave</button></aside></div>${dialog ? `<dialog class="dialog" aria-modal="true" aria-label="Submit test"><div class="card"><h2>Submit your test?</h2><p>You've answered ${n} of ${t.questions.length} questions. You won't be able to change answers after submission.</p><div class="actions"><button class="btn outline" data-action="cancel">Keep practicing</button><button class="btn" data-action="submit">Submit test</button></div></div></dialog>` : ""}`;
}
function result() {
  const t = current(),
    r = evaluate(t, attempt);
  return `<section class="results">${warn()}<button class="textbtn back" data-action="home">← All tests</button><div class="card result-top"><p class="muted">Practice complete · ${esc(t.title)}</p><div class="score">${r.score} <span style="font-size:22px;color:#c6dbce">/ ${r.max} marks</span></div><div class="metrics">${[
    [r.correct, "Correct"],
    [r.incorrect, "Incorrect"],
    [r.unanswered, "Unanswered"],
    [r.accuracy + "%", "Attempt accuracy"],
  ]
    .map(
      ([v, l]) =>
        `<div class="stat"><strong>${v}</strong><span>${l}</span></div>`,
    )
    .join(
      "",
    )}</div><p class="muted">Scoring: +${t.marks} correct, −${t.penalty} incorrect, zero unanswered.</p></div><div class="card spaced"><h2>Subject performance</h2>${Object.entries(
    r.subjects,
  )
    .map(
      ([name, s]) =>
        `<div class="subject"><span>${esc(name)}</span><div class="progress"><div style="width:${(100 * s.correct) / s.total}%"></div></div><b>${s.correct}/${s.total} correct</b></div>`,
    )
    .join(
      "",
    )}</div><div class="section-head"><h2>Review answers</h2><select id="filter" aria-label="Filter answers"><option value="all">All questions</option><option value="correct">Correct</option><option value="incorrect">Incorrect</option><option value="unanswered">Unanswered</option></select></div>${
    r.rows
      .map((row, i) => ({ row, i }))
      .filter(({ row }) => filter === "all" || row.state === filter)
      .map(
        ({ row, i }) =>
          `<article class="card review-card"><div class="qhead"><span>Question ${i + 1} · ${esc(row.q.subject)}</span><span class="pill ${row.state}">${row.state}</span></div><h3 class="spaced">${esc(row.q.prompt)}</h3>${row.q.options.map((o, j) => `<div class="review-option ${j === row.q.correct ? "correct" : j === row.chosen ? "wrong" : ""}">${String.fromCharCode(65 + j)}. ${esc(o)}${j === row.q.correct ? " — Correct answer" : ""}${j === row.chosen ? " — Your answer" : ""}</div>`).join("")}<div class="explain"><b>Explanation:</b> ${esc(row.q.explanation)}</div></article>`,
      )
      .join("") || '<p class="muted">No questions in this category.</p>'
  }</section>`;
}
function render() {
  expire();
  app.innerHTML =
    screen === "instructions"
      ? instructions()
      : screen === "test" && attempt
        ? testView()
        : screen === "result" && attempt
          ? result()
          : home();
  const f = document.querySelector("#filter");
  if (f) {
    f.value = filter;
    f.addEventListener("change", () => {
      filter = f.value;
      render();
      document.querySelector("#filter")?.focus();
    });
  }
  if (dialog) app.querySelector("dialog").showModal();
}
function closeConfirmation() {
  const target = dialog;
  dialog = null;
  render();
  app.querySelector(target)?.focus();
}
function resume() {
  if (!attempt) {
    go("home");
    return;
  }
  expire();
  filter = "all";
  go(attempt.submittedAt !== null ? "result" : "test");
}
document.querySelector("#home").addEventListener("click", () => go("home"));
document.querySelector("#history").addEventListener("click", resume);
document.querySelector(".brand").addEventListener("click", (e) => {
  e.preventDefault();
  go("home");
});
app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const action = b.dataset.action;
  expire();
  if (action === "home") {
    if (screen === "test") save();
    go("home");
    return;
  }
  if (action === "resume") {
    resume();
    return;
  }
  if (action === "instructions") {
    activeTest = tests.find((t) => t.id === b.dataset.id);
    go("instructions");
    return;
  }
  if (action === "start") {
    filter = "all";
    attempt = startAttempt(activeTest);
    save();
    go("test");
    return;
  }
  if (screen !== "test" || !attempt || attempt.submittedAt !== null) return;
  const t = current(),
    q = t.questions[attempt.index];
  switch (action) {
    case "answer":
      attempt = answer(attempt, t, q.id, +b.dataset.i);
      break;
    case "clear":
      attempt = answer(attempt, t, q.id, null);
      break;
    case "review":
      attempt = toggleReview(attempt, q.id);
      break;
    case "prev":
      attempt = navigate(attempt, attempt.index - 1);
      break;
    case "next":
      attempt = navigate(attempt, attempt.index + 1);
      break;
    case "jump":
      attempt = navigate(attempt, +b.dataset.i);
      break;
    case "confirm":
      dialog = b.classList.contains("next")
        ? ".next"
        : "aside [data-action=confirm]";
      render();
      return;
    case "cancel":
      closeConfirmation();
      return;
    case "submit":
      attempt = submit(attempt);
      save();
      filter = "all";
      go("result");
      return;
    default:
      return;
  }
  save();
  render();
  if (["jump", "next", "prev"].includes(action)) {
    const heading = app.querySelector(".question h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  } else if (["clear", "review"].includes(action))
    app.querySelector("[data-action=" + action + "]")?.focus();
  if (action === "answer")
    document
      .querySelector('[data-action="answer"][data-i="' + b.dataset.i + '"]')
      ?.focus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && dialog) {
    e.preventDefault();
    closeConfirmation();
  }
});
setInterval(() => {
  expire();
  const clock = document.querySelector("#clock");
  if (clock && attempt) {
    const s = remaining(attempt);
    clock.textContent = fmt(s);
    clock.classList.toggle("urgent", s <= 60);
  }
}, 500);
render();
