
import { firebaseConfig } from "./firebase-config.js";

import {
  initializeApp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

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

import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";


/* =====================================
   FIREBASE INITIALIZATION
===================================== */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const storage = getStorage(app);

const ADMIN_UID = "Ip9nfPj6tvZkNY3nLPhg4c1jN6J3";

let currentUser = null;
let currentProfile = null;
let siteSettings = {};
let questionBank = [];
let quizQuestions = [];
let quizIndex = 0;
let selectedAnswer = -1;
let quizAnswers = [];
let quizScore = 0;
let bankVersion = 1;


/* =====================================
   COMMON FUNCTIONS
===================================== */

const $ = id => document.getElementById(id);

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.style.display = "block";

  setTimeout(() => {
    toast.style.display = "none";
  }, 3500);
}

function showPage(page) {
  ["authView", "userView", "adminView"].forEach(id => {
    $(id).classList.add("hidden");
  });

  $(page).classList.remove("hidden");
}

function usernameEmail(username) {
  return username.toLowerCase().trim() + "@users.mhpolice.app";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

async function getData(path) {
  const snapshot = await get(ref(db, path));
  return snapshot.exists() ? snapshot.val() : null;
}

async function setData(path, value) {
  return set(ref(db, path), value);
}

function rankFor(tokens) {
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

  return ranks.find(rank => tokens >= rank[1])[0];
}


/* =====================================
   WEBSITE SETTINGS
===================================== */

async function loadWebsiteSettings() {
  siteSettings = await getData("site") || {};

  $("siteTitle").textContent =
    siteSettings.title || "MH POLICE";

  $("siteSubtitle").textContent =
    siteSettings.subtitle || "GENERAL KNOWLEDGE";

  $("footerText").textContent =
    siteSettings.footer || "Created by Akshay Balasaheb Shelke";

  $("instagramLink").href =
    siteSettings.instagram ||
    "https://www.instagram.com/ll__sambhaji_shelke__ll?fqnt=dHRrdWFmcHZ4b3l6";

  if (siteSettings.banner) {
    document.querySelector(".hero").style.backgroundImage =
      `url("${siteSettings.banner}")`;
    document.querySelector(".hero").style.backgroundSize = "cover";
    document.querySelector(".hero").style.backgroundPosition = "center";
  }

  if (siteSettings.notice) {
    let notice = document.getElementById("siteNotice");

    if (!notice) {
      notice = document.createElement("div");
      notice.id = "siteNotice";
      notice.className = "panel";
      $("userView").prepend(notice);
    }

    notice.textContent = siteSettings.notice;
  }
}


/* =====================================
   AUTHENTICATION
===================================== */

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const username = $("loginUsername").value.trim().toLowerCase();
  const password = $("loginPassword").value;

  if (!username || !password) {
    showToast("Username आणि Password भरा.");
    return;
  }

  try {
    await signInWithEmailAndPassword(
      auth,
      usernameEmail(username),
      password
    );
  } catch (error) {
    showToast("लॉगिन अयशस्वी: " + error.message);
  }
});


/* =====================================
   STUDENT REGISTRATION
===================================== */

$("registerForm").addEventListener("submit", async event => {
  event.preventDefault();

  const name = $("regName").value.trim();
  const username = $("regUsername").value.trim().toLowerCase();
  const password = $("regPassword").value;
  const phone = $("regPhone").value.trim();
  const district = $("regDistrict").value.trim();

  if (!/^[a-z0-9_]{4,24}$/.test(username)) {
    showToast("Username मध्ये 4 ते 24 अक्षरे, अंक किंवा _ वापरा.");
    return;
  }

  if (password.length < 6) {
    showToast("Password किमान 6 अक्षरांचा असावा.");
    return;
  }

  if (!/^[0-9]{10}$/.test(phone)) {
    showToast("योग्य 10 अंकी मोबाईल नंबर टाका.");
    return;
  }

  try {
    const usernameRef = ref(db, "usernames/" + username);

    const reservation = await runTransaction(
      usernameRef,
      currentValue => {
        if (currentValue === null) {
          return "RESERVED";
        }

        return;
      }
    );

    if (!reservation.committed) {
      throw new Error("हा Username आधीच वापरला आहे.");
    }

    const credential = await createUserWithEmailAndPassword(
      auth,
      usernameEmail(username),
      password
    );

    const uid = credential.user.uid;

    const profile = {
      name,
      username,
      phone,
      district,
      state: "महाराष्ट्र",
      role: "user",
      tokens: 0,
      exams: 0,
      blocked: false,
      createdAt: Date.now()
    };

    await setData("users/" + uid, profile);
    await setData("usernames/" + username, uid);

    currentProfile = profile;

    showToast("नोंदणी यशस्वी झाली!");

  } catch (error) {
    showToast("नोंदणी अयशस्वी: " + error.message);
  }
});


