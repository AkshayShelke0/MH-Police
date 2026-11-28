import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase, ref, get, set, update, push, runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const ADMIN_UID = "Ip9nfPj6tvZkNY3nLPhg4c1jN6J3";
const DEFAULT_IG = "https://www.instagram.com/ll__sambhaji_shelke__ll?fqnt=dHRrdWFmcHZ4b3l6";
const $ = id => document.getElementById(id);

let currentUser = null;
let profile = null;
let settings = {};
let bank = [];
let bankVersion = 1;
let quizQuestions = [];
let questionIndex = 0;
let selectedAnswer = -1;
let quizAnswers = [];
let quizPoints = 0;
let answerChecked = false;
let busy = false;
let registering = false;

function toast(message) {
  const el = $("toast");
  if (!el) { alert(message); return; }
  el.textContent = message;
  el.style.display = "block";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.style.display = "none"; }, 3500);
}
function showView(id) {
  ["authView", "userView", "adminView"].forEach(view => $(view)?.classList.add("hidden"));
  $(id)?.classList.remove("hidden");
}
const getv = async path => (await get(ref(db, path))).val();
const setv = (path, value) => set(ref(db, path), value);
function emailForUsername(username) {
  const u = String(username || "").trim().toLowerCase();
  return u === "admin" ? "admin@mhpolice.app" : `${u}@users.mhpolice.app`;
}
const RANKS = [
  ["पोलीस महासंचालक", 2000000],
  ["अपर पोलीस महासंचालक", 1500000],
  ["विशेष पोलीस महानिरीक्षक / सह पोलीस आयुक्त", 1000000],
  ["पोलीस उपमहानिरीक्षक / अपर पोलीस आयुक्त", 700000],
  ["पोलीस अधीक्षक / पोलीस उपआयुक्त", 500000],
  ["अपर पोलीस अधीक्षक", 350000],
  ["पोलीस उपअधीक्षक / सहाय्यक पोलीस आयुक्त", 300000],
  ["पोलीस निरीक्षक", 200000],
  ["सहाय्यक पोलीस निरीक्षक", 130000],
  ["पोलीस उपनिरीक्षक", 70000],
  ["सहाय्यक पोलीस उपनिरीक्षक", 30000],
  ["पोलीस हवालदार", 15000],
  ["पोलीस नाईक", 8000],
  ["पोलीस शिपाई", 1000],
  ["भरती उमेदवार", 0]
];
function rankName(tokens) {
  const value = Number(tokens || 0);
  return RANKS.find(item => value >= item[1])[0];
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

async function loadSettings() {
  settings = await getv("site") || {};
  $("siteTitle").textContent = settings.title || "MH POLICE";
  $("siteSubtitle").textContent = settings.subtitle || "GENERAL KNOWLEDGE";
  $("footerText").textContent = settings.footer || "Created by Akshay Balasaheb Shelke";
  const instagram = settings.instagram || DEFAULT_IG;
  $("instagramLink").href = /^https:\/\/(www\.)?instagram\.com\//i.test(instagram) ? instagram : DEFAULT_IG;
  if (settings.notice) {
    // सूचना सध्या HTML मध्ये स्वतंत्र जागा नाही; ती settings मध्ये सुरक्षित ठेवली जाते.
  }
  const wrap = $("siteBannerWrap");
  const image = $("siteBanner");
  if (settings.banner) {
    image.src = settings.banner;
    wrap.classList.remove("hidden");
  } else {
    image.removeAttribute("src");
    wrap.classList.add("hidden");
  }
}

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const username = $("loginUsername").value.trim().toLowerCase();
  const password = $("loginPassword").value;
  try {
    await signInWithEmailAndPassword(auth, emailForUsername(username), password);
  } catch (error) {
    toast("लॉगिन अयशस्वी: " + error.message);
  }
});

