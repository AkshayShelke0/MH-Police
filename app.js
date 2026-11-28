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
function rankName(tokens) {
  const ranks = [
    ["पोलीस महासंचालक", 5000], ["अपर पोलीस महासंचालक", 3500],
    ["विशेष पोलीस महानिरीक्षक", 2500], ["पोलीस उपमहानिरीक्षक", 1800],
    ["पोलीस अधीक्षक", 1200], ["अपर पोलीस अधीक्षक", 800],
    ["उपविभागीय पोलीस अधिकारी", 500], ["पोलीस निरीक्षक", 300],
    ["सहाय्यक पोलीस निरीक्षक", 200], ["पोलीस उपनिरीक्षक", 100],
    ["पोलीस शिपाई", 50], ["भरती उमेदवार", 0]
  ];
  return ranks.find(item => Number(tokens || 0) >= item[1])[0];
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
  const ranks = [
    ["पोलीस महासंचालक", 5000], ["अपर पोलीस महासंचालक", 3500],
    ["विशेष पोलीस महानिरीक्षक", 2500], ["पोलीस उपमहानिरीक्षक", 1800],
    ["पोलीस अधीक्षक", 1200], ["अपर पोलीस अधीक्षक", 800],
    ["उपविभागीय पोलीस अधिकारी", 500], ["पोलीस निरीक्षक", 300],
    ["सहाय्यक पोलीस निरीक्षक", 200], ["पोलीस उपनिरीक्षक", 100],
    ["पोलीस शिपाई", 50], ["भरती उमेदवार", 0]
  ];
  const currentIndex = ranks.findIndex(rank => tokens >= rank[1]);
  let html = `<h3>🏅 तुमची Rank: ${ranks[currentIndex][0]}</h3><p>तुमचे Tokens: <b>${tokens}</b></p><hr><h3>पुढील Rank</h3>`;
  if (currentIndex === 0) html += "<p>🎉 तुम्ही सर्वोच्च Rank मिळवली आहे!</p>";
  else {
    for (let i = currentIndex - 1; i >= 0; i--) {
      html += `<div class="rank-row"><b>${ranks[i][0]}</b><span>${ranks[i][1] - tokens} Tokens बाकी</span></div>`;
    }
  }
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
async function loadQuestionBank() {
  const data = await getv("questionBank/current");
  const raw = data?.questions;
  bank = Array.isArray(raw) ? raw.map(normalizeQuestion).filter(Boolean) : [];
  bankVersion = Number(await getv("questionBank/version")) || Number(data?.version) || 1;
  return bank;
}
async function getQuestionsForUser() {
  await loadQuestionBank();
  if (!bank.length) {
    toast("सध्या प्रश्न उपलब्ध नाहीत. Admin ने JSON प्रश्नसंच अपलोड करावा.");
    return [];
  }

  const uid = currentUser.uid;
  const progress = await getv(`progress/${uid}`) || {};
  const wrong = await getv(`wrongQuestions/${uid}`) || {};
  const wrongIds = Object.keys(wrong).filter(id => wrong[id]?.version === bankVersion);
  const usedIds = Object.keys(progress).filter(id => progress[id]?.version === bankVersion);

  const all = bank.map((question, index) => ({ ...question, id: question.id || String(index) }));
  let wrongFirst = all.filter(question => wrongIds.includes(question.id));
  let unused = all.filter(question => !usedIds.includes(question.id) && !wrongIds.includes(question.id));

  if (!wrongFirst.length && !unused.length) {
    await setv(`progress/${uid}`, null);
    await setv(`wrongQuestions/${uid}`, null);
    await setv(`exhaustedUsers/${uid}`, {
      uid,
      name: profile?.name || "",
      username: profile?.username || "",
      exhaustedAt: Date.now()
    });
    wrongFirst = [];
    unused = [...all];
    toast("तुमचे सर्व प्रश्न पूर्ण झाले. प्रश्न पुन्हा सुरू होत आहेत.");
  }
  // चुकीचे प्रश्न आधी; प्रत्येक गटात क्रम बदलतो.
  const shuffle = items => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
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
    await setv(`progress/${uid}/${question.id}`, { version: bankVersion, answeredAt: Date.now(), correct: isCorrect });
    if (isCorrect) await setv(`wrongQuestions/${uid}/${question.id}`, null);
    else await setv(`wrongQuestions/${uid}/${question.id}`, { version: bankVersion, wrongAt: Date.now() });

    const progressNow = await getv(`progress/${uid}`) || {};
    const wrongNow = await getv(`wrongQuestions/${uid}`) || {};
    const completedAll = bank.every(item =>
      progressNow[item.id]?.version === bankVersion &&
      wrongNow[item.id]?.version !== bankVersion
    );
    if (completedAll) {
      await setv(`exhaustedUsers/${uid}`, {
        uid,
        name: profile?.name || "",
        username: profile?.username || "",
        exhaustedAt: Date.now()
      });
    }
  } catch (error) {
    toast("उत्तराची नोंद सेव्ह झाली नाही: " + error.message);
  }
}
async function finishQuiz() {
  $("quizPanel").classList.add("hidden");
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

    const summary = document.createElement("div");
    summary.className = "panel";
    summary.innerHTML = `<h3>परीक्षेचा निकाल</h3><p>या परीक्षेत मिळालेले Tokens: <b>${quizPoints}</b></p><p>एकूण Tokens: <b>${newTokens}</b></p>`;
    const review = document.createElement("div");
    quizAnswers.forEach((item, index) => {
      const card = document.createElement("div");
      card.className = `review-item ${item.isCorrect ? "review-good" : "review-bad"}`;
      const h = document.createElement("h4");
      h.textContent = `${index + 1}. ${item.question}`;
      const your = document.createElement("p");
      your.textContent = "तुमचे उत्तर: " + item.options[item.selected];
      const correct = document.createElement("p");
      correct.textContent = "योग्य उत्तर: " + item.options[item.correct];
      const status = document.createElement("p");
      status.textContent = item.isCorrect ? "✅ बरोबर" : "❌ चुकीचे";
      card.append(h, your, correct, status);
      if (item.explanation) {
        const exp = document.createElement("p");
        exp.textContent = "स्पष्टीकरण: " + item.explanation;
        card.appendChild(exp);
      }
      review.appendChild(card);
    });
    $("quizPanel").classList.remove("hidden");
    $("questionNumber").textContent = "परीक्षा पूर्ण";
    $("questionText").textContent = "";
    $("options").replaceChildren(summary, review);
    $("answerFeedback").classList.add("hidden");
    $("nextQuestion").classList.add("hidden");
    $("startQuiz").classList.remove("hidden");
    $("startQuiz").textContent = "🚀 पुन्हा परीक्षा सुरू करा";
    toast("परीक्षा पूर्ण झाली. निकाल सेव्ह झाला.");
  } catch (error) {
    toast("निकाल सेव्ह करताना त्रुटी: " + error.message);
    $("startQuiz").classList.remove("hidden");
  }
}

