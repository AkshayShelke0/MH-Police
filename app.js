import {firebaseConfig} from "./firebase-config.js";
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,createUserWithEmailAndPassword,signInWithEmailAndPassword,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getDatabase,ref,get,set,update,push,runTransaction} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getDatabase(app),ADMIN_UID="Ip9nfPj6tvZkNY3nLPhg4c1jN6J3",IG="https://www.instagram.com/ll__sambhaji_shelke__ll?fqnt=dHRrdWFmcHZ4b3l6";
const $=id=>document.getElementById(id);
let currentUser=null,profile=null,settings={},bank=[],version=1,questions=[],qi=0,answer=-1,answers=[],points=0,registering=false,busy=false,answerLocked=false;

function toast(s){const t=$("toast");t.textContent=s;t.style.display="block";clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.style.display="none",3500)}
function show(id){["authView","userView","adminView"].forEach(x=>$(x).classList.add("hidden"));$(id).classList.remove("hidden")}
const getv=async p=>(await get(ref(db,p))).val(),setv=(p,v)=>set(ref(db,p),v);
function mail(u){u=u.trim().toLowerCase();return u==="admin"?"admin@mhpolice.app":u+"@users.mhpolice.app"}

async function settingsLoad(){
 settings=await getv("site")||{};
 $("siteTitle").textContent=settings.title||"MH POLICE";
 $("siteSubtitle").textContent=settings.subtitle||"GENERAL KNOWLEDGE";
 $("footerText").textContent=settings.footer||"Created by Akshay Balasaheb Shelke";
 const link=settings.instagram||IG;
 $("instagramLink").href=/^https:\/\/(www\.)?instagram\.com\//i.test(link)?link:IG;
 // Uploaded banner is displayed as a separate image at the very bottom,
 // after the footer (not as the hero/header background).
 const bannerWrap=$("siteBannerWrap"),bannerImg=$("siteBanner");
 if(settings.banner){
  bannerImg.src=settings.banner;
  bannerWrap.classList.remove("hidden");
 }else{
  bannerImg.removeAttribute("src");
  bannerWrap.classList.add("hidden");
 }
 document.querySelector(".hero").style.backgroundImage="";
}

$("loginForm").onsubmit=async e=>{
 e.preventDefault();
 try{await signInWithEmailAndPassword(auth,mail($("loginUsername").value),$("loginPassword").value)}
 catch(x){toast("लॉगिन अयशस्वी: "+x.message)}
};

$("registerForm").onsubmit=async e=>{
 e.preventDefault();
 const name=$("regName").value.trim(),u=$("regUsername").value.trim().toLowerCase(),pw=$("regPassword").value,phone=$("regPhone").value.trim(),district=$("regDistrict").value.trim();
 if(!/^[a-z0-9_]{4,24}$/.test(u)||u==="admin")return toast("Username 4-24 अक्षरे/अंक/_ असावा.");
 if(pw.length<6||!/^[0-9]{10}$/.test(phone))return toast("Password किमान 6 आणि मोबाईल 10 अंकी असावा.");
 registering=true;
 let reserved=false,created=null;
 try{
  const tx=await runTransaction(ref(db,"usernames/"+u),v=>v===null?"RESERVED":undefined);
  if(!tx.committed)throw Error("Username आधीच वापरात आहे.");
  reserved=true;
  const c=await createUserWithEmailAndPassword(auth,mail(u),pw);
  created=c.user;
  profile={name,username:u,phone,district,state:"महाराष्ट्र",role:"user",tokens:0,exams:0,blocked:false,createdAt:Date.now()};
  await setv("users/"+created.uid,profile);
  await setv("usernames/"+u,created.uid);
  currentUser=created;
  toast("नोंदणी यशस्वी");
 }catch(x){
  if(reserved&&!created)try{await setv("usernames/"+u,null)}catch(_){}
  toast("नोंदणी अयशस्वी: "+x.message);
 }finally{
  registering=false;
  if(created)await route(created);
 }
};

$("loginTab").onclick=()=>{
 $("loginTab").classList.add("active");
 $("registerTab").classList.remove("active");
 $("loginForm").classList.remove("hidden");
 $("registerForm").classList.add("hidden");
};

