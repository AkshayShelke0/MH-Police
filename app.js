```javascript
  const users = await getv("users") || {};
  const list = Object.entries(users)
    .filter(([uid, u]) => u && u.role !== "admin" && !u.blocked)
    .map(([uid, u]) => ({
      uid,
      name: u.name || u.username || "User",
      tokens: Number(u.tokens || 0)
    }))
    .sort((a, b) => b.tokens - a.tokens);

  const box = $("leaderboardList");
  box.innerHTML = "";

  if (!list.length) {
    box.textContent = "अजून कोणताही User उपलब्ध नाही.";
    return;
  }

  list.forEach((u, i) => {
    const div = document.createElement("div");
    div.className = "leader-row";
    div.textContent = `${i + 1}. ${u.name} — ${u.tokens} Tokens`;
    box.appendChild(div);
  });
}

$("leaderboardToggle").onclick = async () => {
  const panel = $("leaderboardPanel");
  const hidden = panel.classList.contains("hidden");

  if (hidden) {
    await leaderboard();
    panel.classList.remove("hidden");
    $("leaderboardToggle").textContent = "🏆 Leaderboard बंद करा";
  } else {
    panel.classList.add("hidden");
    $("leaderboardToggle").textContent = "🏆 Leaderboard पाहा";
  }
};

$("rankButton").onclick = () => {
  const tokens = Number(profile?.tokens || 0);

  const ranks = [
    ["पोलीस महासंचालक", 5000],
    ["अपर पोलीस महासंचालक", 3500],
    ["विशेष पोलीस महानिरीक्षक", 2500],
    ["पोलीस उपमहानिरीक्षक", 1800],
    ["पोलीस अधीक्षक", 1200],
    ["अपर पोलीस अधीक्षक", 800],
    ["उपविभागीय पोलीस अधिकारी", 500],
    ["पोलीस निरीक्षक", 300],
    ["सहाय्यक पोलीस निरीक्षक", 200],
    ["पोलीस उपनिरीक्षक", 100],
    ["पोलीस शिपाई", 50],
    ["भरती उमेदवार", 0]
  ];

  const currentIndex = ranks.findIndex(r => tokens >= r[1]);
  const current = ranks[currentIndex];

  let html = `
    <h3>🏅 तुमची Rank: ${current[0]}</h3>
    <p>तुमचे Tokens: <b>${tokens}</b></p>
    <hr>
    <h3>पुढील Rank</h3>
  `;

  if (currentIndex === 0) {
    html += "<p>🎉 तुम्ही सर्वोच्च Rank मिळवली आहे!</p>";
  } else {
    for (let i = currentIndex - 1; i >= 0; i--) {
      const needed = Math.max(0, ranks[i][1] - tokens);
      html += `
        <div class="rank-row">
          <b>${ranks[i][0]}</b>
          <span>${needed} Tokens बाकी</span>
        </div>
      `;
    }
  }

  $("rankDetails").innerHTML = html;
  $("rankModal").classList.remove("hidden");
};

$("closeRank").onclick = () => $("rankModal").classList.add("hidden");

function normalizeQuestion(q) {
  if (!q || typeof q !== "object") return null;

  const question = String(q.question || q.q || "").trim();
  const rawOptions = q.options || q.answers || [];

  if (!question || !Array.isArray(rawOptions) || rawOptions.length < 2) {
    return null;
  }

  const options = rawOptions.map(x => String(x ?? "").trim());

  if (options.some(x => !x)) return null;

  let correct = q.correct;

  if (typeof correct === "string") {
    const letter = correct.trim().toUpperCase();
    if (/^[A-D]$/.test(letter)) {
      correct = letter.charCodeAt(0) - 65;
    } else {
      const found = options.findIndex(x => x === correct.trim());
      correct = found;
    }
  }

  correct = Number(correct);

  if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) {
    return null;
  }

  return {
    question,
    options,
    correct,
    explanation: String(q.explanation || q.explain || "")
  };
}

function normalizeBank(data) {
  let source = data;

  if (data && !Array.isArray(data)) {
    source = data.questions || data.questionBank || data.data;
  }

  if (!Array.isArray(source)) return [];

  return source.map(normalizeQuestion).filter(Boolean);
}

async function loadBank() {
  const data = await getv("questionBank/current");

  if (data && Array.isArray(data.questions)) {
    bank = normalizeBank(data.questions);
    version = Number(data.version || 1);
  } else {
    bank = normalizeBank(data);
    version = 1;
  }

  return bank;
}

async function userQuestions() {
  await loadBank();

  if (!bank.length) {
    toast("सध्या प्रश्न उपलब्ध नाहीत. Admin शी संपर्क करा.");
    return [];
  }

  const uid = currentUser.uid;
  const usedData = await getv("progress/" + uid) || {};
  const wrongData = await getv("wrongQuestions/" + uid) || {};

  let wrongIds = Object.keys(wrongData)
    .filter(id => wrongData[id] && wrongData[id].version === version);

  const usedIds = Object.keys(usedData)
    .filter(id => usedData[id] && usedData[id].version === version);

  let available = bank.map((q, i) => ({
    ...q,
    id: String(i)
  }));

  const wrongFirst = available.filter(q => wrongIds.includes(q.id));
  const unused = available.filter(q =>
    !usedIds.includes(q.id) && !wrongIds.includes(q.id)
  );

  let pool = [...wrongFirst, ...unused];

  if (!pool.length) {
    // सर्व प्रश्न संपल्यावर जुने प्रश्न पुन्हा सुरू
    await setv("progress/" + uid, null);
    await setv("wrongQuestions/" + uid, null);
    pool = available;
    toast("सर्व प्रश्न पूर्ण झाले. प्रश्न पुन्हा सुरू होत आहेत.");
  }

  // प्रत्येक वेळी प्रश्नांचा क्रम बदलतो
  pool.sort(() => Math.random() - 0.5);

  return pool.slice(0, 10);
}

async function startQuiz() {
  if (busy) return;
  busy = true;

  try {
    questions = await userQuestions();

    if (!questions.length) return;

    qi = 0;
    answer = -1;
    answers = [];
    points = 0;

    $("quizArea").classList.remove("hidden");
    $("quizResult").classList.add("hidden");
    $("startQuiz").classList.add("hidden");

    renderQuestion();

  } catch (e) {
    toast("Quiz सुरू झाला नाही: " + e.message);
  } finally {
    busy = false;
  }
}

$("startQuiz").onclick = startQuiz;

function renderQuestion() {
  const q = questions[qi];

  answer = -1;
  $("questionNumber").textContent = `प्रश्न ${qi + 1} / ${questions.length}`;
  $("questionText").textContent = q.question;
  $("options").innerHTML = "";
  $("answerFeedback").innerHTML = "";
  $("checkAnswer").disabled = false;
  $("nextQuestion").classList.add("hidden");

  q.options.forEach((option, i) => {
    const label = document.createElement("label");
    label.className = "option";

    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "quizAnswer";
    radio.value = i;

    radio.onchange = () => {
      answer = i;
      document.querySelectorAll(".option").forEach(x =>
        x.classList.remove("selected")
      );
      label.classList.add("selected");
    };

    const span = document.createElement("span");
    span.textContent = option;

    label.append(radio, span);
    $("options").appendChild(label);
  });
}

**भाग 2 / 3**

```javascript
$("checkAnswer").onclick = async () => {
  if (answer < 0) {
    toast("कृपया एक उत्तर निवडा.");
    return;
  }

  const q = questions[qi];
  const correct = answer === q.correct;

  if (correct) {
    points += 5;
  } else {
    points -= 2;
  }

  answers.push({
    question: q.question,
    options: q.options,
    selected: answer,
    correct: q.correct,
    isCorrect: correct,
    explanation: q.explanation
  });

  document.querySelectorAll(".option").forEach((el, i) => {
    el.classList.add("disabled-option");

    if (i === q.correct) {
      el.classList.add("correct-option");
    }

    if (i === answer && !correct) {
      el.classList.add("wrong-option");
    }
  });

  const feedback = $("answerFeedback");

  if (correct) {
    feedback.innerHTML = `
      <div class="feedback-correct">
        ✅ बरोबर उत्तर! +5 Tokens
      </div>
    `;
  } else {
    feedback.innerHTML = `
      <div class="feedback-wrong">
        ❌ चुकीचे उत्तर! -2 Tokens
        <br>
        <b>योग्य उत्तर:</b> ${q.options[q.correct]}
      </div>
    `;
  }

  if (q.explanation) {
    const explain = document.createElement("p");
    explain.textContent = "स्पष्टीकरण: " + q.explanation;
    feedback.appendChild(explain);
  }

  $("checkAnswer").disabled = true;
  $("nextQuestion").classList.remove("hidden");

  try {
    const uid = currentUser.uid;
    const id = q.id;

    await setv(`progress/${uid}/${id}`, {
      version,
      answeredAt: Date.now(),
      correct
    });

    if (correct) {
      await setv(`wrongQuestions/${uid}/${id}`, null);
    } else {
      await setv(`wrongQuestions/${uid}/${id}`, {
        version,
        wrongAt: Date.now()
      });
    }

  } catch (e) {
    toast("उत्तर सेव्ह झाले नाही: " + e.message);
  }
};