$("registerForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (registering) return;
  const name = $("regName").value.trim();
  const username = $("regUsername").value.trim().toLowerCase();
  const password = $("regPassword").value;
  const phone = $("regPhone").value.trim();
  const district = $("regDistrict").value.trim();

  if (!/^[a-z0-9_]{4,24}$/.test(username) || username === "admin") {
    toast("Username 4 ते 24 इंग्रजी अक्षरे, अंक किंवा _ असावा.");
    return;
  }
  if (password.length < 6 || !/^[0-9]{10}$/.test(phone)) {
    toast("Password किमान 6 अक्षरांचा आणि मोबाईल नंबर 10 अंकी असावा.");
    return;
  }

  registering = true;
  let reservationMade = false;
  let createdUser = null;
  try {
    const reservation = await runTransaction(ref(db, `usernames/${username}`), value =>
      value === null ? "RESERVED" : undefined
    );
    if (!reservation.committed) throw new Error("हा Username आधीच वापरात आहे.");
    reservationMade = true;

    const credential = await createUserWithEmailAndPassword(auth, emailForUsername(username), password);
    createdUser = credential.user;

    const newProfile = {
      name, username, phone, district, state: "महाराष्ट्र",
      role: "user", tokens: 0, exams: 0, blocked: false,
      createdAt: Date.now()
    };
    await setv(`users/${createdUser.uid}`, newProfile);
    await setv(`usernames/${username}`, createdUser.uid);
    profile = newProfile;
    currentUser = createdUser;
    toast("नोंदणी यशस्वी झाली.");
  } catch (error) {
    if (reservationMade && !createdUser) {
      try { await setv(`usernames/${username}`, null); } catch (_) {}
    }
    toast("नोंदणी अयशस्वी: " + error.message);
  } finally {
    registering = false;
    if (createdUser) {
      try { await routeUser(createdUser); }
      catch (error) { toast("प्रोफाइल उघडताना त्रुटी: " + error.message); }
    }
  }
});

$("loginTab").addEventListener("click", () => {
  $("loginTab").classList.add("active");
  $("registerTab").classList.remove("active");
  $("loginForm").classList.remove("hidden");
  $("registerForm").classList.add("hidden");
});
$("registerTab").addEventListener("click", () => {
  $("registerTab").classList.add("active");
  $("loginTab").classList.remove("active");
  $("registerForm").classList.remove("hidden");
  $("loginForm").classList.add("hidden");
});
$("logoutBtn").addEventListener("click", () => signOut(auth));
$("adminLogout").addEventListener("click", () => signOut(auth));

async function routeUser(user) {
  currentUser = user;
  profile = await getv(`users/${user.uid}`);
  if (!profile) {
    toast("तुमची प्रोफाइल सापडली नाही. Admin शी संपर्क करा.");
    await signOut(auth);
    return;
  }
  if (profile.blocked && user.uid !== ADMIN_UID) {
    toast("Admin ने तुमचे खाते बंद केले आहे.");
    await signOut(auth);
    return;
  }
  if (user.uid === ADMIN_UID || profile.role === "admin") {
    showView("adminView");
    await adminLoad();
  } else {
    showView("userView");
    await userLoad();
  }
}

onAuthStateChanged(auth, async user => {
  if (registering) return;
  if (!user) {
    currentUser = null;
    profile = null;
    showView("authView");
    try { await loadSettings(); } catch (error) { console.error(error); }
    return;
  }
  try { await routeUser(user); }
  catch (error) { console.error(error); toast("डेटा लोड करताना त्रुटी: " + error.message); }
});

async function userLoad() {
  await loadSettings();
  profile = await getv(`users/${currentUser.uid}`) || profile;
  $("welcome").textContent = "नमस्कार, " + (profile.name || profile.username || "विद्यार्थी");
  $("tokens").textContent = Number(profile.tokens || 0);
  $("exams").textContent = Number(profile.exams || 0);
  $("rank").textContent = rankName(profile.tokens);
  $("leaderboardPanel").classList.add("hidden");
  $("leaderboardToggle").textContent = "🏆 Leaderboard पाहा";
  $("quizPanel").classList.add("hidden");
  $("startQuiz").classList.remove("hidden");
}

async function leaderboard() {
  const users = await getv("users") || {};
  const entries = Object.entries(users)
    .filter(([uid, user]) => uid !== ADMIN_UID && user && user.role !== "admin" && !user.blocked)
    .map(([, user]) => ({ name: user.name || user.username || "विद्यार्थी", tokens: Number(user.tokens || 0) }))
    .sort((a, b) => b.tokens - a.tokens);
  const box = $("leaderboard");
  box.innerHTML = "";
  if (!entries.length) {
    box.textContent = "अजून कोणताही विद्यार्थी उपलब्ध नाही.";
    return;
  }
  entries.forEach((user, index) => {
    const row = document.createElement("div");
    row.className = "table-row";
    row.textContent = `${index + 1}. ${user.name} — ${user.tokens} Tokens`;
    box.appendChild(row);
  });
}
$("leaderboardToggle").addEventListener("click", async () => {
  const panel = $("leaderboardPanel");
  if (panel.classList.contains("hidden")) {
    try {
      await leaderboard();
      panel.classList.remove("hidden");
      $("leaderboardToggle").textContent = "🏆 Leaderboard बंद करा";
    } catch (error) { toast("Leaderboard लोड झाले नाही: " + error.message); }
  } else {
    panel.classList.add("hidden");
    $("leaderboardToggle").textContent = "🏆 Leaderboard पाहा";
  }
});