/* =====================================
   LOGIN / REGISTER TABS
===================================== */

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


/* =====================================
   AUTH STATE
===================================== */

onAuthStateChanged(auth, async user => {
  if (!user) {
    currentUser = null;
    currentProfile = null;

    showPage("authView");
    await loadWebsiteSettings();
    return;
  }

  currentUser = user;

  try {
    let profile = null;

    // Auth event profile save होण्याआधी येऊ शकतो.
    for (let attempt = 0; attempt < 6; attempt++) {
      profile = await getData("users/" + user.uid);

      if (profile) break;

      await new Promise(resolve => setTimeout(resolve, 500));
    }

    if (!profile) {
      showToast("User profile सापडला नाही.");
      await signOut(auth);
      return;
    }

    currentProfile = profile;

    if (profile.blocked) {
      showToast("तुमचे खाते Admin ने बंद केले आहे.");
      await signOut(auth);
      return;
    }

    if (
      user.uid === ADMIN_UID ||
      profile.role === "admin"
    ) {
      showPage("adminView");
      await loadAdminDashboard();
    } else {
      showPage("userView");
      await loadUserDashboard();
    }

  } catch (error) {
    showToast("त्रुटी: " + error.message);
  }
});


/* =====================================
   USER DASHBOARD
===================================== */

async function loadUserDashboard() {
  await loadWebsiteSettings();

  const profile = await getData("users/" + currentUser.uid);

  if (!profile) return;

  currentProfile = profile;

  $("welcome").textContent = "नमस्कार, " + profile.name;
  $("tokens").textContent = profile.tokens || 0;
  $("exams").textContent = profile.exams || 0;
  $("rank").textContent = rankFor(profile.tokens || 0);

  await loadLeaderboard();
}


$("logoutBtn").onclick = async () => {
  await signOut(auth);
};


/* =====================================
   LEADERBOARD
===================================== */

async function loadLeaderboard() {
  const users = await getData("users") || {};

  const list = Object.entries(users)
    .filter(([uid, user]) =>
      user.role !== "admin" && !user.blocked
    )
    .map(([uid, user]) => ({
      uid,
      ...user
    }))
    .sort((a, b) =>
      (b.tokens || 0) - (a.tokens || 0)
    );

  $("leaderboard").innerHTML = "";

  if (!list.length) {
    $("leaderboard").textContent = "अजून विद्यार्थी उपलब्ध नाहीत.";
    return;
  }

  list.slice(0, 50).forEach((user, index) => {
    const row = document.createElement("div");
    row.className = "table-row";

    row.textContent =
      `${index + 1}. ${user.name} — ${user.tokens || 0} Tokens — ${rankFor(user.tokens || 0)}`;

    $("leaderboard").appendChild(row);
  });
}


/* =====================================
   QUESTION BANK
===================================== */

async function loadQuestionBank() {
  const bank = await getData("questionBank/current");

  if (!bank || !Array.isArray(bank.questions)) {
    questionBank = [];
    return;
  }

  questionBank = bank.questions;
  bankVersion = Number(await getData("questionBank/version")) || 1;
}


/* =====================================
   QUESTION SELECTION
===================================== */