$("nextQuestion").onclick = () => {
  qi++;

  if (qi < questions.length) {
    renderQuestion();
  } else {
    finishQuiz();
  }
};

async function finishQuiz() {
  $("quizArea").classList.add("hidden");
  $("quizResult").classList.remove("hidden");

  const uid = currentUser.uid;
  const oldTokens = Number(profile.tokens || 0);
  const newTokens = Math.max(0, oldTokens + points);

  try {
    await update(ref(db, "users/" + uid), {
      tokens: newTokens,
      exams: Number(profile.exams || 0) + 1
    });

    profile.tokens = newTokens;
    profile.exams = Number(profile.exams || 0) + 1;

    $("tokens").textContent = newTokens;
    $("exams").textContent = profile.exams;
    $("rank").textContent = rank(newTokens);
    $("rankButton").textContent = "🏅 Rank माहिती: " + rank(newTokens);

    $("resultScore").textContent =
      `या Quiz मध्ये ${points} Tokens मिळाले.`;

    $("resultReview").innerHTML = "";

    answers.forEach((a, i) => {
      const div = document.createElement("div");
      div.className = "review-item";

      const question = document.createElement("h4");
      question.textContent = `${i + 1}. ${a.question}`;

      const selected = document.createElement("p");
      selected.textContent =
        "तुमचे उत्तर: " + (a.options[a.selected] || "निवडले नाही");

      const correct = document.createElement("p");
      correct.textContent =
        "योग्य उत्तर: " + a.options[a.correct];

      const status = document.createElement("p");
      status.textContent = a.isCorrect
        ? "✅ बरोबर"
        : "❌ चूक";

      div.append(question, selected, correct, status);

      if (a.explanation) {
        const exp = document.createElement("p");
        exp.textContent = "स्पष्टीकरण: " + a.explanation;
        div.appendChild(exp);
      }

      $("resultReview").appendChild(div);
    });

    $("startQuiz").classList.remove("hidden");

  } catch (e) {
    toast("निकाल सेव्ह करताना त्रुटी: " + e.message);
  }
}