$("rankButton").addEventListener("click", () => {
  const tokens = Number(profile?.tokens || 0);
  const currentIndex = RANKS.findIndex(rank => tokens >= rank[1]);
  let html = `<h3>🏅 तुमची Rank: ${RANKS[currentIndex][0]}</h3><p>तुमचे Tokens: <b>${tokens}</b></p><hr><h3>पुढील Rank</h3>`;
  if (currentIndex === 0) html += "<p>🎉 तुम्ही सर्वोच्च Rank मिळवली आहे!</p>";
  else {
    for (let i = currentIndex - 1; i >= 0; i--) {
      html += `<div class="rank-row"><b>${RANKS[i][0]} (${RANKS[i][1]} Tokens)</b><span>${RANKS[i][1] - tokens} Tokens बाकी</span></div>`;
    }
  }
  html += '<hr><h3>संपूर्ण Rank पातळी</h3>';
  RANKS.slice().reverse().forEach(rank => { html += `<div class="rank-row"><b>${rank[0]}</b><span>${rank[1].toLocaleString("en-IN")} Tokens</span></div>`; });
  $("rankDetails").innerHTML = html;
  $("rankModal").classList.remove("hidden");
});
$("closeRank").addEventListener("click", () => $("rankModal").classList.add("hidden"));

function normalizeQuestion(question, index) {
  if (!question || typeof question !== "object") return null;
  const title = String(question.question || question.q || "").trim();
  const options = question.options;
  const answer = Number(question.answer);
  if (!title || !Array.isArray(options) || options.length < 2 ||
      options.some(option => typeof option !== "string" || !option.trim()) ||
      !Number.isInteger(answer) || answer < 0 || answer >= options.length) return null;
  return {
    id: String(question.id || `q${index + 1}`),
    question: title,
    options: options.map(option => option.trim()),
    answer,
    explanation: String(question.explanation || question.explain || "")
  };
}
function stableQuestionId(question) {
  const source = `${question.question.trim().toLowerCase()}|${question.options.map(x => x.trim().toLowerCase()).join("|")}`;
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) { hash ^= source.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return `q_${(hash >>> 0).toString(16)}`;
}
async function loadQuestionBank() {
  const files = await getv("questionBank/files") || {};
  const fileEntries = Object.entries(files);
  bank = [];
  if (fileEntries.length) {
    fileEntries.forEach(([fileId, fileData]) => {
      const qs = Array.isArray(fileData?.questions) ? fileData.questions : [];
      qs.forEach((raw, index) => {
        const q = normalizeQuestion(raw, index);
        if (q) bank.push({ ...q, id: stableQuestionId(q), sourceFileId: fileId });
      });
    });
  }
  // जुन्या आवृत्तीतील current JSON असल्यास नवीन फाईल्ससोबत तोही समाविष्ट होतो.
  const legacy = await getv("questionBank/current");
  const legacyQs = Array.isArray(legacy?.questions) ? legacy.questions : [];
  legacyQs.map((raw, index) => normalizeQuestion(raw, index)).filter(Boolean)
    .forEach(q => bank.push({ ...q, id: stableQuestionId(q), sourceFileId: "legacy" }));
  bankVersion = Number(await getv("questionBank/version")) || 1;
  return bank;
}
async function getQuestionsForUser() {
  await loadQuestionBank();
  if (!bank.length) {
    toast("सध्या प्रश्न उपलब्ध नाहीत. Admin ने JSON प्रश्नसंच अपलोड करावा.");
    return [];
  }
  const uid = currentUser.uid;
  const wrong = await getv(`wrongQuestions/${uid}`) || {};
  const mastered = await getv(`masteredQuestions/${uid}`) || {};
  const all = bank.filter(question => !mastered[question.id]);
  const wrongFirst = all.filter(question => !!wrong[question.id]);
  const attemptedWrong = new Set(wrongFirst.map(q => q.id));
  const unused = all.filter(question => !attemptedWrong.has(question.id));
  if (!all.length) {
    await setv(`exhaustedUsers/${uid}`, { uid, name: profile?.name || "", username: profile?.username || "", exhaustedAt: Date.now() });
    toast("अभिनंदन! तुम्ही सर्व प्रश्नांची उत्तरे बरोबर दिली आहेत. नवीन प्रश्नांसाठी Admin ची वाट पाहा.");
    return [];
  }
  const shuffle = items => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    return copy;
  };
  return [...shuffle(wrongFirst), ...shuffle(unused)].slice(0, 10);
}