async function prepareQuiz() {
  await loadQuestionBank();

  if (questionBank.length < 10) {
    showToast("किमान 10 प्रश्न उपलब्ध असणे आवश्यक आहे.");
    return false;
  }

  const historyPath =
    "questionHistory/" + currentUser.uid + "/" + bankVersion;

  const history = await getData(historyPath) || {};

  const wrongQuestions = questionBank.filter(question =>
    history[question.id] &&
    history[question.id].wrong === true
  );

  const unseenQuestions = questionBank.filter(question =>
    !history[question.id]
  );

  // चुकीचे प्रश्न आधी, त्यानंतर न पाहिलेले प्रश्न.
  let pool = [
    ...wrongQuestions,
    ...unseenQuestions
  ];

  // सर्व प्रश्न वापरून झाले असतील तर जुने प्रश्न पुन्हा.
  if (pool.length < 10) {
    const remaining = questionBank.filter(question =>
      !pool.some(item => item.id === question.id)
    );

    pool = [...pool, ...remaining];
  }

  // उपलब्ध प्रश्न 10 पेक्षा कमी असल्यास पुन्हा प्रश्न घ्या.
  while (pool.length < 10) {
    pool.push(...questionBank);
  }

  quizQuestions = pool.slice(0, 10);

  quizIndex = 0;
  quizAnswers = [];
  quizScore = 0;

  return true;
}


/* =====================================
   START QUIZ
===================================== */

$("startQuiz").onclick = async () => {
  try {
    const ready = await prepareQuiz();

    if (!ready) return;

    $("quizPanel").classList.remove("hidden");

    renderQuestion();

    $("quizPanel").scrollIntoView({
      behavior: "smooth"
    });

  } catch (error) {
    showToast("प्रश्न लोड झाले नाहीत: " + error.message);
  }
};


/* =====================================
   RENDER QUESTION
===================================== */

function renderQuestion() {
  const question = quizQuestions[quizIndex];

  selectedAnswer = -1;

  $("questionNumber").textContent =
    `प्रश्न ${quizIndex + 1} / 10`;

  $("questionText").textContent = question.question;

  $("options").innerHTML = "";

  question.options.forEach((option, index) => {
    const button = document.createElement("button");

    button.className = "option";
    button.textContent =
      String.fromCharCode(65 + index) + ". " + option;

    button.onclick = () => {
      selectedAnswer = index;

      document.querySelectorAll(".option").forEach(item => {
        item.classList.remove("selected");
      });

      button.classList.add("selected");

      $("nextQuestion").disabled = false;
    };

    $("options").appendChild(button);
  });

  $("nextQuestion").disabled = true;

  $("nextQuestion").textContent =
    quizIndex === 9
      ? "परीक्षा पूर्ण करा"
      : "पुढील प्रश्न";
}


/* =====================================
   NEXT QUESTION
===================================== */

$("nextQuestion").onclick = async () => {
  if (selectedAnswer < 0) {
    showToast("कृपया उत्तर निवडा.");
    return;
  }

  const question = quizQuestions[quizIndex];

  const correct = selectedAnswer === question.answer;

  quizAnswers.push({
    id: question.id,
    correct
  });

  quizScore += correct ? 5 : -2;

  if (quizIndex < 9) {
    quizIndex++;
    renderQuestion();
  } else {
    await finishQuiz();
  }
};


/* =====================================
   FINISH QUIZ
===================================== */