$("adminUploadForm").onsubmit = async e => {
  e.preventDefault();

  const file = $("questionFile").files[0];
  if (!file) return toast("JSON फाईल निवडा.");

  try {
    const textData = await file.text();
    const json = JSON.parse(textData);
    const parsed = normalizeBank(json);

    if (!parsed.length) {
      throw Error("JSON मध्ये वैध प्रश्न सापडले नाहीत.");
    }

    const newVersion = Date.now();

    await setv("questionBank/current", {
      version: newVersion,
      uploadedAt: new Date().toISOString(),
      fileName: file.name,
      total: parsed.length,
      questions: parsed
    });

    await push(ref(db, "questionBank/history"), {
      fileName: file.name,
      total: parsed.length,
      uploadedAt: new Date().toISOString(),
      version: newVersion
    });

    bank = parsed;
    version = newVersion;

    // नवीन प्रश्न आल्यावर जुन्या पूर्ण/चुकीच्या नोंदी काढणे
    await setv("exhaustedUsers", null);

    toast(`${parsed.length} प्रश्न यशस्वी अपलोड झाले.`);
    $("questionFile").value = "";

    await adminLoad();

  } catch (err) {
    toast("Upload अयशस्वी: " + err.message);
  }
};

$("deleteQuestions").onclick = async () => {
  const ok = confirm(
    "सध्या अपलोड केलेला प्रश्नसंच कायमचा हटवायचा आहे का?"
  );

  if (!ok) return;

  try {
    await setv("questionBank/current", null);
    await setv("exhaustedUsers", null);
    bank = [];

    toast("सध्याचा प्रश्नसंच हटवला.");
    await adminLoad();

  } catch (e) {
    toast("Delete अयशस्वी: " + e.message);
  }
};