$("registerTab").onclick=()=>{
 $("registerTab").classList.add("active");
 $("loginTab").classList.remove("active");
 $("registerForm").classList.remove("hidden");
 $("loginForm").classList.add("hidden");
};

async function route(u){
 currentUser=u;
 profile=await getv("users/"+u.uid);
 if(!profile){toast("प्रोफाइल सापडली नाही.");await signOut(auth);return}
 if(profile.blocked&&u.uid!==ADMIN_UID){toast("Admin ने खाते बंद केले आहे.");await signOut(auth);return}
 if(u.uid===ADMIN_UID||profile.role==="admin"){show("adminView");await adminLoad()}
 else{show("userView");await userLoad()}
}

onAuthStateChanged(auth,async u=>{
 if(registering)return;
 if(!u){
  currentUser=null;profile=null;show("authView");
  try{await settingsLoad()}catch(e){}
  return;
 }
 try{await route(u)}catch(e){toast(e.message)}
});

$("logoutBtn").onclick=$("adminLogout").onclick=()=>signOut(auth);

async function userLoad(){
 await settingsLoad();
 profile=await getv("users/"+currentUser.uid);
 $("welcome").textContent="नमस्कार, "+profile.name;
 $("tokens").textContent=profile.tokens||0;
 $("exams").textContent=profile.exams||0;
 await leaderboard();
}

async function leaderboard(){
 const all=await getv("users")||{};
 const arr=Object.entries(all).filter(x=>x[1].role!=="admin"&&!x[1].blocked).sort((a,b)=>(b[1].tokens||0)-(a[1].tokens||0));
 $("leaderboard").innerHTML="";
 const myRank=arr.findIndex(([id])=>id===currentUser.uid)+1;
 $("rank").textContent=myRank||"-";
 arr.slice(0,50).forEach(([id,u],i)=>{
  const d=document.createElement("div");
  d.className="table-row";
  d.textContent=`${i+1}. ${u.name} — ${u.tokens||0} Tokens`;
  $("leaderboard").append(d);
 });
 if(!arr.length)$("leaderboard").textContent="अजून विद्यार्थी नाहीत.";
}

// Leaderboard button: open/close the panel and refresh data when opened.
$("leaderboardToggle").onclick=async()=>{
 const panel=$("leaderboardPanel");
 const opening=panel.classList.contains("hidden");
 panel.classList.toggle("hidden");
 if(opening){
  try{await leaderboard();}
  catch(e){toast("Leaderboard उघडता आले नाही: "+e.message);}
 }
};

async function bankLoad(){
  const [current,archive]=await Promise.all([
    getv("questionBank/current"),
    getv("questionBank/archive")
  ]);
  version=Number(await getv("questionBank/version"))||1;
  const combined=new Map();
  // Archived uploads are retained so quizzes can draw from every uploaded JSON bank.
  Object.entries(archive||{}).forEach(([ver,data])=>{
    (data?.questions||[]).forEach(q=>{
      const sourceId=String(q.id),id=`v${ver}_${sourceId}`;
      combined.set(id,{...q,id,sourceId,historyVersion:String(ver)});
    });
  });
  // Include the current bank too (supports databases created before archive storage).
  (current?.questions||[]).forEach(q=>{
    const id=`v${version}_${q.id}`;
    if(!combined.has(id))combined.set(id,{...q,id});
  });
  bank=[...combined.values()];
}