$("startQuiz").addEventListener("click", startQuiz);
async function startQuiz() {
  if (busy) return;
  busy = true;
  try {
    quizQuestions = await getQuestionsForUser();
    if (!quizQuestions.length) return;
    questionIndex = 0;
    selectedAnswer = -1;
    quizAnswers = [];
    quizPoints = 0;
    answerChecked = false;
    $("quizPanel").classList.remove("hidden");
    $("exitQuiz").classList.remove("hidden");
    $("startQuiz").classList.add("hidden");
    renderQuestion();
  } catch (error) {
    toast("परीक्षा सुरू झाली नाही: " + error.message);
  } finally { busy = false; }
}
function renderQuestion() {
  const question = quizQuestions[questionIndex];
  selectedAnswer = -1;
  answerChecked = false;
  $("questionNumber").textContent = `प्रश्न ${questionIndex + 1} / ${quizQuestions.length}`;
  $("questionText").textContent = question.question;
  $("options").innerHTML = "";
  $("answerFeedback").innerHTML = "";
  $("answerFeedback").classList.add("hidden");
  $("nextQuestion").classList.remove("hidden");
  $("nextQuestion").disabled = true;
  $("nextQuestion").textContent = "उत्तर तपासा";
  $("exitQuiz").classList.remove("hidden");

  question.options.forEach((option, index) => {
    const label = document.createElement("label");
    label.className = "option";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "quizAnswer";
    radio.value = String(index);
    radio.style.width = "auto";
    radio.addEventListener("change", () => {
      if (answerChecked) return;
      selectedAnswer = index;
      document.querySelectorAll("#options .option").forEach(item => item.classList.remove("selected"));
      label.classList.add("selected");
      $("nextQuestion").disabled = false;
    });
    const span = document.createElement("span");
    span.textContent = option;
    label.append(radio, span);
    $("options").appendChild(label);
  });
}
$("nextQuestion").addEventListener("click", async () => {
  if (!answerChecked) {
    await checkAnswer();
    return;
  }
  questionIndex++;
  if (questionIndex < quizQuestions.length) renderQuestion();
  else await finishQuiz();
});
async function checkAnswer() {
  if (selectedAnswer < 0) {
    toast("कृपया एक उत्तर निवडा.");
    return;
  }
  const question = quizQuestions[questionIndex];
  const isCorrect = selectedAnswer === question.answer;
  quizPoints += isCorrect ? 5 : -2;
  quizAnswers.push({
    question: question.question,
    options: question.options,
    selected: selectedAnswer,
    correct: question.answer,
    isCorrect,
    explanation: question.explanation
  });

  document.querySelectorAll("#options .option").forEach((label, index) => {
    const radio = label.querySelector("input");
    if (radio) radio.disabled = true;
    if (index === question.answer) label.classList.add("answer-correct");
    if (index === selectedAnswer && !isCorrect) label.classList.add("answer-wrong");
  });
  const feedback = $("answerFeedback");
  feedback.classList.remove("hidden");
  feedback.innerHTML = isCorrect
    ? '<div class="feedback feedback-correct">✅ बरोबर उत्तर! +5 Tokens</div>'
    : `<div class="feedback feedback-wrong">❌ चुकीचे उत्तर! -2 Tokens<br><b>योग्य उत्तर:</b> ${escapeHtml(question.options[question.answer])}</div>`;
  if (question.explanation) {
    const explanation = document.createElement("p");
    explanation.textContent = "स्पष्टीकरण: " + question.explanation;
    feedback.appendChild(explanation);
  }
  answerChecked = true;
  $("nextQuestion").textContent = questionIndex === quizQuestions.length - 1 ? "निकाल पाहा" : "पुढील प्रश्न";

  const uid = currentUser.uid;
  try {
    if (isCorrect) {
      await setv(`masteredQuestions/${uid}/${question.id}`, { masteredAt: Date.now(), question: question.question });
      await setv(`wrongQuestions/${uid}/${question.id}`, null);
    } else {
      await setv(`wrongQuestions/${uid}/${question.id}`, { wrongAt: Date.now(), question: question.question });
    }
    const masteredNow = await getv(`masteredQuestions/${uid}`) || {};
    if (bank.every(item => !!masteredNow[item.id])) {
      await setv(`exhaustedUsers/${uid}`, { uid, name: profile?.name || "", username: profile?.username || "", exhaustedAt: Date.now() });
    }
  } catch (error) {
    toast("उत्तराची नोंद सेव्ह झाली नाही: " + error.message);
  }
}
async function finishQuiz() {
  const correctCount = quizAnswers.filter(item => item.isCorrect).length;
  const oldTokens = Number(profile.tokens || 0);
  const newTokens = Math.max(0, oldTokens + quizPoints);
  const newExams = Number(profile.exams || 0) + 1;
  try {
    await update(ref(db, `users/${currentUser.uid}`), { tokens: newTokens, exams: newExams });
    profile.tokens = newTokens;
    profile.exams = newExams;
    $("tokens").textContent = newTokens;
    $("exams").textContent = newExams;
    $("rank").textContent = rankName(newTokens);
    $("quizPanel").classList.remove("hidden");
    $("questionNumber").textContent = "परीक्षा पूर्ण";
    $("questionText").textContent = "";
    const summary = document.createElement("div");
    summary.className = "panel";
    summary.innerHTML = `<h3>तुमचा निकाल</h3><p style="font-size:1.5rem;font-weight:bold">${correctCount} / 10 बरोबर</p>`;
    $("options").replaceChildren(summary);
    $("answerFeedback").classList.add("hidden");
    $("nextQuestion").classList.add("hidden");
    $("exitQuiz").classList.add("hidden");
    $("startQuiz").classList.remove("hidden");
    $("startQuiz").textContent = "🚀 पुन्हा परीक्षा सुरू करा";
    toast("परीक्षा पूर्ण झाली. निकाल सेव्ह झाला.");
  } catch (error) {
    toast("निकाल सेव्ह करताना त्रुटी: " + error.message);
    $("startQuiz").classList.remove("hidden");
  }
}
$("exitQuiz").addEventListener("click", async () => {
  if (!confirm("परीक्षा आत्ताच बंद करायची आहे का? आतापर्यंतची बरोबर उत्तरे मोजली जातील.")) return;
  await finishQuiz();
});