async function adminLoad() {
  await settingsLoad();

  const users = await getv("users") || {};
  const list = Object.entries(users)
    .filter(([uid, u]) => uid !== ADMIN_UID && u && u.role !== "admin");

  $("adminUserCount").textContent = list.length;

  $("adminUsers").innerHTML = "";

  list.forEach(([uid, u]) => {
    const div = document.createElement("div");
    div.className = "admin-user";

    const info = document.createElement("div");
    info.innerHTML = `
      <b>${escapeHtml(u.name || "")}</b>
      <br>
      @${escapeHtml(u.username || "")}
      <br>
      Tokens: ${Number(u.tokens || 0)}
      <br>
      ${u.blocked ? "🚫 Blocked" : "✅ Active"}
    `;

    const actions = document.createElement("div");

    const block = document.createElement("button");
    block.textContent = u.blocked ? "Unblock" : "Block";
    block.onclick = async () => {
      await update(ref(db, "users/" + uid), {
        blocked: !u.blocked
      });
      toast("User status बदलला.");
      adminLoad();
    };

    const remove = document.createElement("button");
    remove.textContent = "Delete";
    remove.onclick = async () => {
      if (!confirm("हा User profile हटवायचा आहे का?")) return;

      try {
        await setv("users/" + uid, null);
        if (u.username) {
          await setv("usernames/" + u.username, null);
        }
        toast("User profile हटवली.");
        adminLoad();
      } catch (err) {
        toast("Delete अयशस्वी: " + err.message);
      }
    };

    actions.append(block, remove);
    div.append(info, actions);
    $("adminUsers").appendChild(div);
  });

  const current = await getv("questionBank/current");

  $("questionStatus").textContent = current
    ? `${current.fileName || "प्रश्नसंच"} — ${current.total || 0} प्रश्न`
    : "सध्या कोणताही प्रश्नसंच अपलोड नाही.";
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[ch]);
}

import {firebaseConfig} from "./firebase-config.js";
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  push,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const ADMIN_UID = "Ip9nfPj6tvZkNY3nLPhg4c1jN6J3";
const IG = "https://www.instagram.com/ll__sambhaji_shelke__ll?fqnt=dHRrdWFmcHZ4b3l6";

const $ = id => document.getElementById(id);

let currentUser = null;
let profile = null;
let settings = {};
let bank = [];
let version = 1;
let questions = [];
let qi = 0;
let answer = -1;
let answers = [];
let points = 0;
let registering = false;
let busy = false;

function toast(s) {
  const t = $("toast");
  t.textContent = s;
  t.style.display = "block";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.style.display = "none", 3500);
}

function show(id) {
  ["authView", "userView", "adminView"].forEach(x => {
    $(x).classList.add("hidden");
  });
  $(id).classList.remove("hidden");
}

const getv = async p => (await get(ref(db, p))).val();
const setv = (p, v) => set(ref(db, p), v);

function mail(u) {
  u = u.trim().toLowerCase();
  return u === "admin"
    ? "admin@mhpolice.app"
    : u + "@users.mhpolice.app";
}