async function prepare(){
 await bankLoad();
 if(bank.length<10){toast("किमान 10 प्रश्न उपलब्ध नाहीत. Admin ने आणखी JSON फाईल अपलोड करावी.");return false}
 const historyRoot=await getv(`questionHistory/${currentUser.uid}`)||{};
 const history=historyRoot.pool||{};
 // जुन्या version-wise history मधील नोंदीही तपासा.
 const legacyEntry=q=>{
  const match=q.id.match(/^v([^_]+)_(.*)$/);
  return match ? historyRoot[match[1]]?.[match[2]] : null;
 };
 const status=q=>history[q.id]||history[q.sourceId]||
  (q.historyVersion?historyRoot[q.historyVersion]?.[q.sourceId]:null)||legacyEntry(q)||null;
 const shuffle=a=>{const x=[...a];for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];}return x;};
 // बरोबर सोडवलेले प्रश्न कायमचे वगळा. फक्त न पाहिलेले आणि चुकलेले प्रश्न पात्र आहेत.
 const unseen=shuffle(bank.filter(q=>!status(q)));
 const wrong=shuffle(bank.filter(q=>status(q)?.wrong===true));
 let selected=[];
 const selectedIds=new Set();
 const add=(items,count)=>items.filter(q=>!selectedIds.has(q.id)).slice(0,count).forEach(q=>{selected.push(q);selectedIds.add(q.id);});
 // प्रथम 8 नवीन प्रश्न घ्या. ते 8 पेक्षा कमी असतील तर उपलब्ध सर्व नवीन प्रश्न घ्या.
 add(unseen,8);
 // 10 प्रश्न पूर्ण करण्यासाठी चुकलेले प्रश्न वापरा.
 add(wrong,10-selected.length);
 // चुकलेले प्रश्न उपलब्ध नसतील तर आणखी नवीन प्रश्न वापरा; बरोबर झालेले कधीही वापरू नका.
 add(unseen,10-selected.length);
 if(selected.length<10){
  toast(`या Quiz साठी फक्त ${selected.length} पात्र प्रश्न उपलब्ध आहेत. नवीन JSON प्रश्न अपलोड होईपर्यंत बरोबर झालेले प्रश्न पुन्हा दिले जाणार नाहीत.`);
  return false;
 }
 questions=shuffle(selected);
 qi=0;answers=[];points=0;
 return true;
}

$("startQuiz").onclick=async()=>{
 try{
  if(await prepare()){
   $("quizPanel").classList.remove("hidden");
   $("quizResult").classList.add("hidden");
   $("quizStage").classList.remove("hidden");
   renderQuestion();
   $("quizPanel").scrollIntoView({behavior:"smooth"});
  }
 }catch(e){toast(e.message)}
};

$("exitQuiz").onclick=()=>{
 $("quizPanel").classList.add("hidden");
 $("quizResult").classList.add("hidden");
 $("quizStage").classList.remove("hidden");
};

function renderQuestion(){
 const q=questions[qi];answer=-1;answerLocked=false;
 $("questionNumber").textContent=`प्रश्न ${qi+1} / 10`;
 $("questionText").textContent=q.question;$("options").innerHTML="";
 $("answerFeedback").className="hidden";$("answerFeedback").textContent="";
 q.options.forEach((v,i)=>{
  const btn=document.createElement("button");btn.className="option";btn.type="button";
  btn.textContent=String.fromCharCode(65+i)+". "+v;
  btn.onclick=()=>{
   if(answerLocked)return;answer=i;answerLocked=true;
   const correct=Number(q.answer);
   document.querySelectorAll(".option").forEach((el,j)=>{
    el.disabled=true;if(j===correct)el.classList.add("answer-correct");
   });
   if(i!==correct)btn.classList.add("answer-wrong");
   const fb=$("answerFeedback");
   fb.className="feedback "+(i===correct?"feedback-correct":"feedback-wrong");
   fb.textContent=i===correct?"✓ बरोबर उत्तर!":"✗ चुकीचे उत्तर. योग्य उत्तर: "+q.options[correct];
   $("nextQuestion").disabled=false;
   $("nextQuestion").textContent=qi===9?"परीक्षा पूर्ण करा":"पुढील प्रश्न";
  };
  $("options").append(btn);
 });
 $("nextQuestion").disabled=true;$("nextQuestion").textContent="उत्तर निवडा";
}

$("nextQuestion").onclick=async()=>{
 if(answer<0)return toast("उत्तर निवडा.");
 const q=questions[qi],ok=answer===q.answer;
 answers.push({id:q.id,correct:ok});
 points+=ok?3:-2;
 if(++qi<10)renderQuestion();
 else await finishQuiz();
};