async function adminLoad() {
  await loadSettings();
  await adminUsers();
  await adminExhausted();
  await adminQuestionFiles();
  $("editTitle").value = settings.title || "MH POLICE";
  $("editSubtitle").value = settings.subtitle || "GENERAL KNOWLEDGE";
  $("editFooter").value = settings.footer || "Created by Akshay Balasaheb Shelke";
  $("editInstagram").value = settings.instagram || DEFAULT_IG;
  $("noticeInput").value = settings.notice || "";
}
async function adminUsers() {
  const users = await getv("users") || {};
  const entries = Object.entries(users).filter(([uid, user]) => uid !== ADMIN_UID && user && user.role !== "admin");
  $("usersTable").innerHTML = "";
  if (!entries.length) $("usersTable").textContent = "अजून विद्यार्थी नोंदणीकृत नाहीत.";
  entries.forEach(([uid, user]) => {
    const row = document.createElement("div");
    row.className = "table-row";
    const label = document.createElement("span");
    label.textContent = `${user.name || user.username || "विद्यार्थी"} (@${user.username || "-"}) · ${Number(user.tokens || 0)} Tokens`;
    const actions = document.createElement("div");
    const adjust = document.createElement("button");
    adjust.className = "secondary";
    adjust.textContent = "Tokens +/-";
    adjust.addEventListener("click", async () => {
      const raw = prompt(`Tokens किती वाढवायचे किंवा कमी करायचे?
उदा. 500 किंवा -200
सध्याचे: ${Number(user.tokens || 0)}`);
      if (raw === null) return;
      const delta = Number(raw);
      if (!Number.isFinite(delta) || !Number.isInteger(delta)) { toast("पूर्णांक Tokens द्या."); return; }
      const next = Math.max(0, Number(user.tokens || 0) + delta);
      try { await setv(`users/${uid}/tokens`, next); toast(`Tokens अपडेट झाले: ${next}`); await adminUsers(); }
      catch (error) { toast("Tokens बदलता आले नाहीत: " + error.message); }
    });
    const block = document.createElement("button");
    block.className = "secondary";
    block.textContent = user.blocked ? "Unblock" : "Block";
    block.addEventListener("click", async () => {
      try {
        await setv(`users/${uid}/blocked`, !user.blocked);
        toast("विद्यार्थ्याचा Status बदलला.");
        await adminUsers();
      } catch (error) { toast("Status बदलता आला नाही: " + error.message); }
    });
    const remove = document.createElement("button");
    remove.className = "danger";
    remove.textContent = "Delete";
    remove.addEventListener("click", async () => {
      if (!confirm("हा विद्यार्थी खाते कायमचे हटवायचे का?")) return;
      try {
        await setv(`users/${uid}`, null);
        if (user.username) await setv(`usernames/${user.username}`, null);
        toast("विद्यार्थी खाते हटवले.");
        await adminUsers();
      } catch (error) { toast("Delete अयशस्वी: " + error.message); }
    });
    actions.append(adjust, block, remove);
    row.append(label, actions);
    $("usersTable").appendChild(row);
  });
}
async function adminExhausted() {
  const data = await getv("exhaustedUsers") || {};
  const box = $("exhaustedUsers");
  box.innerHTML = "";
  const values = Object.values(data);
  if (!values.length) {
    box.textContent = "सध्या कोणत्याही विद्यार्थ्याचे सर्व प्रश्न संपलेले नाहीत.";
    return;
  }
  values.forEach(user => {
    const p = document.createElement("p");
    p.textContent = `${user.name || "विद्यार्थी"} (@${user.username || "-"}) — सर्व प्रश्न पूर्ण`;
    box.appendChild(p);
  });
}
async function adminQuestionFiles() {
  const files = await getv("questionBank/files") || {};
  const entries = Object.entries(files);
  const legacy = await getv("questionBank/current");
  const legacyCount = Array.isArray(legacy?.questions) ? legacy.questions.length : 0;
  const totalQuestions = entries.reduce((sum, [, item]) => sum + (Array.isArray(item.questions) ? item.questions.length : 0), legacyCount);
  const totalFiles = entries.length + (legacyCount ? 1 : 0);
  $("questionStatus").textContent = `${totalQuestions} एकूण प्रश्न · ${totalFiles} JSON फाईल्स`;
  const select = $("deleteFileSelect");
  select.innerHTML = "";
  if (legacyCount) {
    const option = document.createElement("option"); option.value = "legacy";
    option.textContent = `${legacy.fileName || "जुनी JSON फाईल"} (${legacyCount} प्रश्न)`;
    select.appendChild(option);
  }
  entries.sort((a,b) => Number(b[1].uploadedAt || 0) - Number(a[1].uploadedAt || 0)).forEach(([id, item]) => {
    const option = document.createElement("option"); option.value = id;
    option.textContent = `${item.fileName || "JSON"} (${(item.questions || []).length} प्रश्न)`;
    select.appendChild(option);
  });
  $("deleteSelectedFile").disabled = !select.options.length;
  const box = $("uploadHistory"); box.innerHTML = "";
  if (legacyCount) {
    const p = document.createElement("p");
    p.textContent = `${legacy.fileName || "जुनी JSON फाईल"} · ${legacyCount} प्रश्न`;
    box.appendChild(p);
  }
  if (!entries.length && !legacyCount) { box.textContent = "अजून JSON फाईल अपलोड केलेली नाही."; return; }
  entries.forEach(([, item]) => {
    const p = document.createElement("p");
    p.textContent = `${item.fileName || "JSON"} · ${(item.questions || []).length} प्रश्न · ${new Date(item.uploadedAt || Date.now()).toLocaleString("mr-IN")}`;
    box.appendChild(p);
  });
}