function rank(n) {
  const r = [
    ["पोलीस महासंचालक", 5000],
    ["अपर पोलीस महासंचालक", 3500],
    ["विशेष पोलीस महानिरीक्षक", 2500],
    ["पोलीस उपमहानिरीक्षक", 1800],
    ["पोलीस अधीक्षक", 1200],
    ["अपर पोलीस अधीक्षक", 800],
    ["उपविभागीय पोलीस अधिकारी", 500],
    ["पोलीस निरीक्षक", 300],
    ["सहाय्यक पोलीस निरीक्षक", 200],
    ["पोलीस उपनिरीक्षक", 100],
    ["पोलीस शिपाई", 50],
    ["भरती उमेदवार", 0]
  ];

  return r.find(x => Number(n || 0) >= x[1])[0];
}

async function settingsLoad() {
  settings = await getv("site") || {};

  $("siteTitle").textContent = settings.title || "MH POLICE";
  $("siteSubtitle").textContent = settings.subtitle || "GENERAL KNOWLEDGE";
  $("footerText").textContent = settings.footer || "Created by Akshay Balasaheb Shelke";

  const link = settings.instagram || IG;

  $("instagramLink").href =
    /^https:\/\/(www\.)?instagram\.com\//i.test(link) ? link : IG;

  const bannerWrap = $("siteBannerWrap");
  const bannerImg = $("siteBanner");

  if (bannerWrap && bannerImg) {
    if (settings.banner) {
      bannerImg.src = settings.banner;
      bannerWrap.classList.remove("hidden");
    } else {
      bannerImg.removeAttribute("src");
      bannerWrap.classList.add("hidden");
    }
  }
}

$("loginForm").onsubmit = async e => {
  e.preventDefault();

  try {
    await signInWithEmailAndPassword(
      auth,
      mail($("loginUsername").value),
      $("loginPassword").value
    );
  } catch (x) {
    toast("लॉगिन अयशस्वी: " + x.message);
  }
};

$("registerForm").onsubmit = async e => {
  e.preventDefault();

  const name = $("regName").value.trim();
  const u = $("regUsername").value.trim().toLowerCase();
  const pw = $("regPassword").value;
  const phone = $("regPhone").value.trim();
  const district = $("regDistrict").value.trim();

  if (!/^[a-z0-9_]{4,24}$/.test(u) || u === "admin") {
    return toast("Username 4-24 अक्षरे/अंक/_ असावा.");
  }

  if (pw.length < 6 || !/^[0-9]{10}$/.test(phone)) {
    return toast("Password किमान 6 आणि मोबाईल 10 अंकी असावा.");
  }

  registering = true;

  let reserved = false;
  let created = null;

  try {
    const tx = await runTransaction(
      ref(db, "usernames/" + u),
      v => v === null ? "RESERVED" : undefined
    );

    if (!tx.committed) {
      throw Error("Username आधीच वापरात आहे.");
    }

    reserved = true;

    const c = await createUserWithEmailAndPassword(auth, mail(u), pw);
    created = c.user;

    profile = {
      name,
      username: u,
      phone,
      district,
      state: "महाराष्ट्र",
      role: "user",
      tokens: 0,
      exams: 0,
      blocked: false,
      createdAt: Date.now()
    };

    await setv("users/" + created.uid, profile);
    await setv("usernames/" + u, created.uid);

    currentUser = created;
    toast("नोंदणी यशस्वी");

  } catch (x) {
    if (reserved && !created) {
      try {
        await setv("usernames/" + u, null);
      } catch (_) {}
    }

    toast("नोंदणी अयशस्वी: " + x.message);

  } finally {
    registering = false;

    if (created) {
      await route(created);
    }
  }
};

$("loginTab").onclick = () => {
  $("loginTab").classList.add("active");
  $("registerTab").classList.remove("active");
  $("loginForm").classList.remove("hidden");
  $("registerForm").classList.add("hidden");
};

$("registerTab").onclick = () => {
  $("registerTab").classList.add("active");
  $("loginTab").classList.remove("active");
  $("registerForm").classList.remove("hidden");
  $("loginForm").classList.add("hidden");
};