async function finishQuiz(){
 if(busy)return;
 busy=true;
 $("nextQuestion").disabled=true;
 try{
  const uid=currentUser.uid;
  await runTransaction(ref(db,`users/${uid}/tokens`),v=>(Number(v)||0)+points);
  await runTransaction(ref(db,`users/${uid}/exams`),v=>(Number(v)||0)+1);
  const path=`questionHistory/${uid}/pool`,h=await getv(path)||{};
  answers.forEach(a=>{
   const old=h[a.id]||{};
   h[a.id]={seen:true,wrong:!a.correct,attempts:(old.attempts||0)+1,lastAttempt:Date.now()};
  });
  await setv(path,h);
  if(Object.keys(h).filter(id=>bank.some(q=>q.id===id)).length>=bank.length)
   await setv("exhaustedUsers/"+uid,{name:profile.name,username:profile.username,bankVersion:version,exhaustedAt:Date.now()});
  profile=await getv("users/"+uid);
  $("tokens").textContent=profile.tokens||0;
  $("exams").textContent=profile.exams||0;
   $("quizStage").classList.add("hidden");
   const res=$("quizResult");
   res.classList.remove("hidden");
   res.innerHTML=`<h2>परीक्षा पूर्ण!</h2><h3>या परीक्षेतील Tokens: ${points}</h3><p>योग्य उत्तरे: ${answers.filter(a=>a.correct).length}</p><p>चुकीची उत्तरे: ${answers.filter(a=>!a.correct).length}</p><p>एकूण Tokens: ${profile.tokens||0}</p><button id="backQuiz" class="primary">मुख्य पृष्ठावर जा</button>`;
  $("backQuiz").onclick=()=>location.reload();
  await leaderboard();
  toast("निकाल जतन झाला.");
 }catch(e){
  toast("निकाल जतन त्रुटी: "+e.message);
  $("nextQuestion").disabled=false;
 }finally{busy=false}
}

async function adminLoad(){
 await settingsLoad();
 $("editTitle").value=settings.title||"MH POLICE";
 $("editSubtitle").value=settings.subtitle||"GENERAL KNOWLEDGE";
 $("editFooter").value=settings.footer||"Created by Akshay Balasaheb Shelke";
 $("editInstagram").value=settings.instagram||IG;
 $("noticeInput").value=settings.notice||"";
 await Promise.all([adminUsers(),adminExhausted(),historyLoad()]);
}

async function adminUsers(){
 const all=await getv("users")||{};
 $("usersTable").innerHTML="";
 Object.entries(all).forEach(([uid,u])=>{
  if(u.role==="admin")return;
  const row=document.createElement("div");
  row.className="table-row";
  const label=document.createElement("span");
  label.textContent=`${u.name} (${u.username}) · ${u.tokens||0} Tokens · ${u.blocked?"Blocked":"Active"}`;
  const tok=document.createElement("button");
  tok.textContent="Tokens";
  tok.onclick=async()=>{
   const n=prompt("नवीन Tokens:",u.tokens||0);
   if(n===null)return;
   if(!Number.isSafeInteger(Number(n))||Number(n)<0)return toast("योग्य संख्या द्या.");
   await setv(`users/${uid}/tokens`,Number(n));
   await adminUsers();
  };
  const block=document.createElement("button");
  block.className="danger";
  block.textContent=u.blocked?"Unblock":"Block";
  block.onclick=async()=>{
   await setv(`users/${uid}/blocked`,!u.blocked);
   await adminUsers();
  };
  row.append(label,tok,block);
  $("usersTable").append(row);
 });
}

async function adminExhausted(){
 const data=await getv("exhaustedUsers")||{};
 $("exhaustedUsers").innerHTML="";
 const vals=Object.values(data);
 if(!vals.length){
  $("exhaustedUsers").textContent="सध्या कोणाचेही प्रश्न संपलेले नाहीत.";
  return;
 }
 vals.forEach(u=>{
  const p=document.createElement("p");
  p.textContent=`${u.name} (${u.username}) — प्रश्न संपले`;
  $("exhaustedUsers").append(p);
 });
}