$("saveSettings").addEventListener("click", async () => {
  const instagram = $("editInstagram").value.trim();
  if (instagram && !/^https:\/\/(www\.)?instagram\.com\//i.test(instagram)) {
    toast("योग्य Instagram URL द्या.");
    return;
  }
  const newSettings = {
    title: $("editTitle").value.trim() || "MH POLICE",
    subtitle: $("editSubtitle").value.trim() || "GENERAL KNOWLEDGE",
    footer: $("editFooter").value.trim() || "Created by Akshay Balasaheb Shelke",
    instagram: instagram || DEFAULT_IG,
    notice: $("noticeInput").value.trim(),
    ...(settings.banner ? { banner: settings.banner } : {})
  };
  try {
    await setv("site", newSettings);
    await loadSettings();
    toast("Website Settings सेव्ह झाल्या.");
  } catch (error) { toast("Settings सेव्ह झाल्या नाहीत: " + error.message); }
});

$("uploadQuestions").addEventListener("click", async () => {
  const file = $("questionFile").files[0];
  if (!file) { toast("JSON फाईल निवडा."); return; }
  try {
    const raw = JSON.parse(await file.text());
    if (!Array.isArray(raw) || raw.length < 10) throw new Error("JSON मध्ये किमान 10 प्रश्न हवेत.");
    const ids = new Set();
    const questions = raw.map((item, index) => {
      const q = normalizeQuestion(item, index);
      if (!q) throw new Error(`प्रश्न क्रमांक ${index + 1} चुकीचा आहे. answer हा 0 पासून सुरू होणारा पर्याय क्रमांक असावा.`);
      if (ids.has(q.id)) throw new Error("Duplicate प्रश्न ID: " + q.id);
      ids.add(q.id); return q;
    });
    const uploadedAt = Date.now();
    const fileRef = push(ref(db, "questionBank/files"));
    const fileId = fileRef.key;
    await set(fileRef, { fileName: file.name, questions, uploadedAt, uploadedBy: currentUser.uid, questionCount: questions.length });
    await push(ref(db, "questionBank/uploads"), { fileId, questionCount: questions.length, uploadedAt, uploadedBy: currentUser.uid, fileName: file.name });
    await setv("exhaustedUsers", null);
    $("questionFile").value = "";
    await adminQuestionFiles(); await adminExhausted();
    toast(`${questions.length} प्रश्नांची JSON फाईल अपलोड झाली.`);
  } catch (error) { console.error("Question upload error:", error); toast("Upload अयशस्वी: " + error.message); }
});
$("deleteSelectedFile").addEventListener("click", async () => {
  const fileId = $("deleteFileSelect").value;
  if (!fileId) { toast("Delete करण्यासाठी JSON फाईल निवडा."); return; }
  const option = $("deleteFileSelect").selectedOptions[0]?.textContent || "निवडलेली फाईल";
  if (!confirm(`फक्त ही JSON फाईल delete करायची आहे का?\n${option}`)) return;
  try {
    if (fileId === "legacy") await setv("questionBank/current", null);
    else await setv(`questionBank/files/${fileId}`, null);
    await adminQuestionFiles(); await adminExhausted();
    toast("निवडलेली JSON फाईल delete झाली.");
  } catch (error) { toast("Delete अयशस्वी: " + error.message); }
});