async function adminLoad() {
  await loadSettings();
  await adminUsers();
  await adminExhausted();
  await historyLoad();
  const current = await getv("questionBank/current");
  $("questionStatus").textContent = current
    ? `${current.fileName || "सध्याचा प्रश्नसंच"} — ${(current.questions || []).length} प्रश्न`
    : "सध्या कोणताही प्रश्नसंच अपलोड नाही.";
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
    actions.append(block, remove);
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
async function historyLoad() {
  const data = await getv("questionBank/uploads") || {};
  const box = $("uploadHistory");
  box.innerHTML = "";
  const history = Object.values(data).sort((a, b) => Number(b.uploadedAt || 0) - Number(a.uploadedAt || 0)).slice(0, 10);
  if (!history.length) {
    box.textContent = "Upload History उपलब्ध नाही.";
    return;
  }
  history.forEach(item => {
    const p = document.createElement("p");
    p.textContent = `Version ${item.version} · ${item.questionCount} प्रश्न · ${new Date(item.uploadedAt).toLocaleString("mr-IN")}`;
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
    const version = (Number(await getv("questionBank/version")) || 0) + 1;
    const ids = new Set();
    const questions = raw.map((item, index) => {
      const q = normalizeQuestion(item, index);
      if (!q) throw new Error(`प्रश्न क्रमांक ${index + 1} चुकीचा आहे. answer हा 0 पासून सुरू होणारा पर्याय क्रमांक असावा.`);
      if (ids.has(q.id)) throw new Error("Duplicate प्रश्न ID: " + q.id);
      ids.add(q.id);
      return q;
    });
    const uploadedAt = Date.now();
    await setv("questionBank/current", { questions, uploadedAt, uploadedBy: currentUser.uid, fileName: file.name, version });
    await setv("questionBank/version", version);
    await push(ref(db, "questionBank/uploads"), { version, questionCount: questions.length, uploadedAt, uploadedBy: currentUser.uid, fileName: file.name });
    await setv("exhaustedUsers", null);
    $("questionFile").value = "";
    $("questionStatus").textContent = `${questions.length} प्रश्न अपलोड झाले. Version ${version}`;
    await historyLoad();
    await adminExhausted();
    toast(`${questions.length} प्रश्न यशस्वी अपलोड झाले.`);
  } catch (error) {
    console.error("Question upload error:", error);
    toast("Upload अयशस्वी: " + error.message);
  }
});
$("deleteQuestions").addEventListener("click", async () => {
  if (!confirm("सध्याचा JSON प्रश्नसंच कायमचा delete करायचा आहे का? Upload History राहील.")) return;
  try {
    await setv("questionBank/current", null);
    await setv("exhaustedUsers", null);
    $("questionStatus").textContent = "सध्याचा प्रश्नसंच delete केला आहे.";
    await adminExhausted();
    toast("सध्याचा JSON प्रश्नसंच delete झाला.");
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