async function historyLoad(){
 const [uploads,archive,ver,currentBank]=await Promise.all([getv("questionBank/uploads"),getv("questionBank/archive"),getv("questionBank/version"),getv("questionBank/current")]);
 const uploadEntries=Object.entries(uploads||{});
 const versions=Object.entries(archive||{}).map(([key,data])=>{
  const v=key.replace(/^v/,""),meta=uploadEntries.find(([,u])=>String(u.version)===v)?.[1]||{};
  return {key:v,data,fileName:data?.fileName||meta.fileName||`JSON Version ${v}`,count:data?.questions?.length||0,at:data?.uploadedAt||data?.archivedAt||meta.uploadedAt||0};
 }).sort((a,b)=>Number(b.key)-Number(a.key));
 if(currentBank?.questions?.length&&!versions.some(x=>String(x.key)===String(ver))){
  versions.push({key:String(ver||1),data:currentBank,fileName:currentBank.fileName||`सध्याची JSON Version ${ver||1}`,count:currentBank.questions.length,at:currentBank.uploadedAt||0});
  versions.sort((a,b)=>Number(b.key)-Number(a.key));
 }
 const total=versions.reduce((n,x)=>n+x.count,0);
 $("questionStatus").textContent=`एकूण ${total} प्रश्न · ${versions.length} JSON फाईल्स · सध्याची Version ${ver||0}`;
 $("questionStats").textContent=`एकूण प्रश्न: ${total} | JSON फाईल्स: ${versions.length} | सध्याची Version: ${ver||0}`;
 const sel=$("deleteFileSelect");sel.innerHTML="";
 versions.forEach(x=>{const o=document.createElement("option");o.value=x.key;o.textContent=`${x.fileName} · ${x.count} प्रश्न · Version ${x.key}`;sel.append(o);});
 if(!versions.length){const o=document.createElement("option");o.value="";o.textContent="JSON फाईल उपलब्ध नाही";sel.append(o);}
 $("deleteSelectedFile").disabled=!versions.length;
 $("uploadHistory").innerHTML="";
 if(!versions.length){$("uploadHistory").textContent="अद्याप JSON अपलोड नाही.";return;}
 versions.forEach(x=>{const row=document.createElement("div");row.className="table-row";row.textContent=`${x.fileName} · Version ${x.key} · ${x.count} प्रश्न · ${x.at?new Date(x.at).toLocaleString("mr-IN"):"दिनांक उपलब्ध नाही"}`;$("uploadHistory").append(row);});
}
$("deleteSelectedFile").onclick=async()=>{
 const v=$("deleteFileSelect").value;if(!v)return toast("JSON फाईल निवडा.");
 const key="v"+v,archive=await getv("questionBank/archive")||{},item=archive[key];
 if(!item)return toast("फाईल सापडली नाही.");
 const name=item.fileName||"Version "+v;
 if(!confirm(`"${name}" (${item.questions?.length||0} प्रश्न) कायमची Delete करायची?`))return;
 try{
  await setv("questionBank/archive/"+key,null);
  const uploads=await getv("questionBank/uploads")||{};
  for(const [id,x] of Object.entries(uploads))if(String(x.version)===String(v))await setv("questionBank/uploads/"+id,null);
  const current=String(await getv("questionBank/version")||"");
  if(current===String(v)){
   const rest=Object.entries(archive).filter(([k])=>k!==key).sort((a,b)=>Number(b[0].replace(/^v/,""))-Number(a[0].replace(/^v/,"")));
   if(rest.length){
    const [latestKey,latest]=rest[0],latestV=latestKey.replace(/^v/,"");
    const qs=(latest.questions||[]).map(q=>({...q,id:String(q.id).replace(new RegExp("^v"+latestV+"_"),"")}));
    await setv("questionBank/current",{questions:qs,uploadedAt:latest.uploadedAt||Date.now(),fileName:latest.fileName||"Restored JSON"});
    await setv("questionBank/version",Number(latestV));
   }else{await setv("questionBank/current",null);await setv("questionBank/version",0);}
  }
  await setv("exhaustedUsers",null);await historyLoad();await adminExhausted();
  toast("JSON फाईल Delete झाली.");
 }catch(e){toast("Delete अयशस्वी: "+e.message);}
};

