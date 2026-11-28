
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

// FIX: Firebase set() चा योग्य वापर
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

  document.querySelector(".hero").style.backgroundImage =
    settings.banner
      ? `linear-gradient(90deg,#10142fcc,#10142f55),url("${settings.banner}")`
      : "";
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

  await leaderboard();
}

async function leaderboard() {
  const all = await getv("users") || {};

  const arr = Object.entries(all)
    .filter(x => x[1].role !== "admin" && !x[1].blocked)
    .sort((a, b) => (b[1].tokens || 0) - (a[1].tokens || 0));

  $("leaderboard").innerHTML = "";

  arr.slice(0, 50).forEach(([id, u], i) => {
    const d = document.createElement("div");
    d.className = "table-row";
    d.textContent =
      `${i + 1}. ${u.name} — ${u.tokens || 0} Tokens — ${rank(u.tokens)}`;

    $("leaderboard").append(d);
  });

  if (!arr.length) {
    $("leaderboard").textContent = "अजून विद्यार्थी नाहीत.";
  }
}

async function bankLoad() {
  const b = await getv("questionBank/current");

  bank = b?.questions || [];
  version = Number(await getv("questionBank/version")) || 1;
}

async function prepare() {
  await bankLoad();

  if (bank.length < 10) {
    toast("किमान 10 प्रश्न नाहीत. Admin ला JSON upload करावे लागेल.");
    return false;
  }

  const h = await getv(
    `questionHistory/${currentUser.uid}/${version}`
  ) || {};

  const wrong = bank.filter(q => h[q.id]?.wrong);
  const unseen = bank.filter(q => !h[q.id]);
  const correct = bank.filter(q => h[q.id] && !h[q.id].wrong);

  const shuffle = a => a.sort(() => Math.random() - 0.5);

  questions = [
    ...shuffle(wrong),
    ...shuffle(unseen),
    ...shuffle(correct)
  ].slice(0, 10);

  qi = 0;
  answers = [];
  points = 0;

  return questions.length === 10;
}

$("startQuiz").onclick = async () => {
  try {
    if (await prepare()) {
      $("quizPanel").classList.remove("hidden");
      renderQuestion();
      $("quizPanel").scrollIntoView({ behavior: "smooth" });
    }
  } catch (e) {
    toast(e.message);
  }
};

function renderQuestion() {
  const q = questions[qi];

  answer = -1;

  $("questionNumber").textContent = `प्रश्न ${qi + 1} / 10`;
  $("questionText").textContent = q.question;
  $("options").innerHTML = "";

  q.options.forEach((v, i) => {
    const b = document.createElement("button");

    b.className = "option";
    b.type = "button";
    b.textContent = String.fromCharCode(65 + i) + ". " + v;

    b.onclick = () => {
      answer = i;

      document.querySelectorAll(".option").forEach(x => {
        x.classList.remove("selected");
      });

      b.classList.add("selected");
      $("nextQuestion").disabled = false;
    };

    $("options").append(b);
  });

  $("nextQuestion").disabled = true;
  $("nextQuestion").textContent =
    qi === 9 ? "परीक्षा पूर्ण करा" : "पुढील प्रश्न";
}

$("nextQuestion").onclick = async () => {
  if (answer < 0) return toast("उत्तर निवडा.");

  const q = questions[qi];
  const ok = answer === q.answer;

  answers.push({
    id: q.id,
    correct: ok
  });

  points += ok ? 5 : -2;

  if (++qi < 10) {
    renderQuestion();
  } else {
    await finishQuiz();
  }
};

async function finishQuiz() {
  if (busy) return;

  busy = true;
  $("nextQuestion").disabled = true;

  try {
    const uid = currentUser.uid;

    await runTransaction(
      ref(db, `users/${uid}/tokens`),
      v => (Number(v) || 0) + points
    );

    await runTransaction(
      ref(db, `users/${uid}/exams`),
      v => (Number(v) || 0) + 1
    );

    const path = `questionHistory/${uid}/${version}`;
    const h = await getv(path) || {};

    answers.forEach(a => {
      const old = h[a.id] || {};

      h[a.id] = {
        seen: true,
        wrong: !a.correct,
        attempts: (old.attempts || 0) + 1,
        lastAttempt: Date.now()
      };
    });

    await setv(path, h);

    if (
      Object.keys(h).filter(id => bank.some(q => q.id === id)).length
      >= bank.length
    ) {
      await setv("exhaustedUsers/" + uid, {
        name: profile.name,
        username: profile.username,
        bankVersion: version,
        exhaustedAt: Date.now()
      });
    }

    profile = await getv("users/" + uid);

    $("tokens").textContent = profile.tokens || 0;
    $("exams").textContent = profile.exams || 0;
    $("rank").textContent = rank(profile.tokens);

    $("quizPanel").innerHTML = `
      <h2>परीक्षा पूर्ण!</h2>
      <h3>या परीक्षेतील Tokens: ${points}</h3>
      <p>योग्य उत्तरे: ${answers.filter(a => a.correct).length}</p>
      <p>चुकीची उत्तरे: ${answers.filter(a => !a.correct).length}</p>
      <p>एकूण Tokens: ${profile.tokens || 0}</p>
      <button id="backQuiz" class="primary">मुख्य पृष्ठावर जा</button>
    `;

    $("backQuiz").onclick = () => location.reload();

    await leaderboard();

    toast("निकाल जतन झाला.");

  } catch (e) {
    toast("निकाल जतन त्रुटी: " + e.message);
    $("nextQuestion").disabled = false;

  } finally {
    busy = false;
  }
}

async function adminLoad() {
  await settingsLoad();

  $("editTitle").value = settings.title || "MH POLICE";
  $("editSubtitle").value = settings.subtitle || "GENERAL KNOWLEDGE";
  $("editFooter").value = settings.footer || "Created by Akshay Balasaheb Shelke";
  $("editInstagram").value = settings.instagram || IG;
  $("noticeInput").value = settings.notice || "";

  await Promise.all([
    adminUsers(),
    adminExhausted(),
    historyLoad()
  ]);
}

async function adminUsers() {
  const all = await getv("users") || {};

  $("usersTable").innerHTML = "";

  Object.entries(all).forEach(([uid, u]) => {
    if (u.role === "admin") return;

    const row = document.createElement("div");
    row.className = "table-row";

    const label = document.createElement("span");
    label.textContent =
      `${u.name} (${u.username}) · ${u.tokens || 0} Tokens · ${u.blocked ? "Blocked" : "Active"}`;

    const tok = document.createElement("button");
    tok.textContent = "Tokens";

    tok.onclick = async () => {
      const n = prompt("नवीन Tokens:", u.tokens || 0);

      if (n === null) return;

      if (!Number.isSafeInteger(Number(n)) || Number(n) < 0) {
        return toast("योग्य संख्या द्या.");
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

    // प्रश्न Firebase मध्ये जतन
    await setv("questionBank/current", {
      questions: qs,
      uploadedAt: uploadTime,
      uploadedBy: currentUser.uid
    });

    // नवीन Version जतन
    await setv("questionBank/version", ver);

    // Upload History जतन
    await push(ref(db, "questionBank/uploads"), {
      version: ver,
      questionCount: qs.length,
      uploadedAt: uploadTime,
      uploadedBy: currentUser.uid
    });

    // जुन्या exhausted users ची यादी साफ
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

settingsLoad().catch(console.error);
