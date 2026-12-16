"use strict";

const API_BASE = "https://mental-health-score-1-ok68.onrender.com";
const MAX_SCORE = 10; // gauge scale (adjust if your model uses a different range)

/* ---------- DOM ---------- */
const form = document.getElementById("predictForm");
const submitBtn = document.getElementById("submitBtn");
const errorBox = document.getElementById("errorBox");
const placeholder = document.getElementById("placeholder");
const loading = document.getElementById("loading");
const resultCard = document.getElementById("resultCard");
const gaugeFill = document.getElementById("gaugeFill");
const scoreValue = document.getElementById("scoreValue");
const verdict = document.getElementById("verdict");
const verdictText = document.getElementById("verdictText");
const resetBtn = document.getElementById("resetBtn");
const apiStatus = document.getElementById("apiStatus");

const CIRCUMFERENCE = 2 * Math.PI * 68; // matches r=68 in the SVG

/* ---------- Slider <-> number sync ---------- */
document.querySelectorAll('input[type="range"]').forEach((range) => {
  const id = range.id.replace("Range", "");
  const num = document.getElementById(id);
  const out = document.getElementById(id + "Out");

  range.addEventListener("input", () => {
    num.value = range.value;
    out.textContent = range.value;
  });
  num.addEventListener("input", () => {
    range.value = num.value;
    out.textContent = num.value || "0";
  });
});

/* ---------- Segmented buttons ---------- */
document.querySelectorAll(".segmented").forEach((group) => {
  group.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg");
    if (!btn) return;
    group.querySelectorAll(".seg").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  });
});

const segValue = (name) =>
  document.querySelector(`.segmented[data-name="${name}"] .seg.active`)?.dataset.value;

/* ---------- Build payload (keys EXACTLY match StudentData) ---------- */
function buildPayload() {
  const val = (id) => document.getElementById(id).value;
  return {
    Age: parseInt(val("Age"), 10),
    Gender: segValue("Gender"),
    Country: val("Country").trim(),
    Academic_Level: val("Academic_Level"),
    Most_Used_Platform: val("Most_Used_Platform"),
    Purpose_Of_Use: val("Purpose_Of_Use"),
    Avg_Daily_Usage_Hours: parseFloat(val("Avg_Daily_Usage_Hours")),
    Daily_Unlocks: parseInt(val("Daily_Unlocks"), 10),
    Study_Hours: parseFloat(val("Study_Hours")),
    Physical_Activity_Hours: parseFloat(val("Physical_Activity_Hours")),
    Sleep_Hours_Per_Night: parseFloat(val("Sleep_Hours_Per_Night")),
    Stress_Level: segValue("Stress_Level"),
  };
}

/* ---------- Client-side validation (mirrors Pydantic rules) ---------- */
const RULES = {
  Age: { min: 10, max: 100, int: true, label: "Age" },
  Avg_Daily_Usage_Hours: { min: 0, max: 24, label: "Daily usage hours" },
  Daily_Unlocks: { min: 0, int: true, label: "Daily unlocks" },
  Study_Hours: { min: 0, max: 24, label: "Study hours" },
  Physical_Activity_Hours: { min: 0, max: 5, label: "Physical activity hours" },
  Sleep_Hours_Per_Night: { min: 0, max: 24, label: "Sleep hours" },
};

function validate(data) {
  const problems = [];
  document.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));

  Object.entries(RULES).forEach(([key, r]) => {
    const v = data[key];
    let bad = Number.isNaN(v) || (r.min !== undefined && v < r.min) || (r.max !== undefined && v > r.max);
    if (!bad && r.int && !Number.isInteger(v)) bad = true;
    if (bad) {
      const range = r.max !== undefined ? `${r.min} – ${r.max}` : `≥ ${r.min}`;
      problems.push(`${r.label} must be ${r.int ? "a whole number " : "a value "}${range}.`);
      document.getElementById(key).classList.add("invalid");
    }
  });

  if (!data.Country) {
    problems.push("Country is required.");
    document.getElementById("Country").classList.add("invalid");
  }
  return problems;
}

/* ---------- UI state helpers ---------- */
function showPanel(which) {
  placeholder.classList.toggle("hidden", which !== "placeholder");
  loading.classList.toggle("hidden", which !== "loading");
  resultCard.classList.toggle("hidden", which !== "result");
}