async function finishQuiz() {
  try {
    const uid = currentUser.uid;

    const tokenResult = await runTransaction(
      ref(db, "users/" + uid + "/tokens"),
      current => (Number(current) || 0) + quizScore
    );

    await runTransaction(
      ref(db, "users/" + uid + "/exams"),
      current => (Number(current) || 0) + 1
    );

    const historyPath =
      "questionHistory/" + uid + "/" + bankVersion;

    const history = await getData(historyPath) || {};

    for (const answer of quizAnswers) {
      const previous = history[answer.id] || {};

      history[answer.id] = {
        seen: true,
        wrong: !answer.correct,
        attempts: (previous.attempts || 0) + 1,
        lastAttempt: Date.now()
      };
    }

    await setData(historyPath, history);

    const uniqueSeen = new Set(
      Object.keys(history)
    );

    if (uniqueSeen.size >= questionBank.length) {
      await setData(
        "exhaustedUsers/" + uid,
        {
          name: currentProfile.name,
          username: currentProfile.username,
          bankVersion,
          exhaustedAt: Date.now()
        }
      );
    }

    currentProfile =
      await getData("users/" + uid);

    $("tokens").textContent =
      currentProfile.tokens || 0;

    $("exams").textContent =
      currentProfile.exams || 0;

    $("rank").textContent =
      rankFor(currentProfile.tokens || 0);

    $("quizPanel").innerHTML = `
      <h2>परीक्षा पूर्ण झाली!</h2>
      <h3>तुमचे गुण: ${quizScore}</h3>
      <p>योग्य उत्तरे: ${quizAnswers.filter(a => a.correct).length}</p>
      <p>चुकीची उत्तरे: ${quizAnswers.filter(a => !a.correct).length}</p>
      <p>एकूण Tokens: ${currentProfile.tokens || 0}</p>
      <button class="primary" id="backToQuiz">मुख्य पृष्ठावर जा</button>
    `;

    $("backToQuiz").onclick = () => {
      $("quizPanel").classList.add("hidden");
      loadUserDashboard();
    };

    await loadLeaderboard();

    showToast("तुमचा निकाल जतन झाला.");

  } catch (error) {
    showToast("निकाल जतन करताना त्रुटी: " + error.message);
  }
}


/* =====================================
   ADMIN DASHBOARD
===================================== */

async function loadAdminDashboard() {
  await loadWebsiteSettings();

  $("editTitle").value =
    siteSettings.title || "MH POLICE";

  $("editSubtitle").value =
    siteSettings.subtitle || "GENERAL KNOWLEDGE";

  $("editFooter").value =
    siteSettings.footer || "Created by Akshay Balasaheb Shelke";

  $("editInstagram").value =
    siteSettings.instagram ||
    "https://www.instagram.com/ll__sambhaji_shelke__ll?fqnt=dHRrdWFmcHZ4b3l6";

  await loadAdminUsers();
  await loadExhaustedUsers();
}


$("adminLogout").onclick = async () => {
  await signOut(auth);
};


/* =====================================
   ADMIN USER MANAGEMENT
===================================== */

async function loadAdminUsers() {
  const users = await getData("users") || {};

  $("usersTable").innerHTML = "";

  Object.entries(users).forEach(([uid, user]) => {
    if (user.role === "admin") return;

    const row = document.createElement("div");
    row.className = "table-row";

    const name = document.createElement("span");
    name.textContent = user.name + " (" + user.username + ")";

    const tokens = document.createElement("span");
    tokens.textContent = user.tokens || 0;

    const status = document.createElement("span");
    status.textContent = user.blocked ? "Blocked" : "Active";

    const actions = document.createElement("span");

    const tokenButton = document.createElement("button");
    tokenButton.textContent = "Tokens";

    tokenButton.onclick = async () => {
      const value = prompt("नवीन Tokens संख्या:");

      if (value === null || value.trim() === "") return;

      const number = Number(value);

      if (!Number.isFinite(number)) {
        showToast("योग्य संख्या टाका.");
        return;
      }

      await setData("users/" + uid + "/tokens", number);

      showToast("Tokens अपडेट झाले.");
      await loadAdminUsers();
    };

    const blockButton = document.createElement("button");

    blockButton.textContent =
      user.blocked ? "Unblock" : "Block";

    blockButton.onclick = async () => {
      await setData(
        "users/" + uid + "/blocked",
        !user.blocked
      );

      showToast("User status बदलला.");
      await loadAdminUsers();
    };

    actions.append(tokenButton, blockButton);

    row.append(name, tokens, status, actions);

    $("usersTable").appendChild(row);
  });
}


/* =====================================
   EXHAUSTED USERS
===================================== */