$("saveSettings").onclick=async()=>{
 const ig=$("editInstagram").value.trim();
 if(ig&&!/^https:\/\/(www\.)?instagram\.com\//i.test(ig))return toast("योग्य Instagram URL द्या.");
 settings={...settings,title:$("editTitle").value.trim()||"MH POLICE",subtitle:$("editSubtitle").value.trim()||"GENERAL KNOWLEDGE",footer:$("editFooter").value.trim(),instagram:ig||IG,notice:$("noticeInput").value.trim()};
 try{
  await setv("site",settings);
  await settingsLoad();
  toast("Settings जतन झाल्या.");
 }catch(e){toast(e.message)}
};

$("uploadQuestions").onclick=async()=>{
 const f=$("questionFile").files[0];
 if(!f)return toast("JSON फाईल निवडा.");
 try{
  const raw=JSON.parse(await f.text());
  if(!Array.isArray(raw)||raw.length<10)throw Error("किमान 10 प्रश्न हवेत.");
  const oldVersion=Number(await getv("questionBank/version"))||1;
  const oldCurrent=await getv("questionBank/current");
  if(oldCurrent?.questions?.length){
   const oldArchive=await getv(`questionBank/archive/v${oldVersion}`);
   if(!oldArchive)await setv(`questionBank/archive/v${oldVersion}`,{
    questions:oldCurrent.questions.map(q=>({...q,id:`v${oldVersion}_${q.id}`})),
    archivedAt:Date.now()
   });
  }
  const ver=oldVersion+1,ids=new Set();
  const qs=raw.map((q,i)=>{
   if(!q||typeof q.question!=="string"||!q.question.trim()||!Array.isArray(q.options)||q.options.length<2||q.options.some(x=>typeof x!=="string"||!x.trim()))
    throw Error(`प्रश्न ${i+1} चुकीचा आहे.`);
   // Accept answer as either a zero-based option index or the exact option text.
   let answerIndex;
   if(Number.isInteger(q.answer)) answerIndex=q.answer;
   else if(typeof q.answer==="string") answerIndex=q.options.findIndex(x=>x.trim()===q.answer.trim());
   else answerIndex=-1;
   if(answerIndex<0||answerIndex>=q.options.length)throw Error(`प्रश्न ${i+1}: योग्य उत्तर options मध्ये सापडले नाही.`);
   const id=String(q.id??`v${ver}_q${i+1}`).trim();
   if(!id)throw Error(`प्रश्न ${i+1}: ID रिकामा आहे.`);
   if(ids.has(id))throw Error("Duplicate ID: "+id);
   ids.add(id);
   return{id,question:q.question.trim(),options:q.options.map(x=>x.trim()),answer:answerIndex};
  });
  const archivedQuestions=qs.map(q=>({...q,id:`v${ver}_${q.id}`}));
  await setv(`questionBank/archive/v${ver}`,{questions:archivedQuestions,uploadedAt:Date.now(),uploadedBy:currentUser.uid,fileName:f.name});
  await setv("questionBank/current",{questions:qs,uploadedAt:Date.now(),uploadedBy:currentUser.uid,fileName:f.name});
  await setv("questionBank/version",ver);
  await push(ref(db,"questionBank/uploads"),{version:ver,questionCount:qs.length,fileName:f.name,uploadedAt:Date.now(),uploadedBy:currentUser.uid});
  await setv("exhaustedUsers",null);
  $("questionStatus").textContent=`${qs.length} प्रश्न अपलोड. Version ${ver}`;
  $("questionFile").value="";
  await historyLoad();
  await adminExhausted();
  toast("प्रश्न अपलोड झाले.");
 }catch(e){toast("Upload अयशस्वी: "+e.message)}
};

function bannerData(file){
 return new Promise((resolve,reject)=>{
  const r=new FileReader();
  r.onerror=()=>reject(Error("Image वाचता आली नाही"));
  r.onload=()=>{
   const im=new Image();
   im.onerror=()=>reject(Error("चुकीची image"));
   im.onload=()=>{
    const s=Math.min(1,1200/im.width),c=document.createElement("canvas");
    c.width=im.width*s;c.height=im.height*s;
    c.getContext("2d").drawImage(im,0,0,c.width,c.height);
    resolve(c.toDataURL("image/jpeg",.65));
   };
   im.src=r.result;
  };
  r.readAsDataURL(file);
 });
}

$("uploadBanner").onclick=async()=>{
 const f=$("bannerFile").files[0];
 if(!f)return toast("Banner image निवडा.");
 if(!f.type.startsWith("image/")||f.size>8*1024*1024)return toast("8MB पेक्षा लहान image निवडा.");
 try{
  const data=await bannerData(f);
  if(data.length>350000)throw Error("Image अजून लहान निवडा.");
  await update(ref(db,"site"),{banner:data});
  await settingsLoad();
  toast("Banner बदलला.");
 }catch(e){toast(e.message)}
};

settingsLoad().catch(console.error);