async function route(u) {
  currentUser = u;
  profile = await getv("users/" + u.uid);

  if (!profile) {
    toast("प्रोफाइल सापडली नाही.");
    await signOut(auth);
    return;
  }

  if (profile.blocked && u.uid !== ADMIN_UID) {
    toast("Admin ने खाते बंद केले आहे.");
    await signOut(auth);
    return;
  }

  if (u.uid === ADMIN_UID || profile.role === "admin") {
    show("adminView");
    await adminLoad();
  } else {
    show("userView");
    await userLoad();
  }
}

onAuthStateChanged(auth, async u => {
  if (registering) return;

  if (!u) {
    currentUser = null;
    profile = null;
    show("authView");

    try {
      await settingsLoad();
    } catch (e) {}

    return;
  }

  try {
    await route(u);
  } catch (e) {
    toast(e.message);
  }
});

$("logoutBtn").onclick = $("adminLogout").onclick = () => signOut(auth);

async function userLoad() {
  await settingsLoad();

  profile = await getv("users/" + currentUser.uid);

  $("welcome").textContent = "नमस्कार, " + profile.name;
  $("tokens").textContent = profile.tokens || 0;
  $("exams").textContent = profile.exams || 0;
  $("rank").textContent = rank(profile.tokens);
  $("rankButton").textContent = "🏅 Rank माहिती: " + rank(profile.tokens);
  $("leaderboardPanel").classList.add("hidden");
  $("leaderboardToggle").textContent = "🏆 Leaderboard पाहा";
}

      await setv(`users/${uid}/tokens`, Number(n));
      await adminUsers();
    };

    const block = document.createElement("button");
    block.className = "danger";
    block.textContent = u.blocked ? "Unblock" : "Block";

    block.onclick = async () => {
      await setv(`users/${uid}/blocked`, !u.blocked);
      await adminUsers();
    };

    row.append(label, tok, block);
    $("usersTable").append(row);
  });
}

async function adminExhausted() {
  const data = await getv("exhaustedUsers") || {};

  $("exhaustedUsers").innerHTML = "";

  const vals = Object.values(data);

  if (!vals.length) {
    $("exhaustedUsers").textContent =
      "सध्या कोणाचेही प्रश्न संपलेले नाहीत.";
    return;
  }

  vals.forEach(u => {
    const p = document.createElement("p");
    p.textContent = `${u.name} (${u.username}) — प्रश्न संपले`;
    $("exhaustedUsers").append(p);
  });
}

async function historyLoad() {
  const data = await getv("questionBank/uploads") || {};

  $("uploadHistory").innerHTML = "";

  Object.values(data)
    .sort((a, b) => b.uploadedAt - a.uploadedAt)
    .slice(0, 10)
    .forEach(x => {
      const p = document.createElement("p");

      p.textContent =
        `Version ${x.version} · ${x.questionCount} प्रश्न · ${new Date(x.uploadedAt).toLocaleString("mr-IN")}`;

      $("uploadHistory").append(p);
    });
}

$("saveSettings").onclick = async () => {
  const ig = $("editInstagram").value.trim();

  if (ig && !/^https:\/\/(www\.)?instagram\.com\//i.test(ig)) {
    return toast("योग्य Instagram URL द्या.");
  }

  settings = {
    ...settings,
    title: $("editTitle").value.trim() || "MH POLICE",
    subtitle: $("editSubtitle").value.trim() || "GENERAL KNOWLEDGE",
    footer: $("editFooter").value.trim(),
    instagram: ig || IG,
    notice: $("noticeInput").value.trim()
  };

  try {
    await setv("site", settings);
    await settingsLoad();
    toast("Settings जतन झाल्या.");
  } catch (e) {
    toast(e.message);
  }
};