async function loadExhaustedUsers() {
  const exhausted =
    await getData("exhaustedUsers") || {};

  $("exhaustedUsers").innerHTML = "";

  const entries = Object.entries(exhausted);

  if (!entries.length) {
    $("exhaustedUsers").textContent =
      "सध्या कोणत्याही विद्यार्थ्याचे प्रश्न संपलेले नाहीत.";
    return;
  }

  entries.forEach(([uid, user]) => {
    const item = document.createElement("p");

    item.textContent =
      `${user.name} (${user.username}) — प्रश्न संपले`;

    $("exhaustedUsers").appendChild(item);
  });
}


/* =====================================
   ADMIN WEBSITE SETTINGS
===================================== */

$("saveSettings").onclick = async () => {
  try {
    const settings = {
      ...siteSettings,
      title: $("editTitle").value.trim(),
      subtitle: $("editSubtitle").value.trim(),
      footer: $("editFooter").value.trim(),
      instagram: $("editInstagram").value.trim(),
      notice: $("noticeInput").value.trim()
    };

    await setData("site", settings);

    siteSettings = settings;

    await loadWebsiteSettings();

    showToast("Website Settings जतन झाल्या.");

  } catch (error) {
    showToast("Settings जतन झाल्या नाहीत: " + error.message);
  }
};


/* =====================================
   ADMIN QUESTION JSON UPLOAD
===================================== */

$("uploadQuestions").onclick = async () => {
  const file = $("questionFile").files[0];

  if (!file) {
    showToast("JSON फाईल निवडा.");
    return;
  }

  try {
    const text = await file.text();
    const data = JSON.parse(text);

    if (!Array.isArray(data) || data.length < 10) {
      throw new Error("किमान 10 प्रश्न आवश्यक आहेत.");
    }

    data.forEach((question, index) => {
      if (
        !question.question ||
        !Array.isArray(question.options) ||
        question.options.length < 2 ||
        !Number.isInteger(question.answer) ||
        question.answer < 0 ||
        question.answer >= question.options.length
      ) {
        throw new Error(
          `प्रश्न क्रमांक ${index + 1} मध्ये त्रुटी आहे.`
        );
      }
    });

    const oldVersion =
      Number(await getData("questionBank/version")) || 0;

    const newVersion = oldVersion + 1;

    const questions = data.map((question, index) => ({
      id: String(question.id || `v${newVersion}_q${index + 1}`),
      question: question.question,
      options: question.options,
      answer: question.answer
    }));

    await setData("questionBank/current", {
      questions,
      uploadedAt: Date.now(),
      uploadedBy: currentUser.uid
    });

    await setData("questionBank/version", newVersion);

    await push(ref(db, "questionBank/uploads"), {
      version: newVersion,
      questionCount: questions.length,
      uploadedAt: Date.now(),
      uploadedBy: currentUser.uid
    });

    // नवीन version असल्यामुळे प्रत्येक विद्यार्थ्याची
    // जुनी question history आपोआप वेगळी राहते.
    await setData("exhaustedUsers", null);

    $("questionStatus").textContent =
      `${questions.length} प्रश्न यशस्वीरीत्या अपलोड झाले. Version ${newVersion}`;

    showToast("प्रश्न अपलोड झाले!");

  } catch (error) {
    showToast("JSON Upload अयशस्वी: " + error.message);
  }
};


/* =====================================
   ADMIN BANNER UPLOAD
===================================== */

$("uploadBanner").onclick = async () => {
  const file = $("bannerFile").files[0];

  if (!file) {
    showToast("Banner Image निवडा.");
    return;
  }

  if (!file.type.startsWith("image/")) {
    showToast("फक्त Image फाईल निवडा.");
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showToast("Image 5 MB पेक्षा लहान असावी.");
    return;
  }

  try {
    const fileRef = storageRef(
      storage,
      "site/banner_" + Date.now()
    );

    await uploadBytes(fileRef, file);

    const url = await getDownloadURL(fileRef);

    await update(ref(db, "site"), {
      banner: url
    });

    siteSettings.banner = url;

    await loadWebsiteSettings();

    showToast("Banner बदलला!");

  } catch (error) {
    showToast("Banner Upload अयशस्वी: " + error.message);
  }
};


/* =====================================
   INITIAL PAGE LOAD
===================================== */

loadWebsiteSettings().catch(error => {
  console.error("Website settings error:", error);
});