function showError(title, items = []) {
  errorBox.innerHTML =
    `<b>⚠️ ${title}</b>` + (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
  errorBox.classList.remove("hidden");
  // restart shake animation
  errorBox.style.animation = "none";
  void errorBox.offsetWidth;
  errorBox.style.animation = "";
}
const hideError = () => errorBox.classList.add("hidden");

function setLoading(on) {
  submitBtn.disabled = on;
  submitBtn.classList.toggle("loading", on);
}

/* ---------- Parse FastAPI errors ---------- */
function parseApiError(status, body) {
  if (status === 422 && Array.isArray(body?.detail)) {
    return {
      title: "The server rejected some values:",
      items: body.detail.map((d) => {
        const field = (d.loc || []).filter((x) => x !== "body").join(" → ");
        return `<b>${field || "input"}</b>: ${d.msg}`;
      }),
    };
  }
  if (status >= 500) {
    return {
      title: "The server hit an internal error (HTTP " + status + ").",
      items: ["Please check the terminal where uvicorn is running for the full traceback."],
    };
  }
  const detail = typeof body?.detail === "string" ? body.detail : `Unexpected response (HTTP ${status}).`;
  return { title: detail, items: [] };
}

/* ---------- Result rendering ---------- */
function interpret(score) {
  const pct = score / MAX_SCORE;
  if (pct >= 0.7)
    return { cls: "good", label: "🌟 Healthy Range", text: "Your habits point towards a positive mental well-being profile. Keep balancing screen time, sleep and activity!" };
  if (pct >= 0.5)
    return { cls: "mid", label: "🌤️ Moderate Range", text: "You're doing okay, but there's room to improve. Try trimming screen time and protecting your sleep." };
  return { cls: "low", label: "🌧️ Needs Attention", text: "Your profile suggests some strain. Consider less social-media time, more sleep and movement — and talk to someone you trust." };
}

function animateNumber(el, target, duration = 1500) {
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = (target * eased).toFixed(2);
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function showResult(score) {
  showPanel("result");
  const info = interpret(score);
  verdict.className = "verdict " + info.cls;
  verdict.textContent = info.label;
  verdictText.textContent = info.text;

  gaugeFill.style.strokeDashoffset = CIRCUMFERENCE; // reset
  void gaugeFill.getBoundingClientRect();
  const pct = Math.max(0, Math.min(score / MAX_SCORE, 1));
  gaugeFill.style.strokeDashoffset = CIRCUMFERENCE * (1 - pct);
  animateNumber(scoreValue, score);
}

/* ---------- Submit ---------- */
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideError();

  const payload = buildPayload();
  const problems = validate(payload);
  if (problems.length) {
    showError("Please fix the following:", problems);
    return;
  }

  setLoading(true);
  showPanel("loading");
  if (window.innerWidth <= 920) loading.scrollIntoView({ behavior: "smooth", block: "center" });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

    const res = await fetch(`${API_BASE}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    let body = null;
    try { body = await res.json(); } catch (_) { /* non-JSON response */ }

    if (!res.ok) {
      const { title, items } = parseApiError(res.status, body);
      showError(title, items);
      showPanel("placeholder");
      return;
    }

    const score = body?.predicted_mental_health_score;
    if (typeof score !== "number") throw new Error("Malformed response from server.");
    showResult(score);
  } catch (err) {
    const timedOut = err.name === "AbortError";
    if (timedOut) {
      showError("The request timed out.", ["The server took too long to respond."]);
    } else if (await isServerUp()) {
      // Server answers GET / but the POST failed at network level:
      // this is what a crashed /predict (HTTP 500) looks like in a browser,
      // because FastAPI's 500 responses carry no CORS headers.
      showError("The server is running, but /predict crashed.", [
        "The browser hides the real error because crash responses have no CORS headers.",
        "Look at the <b>uvicorn terminal</b> for the traceback — typically <code>AttributeError: 'StudentData' object has no attribute 'age'</code> (use <code>data.Age</code>, <code>data.Gender</code>, … in predict()) or a column-name mismatch such as <code>'Grouped_country '</code> (trailing space).",
      ]);
    } else {
      showError("Couldn't reach the API.", [
        `Nothing is answering at <code>${API_BASE}</code>. Start it from the folder that contains main.py and the .pkl: <code>uvicorn main:app --port 8001</code>`,
        "If uvicorn exits at startup, check the error: the model needs the same scikit-learn version it was saved with (<code>pip install scikit-learn==1.6.1</code>).",
      ]);
    }
    showPanel("placeholder");
  } finally {
    setLoading(false);
  }
});

/* ---------- Reset ---------- */
resetBtn.addEventListener("click", () => {
  showPanel("placeholder");
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* ---------- API health check ---------- */
async function isServerUp() {
  try {
    const res = await fetch(`${API_BASE}/`, { method: "GET" });
    return res.ok;
  } catch (_) {
    return false;
  }
}

async function checkApi() {
  try {
    const res = await fetch(`${API_BASE}/`, { method: "GET" });
    if (!res.ok) throw new Error();
    apiStatus.className = "status online";
    apiStatus.innerHTML = "<i></i> API online";
  } catch (_) {
    apiStatus.className = "status offline";
    apiStatus.innerHTML = "<i></i> API offline";
  }
}
checkApi();
setInterval(checkApi, 15000);