function resizeBanner(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Image वाचता आली नाही."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("चुकीची Image."));
      image.onload = () => {
        const scale = Math.min(1, 1200 / image.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.65));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
$("uploadBanner").addEventListener("click", async () => {
  const file = $("bannerFile").files[0];
  if (!file) { toast("Banner Image निवडा."); return; }
  if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
    toast("8MB पेक्षा लहान Image निवडा."); return;
  }
  try {
    const banner = await resizeBanner(file);
    if (banner.length > 350000) throw new Error("Image अजून लहान निवडा (350KB मर्यादा).");
    await update(ref(db, "site"), { banner });
    await loadSettings();
    $("bannerFile").value = "";
    toast("Banner अपलोड झाला.");
  } catch (error) { toast("Banner Upload अयशस्वी: " + error.message); }
});
$("deleteBanner").addEventListener("click", async () => {
  if (!confirm("Banner काढून टाकायचा आहे का?")) return;
  try {
    await update(ref(db, "site"), { banner: null });
    await loadSettings();
    toast("Banner काढून टाकला.");
  } catch (error) { toast("Banner delete अयशस्वी: " + error.message); }
});

// Initial page setup. All HTML IDs used above exist in the supplied index.html.
loadSettings().catch(error => console.error("Settings load:", error));