$("uploadQuestions").onclick = async () => {
  const f = $("questionFile").files[0];

  if (!f) return toast("JSON फाईल निवडा.");

  try {
    if (!currentUser || !currentUser.uid) {
      throw Error("Admin Login पुन्हा करा.");
    }

    const raw = JSON.parse(await f.text());

    if (!Array.isArray(raw) || raw.length < 10) {
      throw Error("किमान 10 प्रश्न हवेत.");
    }

    const ver =
      (Number(await getv("questionBank/version")) || 0) + 1;

    const ids = new Set();

    const qs = raw.map((q, i) => {
      if (
        !q ||
        typeof q.question !== "string" ||
        !q.question.trim() ||
        !Array.isArray(q.options) ||
        q.options.length < 2 ||
        q.options.some(x => typeof x !== "string") ||
        !Number.isInteger(q.answer) ||
        q.answer < 0 ||
        q.answer >= q.options.length
      ) {
        throw Error(`प्रश्न ${i + 1} चुकीचा आहे.`);
      }

      const id = String(q.id || `v${ver}_q${i + 1}`);

      if (ids.has(id)) {
        throw Error("Duplicate ID: " + id);
      }

      ids.add(id);

      return {
        id,
        question: q.question.trim(),
        options: q.options,
        answer: q.answer
      };
    });

    const uploadTime = Date.now();

    await setv("questionBank/current", {
      questions: qs,
      uploadedAt: uploadTime,
      uploadedBy: currentUser.uid
    });

    await setv("questionBank/version", ver);

    await push(ref(db, "questionBank/uploads"), {
      version: ver,
      questionCount: qs.length,
      uploadedAt: uploadTime,
      uploadedBy: currentUser.uid
    });

    await setv("exhaustedUsers", null);

    $("questionStatus").textContent =
      `${qs.length} प्रश्न अपलोड. Version ${ver}`;

    $("questionFile").value = "";

    await historyLoad();
    await adminExhausted();

    toast("प्रश्न अपलोड झाले.");

  } catch (e) {
    console.error("Question Upload Error:", e);
    toast("Upload अयशस्वी: " + e.message);
  }
};

$("deleteQuestions").onclick = async () => {
  if (!confirm("सध्याचा JSON प्रश्नसंच delete करायचा आहे का? Upload history नोंद म्हणून राहील.")) return;

  try {
    await setv("questionBank/current", null);
    await setv("exhaustedUsers", null);
    $("questionStatus").textContent = "सध्याचा प्रश्नसंच delete केला आहे.";
    await adminExhausted();
    toast("सध्याचा JSON प्रश्नसंच delete झाला.");
  } catch (e) {
    toast("Delete अयशस्वी: " + e.message);
  }
};

function bannerData(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();

    r.onerror = () => reject(Error("Image वाचता आली नाही"));

    r.onload = () => {
      const im = new Image();

      im.onerror = () => reject(Error("चुकीची image"));

      im.onload = () => {
        const s = Math.min(1, 1200 / im.width);
        const c = document.createElement("canvas");

        c.width = im.width * s;
        c.height = im.height * s;

        c.getContext("2d").drawImage(
          im,
          0,
          0,
          c.width,
          c.height
        );

        resolve(c.toDataURL("image/jpeg", 0.65));
      };

      im.src = r.result;
    };

    r.readAsDataURL(file);
  });
}

$("uploadBanner").onclick = async () => {
  const f = $("bannerFile").files[0];

  if (!f) return toast("Banner image निवडा.");

  if (!f.type.startsWith("image/") || f.size > 8 * 1024 * 1024) {
    return toast("8MB पेक्षा लहान image निवडा.");
  }

  try {
    const data = await bannerData(f);

    if (data.length > 350000) {
      throw Error("Image अजून लहान निवडा.");
    }

    await update(ref(db, "site"), {
      banner: data
    });

    await settingsLoad();
    toast("Banner बदलला.");

  } catch (e) {
    toast(e.message);
  }
};

$("deleteBanner").onclick = async () => {
  if (!confirm("Banner काढून टाकायचा आहे का?")) return;

  try {
    await update(ref(db, "site"), { banner: null });
    await settingsLoad();
    toast("Banner काढला.");
  } catch (e) {
    toast("Banner delete अयशस्वी: " + e.message);
  }
};

settingsLoad().catch(console.error);