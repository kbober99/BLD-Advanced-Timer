/* ===================== BLD Timer — aplikacja ===================== */
(function(){
"use strict";
const $ = id => document.getElementById(id);
const esc = s => String(s??"").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad2 = n => String(n).padStart(2,"0");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const EV = {"333ni":"3BLD", "333mbf":"MBLD"};
const isM = sess => sess && sess.event==="333mbf";
function toast(t, ms){ const el=$("toast"); el.textContent=t; el.classList.add("on"); clearTimeout(toast._t); toast._t=setTimeout(()=>el.classList.remove("on"), ms||2200); }
function download(name, text, type){ const blob=new Blob([text],{type:type||"text/plain;charset=utf-8"}); const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1500); }
async function copyText(t){ try{ await navigator.clipboard.writeText(t); return true; }catch(_){ const ta=document.createElement("textarea"); ta.value=t; document.body.appendChild(ta); ta.select(); let ok=false; try{ ok=document.execCommand("copy"); }catch(__){} ta.remove(); return ok; } }
const stamp = () => { const d=new Date(); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}_${pad2(d.getHours())}-${pad2(d.getMinutes())}`; };
function openDlg(d){ if(d.showModal){ if(!d.open) d.showModal(); } else d.setAttribute("open",""); }
function closeDlg(d){ if(d.close) d.close(); else d.removeAttribute("open"); }

/* ===================== formatowanie czasu ===================== */
function fmt(ms, opt){
  if(ms==null || Number.isNaN(ms)) return "–";
  if(ms===Infinity) return "DNF";
  const neg = ms<0; ms=Math.abs(ms);
  let cs = Math.floor(ms/10);
  const h=Math.floor(cs/360000), m=Math.floor(cs/6000)%60, s=Math.floor(cs/100)%60, c=cs%100;
  let out = h ? `${h}:${pad2(m)}:${pad2(s)}` : m ? `${m}:${pad2(s)}` : `${s}`;
  if(!(opt && opt.noCs)) out += "." + pad2(c);
  return (neg?"−":"") + out;
}
const fmtDate = ts => { const d=new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
function parseTime(v){ // "24.37", "1:02.5", "1:02:03.4" -> ms
  v=String(v||"").trim().replace(",","."); if(!v) return null;
  const p=v.split(":"); if(p.length>3 || p.some(x=>x===""||isNaN(+x))) return NaN;
  return Math.round(p.reduce((a,x)=>a*60+(+x),0)*1000);
}

/* ===================== dane ===================== */
const IDB_NAME="bld-timer", IDB_STORE="kv", SET_KEY="bld-timer-settings";
const DEF_SET = {swap:{UFR:"UR", UFL:"UL", UBR:"", UBL:""}, hold:0.3, update:"full", split:true, hideUi:true, rot:true, reveal:true, filterOn:false, filterSpec:null, filterUi:null, askMemo:false, askMemoM:true, showImported:false, dnfCustom:[], postDlg:true, showNet:true, showHist:true, mbldPrep:true, mbldNet:true, mbldStage:true, umSkipE:false, umSkipC:false, uiFont:"", timerFont:"", timerSize:"", scrFont:"", scrSize:""};
let SET = Object.assign({}, DEF_SET);
let DB = {v:1, sessions:[], cur:null, folders:[], pins:[], layouts:[], palace:null};
function idb(){ return new Promise((res,rej)=>{ const r=indexedDB.open(IDB_NAME,1); r.onupgradeneeded=()=>r.result.createObjectStore(IDB_STORE); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
async function idbSet(k,v){ const db=await idb(); return new Promise((res,rej)=>{ const tx=db.transaction(IDB_STORE,"readwrite"); tx.objectStore(IDB_STORE).put(v,k); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); }
async function idbGet(k){ const db=await idb(); return new Promise((res,rej)=>{ const tx=db.transaction(IDB_STORE,"readonly"); const r=tx.objectStore(IDB_STORE).get(k); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
let saveT=null, storageWarned=false;
function saveDB(now){
  clearTimeout(saveT);
  const go = () => idbSet("db", DB).catch(e=>{
    try{ localStorage.setItem("bld-timer-db", JSON.stringify(DB)); }
    catch(e2){ if(!storageWarned){ storageWarned=true; alert("Nie udało się zapisać danych w przeglądarce: "+e.message+". Zrób eksport kopii (Ustawienia → Dane)."); } }
  });
  if(now) return go();
  saveT = setTimeout(go, 250);
}
function saveSet(){ try{ localStorage.setItem(SET_KEY, JSON.stringify(SET)); }catch(e){} }
async function loadAll(){
  try{ const s=JSON.parse(localStorage.getItem(SET_KEY)||"null"); if(s) SET=Object.assign({}, DEF_SET, s); }catch(e){}
  SET.swap = Object.assign({}, DEF_SET.swap, SET.swap||{}); BLD.setOptions({swap:SET.swap});
  let d=null; try{ d=await idbGet("db"); }catch(e){}
  if(!d){ try{ d=JSON.parse(localStorage.getItem("bld-timer-db")||"null"); }catch(e){} }
  if(d && Array.isArray(d.sessions)) DB=d;
  if(!DB.sessions.length){ DB.sessions.push(newSession("3BLD", "333ni")); DB.sessions.push(newSession("MBLD", "333mbf")); DB.cur=DB.sessions[0].id; saveDB(); }
  if(!cur()) DB.cur=DB.sessions[0].id;
  normMbld();
  const first=!Array.isArray(DB.folders); normFolders();
  if(first){ autoFile(DB.sessions.filter(fromCs)); saveDB(); } // baza sprzed folderów: ułóż import z csTimera w lata
}
function newSession(name, event){ return {id:uid(), name, event, created:Date.now(), opts: event==="333mbf" ? {n:10} : {}, solves:[]}; }
const cur = () => DB.sessions.find(s=>s.id===DB.cur);

/* ===================== wyniki ===================== */
const val3 = s => s.p===-1 ? Infinity : s.t + (s.p===2000?2000:0);
function mbldRes(s){
  const n=s.n||(s.s||[]).length, ok=s.ok;
  if(ok==null) return {n, ok:null, pts:null, dnf:s.p===-1, known:false};
  if(n===1) return {n, ok, pts:ok, dnf:s.p===-1 || ok<1, known:true}; // single: kostka ułożona albo nie
  const pts = ok-(n-ok), dnf = s.p===-1 || ok<2 || pts<0;
  return {n, ok, pts, dnf, known:true};
}
function mbldStr(s){ const r=mbldRes(s); if(r.n===1 && r.known) return r.dnf ? `DNF (${fmt(s.t)})` : fmt(s.t); if(s.p===-1 && r.ok==null) return "DNF"; const base = `${r.ok==null?"?":r.ok}/${r.n} ${fmt(s.t,{noCs:true})}`; return r.dnf ? `DNF (${base})` : base; }
// porównanie MBLD: więcej punktów lepiej, potem krótszy czas
const mbldKey = s => { const r=mbldRes(s); if(r.dnf || !r.known) return Infinity; return (1000-r.pts)*1e9 + s.t; };
function avgOf(vals, k){ // ao5/ao12: odcina ceil(5%) z każdej strony
  if(vals.length<k) return null;
  const a=[...vals].sort((x,y)=>x-y), tr=Math.max(1, Math.ceil(k*0.05));
  const mid=a.slice(tr, k-tr); if(mid.some(v=>v===Infinity)) return Infinity;
  return mid.reduce((x,y)=>x+y,0)/mid.length;
}
/* ile trzeba ułożyć w następnej próbie, żeby pobić najlepszy wynik sesji (null = niemożliwe / brak danych) */
function needNext(vals, k, fn, best){
  if(best==null) return null;
  if(k===1){ if(best===Infinity) return {any:true}; const x=Math.floor((best-1)/10)*10; return x>0 ? {x} : null; }
  if(vals.length < k-1) return null;
  const prev=vals.slice(-(k-1)), f=x=>fn([...prev, x], k);
  if(f(Infinity) < best) return {any:true};
  const lim=1e6; if(!(f(0) < best)) return null;            // nawet 0.00 nie wystarcza
  let lo=0, hi=lim;                                          // w krokach co 10 ms
  if(f(hi*10) < best) return {nodnf:true};
  while(hi-lo>1){ const m=(lo+hi)>>1; if(f(m*10) < best) lo=m; else hi=m; }
  return lo>0 ? {x:lo*10} : null;
}
const needFmt = r => !r ? "–" : r.any ? `<span class="muted" title="pobijesz nawet z DNF">dowolny</span>` : r.nodnf ? `<span class="muted">bez DNF</span>` : `&lt; ${fmt(r.x+10)}`;
function meanOf(vals){ if(!vals.length) return null; if(vals.some(v=>v===Infinity)) return Infinity; return vals.reduce((x,y)=>x+y,0)/vals.length; }
function rolling(vals, k, fn){ let best=null, last=null; for(let i=k;i<=vals.length;i++){ const v=fn(vals.slice(i-k,i), k); last=v; if(v!=null && (best==null || v<best)) best=v; } return {cur:last, best}; }

/* ===================== cechy scrambla (z cache) ===================== */
const fCache = new Map();
function featOf(scr){
  if(!scr) return null;
  let f=fCache.get(scr);
  if(!f){ f=BLD.analyze(scr); fCache.set(scr,f); if(fCache.size>20000) fCache.delete(fCache.keys().next().value); }
  return f;
}
const isOne = sv => Array.isArray(sv.s) && (sv.n||sv.s.length)===1;   // próba typu Single w MBLD
const scrOf = sv => isOne(sv) ? sv.s[0]||"" : sv.s;
const mCache = new Map();
/** cechy próby: 3BLD albo single z MBLD (krawędzie przed rogami, weak swap) */
function featSv(sv){
  if(!isOne(sv)) return featOf(sv.s);
  const scr=scrOf(sv); if(!scr) return null;
  let f=mCache.get(scr); if(!f){ f=BLD.analyzeMbld(scr); if(mCache.size>5000) mCache.clear(); mCache.set(scr,f); } return f;
}
function uf(f){ // kopia cech w schemacie użytkownika
  if(!f || !f.ok) return f;
  const g = JSON.parse(JSON.stringify(f));
  try{ translateF(g, INTERNAL_SCHEME, state.scheme); }catch(e){}
  return g;
}
const pc = (p, cls) => `<code class="pc ${cls||""}">${esc(p)}</code>`;
function memoHtml(f, opts){
  if(!f) return "";
  if(!f.ok) return `<div class="small warn">Nie da się przeanalizować scrambla: ${esc(f.error)}</div>`;
  const g = uf(f), ce=g.edge_pairs_certain, cc=g.corner_pairs_certain;
  const chips = (arr, cert, bufs) => { if(!arr.length) return `<span class="muted">—</span>`;
    const used=(bufs||[]).filter(b=>b.n>0), multi = used.length>1 || (used.length===1 && bufs[0] && used[0].b!==bufs[0].b);
    const starts={}; if(multi){ let k=0; for(const b of used){ starts[k]=b.b; k+=Math.ceil(b.n/2); } }
    return arr.map((p,i)=>(starts[i]?`<span class="bufl" title="memo z bufora ${starts[i]}">${starts[i]}</span>`:"")+pc(p, i>=cert?"unsure":"")).join(" "); };
  const tags=[]; if(g.parity) tags.push(g.parity_buffer?`PARITY ${g.parity_buffer}`:"parity"); if(g.memoswap) tags.push(`memoswap ${g.memoswap}`); if(g.ltct) tags.push(`LTCT ${g.ltct_code}`);
  if(g.edge_breaks||g.corner_breaks) tags.push(`cycle breaki ${g.edge_breaks}/${g.corner_breaks}`); if(g.edge_floats||g.corner_floats) tags.push(`floaty ${g.edge_floats||0}/${g.corner_floats||0}`);
  if(g.solved_edges||g.solved_corners) tags.push(`ułożone ${g.solved_edges}/${g.solved_corners}`);
  return `<div class="memogrid">
    <div><span class="lbl">Scramble</span><code class="nota">${esc(g.notation)}</code> <span class="muted small">${g.algorithms} alg</span> ${tags.map(t=>`<span class="tag">${esc(t)}</span>`).join(" ")}</div>
    <div><span class="lbl">Krawędzie</span>${chips(g.edge_pairs, ce, g.edge_buffers)}</div>
    <div><span class="lbl">Rogi</span>${chips(g.corner_pairs, cc, g.corner_buffers)}</div>
    ${g.flip_edges.length||g.twist_corners.length?`<div><span class="lbl">Flipy / twisty</span>${g.flip_edges.map(x=>pc(x)).join(" ")} ${g.twist_corners.length?"· "+g.twist_corners.map(x=>pc(x)).join(" "):""}</div>`:""}
    ${(opts&&opts.note)?`<div class="note" style="margin:0">Przerywana ramka = para po pierwszym cycle breaku (zależy od wyboru celu włamania). Etykieta UFL / UB itd. = od tej pary memo idzie z kolejnego bufora (float). Cycle breaki / floaty: krawędzie / rogi.</div>`:""}
  </div>`;
}

/* ===================== generator (worker) ===================== */
const G = {worker:null, ready:false, jobs:new Map(), seq:0, mainThread:false};
function workerSource(){ return ["src-cubejs","src-cubesolve","src-engine","src-builder","src-worker"].map(id=>$(id).textContent).join("\n;\n"); }
function genStatus(text, cls){ const el=$("genStatus2"); el.textContent="Generator: "+text; el.className="status "+(cls||""); }
function startWorker(){
  try{
    const url = URL.createObjectURL(new Blob([workerSource()], {type:"text/javascript"}));
    const w = new Worker(url);
    w.onmessage = e => onWorkerMsg(e.data);
    w.onerror = e => { e.preventDefault && e.preventDefault(); if(!G.ready) fallbackMain("worker nie wystartował"); };
    G.worker = w; w.postMessage({type:"init"});
    setTimeout(()=>{ if(!G.ready && !G.mainThread) fallbackMain("brak odpowiedzi workera"); }, 15000);
  }catch(e){ fallbackMain(e.message); }
}
function fallbackMain(why){
  if(G.mainThread) return; G.mainThread=true; try{ G.worker && G.worker.terminate(); }catch(e){} G.worker=null;
  console.warn("Generator w wątku głównym:", why);
  genStatus("ładowanie (wątek główny)…", "busy");
  setTimeout(()=>{ GenCore.init(); onWorkerMsg({type:"ready"}); }, 50);
}
function onWorkerMsg(m){
  if(m.type==="ready"){ G.ready=true; genStatus("gotowy", "ok"); for(const j of G.jobs.values()) sendJob(j); return; }
  const job = G.jobs.get(m.id); if(!job) return;
  if(m.type==="items"){ job.items.push(...m.items); job.onItems && job.onItems(m.items, job); }
  else if(m.type==="progress"){ Object.assign(job, jobStats(m)); job.onProgress && job.onProgress(job); }
  else if(m.type==="done"){ Object.assign(job, jobStats(m)); G.jobs.delete(m.id); job.onDone && job.onDone(job); }
  else if(m.type==="error"){ G.jobs.delete(m.id); job.onError ? job.onError(m.error) : toast("Błąd generatora: "+m.error, 4000); }
}
const jobStats = m => ({tries:m.tries, built:m.built, chance:m.chance, chanceExact:m.chanceExact, impossible:m.impossible});
/* skąd wziął się scramble pod filtr: "found" = wyszukany (losowanie do skutku), "built" = założony (stan zbudowany od razu pod filtr) */
const HOW = {found:["wyszukany","Wyszukany: losowe stany sprawdzane po kolei, aż któryś spełnił filtr"],
  built:["założony","Założony: filtr jest rzadki, więc stan został zbudowany od razu pod niego. Każdy stan spełniający filtr jest tak samo prawdopodobny jak przy wyszukiwaniu"]};
const howHtml = how => HOW[how] ? `<span class="how ${how}" title="${HOW[how][1]}">${HOW[how][0]}</span>` : "";
/** „ok. 1 na 4 200 000” – znana dopiero, gdy generator przeszedł na budowanie */
function chanceText(job){
  if(!job.chance) return "";
  const n=1/job.chance, k=n<100 ? 1 : Math.pow(10, Math.floor(Math.log10(n))-1), v=Math.round(n/k)*k;
  return `szansa na taki scramble: ${job.chanceExact?"ok.":"mniej niż"} 1 na ${v<1e15 ? v.toLocaleString("pl-PL") : v.toExponential(1)}`;
}
function sendJob(job){
  if(job.sent) return; job.sent=true;
  const msg = {type:"gen", id:job.id, count:job.count, spec:job.spec, rot:job.rot, withInfo:job.withInfo, maxTries:job.maxTries, opts:{swap:SET.swap}};
  if(G.worker){ G.worker.postMessage(msg); return; }
  // wątek główny: małe porcje, żeby nie blokować interfejsu
  const st = {id:job.id, count:job.count, spec:job.spec, rot:job.rot, withInfo:job.withInfo, tries:0, found:0, maxTries:job.maxTries||200000};
  const step = () => {
    if(!G.jobs.has(job.id)) return;
    const t0=performance.now();
    try{
      while(performance.now()-t0<30 && !GenCore.finished(st)){
        const it=GenCore.search(st, 50); if(it.length){ st.found+=it.length; onWorkerMsg({type:"items", id:job.id, items:it}); } }
    }catch(e){ onWorkerMsg({type:"error", id:job.id, error:e.message}); return; }
    onWorkerMsg(Object.assign({type:"progress", id:job.id}, GenCore.stats(st)));
    if(GenCore.finished(st)) onWorkerMsg(Object.assign({type:"done", id:job.id}, GenCore.stats(st))); else setTimeout(step, 0);
  };
  setTimeout(step, 0);
}
function genJob(opts){
  const job = Object.assign({id:++G.seq, items:[], tries:0, count:1, spec:null, rot:SET.rot, withInfo:false, maxTries:200000}, opts);
  G.jobs.set(job.id, job);
  if(G.ready) sendJob(job);
  return job;
}
function cancelJob(job){ if(!job) return; G.jobs.delete(job.id); if(G.worker) G.worker.postMessage({type:"cancel", id:job.id}); }

/* ===================== scramble w timerze ===================== */
const TS = {scr:null, hist:[], pool:[], poolSig:null, job:null, train:null, mset:null, mjob:null};
const specSig = () => JSON.stringify([SET.filterOn ? SET.filterSpec : null, SET.rot]);
const filterActive = () => SET.filterOn && SET.filterSpec && BLD.specActive(SET.filterSpec);
function refill(){
  if(TS.poolSig!==specSig()){ TS.pool=[]; cancelJob(TS.job); TS.job=null; TS.poolSig=specSig(); }
  const want = filterActive() ? 2 : 3;
  if(TS.job || TS.pool.length>=want) return;
  TS.job = genJob({count: want-TS.pool.length, spec: filterActive()?SET.filterSpec:null, rot:SET.rot,
    onItems: items => { for(const it of items) TS.pool.push({s:it.scramble, how:it.how}); if(!TS.scr && !isM(cur())) nextScramble(); },
    onProgress: job => { if(!TS.scr && filterActive() && !isM(cur())) renderScramble(`Szukam scrambla pasującego do filtra… sprawdzono ${job.tries.toLocaleString("pl-PL")} stanów`); },
    onDone: job => { TS.job=null; if(job.items.length===0 && filterActive()){ toast(job.impossible ? "Filtr jest sprzeczny: taki scramble nie istnieje." : "Filtr: nic nie znaleziono w limicie prób — zmień filtry.", 4000); if(!TS.scr) renderScramble(`${job.impossible ? "Żaden scramble nie spełnia tego filtra (warunki są sprzeczne)." : "Brak scrambli spełniających filtr (limit prób)."} Zmień filtr w zakładce Scrambler albo go wyłącz.`); } else refill(); },
    onError: e => { TS.job=null; toast("Błąd generatora: "+e, 4000); }});
}
function nextScramble(){
  if(isM(cur())) return;
  if(TS.scr) { TS.hist.push(TS.scr); if(TS.hist.length>50) TS.hist.shift(); }
  if(TS.train && TS.train.i < TS.train.list.length){ const it=TS.train.list[TS.train.i++]; TS.scr = {s:it.s, how:it.how, src:"train"}; }
  else {
    if(TS.train){ toast("Koniec listy treningowej — wracam do zwykłych scrambli."); TS.train=null; }
    const it = TS.pool.shift();
    TS.scr = it ? {s:it.s, how:it.how, src: filterActive()?"filter":"gen"} : null;
    if(!TS.scr && !G.ready && !TS.pool.length){ /* czekamy na generator */ }
  }
  refill(); renderScramble();
}
function prevScramble(){ if(!TS.hist.length) return; if(TS.scr && TS.scr.src!=="train") TS.pool.unshift({s:TS.scr.s, how:TS.scr.how}); else if(TS.train && TS.scr) TS.train.i--; TS.scr=TS.hist.pop(); renderScramble(); }
function renderScramble(msg){
  const sess=cur(), el=$("scrText"), badge=$("scrBadge");
  $("evBadge").textContent = EV[sess.event]+(kindOf(sess)?` · ${KINDS[kindOf(sess)].name}`:""); $("evBadge").className = "evbadge"+(isM(sess)?" mbf":"");
  $("mbldBar").classList.toggle("hidden", !isM(sess));
  ["scrPrev","scrNext","scrEdit","scrCopy"].forEach(id=>$(id).classList.toggle("hidden", isM(sess)));
  let b="";
  if(TS.train && !isM(sess)) b += `<span class="fbadge train">Trening: ${TS.train.i}/${TS.train.list.length} · ${esc(TS.train.name)} <button class="linkbtn" id="trainStop" style="margin-left:4px">zakończ</button></span> `;
  if(filterActive()) b += `<span class="fbadge" title="Zmienisz w zakładce Scrambler">Filtr scrambli aktywny <button class="linkbtn" id="filterOff" style="margin-left:4px">wyłącz</button></span>`;
  if(!isM(sess) && TS.scr && !msg) b += " "+howHtml(TS.scr.how);
  badge.innerHTML=b;
  const ts=$("trainStop"); if(ts) ts.onclick=()=>{ TS.train=null; TS.scr=null; nextScramble(); };
  const fo=$("filterOff"); if(fo) fo.onclick=()=>{ setTimerFilter(false); };
  if(isM(sess)){
    renderMbldBar(sess, el);
    return;
  }
  if(msg){ el.className="scrtext muted"; el.textContent=msg; return; }
  if(!TS.scr){ el.className="scrtext muted"; el.textContent = G.ready ? (filterActive()?"Szukam scrambla pasującego do filtra…":"Generowanie…") : "Ładowanie generatora (pierwsze uruchomienie kilka sekund)…"; return; }
  el.className="scrtext one"; el.textContent=TS.scr.s; fitLine(el); renderNet(TS.scr.s);
}
/* ---- siatka scrambla (cubejs: śledzi centra, obsługuje ruchy szerokie) ---- */
const NET_COL={U:"#ffffff",R:"#e8262c",F:"#2bb24c",D:"#ffd500",L:"#ff8a1f",B:"#1f6fe0"};
function netSvg(scr, cell){
  let fl; try{ const alg=String(scr).trim().split(/\s+/).map(m=>m.replace(/^([URFDLB])w/, (x,f)=>f.toLowerCase())).join(" "); fl=new Cube().move(alg).asString(); }catch(e){ return ""; }
  const c=cell||11, g=2, F={U:[1,0],L:[0,1],F:[1,1],R:[2,1],B:[3,1],D:[1,2]}, order="URFDLB";
  let s=`<svg viewBox="0 0 ${12*c+3*g+2} ${9*c+2*g+2}" width="${12*c+3*g+2}" height="${9*c+2*g+2}" class="netsvg">`;
  for(let f=0;f<6;f++){ const [fx,fy]=F[order[f]]; for(let i=0;i<9;i++){ const x=1+fx*(3*c+g)+(i%3)*c, y=1+fy*(3*c+g)+Math.floor(i/3)*c;
    s+=`<rect x="${x}" y="${y}" width="${c-1}" height="${c-1}" rx="1.5" fill="${NET_COL[fl[9*f+i]]}" stroke="rgba(0,0,0,.55)" stroke-width=".6"/>`; } }
  return s+"</svg>";
}
function applyWidgets(){ const m=!isTimed(cur()); $("wNet").classList.toggle("hidden", !SET.showNet || m); $("wHist").classList.toggle("hidden", !SET.showHist || m); }
function renderNet(scr){ const el=$("tNet"); if(!el) return; el.innerHTML = scr && isTimed(cur()) ? netSvg(scr, 11) : `<div class="muted small">—</div>`; }
/* ---- rozkład sukcesów: koszyki co 1 s (ucięcie setnych) ---- */
function renderHist(ok, last){
  const el=$("tHist"); if(!el) return;
  if(!ok || !ok.length){ el.innerHTML=`<div class="muted small">Brak udanych prób.</div>`; return; }
  const cnt=new Map(); for(const v of ok){ const k=Math.floor(v/1000); cnt.set(k,(cnt.get(k)||0)+1); }
  const lo=Math.min(...cnt.keys()), hi=Math.max(...cnt.keys()), mx=Math.max(...cnt.values());
  const lastK = last!=null && last!==Infinity ? Math.floor(last/1000) : null;
  const fmtK=k=> k>=60 ? `${Math.floor(k/60)}:${String(k%60).padStart(2,"0")}` : String(k);
  const nb=hi-lo+1, step = nb<=12?1 : nb<=24?2 : nb<=48?5 : 10, narrow = 280/nb < 16, H=132;
  let cols=""; for(let k=lo;k<=hi;k++){ const n=cnt.get(k)||0, h=n?Math.max(4,100*n/mx):0;
    const need = narrow ? String(n).length*7+4 : 13, out = h*H/100 < need;
    cols+=`<div class="hcol ${k===lastK?"last":""}" title="${fmtK(k)}–${fmtK(k)}.99 s: ${n}">
      <div class="hbar" style="height:${h}%">${n?`<span class="hn ${out?"out":""}">${n}</span>`:""}</div>
      <div class="hk">${(k-lo)%step===0?fmtK(k):""}</div></div>`; }
  el.innerHTML=`<div class="hcols ${narrow?"narrow":""}">${cols}</div>`;
  $("tHistH").textContent=`Rozkład sukcesów (${ok.length})`;
}
function fitLine(el){ // scramble zawsze w jednej linii: zmniejszaj czcionkę, aż się zmieści
  if(!el || !el.isConnected) return;
  el.style.fontSize=""; if(!el.clientWidth) return;
  let fs=parseFloat(getComputedStyle(el).fontSize);
  while(el.scrollWidth>el.clientWidth+1 && fs>8){ fs-=0.5; el.style.fontSize=fs+"px"; }
}
window.addEventListener("resize", ()=>{ const el=$("scrText"); if(el.classList.contains("one")) fitLine(el); document.querySelectorAll("dialog[open] .one").forEach(fitLine); });
function scrListHtml(list, fails, withMemo, how, names, feat, extra){
  const fs = new Set(fails||[]);
  return `<ol class="scrlist">${list.map((s,i)=>{ let meta="";
    if(withMemo){ const f=uf((feat||featOf)(s)); if(f&&f.ok) meta=`<div class="meta"><code class="nota">${esc(f.notation)}</code> ${f.algorithms} alg${f.parity?" · parity":""} · ${esc(f.edge_pairs.join(" "))} | ${esc(f.corner_pairs.join(" "))}</div>`; }
    return `<li class="${fs.has(i)?"fail":""}">${names?`<b class="cname">${esc(names[i])}</b> `:""}${esc(s)}${fs.has(i)?` <span class="pill bad">nieułożona</span>`:""}${how&&how[i]?" "+howHtml(how[i]):""}${meta}${extra?extra(i):""}</li>`; }).join("")}</ol>`;
}
function printMbld(){ const plan=planOf(cur()), nm=cubeNames(plan);
  printList(TS.mset.list, `MBLD, ${plCubes(TS.mset.n)}, ${fmtDate(Date.now()).slice(0,16)}`, nm, `Memo: ${orderText(plan,plan.memo)}. Układanie: ${orderText(plan,plan.exec)}.`); }
function printList(list, title, names, note){
  const fr=document.createElement("iframe"); fr.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(fr);
  const doc=fr.contentWindow.document;
  doc.open(); doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>MBLD</title><style>body{font:13px/1.6 ui-monospace,Menlo,Consolas,monospace;margin:18mm}h1{font:600 15px system-ui,sans-serif}li{margin:0 0 8px;page-break-inside:avoid}.r{margin:0 0 8px;page-break-inside:avoid}.r b{display:inline-block;min-width:4em}</style></head><body><h1>${esc(title||`MBLD — ${list.length} kostek — ${fmtDate(Date.now()).slice(0,16)}`)}</h1>${note?`<p>${esc(note)}</p>`:""}${names ? list.map((s,i)=>`<p class="r"><b>${esc(names[i])}</b> ${esc(s)}</p>`).join("") : `<ol>${list.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>`}</body></html>`); doc.close();
  setTimeout(()=>{ fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(()=>fr.remove(), 2000); }, 100);
}

/* ===================== MBLD: typy sesji, plan próby, zestaw scrambli =====================
   sess.opts = {n, kind, plan, set}: kind = typ sesji, plan = patrz mbld.js, set = [{k,s,how}] scramble przypięte do miejsc w pałacu.
   sess.opts.tpl = wzorzec sesji Paczka (patrz mbld.js): po każdej próbie plan powstaje z niego od nowa w następnym miejscu pałacu.
   DB.palace = wczytane pałace i pary (patrz mbld.js), DB.layouts = [{id,name,…plan}] zapisane układy.
   Próba (poza Single): sv.pl = plan ze znacznikami spacji, sv.sp = [ms od startu…] kolejnych naciśnięć w trakcie; ostatni etap kończy się na sv.t. */
const KINDS = {
  single:{name:"Single", n:1, note:"jedna kostka zapamiętywana tak jak w multi"},
  pack:{name:"Paczka", n:10, note:"zwykle ok. 10 kostek, 5–10 minut"},
  big:{name:"Duża próba", n:40, note:"dużo kostek, około godziny"}};
const kindOf = s => isM(s) && s.opts && KINDS[s.opts.kind] ? s.opts.kind : null;
const isSingle = s => kindOf(s)==="single";
const isTimed = s => !isM(s) || isSingle(s);   // wynik = czas (3BLD i single), a nie x/y
const pl = (n, one, few, many) => `${n} ${n===1 ? one : n%10>=2 && n%10<=4 && !(n%100>=12 && n%100<=14) ? few : many}`;
const plCubes = n => pl(n,"kostka","kostki","kostek"), plPacks = n => pl(n,"paczka","paczki","paczek");
function normMbld(){ // po wczytaniu danych lub zmianie pałacu: napraw plany i układy
  if(!Array.isArray(DB.layouts)) DB.layouts=[];
  DB.layouts=DB.layouts.map(l=>{ const p=l && MB.normPlan(l, DB.palace); return p && {id:String(l.id||uid()), name:String(l.name||"układ"), ...p}; }).filter(Boolean);
  for(const s of DB.sessions) if(isM(s)){ s.opts=s.opts||{}; if(s.opts.plan){ const p=MB.normPlan(s.opts.plan, DB.palace); if(p) s.opts.plan=p; else delete s.opts.plan; } if(s.opts.tpl){ const t=MB.normTpl(s.opts.tpl); if(t) s.opts.tpl=t; else delete s.opts.tpl; } if(!Array.isArray(s.opts.set)) delete s.opts.set; }
}
function planOf(sess){
  const o=sess.opts;
  if(isSingle(sess) && o.plan && MB.count(o.plan)!==1){ const c=MB.cubes(o.plan)[0]; o.plan=MB.singlePlan(c.pal,c.pack,c.c); }
  if(!o.plan && tplOf(sess)) o.plan=tplPlanOf(sess);
  if(!o.plan) o.plan=MB.makePlan(DB.palace, isSingle(sess) ? 1 : o.n||(KINDS[kindOf(sess)]||KINDS.pack).n);
  return o.plan;
}
/* ---- wzorzec sesji Paczka ---- */
const tplPlaces = t => MB.places(t, DB.palace);
/** wzorzec, którego można teraz użyć; null także wtedy, gdy jego paczek nie ma we wczytanym pałacu */
const tplOf = sess => { const t=kindOf(sess)==="pack" && sess.opts.tpl; return t && tplPlaces(t).length ? t : null; };
const tplPlace = t => { const a=tplPlaces(t); return a.find(p=>p.k===t.at) || a[0]; };
const tplPlanOf = sess => { const t=sess.opts.tpl; return MB.tplPlan(t, tplPlace(t)); };
const planSig = (sess, p) => layShape(p)+JSON.stringify(MB.stages(p, cutsOf(sess,p)).map(s=>s.length));
/** czy tę jedną próbę zmieniono względem wzorca */
const tplChanged = sess => planSig(sess, planOf(sess))!==planSig(sess, tplPlanOf(sess));
const placeName = (blocks, multi) => blocks.map(b=>chipName(b,multi)).join(" + ");
const tplMulti = t => new Set(tplPlaces(t).flatMap(p=>p.blocks.map(b=>b.pal))).size>1;
const tplText = t => `${plCubes(t.n)} · ${pl(t.passes,"przejście","przejścia","przejść")} memo · spacja ${t.cut==="pass" && t.passes>1 ? "po każdym przejściu" : "po memo"}`;
/** Po zapisanej próbie: kolejne miejsce. Gdy próba była wyjątkiem w zupełnie innym miejscu, to z wzorca dalej czeka. */
function tplAdvance(sess, done){
  const t=tplOf(sess); if(!t) return;
  const here=tplPlace(t), was=new Set(MB.cubes(done).map(c=>c.k)); t.at=here.k;
  if(MB.cubes(MB.tplPlan(t,here)).some(c=>was.has(c.k))) t.at=MB.nextPlace(t, tplPlaces(t)).k;
  sess.opts.plan=tplPlanOf(sess);
}
/* ---- znaczniki spacji i etapy próby ---- */
const defCuts = sess => ({m: SET.split && kindOf(sess)==="pack" ? true : [], e:!!SET.split, x:[]}); // paczka: po każdym przejściu, reszta: po memo
const cutsOf = (sess, plan) => plan.cuts || defCuts(sess);
const planWithCuts = sess => { const p=MB.copy(planOf(sess)); p.cuts=MB.copyCuts(cutsOf(sess,p)); return p; };
/** etapy z nazwami: [{name, kind, cubes}], cubes = ile różnych kostek (powtórka tej samej w jednym etapie liczy się raz), kind = first (pierwsze przejście) | rep (powtórka) | exec | mix */
function stagesOf(plan, cuts){
  const m=MB.isMulti(plan), st=MB.stages(plan, cuts);
  return st.map(items=>{
    const memo=items.filter(x=>x.memo), exec=items.filter(x=>!x.memo), parts=[];
    if(memo.length===plan.memo.length) parts.push("Memo");
    else { let last=""; for(const x of memo){ const label=x.n===1 ? "Memo" : x.n===2 ? "Powtórka" : `${x.n-1}. powtórka`, nm=chipName(MB.blockOf(plan,x.id),m); if(label===last) parts[parts.length-1]+=", "+nm; else parts.push(`${label} ${nm}`); last=label; } }
    if(exec.length) parts.push(exec.length===plan.exec.length ? "Układanie" : `Układanie ${exec.map(x=>chipName(MB.blockOf(plan,x.id),m)).join(", ")}`);
    return {name:parts.map((t,i)=>i ? t[0].toLowerCase()+t.slice(1) : t).join(" + "), cubes:[...new Set(items.map(x=>x.id))].reduce((a,id)=>a+MB.size(MB.blockOf(plan,id)),0),
      kind: memo.length && exec.length ? "mix" : exec.length ? "exec" : memo.every(x=>x.n===1) ? "first" : memo.every(x=>x.n>1) ? "rep" : "mix"};
  });
}
/** etapy zapisanej próby z czasami: [{name, kind, cubes, time, end}]; null, gdy brak międzyczasów; at i total jak w splitsHtml */
function timedStages(pl, at, total){
  const plan=pl && pl.cuts && Array.isArray(at) && at.length ? MB.normPlan(pl, DB.palace) : null; if(!plan) return null;
  const st=stagesOf(plan, plan.cuts); if(st.length!==at.length+1) return null;
  const end=[...at,total]; return st.map((s,i)=>({...s, end:end[i], time:end[i]-(i?end[i-1]:0)}));
}
/** tabela międzyczasów; at = momenty naciśnięć spacji w trakcie próby (sv.sp), total = czas całej próby */
function splitsHtml(pl, at, total){
  const st=timedStages(pl, at, total); if(!st || (st.length===2 && pl.cuts.e)) return ""; // samo memo / wykonanie jest już w nagłówku
  const sum=k=>st.reduce((a,s)=>a+(s.kind===k?s.time:0),0), has=k=>st.some(s=>s.kind===k);
  return `<table class="sttab spltab"><thead><tr><th>Etap</th><th>Czas</th><th>Na kostkę</th><th>Od startu</th></tr></thead><tbody>${st.map(s=>`<tr><th>${esc(s.name)}</th><td class="num"><b>${fmt(s.time)}</b></td><td class="num">${fmt(s.time/s.cubes)}</td><td class="num muted">${fmt(s.end)}</td></tr>`).join("")}</tbody></table>
    ${has("first") && has("rep") && !st.some(s=>s.kind==="mix") ? `<p class="note">Pierwsze przejścia razem <b>${fmt(sum("first"))}</b>, powtórki razem <b>${fmt(sum("rep"))}</b>.</p>` : ""}`;
}
const wcaLimit = n => Math.min(60, 10*n);
/** filtr dla sesji MBLD: liczony według memo z multi; null, gdy wyłączony albo zostały w nim same warunki na floaty */
const mbldFilter = () => { if(!filterActive()) return null; const s=BLD.mbldSpec(SET.filterSpec); return BLD.specActive(s) ? s : null; };
const filterSig = () => JSON.stringify(filterActive() ? SET.filterSpec : null) + (SET.rot ? "" : "|bez orientacji");
/** Dopasowuje zestaw scrambli do planu. Scramble trzymają się swojej kostki, a te z usuniętych miejsc przechodzą na nowe,
    więc zmiana planu w trakcie mieszania nie unieważnia już pomieszanych kostek. */
function syncSet(){
  const sess=cur(); if(!isM(sess)) return;
  const o=sess.opts, cubes=MB.cubes(planOf(sess)), n=cubes.length, sig=filterSig();
  if(o.set && o.setSig!==sig) o.set=[];
  o.n=n; o.setSig=sig; o.set=o.set||[];
  const keys=new Set(cubes.map(c=>c.k)), byKey=new Map(), spare=[];
  for(const x of o.set) if(x.k && keys.has(x.k)) byKey.set(x.k,x); else spare.push(x);
  const items=cubes.map(c=>{ let x=byKey.get(c.k); if(!x && (x=spare.shift())) x.k=c.k; return x; });
  const ready=items.filter(Boolean).length, need=n-ready;
  TS.mset={sess:sess.id, n, cubes, ready, list:items.map(x=>x?x.s:""), how:items.map(x=>x?x.how:"")};
  if(TS.mjob && (TS.mjob.sess!==sess.id || TS.mjob.need!==need)){ cancelJob(TS.mjob); TS.mjob=null; }
  if(need && !TS.mjob){
    TS.mfail="";
    const job=TS.mjob=genJob({count:need, need, sess:sess.id, spec: mbldFilter(), rot:SET.rot,
      onItems: got => { if(TS.mjob!==job) return; job.need-=got.length; for(const it of got) o.set.push({k:null, s:it.scramble, how:it.how}); syncSet(); },
      onDone: () => { if(TS.mjob!==job) return; TS.mjob=null; if(job.need>0) TS.mfail = job.impossible ? "Filtr scrambli jest sprzeczny: taki scramble nie istnieje." : "Nie znaleziono dość scrambli spełniających filtr. Zmień go w zakładce Scrambler."; renderScramble(); renderScrPanel(); },
      onError: e => { if(TS.mjob!==job) return; TS.mjob=null; TS.mfail="Błąd generatora: "+e; renderScramble(); renderScrPanel(); }});
  }
  saveDB(); renderScramble(); renderScrPanel();
}
function newMbldSet(){ // zupełnie nowe scramble dla tego samego planu
  const sess=cur(); if(!isM(sess)) return;
  cancelJob(TS.mjob); TS.mjob=null; sess.opts.set=[]; syncSet();
}
const cubeNames = plan => { const m=MB.isMulti(plan); return MB.cubes(plan).map(c=>MB.cubeName(c,m)); };
const solveNames = sv => { const p=sv.pl && MB.normPlan(sv.pl, DB.palace), a=p ? cubeNames(p) : []; return a.length===(sv.s||[]).length ? a : null; };
const chipName = (b, multi) => { const r=MB.rangeName(b, DB.palace); return MB.blockName(b,multi)+(r?` ${r}`:""); };
const orderText = (plan, ids) => { const m=MB.isMulti(plan); return ids.map(id=>chipName(MB.blockOf(plan,id),m)).join(" · "); };
/** 3 lokacje kostki jako tekst */
function roomsHtml(pal, pack, c){
  const r=MB.roomsOf(DB.palace, pal, pack, c);
  if(!r || !r.some(Boolean)) return `<span class="muted">${pal===MB.NONE ? "Wczytaj plik z pałacem, żeby zobaczyć lokacje." : "Brak lokacji w pliku."}</span>`;
  return r.map((x,i)=>`<span class="prroom"><b>${i+1}.</b> ${x && x.l ? esc(x.l) : `<span class="muted">brak lokacji</span>`}${x && x.a ? ` <span class="muted">${esc(x.a)}</span>` : ""}</span>`).join("");
}
function renderMbldBar(sess, el){ // środek paska scrambla w sesji MBLD
  const ms=TS.mset; if(!ms || ms.sess!==sess.id){ syncSet(); return; }
  const plan=planOf(sess), one=isSingle(sess);
  $("mbldNBox").classList.toggle("hidden", one); $("mbldShow").classList.toggle("hidden", one);
  $("mbldN").value=ms.n; $("mbldNew").textContent = one ? "Nowy scramble" : "Nowy zestaw"; $("mbldPrep").textContent = one ? "Wybierz kostkę" : "Przygotuj próbę";
  $("mbldLimit").textContent = one ? "" : `limit czasu: ${wcaLimit(ms.n)} min`;
  if(ms.ready<ms.n){ el.className="scrtext muted"; el.textContent = TS.mfail || (G.ready ? `Generowanie scrambli: ${ms.ready}/${ms.n}…` : "Ładowanie generatora (pierwsze uruchomienie kilka sekund)…"); renderNet(null); return; }
  if(one){
    const c=ms.cubes[0], p=MB.palaceOf(DB.palace, c.pal);
    $("scrBadge").insertAdjacentHTML("beforeend", ` <span class="fbadge">${esc((p && !p.un && !p.virtual ? p.name+" · " : "")+MB.cubeName(c,false))}</span> ${howHtml(ms.how[0])}`);
    el.className="scrtext one"; el.textContent=ms.list[0]; fitLine(el); renderNet(ms.list[0]); return;
  }
  el.className="scrtext muted";
  el.innerHTML=`<div class="mbsum"><span>Memo: <b>${esc(orderText(plan,plan.memo))}</b></span><span>Układanie: <b>${esc(orderText(plan,plan.exec))}</b></span><span>Etapy: <b>${MB.stages(plan,cutsOf(sess,plan)).length}</b></span>${tplOf(sess)?`<span>${tplChanged(sess) ? "Próba zmieniona, następna wróci do wzorca" : `Wzorzec: ${esc(tplText(tplOf(sess)))}`}</span>`:""}</div>`;
}

/* ---- pałac: wczytywanie pliku ---- */
async function importPalace(file){
  try{
    if(file.size>30e6) throw new Error("plik jest za duży");
    const first=!DB.palace, {data,warn}=await MB.importXlsx(await file.arrayBuffer(), DB.palace, file.name);
    data.warn=warn; DB.palace=data;
    if(first){ for(const p of [...DB.layouts, ...DB.sessions.filter(isM).map(s=>s.opts.plan)]) if(p) MB.adoptPlan(p, data); for(const s of DB.sessions) if(isM(s) && s.opts.tpl) MB.adoptTpl(s.opts.tpl, data); }
    normMbld(); PR.pal=null;
    for(const s of DB.sessions){ const t=tplOf(s); if(t && !tplPlaces(t).some(p=>p.k===t.at)){ t.at=tplPlace(t).k; s.opts.plan=tplPlanOf(s); } } // miejsca następnej próby nie ma w nowym pliku
    saveDB(); if(isM(cur())) syncSet(); renderPrep(); renderNext(); renderPalaceInfo();
    const s=MB.summary(data); toast(`Wczytano: ${s.map(p=>p.name).join(", ")||"brak pałaców"} · pary liter: ${Object.keys(data.pairs).length}${warn.length?` · uwagi: ${warn.length} (Ustawienia → Pałace pamięci)`:""}`, 6000);
    return true;
  }catch(e){ toast(`${file.name}: nie udało się wczytać, ${e.message}`, 6000); return false; }
}
const pickPalaceFile = () => { $("palFile").value=""; $("palFile").click(); };
function renderPalaceInfo(){
  renderTurns();
  const d=DB.palace; $("palDel").classList.toggle("hidden", !d); $("palLoad").textContent = d ? "Wczytaj plik ponownie" : "Wczytaj plik .xlsx";
  $("palInfo").innerHTML = !d ? `<p class="note">Brak wczytanego pałacu. Próby można układać na samych literach paczek.</p>`
    : `<table class="sttab" style="max-width:640px;margin-top:10px"><thead><tr><th>Pałac</th><th>Paczki</th><th>Kostki</th><th>Lokacje</th><th>Akcje</th></tr></thead><tbody>${MB.summary(d).map(p=>`<tr><th>${esc(p.name)}</th><td>${p.packs}</td><td>${p.cubes}${p.empty?` <span class="muted">(${p.empty} bez lokacji)</span>`:""}</td><td>${p.locs}</td><td>${p.acts}</td></tr>`).join("")}</tbody></table>
      <p class="note">${esc(d.file)} · wczytano ${fmtDate(d.at).slice(0,16)} · pary liter: ${Object.keys(d.pairs||{}).length}</p>
      ${(d.warn||[]).length?`<p class="note warn">${d.warn.map(esc).join("<br>")}</p>`:""}`;
}

/* ---- ekran przed próbą ---- */
const PR = {pal:null, sel:null, noClick:false, tip:null};
/** po wejściu do sesji: ekran przygotowania, jeśli typ sesji go potrzebuje */
function autoPrep(){ if(SET.mbldPrep && ["pack","big"].includes(kindOf(cur()))) openPrep(); }
function openPrep(full){
  const sess=cur(), d=$("dlgPrep"); if(!isM(sess) || TM.st==="running") return;
  const tpl=tplOf(sess); if(tpl && full!==true) return openNext();
  const one=isSingle(sess), plan=planOf(sess); PR.pal=plan.blocks[0].pal; PR.sel=PR.tip=null;
  if(!TS.mset || TS.mset.sess!==sess.id) syncSet();
  d.innerHTML=`<div class="dlghead"><div><div class="small muted">MBLD${kindOf(sess)?` · ${KINDS[kindOf(sess)].name}`:""} · ${esc(sess.name)}</div><h3>${one?"Wybierz kostkę":tpl?"Zmień tę próbę":"Przygotuj próbę"}</h3></div><button data-x title="Zamknij">✕</button></div>
    ${tpl?`<p class="note">Zmiany dotyczą tylko tej próby. Następna będzie znowu według wzorca. <button class="linkbtn" data-back>wróć do wzorca</button></p>`
      :kindOf(sess)==="pack"?`<p class="note">Każda próba ma wyglądać tak samo? <button data-tpl>Ustaw wzorzec sesji</button></p>`:""}
    ${one?"":`<div class="prbar"><span class="prcount"><button data-n="-1" aria-label="Mniej kostek">−</button><input type="number" id="prN" min="1" max="${MB.MAX_CUBES}" aria-label="Liczba kostek"><button data-n="1" aria-label="Więcej kostek">+</button></span><span id="prInfo" class="small muted"></span><div class="prlay" id="prLay"></div></div>`}
    <div class="prhead"><h4>${one?"Miejsce w pałacu":"Paczki"}</h4><span id="prTabs" class="seg"></span><span class="spacer"></span><button class="linkbtn" data-pal></button></div>
    <div id="prCards" class="prcards"></div>
    <div id="prTip" class="prtip"></div>
    <div id="prOrd"></div>
    <div id="prPop" class="prpop hidden"></div>
    <div class="dlgfoot"><span class="small muted" style="flex:1">${one?"":"Paczki przeciągasz do rzędów kolejności. Kliknięcie paczki w rzędzie otwiera zakres kostek i powtórki, a kliknięcie między paczkami wstawia spację."}</span><button data-ok class="primary">Gotowe (Enter)</button></div>`;
  renderPrep(); openDlg(d); d.querySelector("[data-ok]").focus(); d.scrollTop=0;
}
/* ---- krótki ekran sesji z wzorcem ---- */
function openNext(){
  const sess=cur(), d=$("dlgPrep");
  if(!TS.mset || TS.mset.sess!==sess.id) syncSet();
  d.innerHTML=`<div class="dlghead"><div><div class="small muted">MBLD · ${KINDS.pack.name} · ${esc(sess.name)}</div><h3 id="nxName" class="nxname"></h3></div><button data-x title="Zamknij">✕</button></div>
    <div id="nxInfo"></div>
    <div id="nxPlaces"></div>
    <div class="dlgfoot"><button data-full>Zmień tę próbę</button><button data-tpl>Wzorzec sesji</button><span class="spacer"></span><button data-ok class="primary">Gotowe (Enter)</button></div>`;
  renderNext(); openDlg(d); d.querySelector("[data-ok]").focus({preventScroll:true}); d.scrollTop=0;
}
function renderNext(){
  if(!$("nxPlaces")) return;
  const sess=cur(), t=tplOf(sess); if(!t) return openPrep(true); // np. po wczytaniu pałacu bez tych paczek
  const plan=planOf(sess), here=tplPlace(t), changed=tplChanged(sess), multi=tplMulti(t), list=tplPlaces(t), d=$("dlgPrep");
  $("nxName").textContent=`${changed?"Ta próba":"Następna"}: ${placeName(plan.blocks, multi || MB.isMulti(plan))}`;
  $("nxInfo").innerHTML = changed ? `<p class="note">Próba zmieniona tylko tym razem. Według wzorca: ${esc(placeName(here.blocks,multi))}, ${esc(tplText(t))}. <button class="linkbtn" data-back>wróć do wzorca</button></p>` : `<p class="note">${esc(tplText(t))}</p>`;
  $("nxPlaces").innerHTML=MB.palaces(DB.palace).map(p=>{ const mine=list.filter(x=>x.blocks[0].pal===p.id); if(!mine.length) return "";
    return `${p.virtual?"":`<div class="prhead"><h4>${esc(p.name)}</h4></div>`}<div class="nxgrid">${mine.map(x=>{ const on=!changed && x===list.find(y=>y.k===here.k); return `<button class="nxtile${on?" on":""}" style="--h:${packHue(x.blocks[0].pal,x.blocks[0].pack)}" data-place="${esc(x.k)}" aria-pressed="${on}">${esc(placeName(x.blocks,false))}</button>`; }).join("")}</div>`; }).join("");
  if(d.open && (!document.activeElement || document.activeElement===document.body)) d.querySelector("[data-ok]").focus({preventScroll:true});
}
function toTemplate(k){ // próba według wzorca, opcjonalnie w innym miejscu
  const o=cur().opts; if(k) o.tpl.at=k; o.plan=tplPlanOf(cur()); syncSet(); openNext();
}
/* ---- ustawienia wzorca ---- */
function openTpl(){
  const sess=cur(), d=$("dlgTpl"), plan=planOf(sess), old=sess.opts.tpl, all=MB.palaces(DB.palace), first=plan.blocks[0];
  const home=all.find(p=>p.id===first.pal)||all[0], has=new Set(all.flatMap(p=>p.packs.map(k=>`${p.id}:${k.id}`)));
  // bez wzorca: podpowiedź z obecnego planu i wszystkie paczki jego pałacu
  const t=old ? {...old, packs:old.packs.filter(x=>has.has(x.join(":")))} : {n:MB.count(plan), passes:Math.min(MB.MAX_PASSES, Math.max(...plan.blocks.map(b=>plan.memo.filter(x=>x===b.id).length))), cut:"pass", order:"seq",
    packs:home.packs.map(k=>[home.id,k.id]), at:`${first.pal}:${first.pack}:${first.from}`};
  const opt=(v,list)=>list.map(([k,l])=>`<option value="${k}" ${k===v?"selected":""}>${l}</option>`).join(""), q=s=>d.querySelector(s);
  d.innerHTML=`<div class="dlghead"><div><div class="small muted">${esc(sess.name)}</div><h3>Wzorzec sesji</h3></div><button data-x title="Zamknij">✕</button></div>
    <div class="tplrow"><label class="ctl">Kostki w próbie <input type="number" id="tpN" min="1" max="${MB.MAX_CUBES}" value="${t.n}"></label>
      <label class="ctl">Przejścia memo <input type="number" id="tpP" min="1" max="${MB.MAX_PASSES}" value="${t.passes}"></label>
      <label class="ctl">Spacja <select id="tpC">${opt(t.cut,[["pass","po każdym przejściu"],["memo","tylko po memo"]])}</select></label>
      <label class="ctl">Miejsca w pałacu <select id="tpO">${opt(t.order,[["seq","po kolei"],["rand","losowo"],["same","stale to samo"]])}</select></label></div>
    <div id="tpPacks"></div>
    <div id="tpSum" class="tplsum"></div>
    <div class="dlgfoot">${old?`<button data-del class="danger">Usuń wzorzec</button>`:""}<span class="spacer"></span><button data-x>Anuluj</button><button data-save class="primary">Zapisz (Enter)</button></div>`;
  const on=(p,k)=>t.packs.some(x=>x[0]===p && x[1]===k);
  const draw=()=>{
    $("tpPacks").innerHTML=all.map((p,i)=>`<div class="prhead"><h4>${p.virtual?"Paczki":esc(p.name)}</h4><button class="linkbtn" data-all="${i}">${p.packs.every(k=>on(p.id,k.id))?"odznacz wszystkie":"zaznacz wszystkie"}</button></div>
      <div class="nxgrid">${p.packs.map((k,j)=>`<button class="nxtile${on(p.id,k.id)?" on":""}" style="--h:${packHue(p.id,k.id)}" data-pk="${i}:${j}" aria-pressed="${on(p.id,k.id)}">${esc(MB.blockName({pal:p.id,pack:k.id},false))}</button>`).join("")}</div>`).join("");
    const a=tplPlaces(t), multi=tplMulti(t), nm=a.map(x=>placeName(x.blocks,multi)); q("[data-save]").disabled=!a.length;
    if(!a.length){ $("tpSum").innerHTML=`<p class="note warn">${t.packs.length ? `W wybranych paczkach nie ma miejsca na ${plCubes(t.n)}.` : "Wybierz przynajmniej jedną paczkę."}</p>`; return; }
    const start=a.find(x=>x.k===t.at)||a[0], p=MB.tplPlan(t,start), used=a.reduce((s,x)=>s+x.blocks.reduce((z,b)=>z+MB.size(b),0),0), total=all.reduce((s,x)=>s+x.packs.reduce((z,k)=>z+(on(x.id,k.id)?k.cubes.length:0),0),0);
    $("tpSum").innerHTML=`<div class="prhead"><h4>Etapy próby</h4></div><ol class="prstages">${stagesOf(p,p.cuts).map(s=>`<li>${esc(s.name)}</li>`).join("")}</ol>
      <div class="prhead"><h4>Miejsca (${a.length})</h4></div><div class="small">${esc(nm.slice(0,8).join(" · "))}${nm.length>8?` … ${esc(nm[nm.length-1])}`:""}</div>
      ${used<total?`<p class="note">Poza wzorcem zostaje ${plCubes(total-used)}, bo nie starcza ich na całą próbę.</p>`:""}`;
  };
  const save=()=>{
    if(!tplPlaces(t).length) return;
    t.at=tplPlace(t).k; sess.opts.tpl=MB.normTpl(t); sess.opts.plan=tplPlanOf(sess); syncSet(); closeDlg(d); openNext();
  };
  d.oninput=e=>{ const v=Math.round(+e.target.value), id=e.target.id;
    if(id==="tpN" && v>=1) t.n=Math.min(MB.MAX_CUBES,v); if(id==="tpP" && v>=1) t.passes=Math.min(MB.MAX_PASSES,v);
    if(id==="tpC") t.cut=e.target.value; if(id==="tpO") t.order=e.target.value; draw(); };
  d.onchange=()=>{ $("tpN").value=t.n; $("tpP").value=t.passes; };
  d.onclick=e=>{ const x=s=>e.target.closest(s); let b;
    if(x("[data-x]")) return closeDlg(d);
    if(x("[data-save]")) return save();
    if(x("[data-del]")){ if(!confirm("Usunąć wzorzec tej sesji? Zapisane próby zostaną.")) return; delete sess.opts.tpl; saveDB(); renderScramble(); closeDlg(d); return openPrep(true); }
    if(b=x("[data-all]")){ const p=all[+b.dataset.all], full=p.packs.every(k=>on(p.id,k.id)), i=b.dataset.all; t.packs=t.packs.filter(z=>z[0]!==p.id); if(!full) t.packs.push(...p.packs.map(k=>[p.id,k.id])); draw(); return q(`[data-all="${i}"]`).focus(); }
    if(b=x("[data-pk]")){ const at=b.dataset.pk, [i,j]=at.split(":"), p=all[+i], k=p.packs[+j]; if(on(p.id,k.id)) t.packs=t.packs.filter(z=>!(z[0]===p.id && z[1]===k.id)); else t.packs.push([p.id,k.id]); draw(); q(`[data-pk="${at}"]`).focus(); } };
  d.onkeydown=e=>{ if(e.key==="Enter" && !e.target.closest("[data-x],[data-del],[data-all]")){ e.preventDefault(); save(); } };
  d.onclose=()=>{ d.innerHTML=""; };
  draw(); openDlg(d); $("tpN").select();
}
function prepChanged(){ syncSet(); renderPrep(); }
function renderPrep(){
  if(!$("prCards")) return;
  const sess=cur(); if(!isM(sess)) return;
  const plan=planOf(sess), one=isSingle(sess), all=MB.palaces(DB.palace);
  if(!all.some(p=>p.id===PR.pal)) PR.pal=(all.find(p=>p.id===plan.blocks[0].pal)||all[0]).id;
  prepPopClose();
  if(!one){
    const n=MB.count(plan), empty=MB.cubes(plan).filter(c=>c.pal!==MB.NONE && !(MB.roomsOf(DB.palace,c.pal,c.pack,c.c)||[]).some(Boolean)).length;
    $("prN").value=n; $("prInfo").innerHTML=`${plCubes(n).replace(/^\d+ /,"")} · limit ${wcaLimit(n)} min${empty?` · <span class="warn">bez lokacji: ${empty}</span>`:""}`;
    prepLayouts(plan); prepOrder(plan);
  }
  $("dlgPrep").querySelector("[data-pal]").textContent = DB.palace ? "wczytaj plik ponownie" : "wczytaj plik z pałacem (.xlsx)";
  $("prTabs").innerHTML=all.map(p=>`<button data-tab="${esc(p.id)}" class="${p.id===PR.pal?"on":""}">${esc(p.name)}</button>`).join("");
  prepCards(plan); prepTip();
  const d=$("dlgPrep"); if(d.open && (!document.activeElement || document.activeElement===document.body)) d.querySelector("[data-ok]").focus({preventScroll:true}); // Enter działa po każdej zmianie
}
const packHue = (pal, pack) => { const p=MB.palaceOf(DB.palace,pal), i=p ? p.packs.findIndex(k=>k.id===pack) : -1; return i<0 ? 0 : (210+i*67+MB.palaces(DB.palace).indexOf(p)*33)%360; };
/* ---- panel „Pokaż scramble” ---- */
const netCache = new Map();
function netOf(scr){ let v=netCache.get(scr); if(v==null){ if(netCache.size>300) netCache.clear(); netCache.set(scr, v=netSvg(scr,8)); } return v; }
const dropSetOk = () => isSingle(cur()) || confirm("Scramble tej próby zostaną wygenerowane od nowa, a obecne przepadną. Kontynuować?");
function openScrPanel(){
  const d=$("dlgScr"); if(!isM(cur()) || TM.st==="running") return;
  d.innerHTML=`<div class="dlghead"><div><div class="small muted">MBLD${kindOf(cur())?` · ${KINDS[kindOf(cur())].name}`:""} · ${esc(cur().name)}</div><h3>Scramble do próby <span id="spnN" class="small muted"></span></h3></div><button data-x title="Zamknij">✕</button></div>
    <div class="spntools"><label class="tog"><input type="checkbox" id="spnNet" ${SET.mbldNet?"checked":""}><span>Pokaż siatkę</span></label><label class="tog"><input type="checkbox" id="spnFlt"><span>Filtr ze Scramblera</span></label><span class="spacer"></span><button class="linkbtn" data-copy>kopiuj</button><button class="linkbtn" data-txt>pobierz .txt</button><button class="linkbtn" data-print>drukuj</button><button class="linkbtn" data-new>nowy zestaw</button></div>
    <div id="spnFltTxt" class="small muted"></div>
    <div id="spnList" class="spnlist"></div>
    <div class="dlgfoot"><button data-ok class="primary">Gotowe (Enter)</button></div>`;
  renderScrPanel(); openDlg(d); d.querySelector("[data-ok]").focus(); $("spnList").scrollTop=0;
}
function renderScrPanel(){
  const box=$("spnList"), ms=TS.mset; if(!box || !ms || ms.sess!==cur().id) return;
  const plan=planOf(cur()), names=cubeNames(plan), top=box.scrollTop, on=filterActive(); if(names.length!==ms.n) return;
  $("spnN").textContent = TS.mfail || (ms.ready<ms.n ? `generowanie ${ms.ready}/${ms.n}…` : plCubes(ms.n));
  $("spnFlt").checked=on; $("spnFltTxt").innerHTML=`${on ? `Liczone według memo z multi${mbldFilter()?`: ${esc(filterText(true))}`:". Same warunki na floaty nie działają w MBLD, więc scramble są bez filtra"}.` : "Zaznacz filtr, żeby scramble spełniały warunki ustawione w Scramblerze."} <button class="linkbtn" data-toscr>${on?"zmień w Scramblerze":"otwórz Scrambler"}</button>`;
  box.innerHTML=ms.list.map((s,i)=>`<div class="spnrow" style="--h:${packHue(ms.cubes[i].pal,ms.cubes[i].pack)}"><b>${esc(names[i])}</b><span class="spnscr">${s?esc(s):`<span class="muted">…</span>`} ${s?howHtml(ms.how[i]):""}</span>${SET.mbldNet?`<span class="spnnet">${s?netOf(s):""}</span>`:""}</div>`).join("");
  box.scrollTop=top;
}
function bindScrPanel(){
  const d=$("dlgScr"), list=()=>{ const nm=cubeNames(planOf(cur())); return TS.mset.list.map((s,i)=>`${nm[i]}. ${s}`); };
  const ready=()=>{ if(TS.mset && TS.mset.ready===TS.mset.n) return true; toast("Scramble jeszcze się generują"); return false; };
  d.addEventListener("click", async e=>{
    const q=s=>e.target.closest(s);
    if(q("[data-x],[data-ok]")) closeDlg(d);
    else if(q("[data-toscr]")){ closeDlg(d); showView("scr"); }
    else if(q("[data-new]")){ if(dropSetOk()) newMbldSet(); }
    else if(q("[data-copy]")){ if(ready()){ await copyText(list().join("\n")); toast("Skopiowano"); } }
    else if(q("[data-txt]")){ if(ready()) download(`mbld_${TS.mset.n}_${stamp()}.txt`, list().join("\n")+"\n"); }
    else if(q("[data-print]")){ if(ready()) printMbld(); }
  });
  d.addEventListener("change", e=>{
    if(e.target.id==="spnNet"){ SET.mbldNet=e.target.checked; saveSet(); renderScrPanel(); }
    if(e.target.id==="spnFlt"){ setTimerFilter(e.target.checked); renderScrPanel(); }
  });
  d.addEventListener("keydown", e=>{ if(e.key==="Enter" && e.target.tagName!=="BUTTON"){ e.preventDefault(); closeDlg(d); } });
  d.addEventListener("close", ()=>{ d.innerHTML=""; if(document.activeElement) document.activeElement.blur(); });
}
function prepCards(plan){
  const p=MB.palaceOf(DB.palace, PR.pal), one=isSingle(cur()), at=new Map(); for(const c of MB.cubes(plan)) at.set(c.k,c.b);
  $("prCards").innerHTML=p.packs.map(k=>{
    const rooms=k.cubes.flat().filter(Boolean), acts=rooms.filter(r=>r.a).length, empty=k.cubes.filter(c=>!c.some(Boolean)).length;
    const note=p.virtual ? "" : [empty?`bez lokacji: ${empty}`:"", !rooms.length ? "" : !acts ? "bez akcji" : acts<rooms.length ? `akcje ${acts}/${rooms.length}` : ""].filter(Boolean).join(" · ");
    const free=MB.freeRanges(plan,DB.palace,p.id,k.id).length>0, name=MB.blockName({pal:p.id,pack:k.id},false);
    return `<div class="prcard" style="--h:${packHue(p.id,k.id)}" data-card="${esc(k.id)}"><div class="prctop"><span class="prcname" ${one?"":`data-drag="card" title="Przeciągnij do kolejności"`}>${p.un?`Zestaw ${esc(k.label)}`:esc(name)}</span><span class="small muted">${note}</span><span class="spacer"></span>${one?"":`<button class="linkbtn" data-whole>${free?"dodaj":"usuń"}</button>`}</div>
      <div class="prcells">${k.cubes.map((c,i)=>{ const b=at.get(`${p.id}:${k.id}:${i+1}`); return `<button data-c="${i+1}" class="${b?"in":""}${!p.virtual && !c.some(Boolean)?" empty":""}" ${b?`data-b="${b}"`:""} aria-label="${esc(name)}, kostka ${i+1}${b?", w próbie":""}">${i+1}</button>`; }).join("")}</div></div>`; }).join("");
}
function prepTip(){
  const t=PR.tip, one=isSingle(cur()), c=t || (one ? MB.cubes(planOf(cur()))[0] : null);
  $("prTip").innerHTML = c ? `<b>${esc(MB.cubeName(c,true))}</b> ${roomsHtml(c.pal,c.pack,c.c)}` : `<span class="muted">Najedź na numer kostki, żeby zobaczyć jej lokacje. Przeciągnij po numerach, żeby wziąć tylko część paczki, np. 1–8.</span>`;
}
function prepOrder(plan){
  const m=MB.isMulti(plan), seen={}, tot={}; for(const id of plan.memo) tot[id]=(tot[id]||0)+1;
  const chip=(id,row,i)=>{ const b=MB.blockOf(plan,id), k=MB.packOf(DB.palace,b.pal,b.pack), bad=!k || b.to>k.cubes.length; let pass="";
    if(row==="memo"){ seen[id]=(seen[id]||0)+1; if(tot[id]>1) pass=`<small>${seen[id]}. raz</small>`; }
    return `<button class="prchip${bad?" bad":""}" style="--h:${packHue(b.pal,b.pack)}" data-drag="${row}" data-i="${i}" data-b="${id}" title="${bad?"Tego miejsca nie ma we wczytanym pliku. ":""}${plCubes(MB.size(b))}. Przeciągnij albo użyj strzałek ← →, kliknij, żeby edytować">${bad?"⚠ ":""}${esc(chipName(b,m))}${pass}</button>`; };
  const rep=plan.memo.length>plan.blocks.length, cuts=cutsOf(cur(),plan), stages=stagesOf(plan,cuts);
  const cut=(row,i,on,after)=>`<button class="prcut${on?" on":""}" data-cut="${row}" data-i="${i}" aria-pressed="${on}" aria-label="Spacja ${esc(after)}" title="${on?`Tu naciskasz spację (${esc(after)}). Kliknij, żeby usunąć`:`Kliknij, żeby naciskać tu spację (${esc(after)})`}">${on?"␣":"+"}</button>`;
  const line=row=>{ const f=MB.cutFlags(cuts[row==="memo"?"m":"x"],plan[row].length), last=plan[row].length-1;
    return plan[row].map((x,i)=>chip(x,row,i)+(i<last ? cut(row,i,f[i],`po kafelku ${i+1}`) : row==="memo" ? cut("end",0,cuts.e,"na końcu memo") : `<span class="prcut on fix" title="Ostatnia spacja kończy próbę">koniec</span>`)).join(""); };
  $("prOrd").innerHTML=`<div class="prhead"><h4>Zapamiętywanie</h4><span class="spacer"></span><button class="linkbtn" data-rep title="Dopisuje na końcu jeszcze jedno przejście wszystkich paczek">+ powtórz wszystkie</button>${rep?`<button class="linkbtn" data-norep>usuń powtórki</button>`:""}</div>
    <div class="prrow" data-rowbox="memo">${line("memo")}</div>
    <div class="prhead"><h4>Układanie</h4><span class="spacer"></span><button class="linkbtn" data-as>jak memo</button><button class="linkbtn" data-rev>odwróć</button></div>
    <div class="prrow" data-rowbox="exec">${line("exec")}</div>
    <div class="prhead"><h4>Etapy</h4><span class="small muted">znacznik <span class="prcut on fix">␣</span> to miejsce, w którym naciskasz spację, a timer zapisuje etap</span><span class="spacer"></span><button class="linkbtn" data-cuts="pass">po każdym przejściu</button><button class="linkbtn" data-cuts="memo">tylko po memo</button><button class="linkbtn" data-cuts="all">wszędzie</button></div>
    <ol class="prstages">${stages.map(s=>`<li>${esc(s.name)}</li>`).join("")}</ol>`;
}
/* ---- zapisane układy ---- */
const layShape = p => JSON.stringify([p.memo,p.exec].map(a=>a.map(id=>{ const b=MB.blockOf(p,id); return [b.pal,b.pack,b.from,b.to]; })));
function prepLayouts(plan){
  const shape=layShape(plan), cuts=JSON.stringify(cutsOf(cur(),plan)), same=l=>layShape(l)===shape && JSON.stringify(cutsOf(cur(),l))===cuts;
  $("prLay").innerHTML=`<span class="small muted">Układy:</span>${DB.layouts.map(l=>`<span class="prl${same(l)?" on":""}"><button data-lay="${esc(l.id)}" title="${plCubes(MB.count(l))}">${esc(l.name)}</button><button data-laymore="${esc(l.id)}" aria-label="Opcje układu ${esc(l.name)}">⋯</button></span>`).join("")}<button class="linkbtn" data-laysave>zapisz obecny układ…</button>`;
}
function saveLayout(){
  const name=(prompt("Nazwa układu:", "")||"").trim().slice(0,60); if(!name) return;
  const p=planWithCuts(cur()), old=DB.layouts.find(l=>l.name.toLowerCase()===name.toLowerCase());
  if(old){ if(!confirm(`Układ „${old.name}” już istnieje. Zastąpić go obecnym?`)) return; Object.assign(old,p,{name}); } else DB.layouts.push({id:uid(), name, ...p});
  saveDB(); renderPrep(); toast(`Zapisano układ „${name}”`);
}
function layoutMenu(id, el){
  const l=DB.layouts.find(x=>x.id===id); if(!l) return;
  const p=prepPop(el, `<div class="spmhead">${esc(l.name)}</div><button data-a="over">Zastąp obecnym układem</button><button data-a="ren">Zmień nazwę…</button><button data-a="del" class="danger">Usuń układ</button>`);
  p.onclick=e=>{ const a=e.target.closest("[data-a]"); if(!a) return;
    if(a.dataset.a==="over"){ if(!confirm(`Zastąpić układ „${l.name}” obecnym?`)) return; Object.assign(l, planWithCuts(cur())); }
    if(a.dataset.a==="ren"){ const n=(prompt("Nazwa układu:", l.name)||"").trim().slice(0,60); if(!n) return; l.name=n; }
    if(a.dataset.a==="del"){ if(!confirm(`Usunąć układ „${l.name}”?`)) return; DB.layouts=DB.layouts.filter(x=>x!==l); }
    saveDB(); renderPrep(); };
}
/* ---- menu paczki ---- */
function prepPopClose(){ const p=$("prPop"); if(p){ p.classList.add("hidden"); p.onclick=null; } }
function prepPop(el, html){
  const p=$("prPop"), r=el.getBoundingClientRect(); p.innerHTML=html; p.classList.remove("hidden");
  p.style.left=Math.max(8, Math.min(r.left, innerWidth-p.offsetWidth-8))+"px";
  p.style.top=(r.bottom+6+p.offsetHeight>innerHeight-8 ? Math.max(8, r.top-p.offsetHeight-6) : r.bottom+6)+"px"; return p;
}
function blockMenu(id, el, passAt){
  const plan=planOf(cur()), b=MB.blockOf(plan,id); if(!b) return;
  const pal=MB.palaceOf(DB.palace,b.pal), k=MB.packOf(DB.palace,b.pal,b.pack), max=k ? k.cubes.length : b.to, passes=plan.memo.filter(x=>x===id).length, s=MB.size(b);
  const p=prepPop(el, `<div class="spmhead">${esc((pal && !pal.virtual ? pal.name+" · " : "")+(b.pal===MB.UNCL?"zestaw ":"paczka ")+b.pack)}</div>
    ${k?`<div class="prrange">kostki <input type="number" data-r="from" min="1" max="${max}" value="${b.from}" aria-label="od kostki"> – <input type="number" data-r="to" min="1" max="${max}" value="${b.to}" aria-label="do kostki"></div>`:`<div class="prrange warn">Nie ma jej we wczytanym pliku.</div>`}
    <button data-a="rep">Dodaj powtórkę memo</button>${passAt!=null && passes>1?`<button data-a="pass">Usuń to przejście</button>`:""}${s>1?`<button data-a="split">Podziel na ${Math.ceil(s/2)} + ${Math.floor(s/2)}</button>`:""}${plan.blocks.length>1?`<button data-a="del" class="danger">Usuń z próby</button>`:""}`);
  const range=()=>{ const f=Math.round(+p.querySelector("[data-r=from]").value), t=Math.round(+p.querySelector("[data-r=to]").value); if(!(f>=1 && t>=f && t<=max)){ toast(`Podaj zakres od 1 do ${max}`); return; }
    if(!MB.setRange(plan,DB.palace,id,f,t)){ toast("Te kostki są już w innej części tej paczki"); return; } if(b.to<t) toast(`Zakres skrócony do ${b.from}–${b.to}, dalsze kostki są zajęte albo przekraczają limit`); prepChanged(); };
  p.querySelectorAll("[data-r]").forEach(i=>i.onchange=range);
  p.onclick=e=>{ const a=e.target.closest("[data-a]"); if(!a) return;
    if(a.dataset.a==="rep") MB.insertIds(plan, "memo", plan.memo.length, [id]);
    if(a.dataset.a==="pass") MB.removePass(plan, passAt);
    if(a.dataset.a==="split") MB.splitBlock(plan, DB.palace, id, Math.ceil(s/2));
    if(a.dataset.a==="del") MB.removeBlock(plan, id);
    prepChanged(); };
}
/* ---- wybór i przeciąganie ---- */
function addWhole(pack, at){ // dodaje całą wolną część paczki
  const plan=planOf(cur()), free=MB.freeRanges(plan,DB.palace,PR.pal,pack); let any=false;
  free.forEach((r,i)=>{ const pos=at && {memo: at.memo==null?null:at.memo+i, exec: at.exec==null?null:at.exec+i}; if(MB.addBlock(plan,DB.palace,PR.pal,pack,r[0],r[1],pos)) any=true; });
  if(!any) toast(`Limit to ${MB.MAX_CUBES} kostek w próbie`); prepChanged();
}
function pickCubes(pack, a, z){
  const sess=cur();
  if(isSingle(sess)){ sess.opts.plan=MB.singlePlan(PR.pal,pack,a); PR.tip=null; prepChanged(); return; }
  const plan=planOf(sess), r=MB.freeRanges(plan,DB.palace,PR.pal,pack).find(x=>x[0]<=a && a<=x[1]); if(!r) return;
  if(!MB.addBlock(plan,DB.palace,PR.pal,pack, Math.max(r[0],Math.min(a,z)), Math.min(r[1],Math.max(a,z)))) toast(`Limit to ${MB.MAX_CUBES} kostek w próbie`);
  prepChanged();
}
function prepSelect(e, cell){ // przeciąganie po numerach = zakres
  const card=cell.closest("[data-card]"), a=+cell.dataset.c; let z=a;
  const paint=()=>card.querySelectorAll("[data-c]").forEach(x=>x.classList.toggle("sel", +x.dataset.c>=Math.min(a,z) && +x.dataset.c<=Math.max(a,z) && !x.dataset.b));
  track(e, m=>{ const el=document.elementFromPoint(m.clientX,m.clientY), c=el && el.closest("[data-c]"); if(c && c.closest("[data-card]")===card && !isSingle(cur())){ z=+c.dataset.c; paint(); } },
    ok=>{ setTimeout(()=>PR.noClick=false,0); if(ok) pickCubes(card.dataset.card,a,z); else renderPrep(); });
  paint();
}
function track(e, move, end){ // ruch wskaźnika do puszczenia (mysz i dotyk)
  const id=e.pointerId, mv=m=>{ if(m.pointerId===id) move(m); }, up=m=>{ if(m.pointerId!==id) return; off(); end(m.type==="pointerup", m); };
  const off=()=>{ window.removeEventListener("pointermove",mv); window.removeEventListener("pointerup",up); window.removeEventListener("pointercancel",up); };
  window.addEventListener("pointermove",mv); window.addEventListener("pointerup",up); window.addEventListener("pointercancel",up);
}
function rowDrop(x, y, kind){ // miejsce upuszczenia: {row, i, el, side}
  const el=document.elementFromPoint(x,y), box=el && el.closest("[data-rowbox]"); if(!box || (kind!=="card" && box.dataset.rowbox!==kind)) return null;
  const chips=[...box.querySelectorAll(".prchip")];
  for(let i=0;i<chips.length;i++){ const r=chips[i].getBoundingClientRect(); if(y<r.top-4 || (y<=r.bottom+4 && x<r.left+r.width/2)) return {row:box.dataset.rowbox, i, el:chips[i], side:"prbef"}; }
  return {row:box.dataset.rowbox, i:chips.length, el:chips[chips.length-1], side:"praft"};
}
function prepDrag(e, src){
  const kind=src.dataset.drag, d=$("dlgPrep"), x0=e.clientX, y0=e.clientY; let ghost=null, drop=null;
  const clear=()=>d.querySelectorAll(".prbef,.praft").forEach(x=>x.classList.remove("prbef","praft"));
  track(e, m=>{
    if(!ghost){ if(Math.hypot(m.clientX-x0,m.clientY-y0)<6) return; prepPopClose(); ghost=src.cloneNode(true); ghost.className+=" prghost"; ghost.style.cssText=src.closest("[style]").style.cssText; d.appendChild(ghost); src.classList.add("dragging"); }
    ghost.style.left=m.clientX+10+"px"; ghost.style.top=m.clientY+10+"px";
    clear(); drop=rowDrop(m.clientX,m.clientY,kind); if(drop){ if(drop.el) drop.el.classList.add(drop.side); return; }
    const r=d.getBoundingClientRect(); if(m.clientY>r.bottom-40) d.scrollTop+=12; else if(m.clientY<r.top+40) d.scrollTop-=12;
  }, ok=>{
    if(!ghost) return;
    ghost.remove(); clear(); src.classList.remove("dragging"); PR.noClick=true; setTimeout(()=>PR.noClick=false,0);
    if(!ok || !drop) return;
    const plan=planOf(cur());
    if(kind==="card"){
      const pack=src.closest("[data-card]").dataset.card, used=plan.blocks.filter(b=>b.pal===PR.pal && b.pack===pack);
      if(MB.freeRanges(plan,DB.palace,PR.pal,pack).length) return addWhole(pack, {[drop.row]:drop.i});
      if(drop.row==="memo") MB.insertIds(plan, "memo", drop.i, used.map(b=>b.id)); // cała paczka już jest w próbie: to powtórka
      else return toast("Ta paczka jest już w kolejności układania");
    } else moveChip(plan[kind], +src.dataset.i, drop.i);
    prepChanged();
  });
}
function moveChip(a, from, to){ const [x]=a.splice(from,1); a.splice(to>from ? to-1 : to, 0, x); }
function bindPrep(){
  const d=$("dlgPrep");
  d.addEventListener("pointerdown", e=>{
    if(!e.target.closest("#prPop,[data-laymore],[data-drag]")) prepPopClose();
    if(e.button) return;
    const cell=e.target.closest(".prcells [data-c]"), dr=e.target.closest("[data-drag]");
    if(cell && !cell.dataset.b){ PR.noClick=true; prepSelect(e, cell); } else if(dr) prepDrag(e, dr);
  });
  d.addEventListener("pointerover", e=>{ const c=e.target.closest(".prcells [data-c]"); if(c){ PR.tip={pal:PR.pal, pack:c.closest("[data-card]").dataset.card, c:+c.dataset.c}; prepTip(); } });
  d.addEventListener("focusin", e=>{ const c=e.target.closest(".prcells [data-c]"); if(c){ PR.tip={pal:PR.pal, pack:c.closest("[data-card]").dataset.card, c:+c.dataset.c}; prepTip(); } });
  d.addEventListener("click", async e=>{
    if(PR.noClick){ PR.noClick=false; return; }
    const t=e.target, q=s=>t.closest(s), plan=planOf(cur()); let x;
    if(q("#prPop")) return;
    if(q("[data-x],[data-ok]")) return closeDlg(d);
    if(q("[data-full]")) return openPrep(true);
    if(q("[data-tpl]")) return openTpl();
    if(q("[data-back]")) return toTemplate();
    if(x=q("[data-place]")) return toTemplate(x.dataset.place);
    if(x=q("[data-n]")){ MB.setCount(plan,DB.palace,MB.count(plan)+(+x.dataset.n),PR.pal); return prepChanged(); }
    if(x=q("[data-tab]")){ PR.pal=x.dataset.tab; PR.tip=null; return renderPrep(); }
    if(q("[data-pal]")) return pickPalaceFile();
    if(x=q("[data-whole]")){ const pack=x.closest("[data-card]").dataset.card;
      if(MB.freeRanges(plan,DB.palace,PR.pal,pack).length) return addWhole(pack);
      const mine=plan.blocks.filter(b=>b.pal===PR.pal && b.pack===pack); if(mine.length===plan.blocks.length) return toast("Próba musi mieć przynajmniej jedną paczkę");
      mine.forEach(b=>MB.removeBlock(plan,b.id)); return prepChanged(); }
    if(x=q(".prcells [data-c]")){ if(isSingle(cur())) return pickCubes(x.closest("[data-card]").dataset.card,+x.dataset.c,+x.dataset.c); if(x.dataset.b) return blockMenu(x.dataset.b, x); return pickCubes(x.closest("[data-card]").dataset.card,+x.dataset.c,+x.dataset.c); }
    if(x=q("[data-cut]")){
      if(!plan.cuts) plan.cuts=defCuts(cur());
      const row=x.dataset.cut, i=x.dataset.i, on=x.getAttribute("aria-pressed")!=="true"; if(row==="end") plan.cuts.e=on; else MB.setCut(plan,row,+i,on);
      prepChanged(); if(!e.detail){ const c=d.querySelector(`[data-cut="${row}"][data-i="${i}"]`); if(c) c.focus(); } return; } // z klawiatury: zostań na znaczniku
    if(x=q("[data-cuts]")){ const v=x.dataset.cuts; plan.cuts={m: v==="memo" ? [] : true, e:true, x: v==="all" ? true : []}; return prepChanged(); }
    if(x=q(".prchip")) return blockMenu(x.dataset.b, x, x.dataset.drag==="memo" ? +x.dataset.i : null);
    if(q("[data-rep]")){ const once=[...new Set(plan.memo)]; MB.insertIds(plan, "memo", plan.memo.length, once); return prepChanged(); }
    if(q("[data-norep]")){ MB.dropRepeats(plan); return prepChanged(); }
    if(q("[data-as]")){ MB.setOrder(plan, "exec", [...new Set(plan.memo)]); return prepChanged(); }
    if(q("[data-rev]")){ plan.exec.reverse(); return prepChanged(); }
    if(x=q("[data-lay]")){ const l=DB.layouts.find(z=>z.id===x.dataset.lay); if(l){ cur().opts.plan=MB.copy(l); PR.pal=null; prepChanged(); } return; }
    if(x=q("[data-laymore]")) return layoutMenu(x.dataset.laymore, x);
    if(q("[data-laysave]")) return saveLayout();
  });
  d.addEventListener("change", e=>{ if(e.target.id==="prN"){ MB.setCount(planOf(cur()),DB.palace,+e.target.value,PR.pal); prepChanged(); } });
  d.addEventListener("keydown", e=>{
    const chip=e.target.closest(".prchip");
    if(chip && (e.key==="ArrowLeft"||e.key==="ArrowRight")){ e.preventDefault(); const row=chip.dataset.drag, a=planOf(cur())[row], i=+chip.dataset.i, j=i+(e.key==="ArrowLeft"?-1:1); if(j<0||j>=a.length) return;
      [a[i],a[j]]=[a[j],a[i]]; prepChanged(); const c=d.querySelector(`.prchip[data-drag=${row}][data-i="${j}"]`); if(c) c.focus(); return; }
    if(e.key==="Enter" && e.target.tagName==="INPUT"){ e.preventDefault(); e.target.blur(); return; }
    if(e.key==="Enter" && e.target.tagName!=="BUTTON"){ e.preventDefault(); closeDlg(d); }
  });
  d.addEventListener("cancel", e=>{ if(!$("prPop").classList.contains("hidden")){ e.preventDefault(); prepPopClose(); } });
  d.addEventListener("close", ()=>{ d.innerHTML=""; if(document.activeElement && document.activeElement!==document.body) document.activeElement.blur(); });
  $("palFile").onchange=()=>{ const f=$("palFile").files[0]; if(f) importPalace(f); };
  $("turnList").addEventListener("input", e=>{ if(e.target.dataset.key) setTurn(e.target.dataset.key, e.target.value); });
  $("palLoad").onclick=pickPalaceFile;
  $("palDel").onclick=()=>{ if(!confirm("Usunąć wczytane pałace i pary z tej przeglądarki? Układy i próby zostaną, a po ponownym wczytaniu pliku lokacje wrócą.")) return; DB.palace=null; saveDB(); renderPalaceInfo(); if(isM(cur())) syncSet(); };
}
/* ---- wynik single: jedna kostka ułożona albo nie ---- */
function setSingle(sv, ok){ if(ok){ delete sv.dr; delete sv.drt; delete sv.drl; delete sv.fg; } sv.n=1; sv.ok=ok?1:0; sv.p=ok?0:-1; sv.fail=ok?[]:[0]; }
function afterAttempt(sess, sv){
  sess.solves.push(sv); TM.lastSolveId=sv.id; anaMark(); setTimerState("idle"); newMbldSet(); renderSide(); renderLast(); renderTimerIdle(); timerEl().textContent=fmt(sv.t); saveDB();
}
function saveSingle(r){ // jak w 3BLD: próba zapisuje się od razu, a okno po próbie pozwala ją poprawić
  const sess=cur(), ms=TS.mset, sv={id:uid(), t:r.t, m:r.m, d:Date.now(), s:ms ? ms.list.filter(Boolean) : [], c:"", pl:MB.copy(planOf(sess))};
  setSingle(sv, true); if(ms && ms.how[0]) sv.g=ms.how[0];
  afterAttempt(sess, sv); if(SET.postDlg) setTimeout(()=>postSolve(sess, sv), 0);
}
/* ---- memo pojedynczych kostek w paczce i dużej próbie ----
   sv.cu = {numer kostki: {um, im, dr, drt, drl, fg}}: te same pola co w próbie Single. To, czy kostka wyszła, dalej mówi sv.fail. */
const CUBE_KEYS=["um","im","dr","drt","drl","fg"];
const cubeN = sv => sv.n||(sv.s||[]).length;
function cubeAt(sv, i){ // miejsce kostki w pałacu
  const p=sv.pl && MB.normPlan(sv.pl, DB.palace), a=p ? MB.cubes(p) : []; return a.length===((sv.s||[]).length||sv.n) && a[i] ? {at:a[i], name:MB.cubeName(a[i], MB.isMulti(p))} : {at:null, name:String(i+1)};
}
/** kostka jako próba Single (kopia robocza), żeby działało na niej to samo okno i to samo sprawdzanie; zapis przez setCube */
function cubeSv(sv, i){
  const {at}=cubeAt(sv,i), v=Object.assign({cube:true, t:sv.t, s:[(sv.s||[])[i]||""], pl:at ? MB.singlePlan(at.pal, at.pack, at.c) : null}, JSON.parse(JSON.stringify((sv.cu||{})[i]||{})));
  v.n=1; v.p=(sv.fail||[]).includes(i) ? -1 : 0; v.ok=v.p ? 0 : 1; return v;
}
function markCube(sv, i, bad){
  const f=new Set(sv.fail||[]); if(f.has(i)===bad) return;
  bad ? f.add(i) : f.delete(i); sv.fail=[...f].sort((a,b)=>a-b); sv.ok=cubeN(sv)-f.size;
}
function setCube(sv, i, v){
  const o={}, cu=Object.assign({}, sv.cu); for(const k of CUBE_KEYS) if(v[k]!=null) o[k]=v[k];
  if(Object.keys(o).length) cu[i]=o; else delete cu[i];
  if(Object.keys(cu).length) sv.cu=cu; else delete sv.cu;
  markCube(sv, i, v.p===-1);
}
/** powód DNF zostaje tylko przy kostkach oznaczonych jako nieułożone */
function pruneCubes(sv){
  for(const i of Object.keys(sv.cu||{})) if(!(sv.fail||[]).includes(+i)){ const c=sv.cu[i]; delete c.dr; delete c.drt; delete c.drl; delete c.fg; if(!Object.keys(c).length) delete sv.cu[i]; }
  if(sv.cu && !Object.keys(sv.cu).length) delete sv.cu;
}
const memoGood = m => (!m.ve||m.ve.ok) && (!m.vc||m.vc.ok);
/** okno memo jednej kostki; done() po każdym zapisie, także przy przejściu do następnej */
function openCube(sess, sv, i, done){
  const v=cubeSv(sv,i), n=cubeN(sv);
  postSolve(sess, v, next=>{ setCube(sv,i,v); done(); if(next) openCube(sess, sv, i+1, done); }, true, {i, n, name:cubeAt(sv,i).name});
}
/** podsumowanie kostki w szczegółach próby */
function cubeInfoHtml(sv, i){
  const v=cubeSv(sv,i), on=new Set(v.fg||[]), lost=on.size ? forgRooms(v, v.um).flatMap(r=>r.items).filter(x=>on.has(forgId(x))) : [];
  return `<div class="cumemo">${v.p===-1 && v.dr?`<div class="small">Powód DNF: <b>${esc(dnfLabel(v))}</b>${lost.length?` · ${lost.map(x=>`<code class="pc diff">${esc(x.pair||x.label)}</code>${x.text?" "+esc(x.text):""}`).join(", ")}`:""}</div>`:""}
    ${v.um?userMemoHtml(v,false):""}<button class="linkbtn" data-cu="${i}">${v.um?"Popraw memo kostki":"Podaj memo kostki"}</button></div>`;
}
/* ---- obrazy: pokoje 1–2 = krawędzie i flipy, pokój 3 = rogi, twisty i parity ----
   DB.turns = własne obrazy obrotów i czynności na parity, klucze w wewnętrznym schemacie liter: "f:A" flip, "t:s" twist, "p:B" parity, "l:Bs" LTCT.
   sv.im = {e:"pop…", c:"po…"}: wybór postaci (p) lub obiektu (o) dla kolejnych par z sv.um. */
const imagesOn = () => !!(DB.palace && Object.keys(DB.palace.pairs||{}).length);
const KIND = {p:"postać", o:"obiekt"};
const turnText = k => (DB.turns && DB.turns[k]) || "";
function setTurn(k, v){ DB.turns=DB.turns||{}; v=v.trim().slice(0,80); if(v) DB.turns[k]=v; else delete DB.turns[k]; saveDB(); }
const imgOf = (pair, kind) => { const x=((DB.palace||{}).pairs||{})[pair]; return (x && x[kind]) || ""; };
/** pokoje próby Single: [{n, loc, act, items}]; e/c = pary (null = pominięte), kinds = {e,c}: wybór według numeru pary */
function imageRooms(sv, e, c, kinds){
  const f=featSv(sv), g=uf(f); if(!g || !g.ok) return [];
  const p=sv.pl && MB.normPlan(sv.pl, DB.palace), at=p && MB.cubes(p)[0], locs=(at && MB.roomsOf(DB.palace,at.pal,at.pack,at.c))||[];
  const inner=schemeMaps(state.scheme, INTERNAL_SCHEME).c, ur=uf({ok:true, edge_pairs:["G"], corner_pairs:[]}).edge_pairs[0];
  const pairItem=(src,k,raw)=>({src, k, pair: src==="e" && raw.length===1 && k===e.length-1 ? raw+ur : raw});   // samotny ostatni target krawędzi dopełnia UR
  const turn=(key,label)=>({key, label});
  const E=e ? [...e.map((x,k)=>pairItem("e",k,x)), ...f.flip_edges.map((l,i)=>turn("f:"+l, `flip ${g.flip_edges[i]}`))] : null, C=c ? [] : null; let lt="";
  if(c){
    c.forEach((x,k)=>{ if(k<c.length-1 || x.length>1 && !isLtct(x)) C.push(pairItem("c",k,x));
      else if(isLtct(x) && x.length===2){ lt=inner(x[1].toUpperCase()).toLowerCase(); C.push(Object.assign(turn(`l:${inner(x[0])}${lt}`, `LTCT ${x}`), {src:"c", k, last:true})); }
      else C.push(Object.assign(turn("p:"+inner(x.toUpperCase()), `parity ${x.toUpperCase()}`), {src:"c", k, last:true})); });
    f.twist_corners.forEach((l,i)=>{ if(l!==lt) C.push(turn("t:"+l, `twist ${g.twist_corners[i]}`)); });
  }
  if(C) C.sort((a,b)=>!!a.last-!!b.last);   // czynność na parity zamyka historię
  const room=(n,items)=>({n, loc:(locs[n-1]||{}).l||"", act:(locs[n-1]||{}).a||"", items:items && items.map((it,i)=>{
    if(it.key) return Object.assign(it, {text:turnText(it.key)});
    const kind=(kinds[it.src]||{})[it.k] || (i%2 ? "o" : "p"); return Object.assign(it, {kind, text:imgOf(it.pair,kind)}); })});
  return [room(1,E && E.slice(0,3)), room(2,E && E.slice(3)), room(3,C)];
}
function storyHtml(r){ // zdanie pokoju; parity i LTCT to czynność, więc idą na koniec
  if(!r.items || !r.items.length) return "";
  const main=r.items.filter(x=>!x.last), end=r.items.filter(x=>x.last);
  const name=x=>`<span class="im ${x.kind||"t"}">${esc(x.text || x.pair || x.label)}</span>`;
  return [MB.story(r.act, main.length).map(x=>x.t!=null ? esc(x.t) : x.i===0 ? `<b>${name(main[0])}</b>` : name(main[x.i])).join(""), ...end.map(name)].filter(Boolean).join("; na koniec: ");
}
const kindMap = t => Object.fromEntries([...(t||"")].map((x,i)=>[i,x]));
/** te same pokoje tylko do odczytu (szczegóły próby) */
function placeHtml(sv){
  const c=sv.pl && MB.normPlan(sv.pl, DB.palace), at=c && MB.cubes(c)[0], name=at && at.pal!==MB.NONE ? MB.cubeName(at,true) : "";
  if(!imagesOn()) return name ? `<div class="prtip" style="min-height:0"><b>${esc(name)}</b> ${roomsHtml(at.pal,at.pack,at.c)}</div>` : "";
  const g=uf(featSv(sv)); if(!g || !g.ok) return "";
  const um=sv.um || {e:g.edge_pairs.join(" "), c:g.corner_pairs.join(" ")}, im=sv.um && sv.im || {};
  const rooms=imageRooms(sv, um.e==null?null:parsePairs(um.e), um.c==null?null:parsePairs(um.c,true), {e:kindMap(im.e), c:kindMap(im.c)});
  return `<div class="small muted" style="margin-top:8px">${name?`Kostka ${esc(name)} · `:""}obrazy według ${sv.um?"Twojego memo":"memo z Analizera"}</div>
    ${rooms.filter(r=>r.items && r.items.length).map(r=>`<div class="rmst"><div class="prm"><b>Pokój ${r.n}</b>${r.loc?` · ${esc(r.loc)}`:""}</div><div class="rmit">${r.items.map(x=>`<span><code class="pc">${esc(x.pair||x.label)}</code> <span class="im ${x.kind||"t"}">${x.text?esc(x.text):`<span class="muted">brak obrazu</span>`}</span></span>`).join("")}</div><div class="pstory">${storyHtml(r)}</div></div>`).join("")}`;
}
/** Dokłada do pól memo nagłówki pokoi, obrazy pod parami, kafelki obrotów i zdania. Pola zostają na miejscu w DOM, układ robi CSS order. */
function drawImages(box, type, rooms, bad){
  const P=box.querySelector(".pcells"), items=[...P.querySelectorAll(".pitem")], val=x=>x.querySelector(".pcell").value, n=items.filter(val).length;
  P.querySelectorAll(".prm,.pstory").forEach(x=>x.remove());
  const flat=rooms.flatMap(r=>(r.items||[]).map(x=>({x, r}))), roomAt=k=>type==="c" ? 3 : k<3 ? 1 : 2, tail=roomAt(n); let k=0;
  for(const el of items){
    const on=!!val(el), at=on ? flat.find(z=>z.x.src===type && z.x.k===k) : null, x=at && at.x, b=el.querySelector(".pimg"), t=el.querySelector(".ptext"), w=el.querySelector(".pwant");
    el.classList.toggle("tail", !on); el.style.order=roomAt(on?k:n)*100+10+2*(on?k:n);
    b.classList.toggle("hidden", !!(x && x.key)); t.classList.toggle("hidden", !(x && x.key));
    if(x && x.key){ if(t.dataset.key!==x.key){ t.dataset.key=x.key; t.value=x.text; } t.placeholder=x.label+": wpisz czynność"; t.title=x.label; }
    else { b.className="pimg "+(x ? x.kind : ""); b.disabled=!x || !x.pair || x.pair.length<2; b.innerHTML = x && x.pair.length===2 ? `<small>${x.kind.toUpperCase()}</small> ${x.text ? esc(x.text) : `<i>brak w pliku</i>`}` : "&nbsp;";
      b.title = x && x.pair.length===2 ? `${x.pair}: ${KIND[x.kind]}. Kliknij albo naciśnij ↑ ↓, żeby zmienić na: ${imgOf(x.pair, x.kind==="p"?"o":"p")||"brak w pliku"}` : ""; }
    const want=bad && on && bad.pair===k ? bad.wantPair : ""; w.textContent = want ? `powinno być ${want}${x && x.kind && imgOf(want,x.kind) ? `: ${imgOf(want,x.kind)}` : ""}` : "";
    if(on) k++;
  }
  // obroty: przebudowa tylko przy zmianie listy, żeby nie tracić fokusu pola tekstowego
  const turns=flat.filter(z=>z.x.key && !z.x.src), sig=turns.map(z=>z.x.key).join();
  if(P.dataset.turns!==sig){ P.dataset.turns=sig; P.querySelectorAll(".pturn").forEach(x=>x.remove());
    P.insertAdjacentHTML("beforeend", turns.map(z=>`<div class="pturn"><span class="ptl">${esc(z.x.label)}</span><input class="ptext" data-key="${esc(z.x.key)}" value="${esc(z.x.text)}" maxlength="80" placeholder="wpisz obraz" autocomplete="off" aria-label="Obraz: ${esc(z.x.label)}"></div>`).join("")); }
  [...P.querySelectorAll(".pturn")].forEach((el,i)=>{ el.style.order=roomAt(n+i)*100+11+2*(n+i); });
  for(const r of rooms){ if(!r.items || (!r.items.length && tail!==r.n)) continue;
    P.insertAdjacentHTML("beforeend", `<div class="prm" style="order:${r.n*100}"><b>Pokój ${r.n}</b>${r.loc?` · ${esc(r.loc)}`:""}</div>${r.items.length?`<div class="pstory" style="order:${r.n*100+99}">${storyHtml(r)}</div>`:""}`); }
}
/** para, która powinna stać w miejscu błędu, o ile da się ją jednoznacznie ustalić */
function wantPair(v, given, ref){
  if(!v || v.ok || !v.want) return "";
  if(v.pos===1) return given[v.pair][0]+v.want;
  const r=ref[v.pair]; return r && r[0]===v.want && given.slice(0,v.pair).join()===ref.slice(0,v.pair).join() ? r : "";
}
/* lista własnych obrazów obrotów i parity w ustawieniach */
function renderTurns(){
  const box=$("turnList"); if(!box) return;
  const m=schemeMaps(INTERNAL_SCHEME, state.scheme), L=INTERNAL_SCHEME, e=Object.keys(L.e), out=[];
  const grid=(t,rows)=>`<div class="sechead" style="margin-top:12px">${t}</div><div class="tngrid">${rows.map(([k,l])=>`<label><span class="ptl">${esc(l)}</span><input class="ptext" data-key="${esc(k)}" value="${esc(turnText(k))}" maxlength="80"></label>`).join("")}</div>`;
  out.push(grid("Flipy krawędzi", ["UB","UL","UR","DF","DL","DB","DR","FR","FL","BL","BR"].filter(k=>e.includes(k)).map(k=>["f:"+L.e[k], `${m.e(L.e[k])} (${k})`])));
  out.push(grid("Twisty rogów (mała litera = naklejka, na której leży biały lub żółty)", Object.keys(L.c).filter(k=>!/^[UD]/.test(k) && !/^(?=.*U)(?=.*F)(?=.*R)/.test(k)).map(k=>["t:"+L.c[k].toLowerCase(), `${m.c(L.c[k]).toLowerCase()} (${k})`])));
  out.push(grid("Parity (ostatni pojedynczy target rogów)", Object.keys(L.c).map(k=>["p:"+L.c[k], m.c(L.c[k])])));
  box.innerHTML=out.join("");
}
/* ---- nowa sesja MBLD: typ i nazwa ---- */
function kindFolder(kind){ // folder typu sesji; poznajemy go po znaczniku, więc można mu zmienić nazwę
  const own=DB.folders.filter(f=>f.event==="333mbf" && !f.auto), name=KINDS[kind].name;
  let f=own.find(x=>x.kind===kind) || own.find(x=>!x.kind && spNorm(x.name)===spNorm(name)) || addFolder(name,"333mbf"); f.kind=kind; return f;
}
function createMbldSession(fid){
  const d=$("dlgEdit"), count=k=>DB.sessions.filter(s=>kindOf(s)===k).length+1; let kind=kindOf(cur())||"pack", typed=false;
  d.innerHTML=`<div class="dlghead"><div><h3>Nowa sesja MBLD</h3></div><button data-x>✕</button></div>
    ${Object.entries(KINDS).map(([k,v])=>`<label class="trchoice"><input type="radio" name="mbKind" value="${k}" ${k===kind?"checked":""}> <b>${v.name}</b> <span class="small muted">${v.note}</span></label>`).join("")}
    <label class="ctl" style="margin-top:12px">Nazwa <input type="text" id="mbName" maxlength="80"></label>
    <label class="tog" id="mbTplBox" style="margin-top:10px"><input type="checkbox" id="mbTpl" checked><span>Ustaw wzorzec: każda próba wygląda tak samo, zmienia się tylko miejsce w pałacu</span></label>
    <p class="note" id="mbWhere"></p>
    <div class="dlgfoot"><button data-x2>Anuluj</button><button data-ok class="primary">Utwórz</button></div>`;
  const q=s=>d.querySelector(s), upd=()=>{ q("#mbTplBox").classList.toggle("hidden", kind!=="pack"); if(!typed) q("#mbName").value=`${KINDS[kind].name} ${count(kind)}`; const f=foldById(fid) || DB.folders.find(x=>x.event==="333mbf" && x.kind===kind); q("#mbWhere").textContent=`Trafi do folderu „${f?f.name:KINDS[kind].name}”. Możesz ją potem przenieść, typ zostaje.`; };
  d.querySelectorAll("[name=mbKind]").forEach(r=>r.onchange=()=>{ kind=r.value; upd(); });
  q("#mbName").oninput=()=>{ typed=true; }; q("[data-x]").onclick=q("[data-x2]").onclick=()=>closeDlg(d);
  const ok=()=>{ const tpl=kind==="pack" && q("#mbTpl").checked, s=newSession(q("#mbName").value.trim()||KINDS[kind].name, "333mbf"); s.opts={n:KINDS[kind].n, kind}; s.fid=fid||kindFolder(kind).id; closeDlg(d); DB.sessions.push(s); enterSession(s.id); anaMark(); if(tpl) openTpl(); };
  q("[data-ok]").onclick=ok;
  d.onkeydown=e=>{ if(e.key==="Enter" && !["BUTTON"].includes(e.target.tagName)){ e.preventDefault(); ok(); } };
  d.onclose=()=>{ d.onkeydown=null; d.onclose=null; };
  upd(); openDlg(d); setTimeout(()=>q("#mbName").select(),30);
}
function enterSession(id){ switchSession(id); autoPrep(); }

/* ===================== timer ===================== */
const TM = {st:"idle", t0:0, memo:null, run:null, holdT:null, raf:null, lastSolveId:null};
const timerEl = () => $("timer");
function setTimerState(st){ TM.st=st; const el=timerEl(); el.className="timer "+(st==="holding"?"holding":st==="ready"?"ready":st==="running"?"running":"");
  document.body.classList.toggle("solving", st==="running" || st==="ready");
  document.body.classList.toggle("keepui", !SET.hideUi); }
function blocked(e){
  const t=e.target; if(t && (t.tagName==="INPUT"||t.tagName==="TEXTAREA"||t.tagName==="SELECT"||t.isContentEditable)) return true;
  if(SP.open || document.querySelector("dialog[open]")) return true;
  if(VIEW!=="timer") return true;
  return false;
}
function press(){
  if(TM.st==="running"){ hitDuringRun(); return; }
  if(TM.st!=="idle") return;
  setTimerState("holding");
  const h = Math.max(0, +SET.hold||0)*1000;
  timerEl().textContent = fmtRun(0);
  $("timerSub").textContent="";
  TM.holdT = setTimeout(()=>{ if(TM.st==="holding") setTimerState("ready"); }, h);
}
function release(){
  if(TM.st==="holding"){ clearTimeout(TM.holdT); setTimerState("idle"); renderTimerIdle(); }
  else if(TM.st==="ready"){ startRun(); }
  else if(TM.st==="stopped"){ setTimerState("idle"); }
}
function startRun(){
  const sess=cur(); TM.t0=performance.now(); TM.memo=null; TM.run=null; setTimerState("running");
  if(isM(sess) && !isSingle(sess)){ const plan=planWithCuts(sess); TM.run={plan, stages:stagesOf(plan,plan.cuts), at:[]}; renderStage(); }
  else $("timerHint").textContent = SET.split ? "spacja = koniec memo" : "dowolny klawisz = stop";
  runTick();
}
function runTick(){
  const tick = () => { if(TM.st!=="running") return; const ms=performance.now()-TM.t0; timerEl().textContent = fmtRun(ms); if(isM(cur())) mbldLimitHint(ms); TM.raf=requestAnimationFrame(tick); };
  TM.raf=requestAnimationFrame(tick);
}
function fmtRun(ms){
  const u=SET.update;
  if(TM.st==="running"){ if(u==="none") return "układanie"; if(u==="sec") return fmt(ms,{noCs:true}); if(u==="tenth"){ const s=fmt(ms); return s.slice(0,-1); } }
  return fmt(ms);
}
function mbldLimitHint(ms){ if(isSingle(cur())) return; const lim=wcaLimit(cur().opts.n||10)*60000; if(ms>lim && !$("timerHint").querySelector(".stlim")) $("timerHint").insertAdjacentHTML("beforeend", `<span class="stlim warn">przekroczony limit ${lim/60000} min</span>`); }
/** próba MBLD: co robisz teraz i co po następnej spacji */
function renderStage(){
  const {stages,at}=TM.run, i=at.length, next=stages[i+1];
  $("timerHint").innerHTML = SET.mbldStage ? `<span class="stnow">${esc(stages[i].name)}</span><span class="stnext">spacja = ${next ? esc(next.name[0].toLowerCase()+next.name.slice(1)) : "koniec próby"}${i ? " · Backspace = cofnij" : ""}</span>` : "";
  $("timerSub").textContent = SET.mbldStage && i ? `${stages[i-1].name} ${fmt(at[i-1]-(i>1?at[i-2]:0))}` : "";
}
function hitStage(now){
  const r=TM.run; if(r.at.length===r.stages.length-1){ stopRun(now); return; }
  r.at.push(Math.round(now)); stageMemo(); renderStage();
}
function stageMemo(){ // czas memo wynika z naciśnięć: to spacja na znaczniku „koniec memo”
  const r=TM.run, cut=r.plan.cuts, i=MB.cutFlags(cut.m,r.plan.memo.length).filter(Boolean).length;
  TM.memo = cut.e && r.at.length>i ? r.at[i] : null;
}
/** Backspace w trakcie próby: cofa ostatnią spację, a czas biegnie dalej */
function undoStage(){ if(TM.run.at.pop()!=null){ stageMemo(); renderStage(); } }
/** cofa spację, która zakończyła próbę: czas liczy się od tego samego startu, jakby jej nie było */
function resumeRun(){ setTimerState("running"); renderStage(); runTick(); }
function hitDuringRun(){
  const now=performance.now()-TM.t0;
  if(TM.run){ hitStage(now); return; }
  if(SET.split && TM.memo==null){ TM.memo=now; $("timerSub").textContent = "memo "+fmt(now); $("timerHint").textContent="dowolny klawisz = stop"; return; }
  stopRun(now);
}
function stopRun(ms){
  cancelAnimationFrame(TM.raf); setTimerState("stopped");
  const total=Math.round(ms), memo = TM.memo!=null ? Math.round(TM.memo) : null;
  timerEl().textContent = fmt(total);
  $("timerSub").textContent = memo!=null ? `memo ${fmt(memo)} · wykonanie ${fmt(total-memo)}` : "";
  $("timerHint").textContent = "";
  const sess=cur();
  if(isSingle(sess)) saveSingle({t:total, m:memo});
  else if(isM(sess)) openMbldResult({t:total, m:memo, plan:TM.run.plan, sp:TM.run.at, draft:TM.run.draft});
  else { const sv={id:uid(), t:total, m:memo, p:0, d:Date.now(), s: TS.scr ? TS.scr.s : "", c:""}; if(TS.scr && TS.scr.how) sv.g=TS.scr.how; addSolve3(sv); if(SET.postDlg) setTimeout(()=>postSolve(sess, sv), 0); }
}
function cancelRun(){ cancelAnimationFrame(TM.raf); setTimerState("idle"); timerEl().textContent="—"; $("timerSub").textContent="przerwano (bez zapisu)"; $("timerHint").textContent=""; }
function renderTimerIdle(){
  const sess=cur(), last=sess.solves[sess.solves.length-1];
  if(TM.st!=="idle") return;
  if(last && TM.lastSolveId===last.id){ timerEl().textContent = isM(sess) ? fmt(last.t) : fmt(val3(last)===Infinity ? last.t : val3(last)); }
  else { timerEl().textContent = fmt(0); $("timerSub").textContent = ""; }
  $("timerHint").innerHTML = "przytrzymaj <kbd>spację</kbd> (albo dotknij tutaj), puść = start";
}
function addSolve3(sv){
  const sess=cur(); sess.solves.push(sv); TM.lastSolveId=sv.id; saveDB(); anaMark();
  nextScramble(); renderSide(); renderLast();
}
function setPen(sv, p){ if(sv.cube){ setSingle(sv, p!==-1); return; } if(isOne(sv)) setSingle(sv, p!==-1); else sv.p=p; saveDB(); anaMark(); renderSide(); renderLast(); if(TM.st==="idle"||TM.st==="stopped") timerEl().textContent = fmt(val3(sv)===Infinity?sv.t:val3(sv)); }
function delSolve(sess, sv, ask){
  if(ask && !confirm("Usunąć to ułożenie?")) return false;
  const i=sess.solves.indexOf(sv); if(i<0) return false; sess.solves.splice(i,1); saveDB(); anaMark(); renderSide(); renderLast(); return true;
}
/* ===================== memo podane po próbie (głęboka analiza) ===================== */
function parsePairs(str, keepLtct){
  const out=[]; for(const tok of String(str||"").replace(/[^A-Za-z\s]/g," ").split(/\s+/).filter(Boolean)){ for(let i=0;i<tok.length;i+=2) out.push(tok.slice(i,i+2)); }
  return out.map((p,i)=> keepLtct && i===out.length-1 ? p : p.toUpperCase());
}
const isLtct = p => /[a-z]/.test(p||"");
const firstDiff = (a,b) => { const n=Math.max(a.length,b.length); for(let i=0;i<n;i++) if(a[i]!==b[i]) return i; return -1; };
/* ---- powód DNF ---- */
const DNF_BASE=[["forg","Zapomniana"],["alg","Alg"],["audio","Audio"]];
const dnfReasons=()=>[...DNF_BASE, ...(SET.dnfCustom||[]).map(c=>[c.k,c.l]), ["other","Inne"]];
const dnfLabel=sv=>{ if(!sv.dr) return ""; const r=dnfReasons().find(x=>x[0]===sv.dr); return sv.dr==="other" ? (sv.drt||"Inne") : r ? r[1] : (sv.drl||"(usunięta kategoria)"); };
function dnfReasonHtml(sv, hint){ // przy próbie Single pasek widać też przed oznaczeniem DNF-a, a wybór powodu od razu go ustawia
  const dnf=sv.p===-1;
  return `<div class="dnfr ${sv.dr||!dnf?"":"todo"}"><span class="small">${sv.dr?"Powód DNF:":dnf?"Co poszło nie tak? Wybierz powód DNF:":"Nieułożona? Wybierz powód DNF:"}</span>
    <span class="seg">${dnfReasons().map(([k,l],i)=>`<button data-dr="${k}" class="${sv.dr===k?"on":""}"${hint&&i<9?` title="Alt+${i+1}"`:""}>${esc(l)}</button>`).join("")}${sv.dr&&!dnfReasons().some(x=>x[0]===sv.dr)?`<button class="on" disabled>${esc(dnfLabel(sv))}</button>`:""}</span>
    ${sv.dr==="other"?`<input type="text" id="drTxt" placeholder="opisz (opcjonalnie)" value="${esc(sv.drt||"")}" style="flex:1;min-width:120px">`:""}</div>`;
}
function dnfReasonBind(box, sv, onChange){
  if(box._dr){ box.removeEventListener("click", box._dr[0]); box.removeEventListener("change", box._dr[1]); }
  const onClick = e=>{ const b=e.target.closest("button[data-dr]"); if(!b) return;
    if(sv.p!==-1) setPen(sv, -1);
    sv.dr = sv.dr===b.dataset.dr ? undefined : b.dataset.dr; if(!sv.dr) delete sv.dr; if(sv.dr!=="other") delete sv.drt; if(sv.dr!=="forg") delete sv.fg;
    const cr=(SET.dnfCustom||[]).find(c=>c.k===sv.dr); if(cr) sv.drl=cr.l; else delete sv.drl;
    saveDB(); anaMark(); const w=b.closest(".dnfr"); const tmp=document.createElement("div"); tmp.innerHTML=dnfReasonHtml(sv, true); w.replaceWith(tmp.firstElementChild); onChange && onChange();
    const on=box.querySelector(`button[data-dr="${b.dataset.dr}"]`); if(on) on.focus();
    if(sv.dr==="other"){ const t=box.querySelector("#drTxt"); if(t) t.focus(); } };
  const onCh = e=>{ if(e.target.id==="drTxt"){ sv.drt=e.target.value.trim(); if(!sv.drt) delete sv.drt; saveDB(); onChange && onChange(); } };
  box.addEventListener("click", onClick); box.addEventListener("change", onCh); box._dr=[onClick, onCh];
}
/* ---- zapomniane obrazy (Single) ----
   sv.fg = lista oznaczonych obrazów: "e0", "c2" to numer pary w memo krawędzi lub rogów, a "f:A", "t:s" to flip i twist (klucze jak w DB.turns). */
const forgId = x => x.src ? x.src+x.k : x.key;
/** pokoje do oznaczania; część memo, której nie podano, bierzemy z Analizera */
function forgRooms(sv, um, kinds){
  const g=uf(featSv(sv)); if(!g || !g.ok) return []; um=um||{}; const im=sv.im||{};
  return imageRooms(sv, um.e==null?g.edge_pairs:parsePairs(um.e), um.c==null?g.corner_pairs:parsePairs(um.c,true), kinds||{e:kindMap(im.e), c:kindMap(im.c)}).filter(r=>r.items && r.items.length);
}
function forgHtml(sv, rooms){
  if(sv.p!==-1 || sv.dr!=="forg" || !rooms.length) return "";
  const on=new Set(sv.fg||[]);
  return `<div class="forgbox"><div class="small">Który obraz wypadł z głowy? <span class="muted">Możesz zaznaczyć kilka albo żadnego, jeśli nie wiesz.</span></div>
    ${rooms.map(r=>`<div class="fgroom"><span class="small muted">Pokój ${r.n}</span>${r.items.map(x=>{ const id=forgId(x), sel=on.has(id); return `<button type="button" class="fgim ${sel?"on":""}" data-fg="${esc(id)}" aria-pressed="${sel}"><code>${esc(x.pair||x.label)}</code>${x.text?` ${esc(x.text)}`:""}</button>`; }).join("")}</div>`).join("")}</div>`;
}
function forgToggle(sv, id){ const a=new Set(sv.fg||[]); a.has(id)?a.delete(id):a.add(id); if(a.size) sv.fg=[...a]; else delete sv.fg; saveDB(); }
/** usuwa oznaczenia obrazów, których nie ma już w zapisanym memo */
function forgPrune(sv){ if(!sv.fg) return; const ids=new Set(forgRooms(sv, sv.um).flatMap(r=>r.items.map(forgId))); sv.fg=sv.fg.filter(x=>ids.has(x)); if(!sv.fg.length) delete sv.fg; }
/** rysuje wybór w polu box i podpina kliknięcia; roomsOf() zwraca aktualne pokoje */
function forgDraw(box, sv, roomsOf, onChange){
  const draw=()=>{ box.innerHTML=forgHtml(sv, sv.dr==="forg" ? roomsOf() : []); };
  box.onclick=e=>{ const b=e.target.closest("[data-fg]"); if(!b) return; const id=b.dataset.fg; forgToggle(sv, id); draw();
    const n=[...box.querySelectorAll("[data-fg]")].find(x=>x.dataset.fg===id); if(n) n.focus(); onChange && onChange(); };
  draw();
}
function memoCompare(sv){
  if(!sv.um || (sv.um.e==null && sv.um.c==null)) return null;
  const g=uf(featSv(sv)); if(!g || !g.ok) return null;
  const e=sv.um.e==null?null:parsePairs(sv.um.e), c=sv.um.c==null?null:parsePairs(sv.um.c, true);
  const lt = c && c.length && isLtct(c[c.length-1]) ? c[c.length-1] : null;
  const cCmp = c ? c.map(p=>p.replace(/[a-z]/g,"")).filter(Boolean) : null;
  if(isOne(sv)) return {e, c, lt, g, ve:e && memoCheck(sv,"e",e), vc:cCmp && memoCheck(sv,"c",cCmp)};
  return {e, c, lt, pe:g.edge_pairs, pc:g.corner_pairs, de:e?firstDiff(e,g.edge_pairs):null, dc:cCmp?firstDiff(cCmp,g.corner_pairs):null, ce:g.edge_pairs_certain, cc:g.corner_pairs_certain, g};
}
/** sprawdza memo podane w schemacie użytkownika; at = numer pary z błędem */
function memoCheck(sv, type, pairs){
  const to=schemeMaps(state.scheme, INTERNAL_SCHEME)[type], from=schemeMaps(INTERNAL_SCHEME, state.scheme)[type];
  // pojedyncza litera w środku memo przesunęłaby wszystkie pary, więc zgłaszamy ją od razu
  const gap=pairs.findIndex((p,i)=>p.length<2 && i<pairs.length-1); if(gap>=0) return {ok:false, pair:gap, why:"gap", want:""};
  const r=BLD.checkMemo(scrOf(sv), type, [...pairs.join("")].map(to)); if(r.ok) return r;
  return {ok:false, pair:Math.floor(r.at/2), pos:r.at%2, why:r.why, want:r.want ? from(r.want) : ""};
}
const MEMO_WHY = {gap:()=>"brakuje drugiej litery", letter:r=>`nieznana litera${r.want?`, powinno być ${r.want}`:""}`, target:r=>`${r.pos?"druga":"pierwsza"} litera powinna być ${r.want}`,
  extra:()=>"memo było już kompletne, to litery ponad stan", solved:()=>"to klocek, który jest już ułożony albo siedzi w buforze", short:r=>`memo jest niepełne${r.want?`, dalej powinno być ${r.want}`:", zostały nieułożone klocki"}`};
/** notatka o końcówce krawędzi w weak swapie */
function weakNote(g){
  const u=uf({ok:true, edge_pairs:["GH"], corner_pairs:[]}).edge_pairs[0];
  return `weak swap ${g.weak==="swap"?"z memoswapem (biało-zielony był pierwszy)":"czysty (biało-czerwony był pierwszy)"}${g.tail==="pair"?`, na końcu dopełnienie UR (${u[0]})`:g.tail==="flip"?`, ostatni target to RU (${u[1]}), więc flip UR`:g.tail==="skip"?`, ostatni target to UR (${u[0]}), więc nic nie robisz`:""}`;
}
function singleMemoHtml(m, title){
  const row=(lbl,arr,v,ref,cert)=>{
    if(arr==null) return `<div><span class="lbl">${lbl}</span><span class="muted small">pominięte</span></div>`;
    const same=arr.join(" ")===ref.join(" "), chips=arr.map((p,i)=>pc(p, !v.ok && i===v.pair ? "diff" : "")).join(" ") || `<span class="muted">—</span>`;
    const note = v.ok ? `<span class="pill good">poprawne</span>${same || firstDiff(arr,ref)<cert ? "" : ` <span class="muted small">inny wybór niż w Analizerze</span>`}` : `<span class="pill bad">błąd w parze ${v.pair+1}</span> <span class="small">${esc(MEMO_WHY[v.why](v))}</span>`;
    return `<div><span class="lbl">${lbl}</span>${chips} ${note}</div>${v.ok && same ? "" : `<div><span class="lbl">Analizer</span>${ref.map(p=>pc(p)).join(" ")||`<span class="muted">—</span>`}</div>`}`; };
  return `<div class="mdiff">${title===false?"":`<div class="small muted" style="margin-top:6px">Twoje memo (podane po próbie):</div>`}
    ${row("Krawędzie",m.e,m.ve,m.g.edge_pairs,m.g.edge_pairs_certain)}${row("Rogi",m.c,m.vc,m.g.corner_pairs,m.g.corner_pairs_certain)}${m.lt?`<div><span class="lbl"></span><span class="pill">LTCT: ${esc(m.lt)}</span></div>`:""}</div>`;
}
function userMemoHtml(sv, title){
  const m=memoCompare(sv); if(!m) return "";
  if(isOne(sv)) return singleMemoHtml(m, title);
  const chips=(arr,d)=>arr.length?arr.map((p,i)=>pc(p, d>=0&&i>=d?"diff":"")).join(" "):`<span class="muted">—</span>`;
  const note=(d,cert)=> d<0 ? `<span class="pill good">zgodne z analizerem</span>` : `<span class="pill bad">inaczej od pary ${d+1}</span>${d>=cert?` <span class="muted small">(po pierwszym włamaniu — inny wybór celu)</span>`:` <span class="muted small">(przed włamaniem — możliwa pomyłka w memo)</span>`}`;
  const row=(lbl,arr,d,cert)=> `<div><span class="lbl">${lbl}</span>${arr==null?`<span class="muted small">pominięte</span>`:chips(arr,d)+" "+note(d,cert)}</div>`;
  return `<div class="mdiff">${title===false?"":`<div class="small muted" style="margin-top:6px">Twoje memo (podane po próbie):</div>`}
    ${row("Krawędzie",m.e,m.de,m.ce)}${row("Rogi",m.c,m.dc,m.cc)}${m.lt?`<div><span class="lbl"></span><span class="pill">LTCT: ${esc(m.lt)}</span></div>`:""}</div>`;
}
/* ---- pola memo: duże okienko = rząd małych pól na pary ---- */
function cellHtml(p, lt, img){ // img: pole z miejscem na obraz albo czynność pod parą
  const inp=`<input class="pcell${lt?" lt":""}" maxlength="2" placeholder="·" value="${esc(p)}" autocomplete="off" spellcheck="false">`;
  return img ? `<div class="pitem">${inp}<button type="button" class="pimg" tabindex="-1"></button><input class="ptext hidden" maxlength="80" autocomplete="off"><small class="pwant"></small></div>` : inp;
}
function pairBoxHtml(id, pairs, skip, ltct, img){
  const cells=[...pairs, ""].map((p,i)=>cellHtml(p, ltct&&i===pairs.length-1&&/[a-z]/.test(p), img)).join("");
  return `<div class="pbox ${skip?"skip":""} ${ltct?"ltbox":""}" id="${id}"${ltct?' data-ltct="1"':""}${img?' data-img="1"':""}><div class="pcells">${cells}</div></div>`;
}
function pairBoxRead(box){
  const v=[...box.querySelectorAll(".pcell")].map(i=>i.value.replace(/[^A-Za-z]/g,"")).filter(Boolean);
  return v.map((p,i)=> box.dataset.ltct && i===v.length-1 ? p : p.toUpperCase());
}
function ltctNormalize(box){ // tylko ostatni wypełniony kafelek rogów może mieć małą literę (LTCT)
  if(!box.dataset.ltct) return; const c=[...box.querySelectorAll(".pcell")], f=c.filter(x=>x.value); const last=f[f.length-1];
  for(const x of f) if(x!==last && x.value!==x.value.toUpperCase()) x.value=x.value.toUpperCase();
  for(const x of c) x.classList.toggle("lt", x===last && /[a-z]/.test(x.value));
}
function pairBoxBind(box, onChange){
  const cellsOf=()=>[...box.querySelectorAll(".pcell")];
  const ensureTail=()=>{ const c=cellsOf(); if(c[c.length-1].value) box.querySelector(".pcells").insertAdjacentHTML("beforeend", cellHtml("", false, !!box.dataset.img)); };
  const fill=(start, letters)=>{ let c=cellsOf(), i=c.indexOf(start); for(let k=0;k<letters.length;k+=2){ while(i>=c.length){ ensureTail(); c=cellsOf(); } c[i].value=letters.slice(k,k+2); i++; ensureTail(); c=cellsOf(); } const nx=c[Math.min(i,c.length-1)]; nx.focus(); };
  box.addEventListener("input", e=>{ const t=e.target; if(!t.classList.contains("pcell")) return;
    const lt=!!box.dataset.ltct, v=lt ? t.value.replace(/[^A-Za-z]/g,"") : t.value.toUpperCase().replace(/[^A-Z]/g,"");
    if(v.length>2){ t.value=""; fill(t, v); }
    else { t.value=v; ensureTail(); if(v.length===2){ const c=cellsOf(), nx=c[c.indexOf(t)+1]; if(nx){ nx.focus(); nx.select(); } } }
    ltctNormalize(box); onChange(); });
  box.addEventListener("paste", e=>{ const t=e.target; if(!t.classList.contains("pcell")) return; e.preventDefault();
    fill(t, (e.clipboardData.getData("text")||"").toUpperCase().replace(/[^A-Z]/g,"")); ltctNormalize(box); onChange(); });
  box.addEventListener("keydown", e=>{ const t=e.target; if(!t.classList.contains("pcell")) return; const c=cellsOf(), i=c.indexOf(t);
    if(e.key==="Backspace" && !t.value && i>0){ e.preventDefault(); c[i-1].focus(); c[i-1].value=c[i-1].value.slice(0,-1); onChange(); }
    else if((e.key===" "||e.key==="ArrowRight"&&t.selectionStart===t.value.length) && c[i+1]){ e.preventDefault(); c[i+1].focus(); c[i+1].select(); }
    else if(e.key===" "){ e.preventDefault(); }
    else if(e.key==="ArrowLeft" && t.selectionStart===0 && i>0){ e.preventDefault(); c[i-1].focus(); } });
  box.addEventListener("click", e=>{ if(e.target===box || e.target.classList.contains("pcells")){ const c=cellsOf(); const last=c.filter(x=>x.value).pop()||c[0]; const k=c.indexOf(last); (c[k+1]||last).focus(); } });
}
/* ---- porównanie z predykcją modeli Analizera ---- */
function predictOf(sv){
  let r=null; try{ if(anaDataDirty) anaSync(); r=window.anaPredictFor ? anaPredictFor(sv.s, cur().id+":"+sv.id) : null; }catch(e){ console.log("predykcja:", e); }
  return r;
}
function predictHtml(sv, r){
  const head=`<div class="sechead" style="margin-top:12px">Próba vs model (Analizer)</div>`;
  if(!r) return head+`<p class="muted small">Model niedostępny dla tego scrambla.</p>`;
  if(!r.p) return head+`<p class="muted small">Za mało ułożeń w danych treningowych Analizera (${r.n}, potrzeba co najmniej 30). Model zacznie działać, gdy uzbierasz więcej prób 3BLD.</p>`;
  const p=r.p, dnf=sv.p===-1, act={time: dnf?null:(sv.t+(sv.p===2000?2000:0))/1000, memo: sv.m!=null?sv.m/1000:null, exec: (sv.m!=null)?(sv.t-sv.m)/1000:null};
  const f2=v=>v==null?"–":fmtNum(v,2), dl=(a,b)=>{ if(a==null||b==null) return `<td class="num muted">–</td>`; const d=a-b; return `<td class="num ${d<=0?"good":"bad"}">${d>0?"+":""}${fmtNum(d,2)}</td>`; };
  const rows=[["Czas","time"],["Memo","memo"],["Wykonanie","exec"]].map(([l,k])=>`<tr><th>${l}</th><td class="num">${dnf&&k==="time"?"DNF":f2(act[k])}</td><td class="num">${f2(p[k])}</td>${dl(act[k],p[k])}</tr>`).join("");
  const acc=p.acc==null?"–":Math.round(100*p.acc)+"%";
  return head+`<table class="sttab cmp"><thead><tr><th></th><th>próba</th><th>model</th><th>różnica</th></tr></thead><tbody>${rows}
    <tr><th>Szansa na sukces</th><td class="num">${dnf?"DNF":"OK"}</td><td class="num">${acc}</td><td class="num muted">${dnf&&p.acc!=null&&p.acc>0.7?"pech?":""}</td></tr></tbody></table>
    <p class="note">Model regresji z Analizera (cechy: ${esc(r.feats.join(", "))}), uczony na ${r.n} ułożeniach z danych treningowych — bez tej próby.
    Wkrótce tutaj: porównanie pary po parze, segment drzewa, w którym wypada scramble, i percentyl tej próby wśród podobnych scrambli.</p>`;
}
const fmtNum=(v,d)=>(+v).toFixed(d);
/* ---- okno po próbie ---- */
function postSolve(sess, sv, after, forceMemo, cube){ // cube = {i, n, name}: jedna kostka z paczki lub dużej próby
  const one=isOne(sv), scr=scrOf(sv), d=$("dlgPost"), g=scr?uf(featSv(sv)):null, hasG=!!(g&&g.ok), img=one && imagesOn(), withMemo=hasG && ((one ? SET.askMemoM : SET.askMemo) || forceMemo);
  const pre = sv.um || (hasG ? {e:g.edge_pairs.join(" "), c:g.corner_pairs.join(" ")} : {e:"",c:""});
  const skipE = sv.um ? sv.um.e==null : !!SET.umSkipE, skipC = sv.um ? sv.um.c==null : !!SET.umSkipC;
  const head=()=>{ const v=val3(sv); if(cube) return `<div class="pbig ${sv.p===-1?"dnf":""}">${esc(cube.name)}</div>`; return `<div class="pbig ${v===Infinity?"dnf":""}">${v===Infinity?`DNF <span class="muted">(${fmt(sv.t)})</span>`:fmt(v)+(sv.p===2000?"+":"")}</div>
      <div class="psplit">${sv.m!=null?`memo <b>${fmt(sv.m)}</b> · wykonanie <b>${fmt(sv.t-sv.m)}</b>`:`<span class="muted">bez podziału memo / wykonanie</span>`}</div>`; };
  d.classList.toggle("wide", withMemo && img);
  d.innerHTML = `<div class="dlghead"><div class="small muted">${cube ? `Memo kostki ${cube.i+1} z ${cube.n}` : `Próba ${sess.solves.indexOf(sv)+1}`} · ${esc(sess.name)}</div><button data-x title="Zamknij (Esc)">✕</button></div>
    <div class="phead"><div id="pTime"></div><span class="spacer"></span>
      <div class="seg" id="pPen"><button data-p="0" title="Ctrl+1">${cube?"Ułożona":"OK"}</button>${one?"":`<button data-p="2000" title="Ctrl+2">+2</button>`}<button data-p="-1" title="Ctrl+3">${cube?"Nieułożona":"DNF"}</button></div>
      ${cube?"":`<button data-del class="danger" title="Usuń tę próbę">Usuń próbę</button>`}</div>
    <div id="pDnf"></div>${one?`<div id="pForg"></div>`:""}
    <div class="pscr one">${scr?esc(scr):`<span class="muted">brak scrambla</span>`}</div>
    ${hasG?`<div class="small muted" style="margin-top:4px"><code class="nota">${esc(g.notation)}</code> ${g.algorithms} alg${g.parity?" · parity":""}${g.flip_edges.length?" · flipy "+esc(g.flip_edges.join(" ")):""}${g.twist_corners&&g.twist_corners.length?" · twisty "+esc(g.twist_corners.join(" ")):""}${one?` · ${weakNote(g)}`:""}</div>`:""}
    ${one&&!(withMemo&&imagesOn())?placeHtml(sv):""}
    ${withMemo?`<div class="sechead" style="margin-top:12px">Twoje memo <span class="muted small" style="text-transform:none;letter-spacing:0">— wpisane jest memo z Analizera; popraw pary, które zapamiętałeś inaczej${img?`. Klik w obraz lub ↑ ↓ zmienia postać (P) i obiekt (O)`:""}</span></div>
      <div class="prow"><span class="lbl">Krawędzie</span>${pairBoxHtml("pE", parsePairs(pre.e), skipE, false, img)}<label class="tog small"><input type="checkbox" id="pSkipE" ${skipE?"checked":""}><span>pomiń</span></label></div>
      <div class="prow"><span class="lbl" title="Mała litera w ostatnim kafelku = LTCT (np. Gb)">Rogi${g.ltct_code?`<br><span class="ltchint">LTCT? ${esc(g.ltct_code)}</span>`:""}</span>${pairBoxHtml("pC", parsePairs(pre.c, true), skipC, true, img)}<label class="tog small"><input type="checkbox" id="pSkipC" ${skipC?"checked":""}><span>pomiń</span></label></div>
      <div id="pPrev"></div>`:""}
    ${one?"":`<div id="pPred"><div class="sechead" style="margin-top:12px">Próba vs model (Analizer)</div><p class="muted small">liczenie…</p></div>`}
    <div class="dlgfoot"><span class="small muted"><kbd>Enter</kbd> ${cube?"zapisz i wróć":"zapisz i dalej"} · <kbd>Esc</kbd> zamknij · <kbd>Ctrl</kbd>+${cube?"<kbd>3</kbd> nieułożona":one?"<kbd>3</kbd> DNF":"<kbd>2</kbd>/<kbd>3</kbd> +2/DNF"}</span><span class="spacer"></span>
      ${withMemo?`<button data-same>Tak jak analizer</button>`:""}${cube&&cube.i<cube.n-1?`<button data-next title="Ctrl+Enter">Zapisz i następna ›</button>`:""}<button data-ok class="primary">OK (Enter)</button></div>`;
  const q=s=>d.querySelector(s);
  const drawPen=()=>d.querySelectorAll("#pPen button").forEach(b=>b.classList.toggle("on", +b.dataset.p===sv.p));
  // zapomniane obrazy: wybór pod powodem DNF i oznaczenie tych samych kafelków w memo
  const markForg=()=>{ if(!img || !withMemo) return; const on=new Set(sv.p===-1 && sv.dr==="forg" && sv.fg || []);
    for(const [id,t] of [["#pE","e"],["#pC","c"]]){ let k=0; q(id).querySelectorAll(".pitem").forEach(el=>el.classList.toggle("forg", !!el.querySelector(".pcell").value && on.has(t+k++)));
      q(id).querySelectorAll(".pturn").forEach(el=>el.classList.toggle("forg", on.has(el.querySelector(".ptext").dataset.key))); } };
  const drawForg=()=>{ if(!one) return; forgDraw(q("#pForg"), sv, ()=>forgRooms(sv, withMemo ? curUm() : sv.um, withMemo ? kinds : null), markForg); markForg(); };
  const drawHead=()=>{ q("#pTime").innerHTML=head(); drawPen(); q("#pDnf").innerHTML = sv.p===-1 || one ? dnfReasonHtml(sv, true) : ""; drawForg(); };
  const curUm=()=>({e: q("#pSkipE").checked?null:pairBoxRead(q("#pE")).join(" "), c: q("#pSkipC").checked?null:pairBoxRead(q("#pC")).join(" ")});
  const prev=()=>{ if(!withMemo) return; q("#pE").classList.toggle("skip", q("#pSkipE").checked); q("#pC").classList.toggle("skip", q("#pSkipC").checked);
    const now={s:sv.s, n:sv.n, um:curUm()}; q("#pPrev").innerHTML=userMemoHtml(now, false); if(img) drawAll(now); drawForg(); };
  // obrazy: kinds = ręczny wybór postać/obiekt według numeru pary
  const kinds={e:kindMap((sv.im||{}).e), c:kindMap((sv.im||{}).c)}; let rooms=[];
  const drawAll=now=>{ const pe=pairBoxRead(q("#pE")), pC=pairBoxRead(q("#pC")), m=memoCompare(now)||{};
    rooms=imageRooms(sv, pe, pC, kinds);
    const bad=(v,a,ref)=>v && !v.ok ? {pair:v.pair, wantPair:wantPair(v,a,ref)} : null;
    drawImages(q("#pE"), "e", rooms.slice(0,2), bad(m.ve,pe,g.edge_pairs)); drawImages(q("#pC"), "c", rooms.slice(2), bad(m.vc,pC,g.corner_pairs)); };
  const flipKind=el=>{ const box=el.closest(".pbox"), type=box.id==="pE"?"e":"c", k=[...box.querySelectorAll(".pcell")].filter(x=>x.value).indexOf(el.closest(".pitem").querySelector(".pcell"));
    const it=rooms.flatMap(r=>r.items||[]).find(x=>x.src===type && x.k===k); if(!it || it.key) return; kinds[type][k]=it.kind==="p"?"o":"p"; prev(); };
  const kindText=type=>{ const a=[]; for(const r of rooms) for(const x of r.items||[]) if(x.src===type) a[x.k]=x.kind||"p"; return a.join(""); };
  let pred; const drawPred=()=>{ if(pred!==undefined && !closed && !one) q("#pPred").innerHTML=predictHtml(sv, pred); };
  const pen=p=>{ setPen(sv, p); drawHead(); drawPred(); if(!d.contains(document.activeElement)) q("[data-ok]").focus(); };   // bez fokusu w oknie skróty przestają działać
  let closed=false;
  const finish=(mode)=>{ if(closed) return; closed=true;
    const dt=q("#drTxt"); if(dt && sv.dr==="other"){ sv.drt=dt.value.trim(); if(!sv.drt) delete sv.drt; saveDB(); renderList(); }
    if(withMemo && mode!=="x"){
      const um = mode==="same" ? {e:g.edge_pairs.join(" "), c:g.corner_pairs.join(" ")} : curUm();
      SET.umSkipE = um.e==null; SET.umSkipC = um.c==null; saveSet();
      sv.um = (um.e==null && um.c==null) ? null : um; if(!sv.um) delete sv.um;
      if(img && sv.um){ if(mode==="same") rooms=imageRooms(sv, g.edge_pairs, g.corner_pairs, kinds); sv.im={e:kindText("e"), c:kindText("c")}; } else delete sv.im; saveDB(); anaMark(); }
    if(sv.fg){ forgPrune(sv); saveDB(); }
    closeDlg(d); if(document.activeElement) document.activeElement.blur(); if(!cube) renderLast(); after && after(mode==="next"); };
  drawHead(); dnfReasonBind(q("#pDnf"), sv, ()=>{ renderList(); if(one){ q("#pTime").innerHTML=head(); drawPen(); drawForg(); } });
  q("#pPen").onclick=e=>{ const b=e.target.closest("button[data-p]"); if(b) pen(+b.dataset.p); };
  if(cube){ const b=q("[data-next]"); if(b) b.onclick=()=>finish("next"); }
  else q("[data-del]").onclick=()=>{ if(!confirm("Usunąć tę próbę?")) return; closed=true; closeDlg(d); delSolve(sess, sv, false);
    if(TM.st==="idle"||TM.st==="stopped"){ timerEl().textContent=fmt(0); $("timerSub").textContent="próba usunięta"; } after && after(); };
  q("[data-x]").onclick=()=>finish("x");
  q("[data-ok]").onclick=()=>finish("ok");
  if(withMemo){ q("[data-same]").onclick=()=>finish("same"); pairBoxBind(q("#pE"), prev); pairBoxBind(q("#pC"), prev);
    q("#pSkipE").onchange=prev; q("#pSkipC").onchange=prev; prev();
    if(img) for(const box of [q("#pE"),q("#pC")]){
      box.addEventListener("click", e=>{ const b=e.target.closest(".pimg"); if(!b || b.disabled) return; flipKind(b); b.closest(".pitem").querySelector(".pcell").focus(); });
      box.addEventListener("keydown", e=>{ if((e.key==="ArrowUp"||e.key==="ArrowDown") && e.target.classList.contains("pcell")){ e.preventDefault(); flipKind(e.target); }
        if(e.key==="Enter" && e.target.classList.contains("ptext")){ e.preventDefault(); e.stopPropagation(); q("[data-ok]").focus(); } });
      box.addEventListener("input", e=>{ if(!e.target.classList.contains("ptext")) return; setTurn(e.target.dataset.key, e.target.value); prev(); });
    } }
  d.onkeydown=e=>{
    if(e.key==="Enter"){ e.preventDefault(); if(!e.repeat) finish(e.ctrlKey && q("[data-next]") ? "next" : "ok"); return; }
    if(e.altKey && (one || sv.p===-1) && /^[1-9]$/.test(e.key)){ e.preventDefault(); const r=dnfReasons()[+e.key-1]; const b=r&&q(`#pDnf [data-dr="${r[0]}"]`); if(b) b.click(); return; }
    if(e.ctrlKey && !e.altKey && ["1","2","3"].includes(e.key)){ e.preventDefault(); if(!one || e.key!=="2") pen({"1":0,"2":2000,"3":-1}[e.key]); return; }
    if(e.code==="Space" && e.target.tagName!=="INPUT" && !e.target.closest("[data-fg]")) e.preventDefault(); };
  d.oncancel=e=>{ e.preventDefault(); finish("x"); };
  openDlg(d); d.querySelectorAll(".one").forEach(fitLine);
  setTimeout(()=>{ if(withMemo){ const box=q(q("#pSkipE").checked?"#pC":"#pE"); const c=[...box.querySelectorAll(".pcell")]; const t=c[c.length-1]; if(!q("#pSkipE").checked||!q("#pSkipC").checked){ t.focus(); } else q("[data-ok]").focus(); } else q("[data-ok]").focus();
    setTimeout(()=>{ if(closed || one) return; pred=predictOf(sv); drawPred(); }, 10); }, 30);
}
const askMemo = (sess, sv, after) => postSolve(sess, sv, after, true);
function dnfStatsHtml(){
  const cnt={}, all=[]; for(const s of DB.sessions) if(!isM(s)) for(const sv of s.solves) if(sv.p===-1){ all.push(sv); const k=sv.dr||"_"; cnt[k]=(cnt[k]||0)+1; }
  if(!all.length) return "";
  const known=new Set(dnfReasons().map(r=>r[0])), gone={};
  for(const s of DB.sessions) if(!isM(s)) for(const sv of s.solves) if(sv.p===-1 && sv.dr && !known.has(sv.dr)){ const l=sv.drl||"(usunięta kategoria)"; gone[l]=(gone[l]||0)+1; }
  const rows=[...dnfReasons().map(([k,l])=>[esc(l),cnt[k]||0]), ...Object.entries(gone).map(([l,n])=>[esc(l)+` <span class="muted">(usunięta)</span>`,n]), ["bez powodu", cnt._||0]];
  return `<h3 class="h3" style="margin-top:16px">Powody DNF</h3><table class="sttab" style="max-width:360px"><thead><tr><th>Powód</th><th>DNF</th><th>udział</th></tr></thead><tbody>
    ${rows.map(([l,n])=>`<tr><th>${l}</th><td class="num">${n}</td><td class="num">${Math.round(100*n/all.length)}%</td></tr>`).join("")}</tbody></table>`;
}
function deepSingleHtml(){
  const rows=[], cubes=[]; for(const s of DB.sessions) if(isM(s)) for(const sv of s.solves){
    if(isSingle(s)){ const m=isOne(sv) && memoCompare(sv); if(m) rows.push({sv,m}); continue; }
    for(const i of Object.keys(sv.cu||{})){ const v=cubeSv(sv,+i), m=memoCompare(v); if(m) cubes.push({sv:v, m, unsure:sv.ok==null || (sv.fail||[]).length!==cubeN(sv)-sv.ok}); } }
  return (rows.length ? memoStatsHtml(rows) : `<p class="muted small">Brak jeszcze prób Single z podanym memo.</p>`)
    + (cubes.length ? `<div class="sechead" style="margin-top:14px">Kostki z paczek i dużych prób</div>`+memoStatsHtml(cubes) : "");
}
function memoStatsHtml(rows){ // unsure = nie wiadomo, które kostki w próbie nie wyszły, więc ACC ich nie liczy
  const part=k=>rows.filter(r=>r.m[k]), pct=a=>a.length?Math.round(100*a.filter(Boolean).length/a.length)+"%":"–", acc=a=>pct(a.map(r=>r.sv.p!==-1));
  const sure=rows.filter(r=>!r.unsure), ok=sure.filter(r=>memoGood(r.m)), bad=sure.filter(r=>!memoGood(r.m)), E=part("ve"), C=part("vc");
  return `<table class="kvtab" style="max-width:640px"><tbody>
    <tr><th>Krawędzie poprawne</th><td class="num">${pct(E.map(r=>r.m.ve.ok))} <span class="muted">(${E.length})</span></td><th>Rogi poprawne</th><td class="num">${pct(C.map(r=>r.m.vc.ok))} <span class="muted">(${C.length})</span></td></tr>
    <tr><th>ACC przy poprawnym memo</th><td class="num">${acc(ok)} <span class="muted">(${ok.length})</span></td><th>ACC przy błędzie w memo</th><td class="num">${acc(bad)} <span class="muted">(${bad.length})</span></td></tr></tbody></table>`;
}
function renderDeepStats(){
  const rows=[]; for(const s of DB.sessions) if(!isM(s)) for(const sv of s.solves){ const m=memoCompare(sv); if(m) rows.push({s,sv,m}); }
  $("deepStatsM").innerHTML=deepSingleHtml();
  const el=$("deepStats");
  if(!rows.length){ el.innerHTML=`<p class="muted small">Brak jeszcze prób z podanym memo.</p>`+dnfStatsHtml(); return; }
  const n=rows.length, rE=rows.filter(r=>r.m.e), rC=rows.filter(r=>r.m.c);
  const pct=(a,b)=>b.length?Math.round(100*a.length/b.length)+"%":"–";
  const accOf=a=>a.length?Math.round(100*a.filter(r=>r.sv.p!==-1).length/a.length)+"%":"–";
  const same=r=>(r.m.de==null||r.m.de<0)&&(r.m.dc==null||r.m.dc<0);
  const both=rows.filter(same), diff=rows.filter(r=>!same(r));
  const early=rows.filter(r=>(r.m.de!=null&&r.m.de>=0&&r.m.de<r.m.ce)||(r.m.dc!=null&&r.m.dc>=0&&r.m.dc<r.m.cc)).length;
  el.innerHTML=`<table class="kvtab" style="max-width:640px"><tbody>
    <tr><th>Prób z podanym memo</th><td class="num">${n}</td><th>ACC</th><td class="num">${accOf(rows)}</td></tr>
    <tr><th>Krawędzie zgodne z analizerem</th><td class="num">${pct(rE.filter(r=>r.m.de<0),rE)} <span class="muted">(${rE.length})</span></td><th>Rogi zgodne</th><td class="num">${pct(rC.filter(r=>r.m.dc<0),rC)} <span class="muted">(${rC.length})</span></td></tr>
    <tr><th>ACC: memo w pełni zgodne</th><td class="num">${accOf(both)} <span class="muted">(${both.length})</span></td><th>ACC: memo inne</th><td class="num">${accOf(diff)} <span class="muted">(${diff.length})</span></td></tr>
    <tr><th>Różnica przed 1. włamaniem</th><td class="num">${early}</td><th></th><td></td></tr></tbody></table>
    <p class="note">„Przed 1. włamaniem” = Twoje memo różni się tam, gdzie kostka nie daje wyboru — to zwykle pomyłka przy memo. Różnice po włamaniu oznaczają inny wybór celu włamania niż w Analizerze. Pominięte części (np. krawędzie) nie są liczone.</p>`+dnfStatsHtml();
}
function renderLast(){
  const box=$("lastBox"); box.innerHTML=""; return;     // karta ostatniej próby usunięta na prośbę zawodnika (szczegóły: klik w tabeli prób)
  const sess=cur(); const sv=sess.solves[sess.solves.length-1];
  if(!sv || TM.lastSolveId!==sv.id){ box.innerHTML=""; return; }
  if(isM(sess)){
    const r=mbldRes(sv);
    box.innerHTML = `<div class="lastcard"><div class="top"><span class="res ${r.dnf?"dnf":""}">${esc(mbldStr(sv))}</span>
      ${r.known?`<span class="muted small">punkty ${r.pts} · ${fmt(sv.t/r.n)} / kostkę${sv.m!=null?` · memo ${fmt(sv.m)} · wyk. ${fmt(sv.t-sv.m)}`:""}</span>`:""}
      <span class="spacer"></span><button data-open>Szczegóły / edycja</button></div></div>`;
    box.querySelector("[data-open]").onclick=()=>openSolve(sess, sv);
    return;
  }
  const v=val3(sv);
  box.innerHTML = `<div class="lastcard"><div class="top">
      <span class="res ${v===Infinity?"dnf":""}">${v===Infinity?`DNF <span class="muted" style="font-size:14px">(${fmt(sv.t)})</span>`:fmt(v)+(sv.p===2000?"+":"")}</span>
      ${sv.m!=null?`<span class="muted small">memo ${fmt(sv.m)} · wykonanie ${fmt(sv.t-sv.m)}</span>`:""}
      <span class="spacer"></span>
      <span class="penb"><button data-p="0" class="${sv.p===0?"on":""}">OK</button><button data-p="2000" class="${sv.p===2000?"on":""}">+2</button><button data-p="-1" class="${sv.p===-1?"on":""}">DNF</button></span>
      <button data-cmt title="Komentarz">💬</button><button data-open title="Szczegóły">⋯</button><button data-del class="danger" title="Usuń">✕</button>
    </div>
    ${SET.reveal ? `<details class="small" style="margin-top:6px" ${sv.p===-1?"open":""}><summary style="cursor:pointer" class="muted">Memo tego scrambla</summary>${memoHtml(featOf(sv.s),{note:true})}${userMemoHtml(sv)}<div class="row" style="margin-top:6px"><button class="linkbtn" data-ana>Przeanalizuj to ułożenie w analizatorze →</button></div></details>`:""}
  </div>`;
  box.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>setPen(sv, +b.dataset.p));
  box.querySelector("[data-del]").onclick=()=>delSolve(sess, sv, true);
  box.querySelector("[data-open]").onclick=()=>openSolve(sess, sv);
  box.querySelector("[data-cmt]").onclick=()=>{ const c=prompt("Komentarz do ułożenia:", sv.c||""); if(c!=null){ sv.c=c; saveDB(); anaMark(); } };
  const a=box.querySelector("[data-ana]"); if(a) a.onclick=()=>analyzeInAnalyzer(sv);
}
function analyzeInAnalyzer(sv){
  showView("ana"); setAnaTab("3bld");
  $("anaScr").value = sv.s; $("anaTime").value = sv.p===-1 ? (sv.t/1000).toFixed(2) : (val3(sv)/1000).toFixed(2);
  $("anaRes").value = sv.p===-1 ? "dnf" : "ok";
  switchTab("ana"); runAnalysis();
}

/* ===================== MBLD: wynik po ułożeniu ===================== */
function openMbldResult(r){
  const sess=cur(), ms=TS.mset, n = sess.opts.n||10;
  const list = ms && ms.sess===sess.id && ms.ready===ms.n ? ms.list.slice() : [], plan=r.plan;
  const lim = wcaLimit(n)*60000;
  const st = Object.assign({fail:[], ok:n, c:""}, r.draft, {s:list, n, pl:plan, t:r.t});   // ma kształt zapisanej próby, więc działają na nim setCube i cubeSv
  const tile = i => {
    const v=cubeSv(st,i), m=v.um && memoCompare(v), bad=v.p===-1, name=esc(cubeAt(st,i).name);
    return `<div class="cubetile ${bad?"fail":""}"><button class="cubeopen" data-cu="${i}" title="Wpisz memo kostki ${name}"><b>${name}</b><small>${m ? memoGood(m) ? "memo ✓" : `<span class="cubeerr">błąd w memo</span>` : !v.s[0] ? "bez scrambla" : v.um ? "memo zapisane" : "wpisz memo"}</small>${bad&&v.dr?`<small>${esc(dnfLabel(v))}</small>`:""}</button>
      <button class="cubebtn ${bad?"fail":""}" data-c="${i}" aria-pressed="${bad}" title="Kliknij, żeby zmienić na: ${bad?"ułożona":"nieułożona"}">${bad?"nieułożona":"ułożona"}</button></div>`; };
  const d=$("dlgMbld");
  const draw = () => {
    const cm=d.querySelector("#mCmt"); if(cm) st.c=cm.value;
    const okN = st.ok, pts=okN-(n-okN), dnf = okN<2 || pts<0;
    d.innerHTML = `<div class="dlghead"><div><div class="small muted">MBLD — wpisz wynik</div>
        <div class="bigres ${dnf?"dnf":""}">${okN}/${n} <span style="font-size:22px">${fmt(r.t)}</span></div>
        <div class="small muted">${r.m!=null?`memo ${fmt(r.m)} · wykonanie ${fmt(r.t-r.m)} · `:""}punkty ${pts}${dnf?" · <b class='warn'>DNF</b> (mniej niż 2 kostki albo punkty &lt; 0)":""}${r.t>lim?` · <span class="warn">przekroczony limit ${lim/60000} min — wg WCA wynik liczy się na moment limitu</span>`:""}</div></div></div>
      ${splitsHtml(plan, r.sp, r.t)}
      <div class="row" style="margin-top:12px;gap:10px">
        <label class="ctl">Ułożone kostki <input type="text" inputmode="numeric" id="mOk" autocomplete="off" value="${okN}" style="width:90px"></label>
        <span class="note" style="margin:0">albo kliknij <b>„ułożona”</b> pod kostką, która nie wyszła. Kliknięcie samej kostki otwiera jej memo.</span>
      </div>
      <div class="cubegrid">${Array.from({length:n},(_,i)=>tile(i)).join("")}</div>
      ${list.length<n?`<p class="note warn">Scramble nie zdążyły się wygenerować przed startem, więc ta próba zapisze się bez nich.</p>`:""}
      <div class="row" style="margin-top:10px"><input type="text" id="mCmt" value="${esc(st.c)}" placeholder="komentarz (opcjonalnie)" style="flex:1"></div>
      <div class="dlgfoot"><button data-discard class="danger">Odrzuć podejście</button><button data-resume title="Jeśli ostatnia spacja była przypadkowa: próba trwa dalej, a czas biegnie bez przerwy od startu">Wróć do próby</button><span class="spacer"></span><button data-dnf>Zapisz jako DNF</button><button data-save class="primary">Zapisz (Enter)</button></div>`;
    const okIn=d.querySelector("#mOk");
    okIn.oninput=()=>{ const v=Math.max(0,Math.min(n, +okIn.value.replace(/\D/g,"")||0)); st.ok=v; if(st.fail.length!==n-v) st.fail=[]; draw(); const o=d.querySelector("#mOk"); o.focus(); o.setSelectionRange(o.value.length,o.value.length); };
    const redraw=()=>{ draw(); d.querySelector("[data-save]").focus({preventScroll:true}); };   // fokus na „Zapisz”, żeby Enter działał też po kliknięciu kostki
    d.querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>{ const i=+b.dataset.c; markCube(st, i, !st.fail.includes(i)); redraw(); });
    d.querySelectorAll("[data-cu]").forEach(b=>b.onclick=()=>openCube(sess, st, +b.dataset.cu, redraw));
    const save = (dnfAll) => {
      const sv = {id:uid(), t:r.t, m:r.m, p: dnfAll?-1:0, d:Date.now(), s:list, n, ok: st.ok, fail: st.fail.length===n-st.ok && st.fail.length ? st.fail : (st.ok===n?[]:null), cu: st.cu, c: d.querySelector("#mCmt").value||"", over: r.t>lim || undefined, pl:plan, sp: r.sp.length ? r.sp : undefined};
      pruneCubes(sv); closeDlg(d); tplAdvance(sess, plan); afterAttempt(sess, sv); if(kindOf(sess)==="pack") autoPrep();
    };
    d.querySelector("[data-save]").onclick=()=>save(false);
    d.querySelector("[data-dnf]").onclick=()=>save(true);
    d.querySelector("[data-discard]").onclick=()=>{ if(confirm("Odrzucić to podejście (nie zostanie zapisane)?")){ closeDlg(d); setTimerState("idle"); renderTimerIdle(); } };
    d.querySelector("[data-resume]").onclick=()=>{ st.c=d.querySelector("#mCmt").value; TM.run.draft=st; closeDlg(d); if(document.activeElement) document.activeElement.blur(); resumeRun(); };
    d.onkeydown = e => { if(e.target.closest("[data-resume],[data-c],[data-cu]")) return; if(e.key==="Enter" && e.repeat){ e.preventDefault(); return; } if(e.key==="Enter" && e.target.id!=="mCmt"){ e.preventDefault(); save(false); } else if(e.key==="Enter" && e.target.id==="mCmt"){ e.preventDefault(); save(false); } };
    d.oncancel = e => { e.preventDefault(); };
  };
  d.innerHTML=""; draw(); openDlg(d); setTimeout(()=>{ const o=d.querySelector("#mOk"); o && o.select(); }, 30);
}

/* ===================== panel boczny: sesje, statystyki, lista ===================== */
function renderSessSel(){
  const c=cur(), f=foldById(fidOf(c)), b=$("sessSel");
  b.innerHTML = `<span class="ssname">${f?`<span class="muted">${esc(f.name)} / </span>`:""}${esc(c.name)}</span><span class="spn">${c.solves.length}</span><span class="sscar">▾</span>`;
  b.title = `Sesja: ${c.name}`;
  document.querySelectorAll("#evBar button").forEach(b=>b.classList.toggle("on", b.dataset.ev===c.event));
  renderPanel();
}
function switchEvent(ev){
  if(!EV[ev] || cur().event===ev) return;
  SP.sel.clear(); DB.lastByEv = DB.lastByEv || {}; DB.lastByEv[cur().event]=DB.cur;
  let s = DB.sessions.find(x=>x.id===DB.lastByEv[ev] && x.event===ev) || DB.sessions.find(x=>x.event===ev && (SET.showImported || !x.src));
  if(!s){ s=newSession(EV[ev], ev); DB.sessions.push(s); anaMark(); }
  enterSession(s.id);
}
function switchSession(id){
  DB.cur=id; saveDB(); TM.lastSolveId=null; TS.scr=null; TS.hist=[];
  if(!isM(cur())){ TS.mset=null; cancelJob(TS.mjob); TS.mjob=null; nextScramble(); } else syncSet();
  renderAllTimer();
}
function createSession(event, fid){
  if(event==="333mbf"){ closePanel(); createMbldSession(fid); return; }
  const name = prompt(`Nazwa nowej sesji ${EV[event]}:`, `${EV[event]} ${DB.sessions.filter(s=>s.event===event).length+1}`);
  if(name==null) return;
  const s=newSession(name.trim()||EV[event], event), to=fid||newSessionFid(event); if(to) s.fid=to;
  closePanel(); DB.sessions.push(s); switchSession(s.id); anaMark();
}
/* ===================== foldery sesji =====================
   DB.folders = [{id, name, event, parent, auto}] — kolejność w tablicy = kolejność na liście, najwyżej jeden poziom podfolderów.
   Sesja wskazuje folder przez s.fid; kolejność sesji w folderze = kolejność w DB.sessions. DB.pins = id przypiętych sesji.
   auto: "cs" = folder importu z csTimera, "cs:2025" = jego podfolder z rokiem. */
const MONTHS = ["styczeń","luty","marzec","kwiecień","maj","czerwiec","lipiec","sierpień","wrzesień","październik","listopad","grudzień"];
const foldById = id => id ? DB.folders.find(f=>f.id===id) : undefined;
const fidOf = s => { const f=foldById(s.fid); return f && f.event===s.event ? f.id : null; };
const sessStart = s => s.solves.length ? s.solves[0].d||0 : 0;
const fromCs = s => !!(s.src && s.src.from==="csTimer");
function normFolders(){
  if(!Array.isArray(DB.folders)) DB.folders=[];
  if(!Array.isArray(DB.pins)) DB.pins=[];
  for(const f of DB.folders){ const p=foldById(f.parent); if(!p || p===f || p.parent || p.event!==f.event) f.parent=null; }
}
function addFolder(name, event, parent, auto){
  const f={id:uid(), name, event, parent:parent||null}; if(auto) f.auto=auto;
  // lata malejąco, a zwykłe foldery przed folderem csTimera
  const i=DB.folders.findIndex(x=>x.event===event && (x.parent||null)===f.parent && x.auto && (!auto || x.auto<auto));
  if(i<0) DB.folders.push(f); else DB.folders.splice(i,0,f);
  return f;
}
function autoFile(list){ // sesje z csTimera -> csTimer / rok, od najnowszych
  if(!list.length) return;
  const set=new Set(list); DB.sessions=DB.sessions.filter(s=>!set.has(s));
  const auto=(ev,key,name,parent)=>DB.folders.find(f=>f.event===ev && f.auto===key) || addFolder(name, ev, parent, key);
  for(const s of [...list].sort((a,b)=>sessStart(b)-sessStart(a))){
    const t=sessStart(s), y=t ? new Date(t).getFullYear() : 0;
    const root=auto(s.event,"cs","csTimer",null);
    s.fid=auto(s.event,"cs:"+y, y?String(y):"bez daty", root.parent ? null : root.id).id;
    const i=DB.sessions.findIndex(x=>x.fid===s.fid && fromCs(x) && sessStart(x)<t);
    if(i<0) DB.sessions.push(s); else DB.sessions.splice(i,0,s);
  }
}
function newSessionFid(event){ // nowa sesja trafia do folderu bieżącej (poza folderami importu)
  const c=cur(), f=c && c.event===event ? foldById(fidOf(c)) : null; return f && !f.auto ? f.id : null;
}
function moveSessions(ids, fid, refId, after){ // refId: wstaw przed/za tą sesją; bez niego na koniec folderu
  const mv=new Set(ids), moving=DB.sessions.filter(s=>mv.has(s.id)); if(!moving.length) return;
  const ev=moving[0].event, box=DB.sessions.filter(s=>s.event===ev && fidOf(s)===(fid||null));
  let p=refId ? box.findIndex(s=>s.id===refId) : -1; p = p<0 ? box.length : p+(after?1:0);
  while(p<box.length && mv.has(box[p].id)) p++;
  const next=box[p], rest=DB.sessions.filter(s=>!mv.has(s.id));
  for(const s of moving){ if(fid) s.fid=fid; else delete s.fid; }
  if(next) rest.splice(rest.indexOf(next),0,...moving); else rest.push(...moving);
  DB.sessions=rest; saveDB();
}
function pinSessions(ids, refId, after){
  const mv=new Set(ids), old=DB.pins; let p=refId ? old.indexOf(refId) : -1; p = p<0 ? old.length : p+(after?1:0);
  while(p<old.length && mv.has(old[p])) p++;
  const next=old[p], rest=old.filter(x=>!mv.has(x)); rest.splice(next ? rest.indexOf(next) : rest.length, 0, ...ids);
  DB.pins=rest; saveDB();
}
function moveFolder(id, parent, refId, after){
  const f=foldById(id); if(!f) return;
  const rest=DB.folders.filter(x=>x!==f); f.parent=parent||null;
  const i=refId ? rest.findIndex(x=>x.id===refId) : -1;
  if(i<0) rest.push(f); else rest.splice(i+(after?1:0),0,f);
  DB.folders=rest; saveDB();
}
function deleteFolder(id){ // sesje i podfoldery zostają: trafiają poziom wyżej
  const f=foldById(id); if(!f) return;
  for(const s of DB.sessions) if(s.fid===id){ if(f.parent) s.fid=f.parent; else delete s.fid; }
  for(const x of DB.folders) if(x.parent===id) x.parent=null;
  DB.folders=DB.folders.filter(x=>x!==f); saveDB();
}
// sesje z importu są ukryte (ustawienie), dopóki nie przeniesiesz ich do własnego folderu
function sessShown(s){ if(!s.src || SET.showImported || s.id===DB.cur) return true; const f=foldById(fidOf(s)); return !!f && !f.auto; }

/* ----- panel listy sesji ----- */
const SP = {open:false, q:"", sel:new Set(), anchor:null, drag:null, by:null, kids:null, hoverT:null, hoverId:null};
const spNorm = t => String(t).toLowerCase().replace(/ł/g,"l").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const isOpenF = id => !!(SET.openF && SET.openF[id]);
function setOpenF(id, on){ SET.openF=SET.openF||{}; if(on) SET.openF[id]=1; else delete SET.openF[id]; saveSet(); }
function spIndex(){ // sesje i podfoldery pogrupowane raz na odświeżenie
  const ev=cur().event, q=spNorm(SP.q.trim()), fs=DB.folders.filter(f=>f.event===ev), fm=new Map(fs.map(f=>[f.id,f]));
  SP.by=new Map(); SP.kids=new Map(); SP.hidden=0;
  for(const f of fs){ const k=f.parent||""; if(!SP.kids.has(k)) SP.kids.set(k,[]); SP.kids.get(k).push(f); }
  const hit = f => !!f && (spNorm(f.name).includes(q) || hit(fm.get(f.parent)));
  for(const s of DB.sessions){
    if(s.event!==ev) continue;
    if(!sessShown(s)){ SP.hidden++; continue; }
    const f=fm.get(s.fid); if(q && !spNorm(s.name).includes(q) && !hit(f)) continue;
    const k=f ? f.id : ""; if(!SP.by.has(k)) SP.by.set(k,[]); SP.by.get(k).push(s);
  }
}
const spCount = f => (SP.by.get(f.id)||[]).length + (SP.kids.get(f.id)||[]).reduce((a,x)=>a+spCount(x),0);
const spFoldShown = f => spCount(f)>0 || (!SP.q.trim() && (!f.auto || SET.showImported || (SP.kids.get(f.id)||[]).some(spFoldShown)));
function spRow(s, box, inAuto){
  const name = inAuto ? s.name.replace(/ \(csTimer\)$/,"") : s.name;
  return `<div class="sprow${s.id===DB.cur?" cur":""}${SP.sel.has(s.id)?" sel":""}" draggable="true" data-s="${esc(s.id)}" data-box="${esc(box)}" title="${esc(s.name)}"><span class="spname">${esc(name)}</span><span class="spn">${s.solves.length}</span><button class="spmore" title="Opcje sesji">⋯</button></div>`;
}
function spBody(f){
  let h=(SP.kids.get(f.id)||[]).filter(spFoldShown).map(spFolder).join(""), prev=null;
  const year=/^cs:/.test(f.auto||"");
  for(const s of SP.by.get(f.id)||[]){
    if(year && fromCs(s) && sessStart(s)){ const m=MONTHS[new Date(sessStart(s)).getMonth()]; if(m!==prev){ h+=`<div class="spmonth">${m}</div>`; prev=m; } }
    h+=spRow(s, f.id, !!f.auto);
  }
  return h || `<div class="spempty">Pusty folder. Przeciągnij tu sesję.</div>`;
}
function spFolder(f){
  const open=isOpenF(f.id) || !!SP.q.trim();
  return `<div class="spfwrap"><div class="spfold${open?" open":""}" draggable="true" data-f="${esc(f.id)}" title="${esc(f.name)}"><span class="spcar">▸</span><span class="spname">${esc(f.name)}</span><span class="spn">${spCount(f)}</span><button class="spmore" title="Opcje folderu">⋯</button></div><div class="spkids">${open?spBody(f):""}</div></div>`;
}
function renderPanel(){
  if(!SP.open) return;
  spIndex(); spMenuClose();
  const ev=cur().event, q=spNorm(SP.q.trim()), el=$("spList"), top=el.scrollTop;
  const byId=new Map(DB.sessions.map(s=>[s.id,s]));
  const pins=DB.pins.map(id=>byId.get(id)).filter(s=>s && s.event===ev && (!q || spNorm(s.name).includes(q)));
  const folds=(SP.kids.get("")||[]).filter(spFoldShown), root=SP.by.get("")||[];
  let h="";
  if(pins.length) h+=`<div class="sphd" data-z="pin">Przypięte</div>`+pins.map(s=>spRow(s,"pin")).join("");
  if(folds.length) h+=`<div class="sphd">Foldery</div>`+folds.map(spFolder).join("");
  if(root.length || (folds.length && !q)) h+=`<div class="sphd" data-z="root">Bez folderu</div>`+(root.map(s=>spRow(s,"")).join("") || `<div class="spempty" data-z="root">Przeciągnij tu sesję, żeby wyjąć ją z folderu.</div>`);
  el.innerHTML = h || `<div class="spempty">Nic nie znaleziono.</div>`; el.scrollTop=top;
  $("spSel").classList.toggle("hidden", !SP.sel.size);
  $("spSelN").textContent=`Zaznaczono: ${SP.sel.size}`;
  const imp=DB.sessions.some(s=>s.event===ev && s.src);
  $("spFoot").classList.toggle("hidden", !imp);
  $("spFoot").innerHTML = SET.showImported ? `<button class="linkbtn" data-imp>ukryj sesje z importu</button>` : `Ukryte sesje z importu: ${SP.hidden} · <button class="linkbtn" data-imp>pokaż</button>`;
}
function placePanel(){ // position:fixed, bo panel boczny przewija się i przycinałby listę
  if(!SP.open) return;
  const r=$("sessSel").getBoundingClientRect(), p=$("sessPanel"), top=Math.max(8, Math.min(r.bottom+6, innerHeight-Math.min(420, innerHeight-16)));
  p.style.left=Math.max(12, r.left)+"px"; p.style.top=top+"px"; p.style.maxHeight=(innerHeight-top-12)+"px";
}
function openPanel(){
  SP.open=true; SP.q=""; SP.sel.clear(); SP.anchor=null; $("spQ").value="";
  const f=foldById(fidOf(cur())); if(f){ setOpenF(f.id,true); if(f.parent) setOpenF(f.parent,true); }
  $("sessPanel").classList.remove("hidden"); $("sessSel").setAttribute("aria-expanded","true"); placePanel(); renderPanel();
  const c=$("spList").querySelector(".sprow.cur:not([data-box=pin])"); if(c) c.scrollIntoView({block:"nearest"});
  $("spQ").focus({preventScroll:true});
}
function closePanel(){
  if(!SP.open) return;
  SP.open=false; spMenuClose(); $("spQ").blur(); $("sessPanel").classList.add("hidden"); $("sessSel").setAttribute("aria-expanded","false");
}
function askFolder(parent){ // pyta o nazwę i tworzy folder; null = anulowano
  const n=prompt(parent ? `Nazwa podfolderu w „${parent.name}”:` : "Nazwa nowego folderu:", ""); if(n==null || !n.trim()) return null;
  const f=addFolder(n.trim().slice(0,80), cur().event, parent && parent.id); setOpenF(f.id,true); if(parent) setOpenF(parent.id,true);
  saveDB(); return f;
}
function spMenuClose(){ $("spMenu").classList.add("hidden"); }
function spMenu(x, y, items){
  const m=$("spMenu");
  m.innerHTML=items.map((it,i)=>it.head ? `<div class="spmhead">${esc(it.head)}</div>` : `<button data-i="${i}" class="${it.bad?"danger":""}" style="${it.ind?"padding-left:26px":""}" ${it.dis?"disabled":""}>${esc(it.t)}</button>`).join("");
  m.classList.remove("hidden"); m.scrollTop=0;
  m.style.left=Math.max(8, Math.min(x, innerWidth-m.offsetWidth-8))+"px"; m.style.top=Math.max(8, Math.min(y, innerHeight-m.offsetHeight-8))+"px";
  m.onclick=e=>{ const b=e.target.closest("[data-i]"); if(!b) return; e.stopPropagation(); spMenuClose(); items[+b.dataset.i].fn(); };
}
function moveMenu(x, y, ids){
  const ev=cur().event, at=new Set(DB.sessions.filter(s=>ids.includes(s.id)).map(fidOf)), here = id => at.size===1 && at.has(id);
  const go = f => { moveSessions(ids, f?f.id:null); SP.sel.clear(); renderPanel(); toast(f?`Przeniesiono do „${f.name}”`:"Wyjęto z folderu"); };
  const items=[{head: ids.length>1 ? `Przenieś ${ids.length} zaznaczone do…` : "Przenieś do…"}, {t:"＋ nowy folder…", fn:()=>{ const f=askFolder(); if(f) go(f); }}, {t:"Bez folderu", dis:here(null), fn:()=>go(null)}];
  for(const f of DB.folders) if(f.event===ev && !f.parent){ items.push({t:f.name, dis:here(f.id), fn:()=>go(f)});
    for(const k of DB.folders) if(k.parent===f.id) items.push({t:k.name, ind:true, dis:here(k.id), fn:()=>go(k)}); }
  spMenu(x, y, items);
}
function sessMenu(x, y, id){
  const s=DB.sessions.find(z=>z.id===id); if(!s) return;
  const many=SP.sel.size>1 && SP.sel.has(id), ids=many ? DB.sessions.filter(z=>SP.sel.has(z.id)).map(z=>z.id) : [id], pinned=ids.every(z=>DB.pins.includes(z));
  spMenu(x, y, [
    {t: many ? `Przenieś zaznaczone (${ids.length}) do…` : "Przenieś do…", fn:()=>moveMenu(x, y, ids)},
    {t: pinned ? "Odepnij" : "Przypnij na górze", fn:()=>{ if(pinned){ DB.pins=DB.pins.filter(z=>!ids.includes(z)); saveDB(); } else pinSessions(ids.filter(z=>!DB.pins.includes(z))); renderPanel(); }},
    ...(many ? [] : [{t:"Zmień nazwę…", fn:()=>{ const n=prompt("Nazwa sesji:", s.name); if(n==null || !n.trim()) return; s.name=n.trim(); saveDB(); anaMark(); renderSide(); }}])]);
}
function foldMenu(x, y, id){
  const f=foldById(id); if(!f) return;
  spMenu(x, y, [
    {t:"Nowa sesja w folderze…", fn:()=>createSession(f.event, f.id)},
    ...(f.parent ? [] : [{t:"Nowy podfolder…", fn:()=>{ if(askFolder(f)) renderPanel(); }}]),
    {t:"Zmień nazwę…", fn:()=>{ const n=prompt("Nazwa folderu:", f.name); if(n==null || !n.trim()) return; f.name=n.trim().slice(0,80); saveDB(); renderPanel(); }},
    {t:"Usuń folder…", bad:true, fn:()=>{ const p=foldById(f.parent); if(!confirm(`Usunąć folder „${f.name}”? Sesje nie zostaną usunięte, trafią ${p?`do „${p.name}”`:"na listę bez folderu"}.`)) return; deleteFolder(f.id); renderPanel(); }}]);
}
function spClearMark(){ $("spList").querySelectorAll(".dbef,.daft,.dinto").forEach(x=>x.classList.remove("dbef","daft","dinto")); }
function dropPlan(e){ // co się stanie po upuszczeniu: {el, cls, run}
  const el=e.target.closest("[data-s],[data-f],[data-z]"), D=SP.drag; if(!el || !D) return null;
  const r=el.getBoundingClientRect(), y=(e.clientY-r.top)/r.height, after=y>=.5, side=after?"daft":"dbef";
  if(D.ids){
    const into=(fid,name)=>({el, cls:"dinto", run:()=>{ moveSessions(D.ids, fid); toast(name?`Przeniesiono do „${name}”`:"Wyjęto z folderu"); }});
    if(el.dataset.z==="pin") return {el, cls:"dinto", run:()=>pinSessions(D.ids, DB.pins[0], false)};
    if(el.dataset.z) return into(null);
    if(el.dataset.f) return into(el.dataset.f, foldById(el.dataset.f).name);
    if(el.dataset.box==="pin") return {el, cls:side, run:()=>pinSessions(D.ids, el.dataset.s, after)};
    return {el, cls:side, run:()=>moveSessions(D.ids, el.dataset.box||null, el.dataset.s, after)};
  }
  const f=foldById(D.fold); if(!f) return null;
  if(el.dataset.z==="root") return {el, cls:"dbef", run:()=>moveFolder(f.id, null)};
  const t=foldById(el.dataset.f); if(!t || t===f || t.parent===f.id) return null;
  const hasKids=DB.folders.some(x=>x.parent===f.id);
  if(t.parent) return hasKids ? null : {el, cls:side, run:()=>moveFolder(f.id, t.parent, t.id, after)};
  if(!hasKids && y>.3 && y<.7) return {el, cls:"dinto", run:()=>{ moveFolder(f.id, t.id); setOpenF(t.id,true); }};
  return {el, cls:side, run:()=>moveFolder(f.id, null, t.id, after)};
}
function toggleFold(el, on){ // rozwija w miejscu, bez przebudowy listy (działa też w trakcie przeciągania)
  const f=foldById(el.dataset.f); if(!f) return;
  setOpenF(f.id, on); el.classList.toggle("open", on); el.nextElementSibling.innerHTML = on ? spBody(f) : "";
}
function bindPanel(){
  const L=$("spList"), P=$("sessPanel");
  $("sessSel").onclick=()=>SP.open ? closePanel() : openPanel();
  document.addEventListener("pointerdown", e=>{ if(!SP.open) return; if(!e.target.closest("#spMenu")) spMenuClose(); if(!e.target.closest("#sessPanel,#sessSel,#evBar")) closePanel(); }, true);
  document.addEventListener("keydown", e=>{ if(!SP.open || e.key!=="Escape") return; e.preventDefault(); if(!$("spMenu").classList.contains("hidden")) spMenuClose(); else if(SP.sel.size){ SP.sel.clear(); renderPanel(); } else closePanel(); });
  window.addEventListener("resize", placePanel);
  document.addEventListener("scroll", e=>{ if(SP.open && !(e.target.closest && e.target.closest("#sessPanel"))) placePanel(); }, true);
  $("spQ").oninput=()=>{ SP.q=$("spQ").value; L.scrollTop=0; renderPanel(); };
  $("spQ").onkeydown=e=>{ if(e.key!=="Enter" || !SP.q.trim()) return; const r=L.querySelector("[data-s]"); if(r){ e.preventDefault(); closePanel(); enterSession(r.dataset.s); } };
  $("spNewF").onclick=()=>{ const f=askFolder(); if(!f) return; SP.q=$("spQ").value=""; renderPanel(); const el=[...L.querySelectorAll("[data-f]")].find(x=>x.dataset.f===f.id); if(el) el.scrollIntoView({block:"nearest"}); };
  $("spMove").onclick=e=>{ const r=e.currentTarget.getBoundingClientRect(); moveMenu(r.left, r.bottom+4, [...SP.sel]); };
  $("spUnsel").onclick=()=>{ SP.sel.clear(); renderPanel(); };
  $("spFoot").onclick=e=>{ if(!e.target.closest("[data-imp]")) return; SET.showImported=!SET.showImported; $("setShowImp").checked=SET.showImported; SP.sel.clear(); saveSet(); renderPanel(); };
  L.onclick=e=>{
    const more=e.target.closest(".spmore"), row=e.target.closest("[data-s]"), fo=e.target.closest("[data-f]");
    if(more){ const r=more.getBoundingClientRect(); if(row) sessMenu(r.left, r.bottom+2, row.dataset.s); else foldMenu(r.left, r.bottom+2, fo.dataset.f); return; }
    if(fo){ if(!SP.q.trim()) toggleFold(fo, !isOpenF(fo.dataset.f)); return; }
    if(!row) return;
    const id=row.dataset.s;
    if(e.shiftKey && SP.anchor){ const all=[...L.querySelectorAll("[data-s]:not([data-box=pin])")].map(x=>x.dataset.s), a=all.indexOf(SP.anchor), b=all.indexOf(id);
      if(a>=0 && b>=0) for(let i=Math.min(a,b);i<=Math.max(a,b);i++) SP.sel.add(all[i]); renderPanel(); return; }
    if(e.ctrlKey || e.metaKey || e.shiftKey){ if(SP.sel.has(id)) SP.sel.delete(id); else SP.sel.add(id); SP.anchor=id; renderPanel(); return; }
    closePanel(); if(id!==DB.cur) enterSession(id);
  };
  L.oncontextmenu=e=>{ const row=e.target.closest("[data-s]"), fo=e.target.closest("[data-f]"); if(!row && !fo) return; e.preventDefault(); if(row) sessMenu(e.clientX, e.clientY, row.dataset.s); else foldMenu(e.clientX, e.clientY, fo.dataset.f); };
  L.ondragstart=e=>{
    const el=e.target.closest && e.target.closest("[data-s],[data-f]"); if(!el) return; spMenuClose();
    if(el.dataset.f) SP.drag={fold:el.dataset.f};
    else { const id=el.dataset.s; SP.drag={ids: SP.sel.has(id) ? DB.sessions.filter(s=>SP.sel.has(s.id)).map(s=>s.id) : [id]}; }
    e.dataTransfer.effectAllowed="move"; e.dataTransfer.setData("text/plain", el.title);
    if(SP.drag.ids && SP.drag.ids.length>1){ const g=$("spGhost"); g.textContent=`Sesje: ${SP.drag.ids.length}`; e.dataTransfer.setDragImage(g, -8, -8); }
    el.classList.add("dragging");
  };
  const hoverOff=()=>{ clearTimeout(SP.hoverT); SP.hoverId=null; };
  P.ondragover=e=>{
    if(!SP.drag) return;
    const r=L.getBoundingClientRect(); if(e.clientY<r.top+34) L.scrollTop-=14; else if(e.clientY>r.bottom-34) L.scrollTop+=14;
    const p=dropPlan(e); spClearMark(); if(!p){ hoverOff(); return; }
    e.preventDefault(); e.dataTransfer.dropEffect="move"; p.el.classList.add(p.cls);
    const id=p.cls==="dinto" && p.el.dataset.f; // przytrzymanie nad zwiniętym folderem rozwija go
    if(!id || p.el.classList.contains("open")) hoverOff();
    else if(SP.hoverId!==id){ hoverOff(); SP.hoverId=id; SP.hoverT=setTimeout(()=>{ if(SP.drag && SP.hoverId===id) toggleFold(p.el, true); }, 650); }
  };
  P.ondragleave=e=>{ if(!P.contains(e.relatedTarget)){ spClearMark(); hoverOff(); } };
  P.ondrop=e=>{ const p=dropPlan(e); hoverOff(); if(!p) return; e.preventDefault(); p.run(); SP.drag=null; SP.sel.clear(); renderPanel(); };
  P.ondragend=()=>{ SP.drag=null; hoverOff(); spClearMark(); L.querySelectorAll(".dragging").forEach(x=>x.classList.remove("dragging")); };
}
function statsTable(head, rows){
  return `<table class="sttab"><thead><tr><th></th>${head.map(h=>`<th class="num">${h}</th>`).join("")}</tr></thead><tbody>`
    + rows.map(r=>`<tr><th>${r[0]}</th>${r.slice(1).map(v=>`<td class="num">${v}</td>`).join("")}</tr>`).join("") + `</tbody></table>`;
}
function kvTable(items){ // [klucz, wartość] po dwie pary w wierszu
  let h=`<table class="kvtab"><tbody>`;
  for(let i=0;i<items.length;i+=2){ const a=items[i], b=items[i+1];
    h+=`<tr><th>${a[0]}</th><td class="num">${a[1]}</td>${b?`<th>${b[0]}</th><td class="num">${b[1]}</td>`:`<th></th><td></td>`}</tr>`; }
  return h+`</tbody></table>`;
}
function renderStats(){
  const sess=cur(), el=$("tStats"), sv=sess.solves;
  const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
  if(!isTimed(sess)){
    const rs=sv.map(mbldRes), known=rs.filter(r=>r.known);
    const succ=rs.filter(r=>r.known && !r.dnf).length;
    const bestS = sv.filter(s=>mbldKey(s)!==Infinity).sort((a,b)=>mbldKey(a)-mbldKey(b))[0];
    const cubes=known.reduce((a,r)=>a+r.n,0), okc=known.reduce((a,r)=>a+r.ok,0);
    const tpc = sv.filter(s=>s.n).map(s=>s.t/s.n), mpc = sv.filter(s=>s.n && s.m!=null).map(s=>s.m/s.n);
    const last=sv[sv.length-1];
    $("tSum").innerHTML=""; renderHist(null);
    el.innerHTML = statsTable(["ostatnie","najlepsze"], [
        ["wynik", last?esc(mbldStr(last)):"–", bestS?esc(mbldStr(bestS)):"–"],
        ["punkty", last&&mbldRes(last).known?mbldRes(last).pts:"–", bestS?mbldRes(bestS).pts:"–"]])
      + kvTable([["podejść", sv.length], ["udane", sv.length?Math.round(100*succ/sv.length)+"%":"–"],
        ["kostki", `${okc}/${cubes}`], ["skuteczność", cubes?Math.round(100*okc/cubes)+"%":"–"],
        ["śr. punkty", known.length?(known.reduce((a,r)=>a+r.pts,0)/known.length).toFixed(1):"–"], ["czas/kostkę", fmt(avg(tpc))],
        ...(mpc.length?[["memo/kostkę", fmt(avg(mpc))]]:[])]);
    return;
  }
  const vals=sv.map(val3), n=vals.length, ok=vals.filter(v=>v!==Infinity);
  const single = {cur: n?vals[n-1]:null, best: ok.length?Math.min(...ok):null};
  const mo3=rolling(vals,3,meanOf), ao5=rolling(vals,5,avgOf), ao12=rolling(vals,12,avgOf);
  const okMemo = sv.filter(s=>s.p!==-1 && s.m!=null);
  let streak=0, bestStreak=0, run=0; for(const v of vals){ if(v!==Infinity){ run++; bestStreak=Math.max(bestStreak,run); } else run=0; } streak=run;
  const acc = n ? ok.length/n : null;
  const lastN = k => { const a=vals.slice(-k); return a.length ? Math.round(100*a.filter(v=>v!==Infinity).length/a.length)+"%" : "–"; };
  const tip = `title="Wynik następnej próby potrzebny, żeby pobić najlepszy wynik sesji"`;
  el.innerHTML = statsTable(["bieżące","najlepsze",`<span ${tip}>potrzebne</span>`], [
      ["czas", fmt(single.cur), fmt(single.best), needFmt(needNext(vals,1,null,single.best))],
      ["mo3", fmt(mo3.cur), fmt(mo3.best), needFmt(needNext(vals,3,meanOf,mo3.best))],
      ["ao5", fmt(ao5.cur), fmt(ao5.best), needFmt(needNext(vals,5,avgOf,ao5.best))],
      ["ao12", fmt(ao12.cur), fmt(ao12.best), needFmt(needNext(vals,12,avgOf,ao12.best))]]);
  const srt=[...ok].sort((a,b)=>a-b), med = srt.length ? (srt.length%2 ? srt[(srt.length-1)/2] : (srt[srt.length/2-1]+srt[srt.length/2])/2) : null;
  $("tSum").innerHTML = `<table class="sttab sumtab"><thead><tr><th>Udane</th><th>Skuteczność</th><th>Śr. udanych</th><th>Mediana udanych</th></tr></thead>
    <tbody><tr><td>${ok.length} / ${n}</td><td>${acc==null?"–":Math.round(acc*100)+"%"}</td><td>${fmt(avg(ok))}</td><td>${fmt(med)}</td></tr></tbody></table>`
    + (()=>{ const wmOk=sv.filter(s=>s.m!=null && s.p!==-1);
        const mO=avg(wmOk.map(s=>s.m)), eO=avg(wmOk.map(s=>s.t-s.m));
        return `<table class="sttab sumtab" style="margin-top:6px" title="Średnie z udanych prób, w których zapisano czas memo"><thead><tr><th>Śr. memo (udane)</th><th>Śr. wykonanie (udane)</th></tr></thead>
        <tbody><tr><td>${fmt(mO)}</td><td>${fmt(eO)}</td></tr></tbody></table>`; })();
  renderHist(ok, vals[n-1]);
}
let listLimit = 10;
/** krótki czas do wąskiej listy: od minuty bez setnych, poniżej z dziesiątymi */
const fmtList = ms => ms<60000 ? fmt(ms).slice(0,-1) : fmt(ms,{noCs:true});
/** miejsce próby: pałac, a pod nim paczki z numerami kostek (bez numerów = cała paczka); Z1, Z2… = zestawy niesklasyfikowane */
function placeCell(s){
  const plan=s.pl ? MB.normPlan(s.pl, DB.palace) : null; if(!plan) return "";
  const pals=new Map(); for(const b of plan.blocks){ if(!pals.has(b.pal)) pals.set(b.pal,[]); pals.get(b.pal).push(b); }
  return [...pals].map(([pal,bs])=>{
    const items=bs.map(b=>{ const g=MB.rangeName(b, DB.palace); return `<span>${esc(MB.blockName(b,false)+(g && pal===MB.UNCL ? ":" : "")+g)}</span>`; }).join(" ");
    return pal===MB.NONE || pal===MB.UNCL ? `<div class="mpk">${items}</div>` : `<b>${esc(pal)}</b><div class="mpk">${items}</div>`; }).join("");
}
/** wiersz próby MBLD: miejsce, wynik, czas, etapy memo, wykonanie; pod każdym czasem przeliczenie na jedną kostkę */
function mbldRow(s, i, best){
  const r=mbldRes(s), res = s.p===-1 && (r.ok==null || r.ok===r.n) ? "DNF" : `${r.ok==null?"?":r.ok}/${r.n}`;
  const cls = r.dnf ? "rbad" : !r.known ? "" : r.ok===r.n ? "rfull" : "rpart";
  const cell=(ms, n, name)=>`<span class="mt"${name?` title="${esc(name)}"`:""}>${fmtList(ms)}<small>${n ? fmtList(ms/n) : ""}</small></span>`;
  const st=timedStages(s.pl, s.sp, s.t) || (s.m!=null ? [{name:"Memo", kind:"first", cubes:r.n, time:s.m}, {name:"Układanie", kind:"exec", cubes:r.n, time:s.t-s.m}] : []);
  const isExe=(x,j)=>x.kind==="exec" || j===st.length-1, part=f=>st.filter(f).map(x=>cell(x.time, x.cubes, x.name)).join("");
  const tip=[fmtDate(s.d), mbldStr(s)+(r.known ? `, ${r.pts} pkt` : ""), s.c].filter(Boolean).join("\n");
  return `<tr data-i="${i}" class="mrow ${s===best?"mbest":""}" title="${esc(tip)}"><td class="n">${i+1}</td><td class="mpl">${placeCell(s)}</td><td class="mres ${cls}">${res}</td><td>${cell(s.t, r.n)}</td><td><div class="mts">${part((x,j)=>!isExe(x,j))}</div></td><td><div class="mts">${part(isExe)}</div></td></tr>`;
}
function renderList(){
  const sess=cur(), sv=sess.solves, t=$("tList");
  $("tListTitle").textContent = `Próby sesji (${sv.length})`;
  if(!sv.length){ t.innerHTML=`<tr><td class="muted" style="font-family:inherit;padding:12px">Brak ułożeń w tej sesji.</td></tr>`; return; }
  const from=Math.max(0, sv.length-listLimit);
  let rows="";
  rows += !isTimed(sess) ? `<thead><tr><th>#</th><th title="Pałac, paczka i numery kostek; sama litera = cała paczka">Pałac</th><th>Wynik</th><th>Czas</th><th class="mmemo">Memo</th><th>EXE</th></tr></thead><tbody>` : `<thead><tr><th>#</th><th>Czas</th><th>Memo</th><th>EXE</th></tr></thead><tbody>`;
  if(!isTimed(sess)){
    const best = sv.filter(s=>mbldKey(s)!==Infinity).sort((a,b)=>mbldKey(a)-mbldKey(b))[0];
    for(let i=sv.length-1;i>=from;i--) rows += mbldRow(sv[i], i, best);
  } else {
    const vals=sv.map(val3), ok=vals.filter(v=>v!==Infinity), best=ok.length?Math.min(...ok):null;
    for(let i=sv.length-1;i>=from;i--){ const s=sv[i], v=vals[i];
      rows += `<tr data-i="${i}" class="${v===Infinity?"dnf":""} ${v===best?"best":""}" title="${esc(fmtDate(s.d))}${s.c?"\n"+esc(s.c):""}"><td class="n">${i+1}</td>
        <td class="r">${v===Infinity?`DNF${s.dr?` <span class="dr">${esc(dnfLabel(s))}</span>`:""}`:fmt(v)+(s.p===2000?"+":"")}${s.c?" 💬":""}</td><td class="sub">${s.m!=null?fmt(s.m):""}</td><td class="sub">${s.m!=null?fmt(s.t-s.m):""}</td></tr>`; }
  }
  if(from>0) rows += `<tr data-more><td colspan="${isTimed(sess)?4:6}" style="text-align:center;font-family:inherit"><button class="linkbtn">pokaż więcej (starszych: ${from})</button></td></tr>`;
  t.classList.toggle("mlist", !isTimed(sess)); t.innerHTML = rows+"</tbody>";
  t.onclick = e => { const tr=e.target.closest("tr"); if(!tr || tr.parentNode.tagName==="THEAD") return; if(tr.hasAttribute("data-more")){ listLimit+=listLimit<50?40:200; renderList(); return; } if(tr.dataset.i!=null) openSolve(sess, sv[+tr.dataset.i]); };
}
function renderSessOpts(){
  const s=cur(); $("sessName").value=s.name; $("sessKindRow").classList.toggle("hidden", !isM(s)); $("sessKind").value=kindOf(s)||"";
  const first=s.solves[0], last=s.solves[s.solves.length-1];
  $("sessInfo").innerHTML = `${EV[s.event]} · ${s.solves.length} ${isM(s)?"podejść":"ułożeń"}${first?` · ${fmtDate(first.d).slice(0,10)} → ${fmtDate(last.d).slice(0,10)}`:""}${s.src?` · zaimportowana (${esc(s.src.from||"csTimer")})`:""}`;
}
function renderSide(){ renderSessSel(); renderStats(); renderList(); renderSessOpts(); }
function renderAllTimer(){ applyWidgets(); renderSide(); renderScramble(); renderLast(); renderTimerIdle(); }

/* ===================== szczegóły ułożenia ===================== */
function openSolve(sess, sv){
  const d=$("dlgSolve"), M=isM(sess), one=M && (sv.n||(sv.s||[]).length)===1, idx=sess.solves.indexOf(sv);
  const draw = () => {
    let body="";
    if(M){
      const r=mbldRes(sv), fails=new Set(sv.fail||[]);
      body = `<div class="bigres ${r.dnf?"dnf":""}">${esc(mbldStr(sv))}</div>
        <div class="small muted">${fmtDate(sv.d)}${r.known?` · punkty ${r.pts} · ${fmt(sv.t/r.n)} / kostkę`:""}${sv.m!=null?` · memo ${fmt(sv.m)} · wykonanie ${fmt(sv.t-sv.m)}`:""}${sv.over?` · <span class="warn">po limicie czasu</span>`:""}</div>
        ${splitsHtml(sv.pl, sv.sp, sv.t)}
        <div class="row" style="margin-top:12px;gap:10px;align-items:flex-end">
          ${one?"":`<label class="ctl">Ułożone <input type="number" id="sdOk" min="0" max="${r.n}" value="${r.ok??""}" style="width:80px"></label>
          <label class="ctl">z <input type="number" id="sdN" min="2" max="200" value="${r.n}" style="width:80px"></label>`}
          <label class="ctl">Czas <input type="text" id="sdT" value="${esc(fmt(sv.t))}" style="width:110px"></label>
          <label class="small muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="sdDnf" ${sv.p===-1 || (one && r.dnf)?"checked":""}> DNF</label>
        </div>
        ${one && sv.p===-1 ? dnfReasonHtml(sv)+`<div id="sdForg"></div>` : ""}
        ${(sv.s||[]).length?`<p class="note">Kliknij scramble, żeby oznaczyć kostkę jako nieułożoną (do analizy MBLD).</p>${scrListHtml(sv.s, sv.fail, true, null, solveNames(sv), s=>featSv({s:[s]}), one ? null : i=>cubeInfoHtml(sv,i))}${one ? placeHtml(sv)+userMemoHtml(sv)+`<div class="row" style="margin-top:6px"><button class="linkbtn" data-um>${sv.um?"Popraw moje memo":"Podaj moje memo"}</button></div>` : ""}`:`<p class="note">Brak zapisanych scrambli tego podejścia.</p>`}`;
    } else {
      const v=val3(sv);
      body = `<div class="bigres ${v===Infinity?"dnf":""}">${v===Infinity?`DNF <span class="muted" style="font-size:20px">(${fmt(sv.t)})</span>`:fmt(v)+(sv.p===2000?"+":"")}</div>
        <div class="small muted">${fmtDate(sv.d)}${sv.m!=null?` · memo ${fmt(sv.m)} · wykonanie ${fmt(sv.t-sv.m)}`:""}</div>
        <div class="row" style="margin-top:10px;gap:10px"><span class="penb"><button data-p="0" class="${sv.p===0?"on":""}">OK</button><button data-p="2000" class="${sv.p===2000?"on":""}">+2</button><button data-p="-1" class="${sv.p===-1?"on":""}">DNF</button></span>
          <label class="small muted" style="display:flex;gap:6px;align-items:center">czas <input type="text" id="sdT" value="${esc(fmt(sv.t))}" style="width:100px"></label>
          <label class="small muted" style="display:flex;gap:6px;align-items:center">memo <input type="text" id="sdM" value="${sv.m!=null?esc(fmt(sv.m)):""}" style="width:90px"></label></div>
        ${v===Infinity?dnfReasonHtml(sv):""}
        <div class="pscr one" style="user-select:all">${esc(sv.s||"(brak scrambla)")}</div>${sv.g?`<div style="margin-top:4px">${howHtml(sv.g)}</div>`:""}
        ${memoHtml(featOf(sv.s),{note:true})}${userMemoHtml(sv)}
        ${sv.s?`<div class="row" style="margin-top:6px"><button class="linkbtn" data-um>${sv.um?"Popraw moje memo":"Podaj moje memo"}</button></div>`:""}`;
    }
    d.innerHTML = `<div class="dlghead"><div><div class="small muted">${esc(sess.name)} · ${M?"podejście":"ułożenie"} #${idx+1}</div></div><button data-x>✕</button></div>
      ${body}
      <div class="row" style="margin-top:10px"><input type="text" id="sdC" placeholder="komentarz" value="${esc(sv.c||"")}" style="flex:1"></div>
      <div class="dlgfoot"><button data-del class="danger">Usuń</button>${!M&&sv.s?`<button data-ana>Analizuj w analizatorze</button>`:""}<span class="spacer"></span><button data-save class="primary">Zapisz</button></div>`;
    d.querySelector("[data-x]").onclick=()=>closeDlg(d);
    const drawForg=()=>{ const b=d.querySelector("#sdForg"); if(b) forgDraw(b, sv, ()=>forgRooms(sv, sv.um)); };
    if(!M || one) dnfReasonBind(d, sv, ()=>{ renderList(); drawForg(); });
    drawForg();
    d.querySelectorAll(".one").forEach(fitLine);
    d.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{ sv.p=+b.dataset.p; saveDB(); anaMark(); renderSide(); renderLast(); draw(); });
    if(M) d.querySelectorAll(".scrlist li").forEach((li,i)=>{ li.style.cursor="pointer"; li.onclick=e=>{ if(e.target.closest(".cumemo")) return; markCube(sv, i, !(sv.fail||[]).includes(i)); if(one) setSingle(sv, sv.ok===1); else pruneCubes(sv); saveDB(); anaMark(); renderSide(); renderLast(); draw(); }; });
    d.querySelectorAll("[data-cu]").forEach(b=>b.onclick=()=>openCube(sess, sv, +b.dataset.cu, ()=>{ saveDB(); anaMark(); renderSide(); renderLast(); draw(); }));
    d.querySelector("[data-del]").onclick=()=>{ if(delSolve(sess, sv, true)) closeDlg(d); };
    const an=d.querySelector("[data-ana]"); if(an) an.onclick=()=>{ closeDlg(d); analyzeInAnalyzer(sv); };
    const um=d.querySelector("[data-um]"); if(um) um.onclick=()=>{ closeDlg(d); askMemo(sess, sv, ()=>openSolve(sess, sv)); };
    d.querySelector("[data-save]").onclick=()=>{
      const t=parseTime(d.querySelector("#sdT").value); if(t==null||Number.isNaN(t)){ toast("Nie rozumiem czasu"); return; }
      if(sv.sp && sv.sp.length && t<sv.sp[sv.sp.length-1]){ toast("Czas próby nie może być krótszy niż ostatni międzyczas"); return; }
      sv.t=t; sv.c=d.querySelector("#sdC").value;
      if(one) setSingle(sv, !d.querySelector("#sdDnf").checked);
      else if(M){ const n=Math.max(2,Math.round(+d.querySelector("#sdN").value||sv.n)); const okv=d.querySelector("#sdOk").value; sv.n=n; sv.ok= okv===""?null:Math.max(0,Math.min(n,Math.round(+okv))); sv.p=d.querySelector("#sdDnf").checked?-1:0;
        if(sv.fail && sv.ok!=null && sv.fail.length!==n-sv.ok) sv.fail=null; pruneCubes(sv); }
      else { const m=d.querySelector("#sdM").value.trim(); if(m){ const mm=parseTime(m); if(mm==null||Number.isNaN(mm)||mm>t){ toast("Memo musi być krótsze od czasu"); return; } sv.m=mm; } else sv.m=null; }
      saveDB(); anaMark(); renderSide(); renderLast(); closeDlg(d); };
  };
  draw(); openDlg(d); d.querySelectorAll(".one").forEach(fitLine);
}
function addManual(){
  const sess=cur(), M=!isTimed(sess), one=isSingle(sess), d=$("dlgEdit");
  d.innerHTML = `<div class="dlghead"><div><div class="small muted">${esc(sess.name)}</div><h3>Dodaj ${M?"podejście MBLD":"ułożenie"} ręcznie</h3></div><button data-x>✕</button></div>
    <div class="row" style="gap:10px;margin-top:8px;align-items:flex-end">
      <label class="ctl">Czas <input type="text" id="amT" placeholder="${M?"45:12.3":"24.37"}" style="width:110px"></label>
      <label class="ctl">Memo (opcjonalnie) <input type="text" id="amM" style="width:110px"></label>
      ${M?`<label class="ctl">Ułożone <input type="number" id="amOk" style="width:80px"></label><label class="ctl">z <input type="number" id="amN" value="${sess.opts.n||10}" style="width:80px"></label>`
         :`<label class="ctl">Wynik <select id="amP"><option value="0">OK</option>${one?"":`<option value="2000">+2</option>`}<option value="-1">DNF</option></select></label>`}
    </div>
    ${M||one?"":`<label class="ctl" style="margin-top:10px">Scramble <textarea id="amS" class="inp" rows="2">${esc(TS.scr?TS.scr.s:"")}</textarea></label>`}
    <div class="dlgfoot"><button data-x2>Anuluj</button><button data-ok class="primary">Dodaj</button></div>`;
  d.querySelector("[data-x]").onclick=d.querySelector("[data-x2]").onclick=()=>closeDlg(d);
  d.querySelector("[data-ok]").onclick=()=>{
    const t=parseTime(d.querySelector("#amT").value); if(t==null||Number.isNaN(t)){ toast("Nie rozumiem czasu"); return; }
    const mv=d.querySelector("#amM").value.trim(), m = mv ? parseTime(mv) : null; if(m!=null && (Number.isNaN(m)||m>t)){ toast("Złe memo"); return; }
    if(M){ const n=Math.max(2,Math.round(+d.querySelector("#amN").value||10)), okv=d.querySelector("#amOk").value;
      sess.solves.push({id:uid(), t, m, p:0, d:Date.now(), s:[], n, ok: okv===""?null:Math.max(0,Math.min(n,Math.round(+okv))), fail:null, c:"ręcznie"}); }
    else if(one){ const sv={id:uid(), t, m, d:Date.now(), s:[], c:"ręcznie"}; setSingle(sv, d.querySelector("#amP").value==="0"); sess.solves.push(sv); }
    else { const s=d.querySelector("#amS").value.trim().replace(/\s+/g," "); sess.solves.push({id:uid(), t, m, p:+d.querySelector("#amP").value, d:Date.now(), s, c:""}); if(TS.scr && s===TS.scr.s) nextScramble(); }
    saveDB(); anaMark(); closeDlg(d); renderSide(); };
  openDlg(d); setTimeout(()=>d.querySelector("#amT").focus(),30);
}
function editScramble(){
  const d=$("dlgEdit");
  d.innerHTML = `<div class="dlghead"><div><h3>Własny scramble</h3><div class="small muted">Wklej scramble (np. z zawodów). Można też wkleić wiele — po jednym w linii — wtedy timer poda je po kolei.</div></div><button data-x>✕</button></div>
    <textarea id="esS" class="inp" rows="5" style="margin-top:10px" placeholder="R U2 F' …"></textarea>
    <div class="dlgfoot"><button data-x2>Anuluj</button><button data-ok class="primary">Użyj</button></div>`;
  d.querySelector("[data-x]").onclick=d.querySelector("[data-x2]").onclick=()=>closeDlg(d);
  d.querySelector("[data-ok]").onclick=()=>{
    const lines=d.querySelector("#esS").value.split(/\r?\n/).map(l=>l.replace(/^\s*\d+[\.\)]\s*/,"").trim().replace(/\s+/g," ")).filter(Boolean);
    if(!lines.length){ closeDlg(d); return; }
    const bad=lines.filter(l=>!featOf(l).ok); if(bad.length) toast(`Uwaga: ${bad.length} scrambli ma ruchy, których analiza nie obsługuje (np. ${bad[0].split(" ").find(m=>!BLD.MOVE_RE.test(m))||"?"}).`, 4000);
    if(lines.length===1){ if(TS.scr) TS.hist.push(TS.scr); TS.scr={s:lines[0], src:"manual"}; renderScramble(); }
    else startTraining(lines, "wklejona lista");
    closeDlg(d); };
  openDlg(d); setTimeout(()=>d.querySelector("#esS").focus(),30);
}
function startTraining(list, name){
  const d=$("dlgEdit"), ss=DB.sessions.filter(s=>!isM(s)), c=cur();
  const defName = `Trening: ${name}`.slice(0,60);
  d.innerHTML = `<div class="dlghead"><div><div class="small muted">${list.length} scrambli · ${esc(name)}</div><h3>Gdzie zapisywać próby z tego treningu?</h3></div><button data-x>✕</button></div>
    <label class="trchoice"><input type="radio" name="trWhere" value="new" checked> <b>Nowa sesja</b>
      <input type="text" id="trName" value="${esc(defName)}" style="flex:1;margin-left:8px"></label>
    <label class="trchoice"><input type="radio" name="trWhere" value="old"> <b>Istniejąca sesja</b>
      <select id="trSess" style="flex:1;margin-left:8px">${ss.map(s=>`<option value="${s.id}" ${s===c?"selected":""}>${esc(s.name)} (${s.solves.length})</option>`).join("")}</select></label>
    <p class="note">Scramble pojawią się po kolei w timerze, a ułożenia trafią do wybranej sesji.</p>
    <div class="dlgfoot"><button data-x2>Anuluj</button><span class="spacer"></span><button data-ok class="primary">Zacznij trening</button></div>`;
  const q=s=>d.querySelector(s), pick=v=>{ q(`input[value="${v}"]`).checked=true; };
  q("#trName").onfocus=()=>pick("new"); q("#trSess").onfocus=()=>pick("old"); q("#trSess").onchange=()=>pick("old");
  if(!ss.length) q('input[value="old"]').disabled=true;
  q("[data-x]").onclick=q("[data-x2]").onclick=()=>closeDlg(d);
  q("[data-ok]").onclick=()=>{
    const where=q('input[name="trWhere"]:checked').value;
    closeDlg(d);
    if(where==="new"){ const s=newSession(q("#trName").value.trim()||defName, "333ni"), to=newSessionFid("333ni"); if(to) s.fid=to; DB.sessions.push(s); switchSession(s.id); anaMark(); }
    else if(q("#trSess").value!==c.id) switchSession(q("#trSess").value);
    beginTraining(list, name);
  };
  d.onkeydown=e=>{ if(e.key==="Enter" && e.target.tagName!=="SELECT"){ e.preventDefault(); q("[data-ok]").click(); } };
  d.onclose=()=>{ d.onkeydown=null; d.onclose=null; };
  openDlg(d); setTimeout(()=>q("[data-ok]").focus(), 30);
}
function beginTraining(list, name){
  if(isM(cur())){ const t=DB.sessions.find(s=>!isM(s)); if(t) switchSession(t.id); }
  TS.train={list: list.map(it=>typeof it==="string" ? {s:it} : it), i:0, name}; TS.scr=null; showView("timer"); nextScramble(); toast(`Trening: ${list.length} scrambli w kolejce`);
}

/* ===================== klawiatura i dotyk ===================== */
function bindInput(){
  document.addEventListener("keydown", e=>{
    if(blocked(e)) return;
    if(TM.st==="running"){
      if(e.key==="Escape"){ e.preventDefault(); cancelRun(); return; }
      if(["Shift","Control","Alt","Meta","CapsLock","Tab"].includes(e.key)) return;
      if(e.key==="Backspace" && TM.run){ e.preventDefault(); if(!e.repeat) undoStage(); return; }
      e.preventDefault(); if(!e.repeat) press(); return;
    }
    if(e.ctrlKey && !e.altKey && !e.shiftKey && ["1","2","3"].includes(e.key)){
      const sess=cur(), sv=sess.solves[sess.solves.length-1]; if(sv && isTimed(sess)){ e.preventDefault(); if(!isM(sess) || e.key!=="2") setPen(sv, {"1":0,"2":2000,"3":-1}[e.key]); } return; }
    if(e.ctrlKey && (e.key==="z"||e.key==="Z") && !e.shiftKey){ const sess=cur(), sv=sess.solves[sess.solves.length-1]; if(sv){ e.preventDefault(); delSolve(sess, sv, true); } return; }
    if(e.code==="Space" || e.key===" "){ e.preventDefault(); if(!e.repeat) press(); }
  });
  document.addEventListener("keyup", e=>{
    if(TM.st==="idle") return;
    if(e.code==="Space" || e.key===" " || TM.st==="stopped"){ if(blocked(e) && TM.st!=="stopped") return; e.preventDefault(); release(); }
  });
  // po kliknięciu / zmianie w widoku timera oddaj fokus, żeby spacja od razu sterowała timerem
  const tv=$("view-timer");
  tv.addEventListener("click", e=>{ const b=e.target.closest("button"); if(b) b.blur(); });
  tv.addEventListener("change", e=>{ const t=e.target; if(t.matches("select, input[type=number]")) t.blur(); });
  $("mbldN").addEventListener("keydown", e=>{ if(e.key==="Enter") e.target.blur(); });
  const ta=$("timerArea");
  ta.addEventListener("touchstart", e=>{ if(e.target.closest("button,a,input")) return; e.preventDefault(); press(); }, {passive:false});
  ta.addEventListener("touchend", e=>{ if(e.target.closest("button,a,input")) return; e.preventDefault(); release(); }, {passive:false});
  window.addEventListener("blur", ()=>{ if(TM.st==="holding"||TM.st==="ready"){ clearTimeout(TM.holdT); setTimerState("idle"); renderTimerIdle(); } });
  window.addEventListener("beforeunload", e=>{ if(TM.st==="running"){ e.preventDefault(); e.returnValue=""; } saveDB(true); });
}

/* ===================== import / eksport ===================== */
const tsToMs = ts => ts>1e12 ? ts : ts*1000;
function parseMbfScrambles(str){ return String(str||"").split(/\r?\n/).map(l=>l.replace(/^\s*\d+\)\s*/,"").trim()).filter(Boolean); }
function importCsBackup(d){
  let meta=(d.properties||{}).sessionData; if(typeof meta==="string"){ try{ meta=JSON.parse(meta); }catch(e){ meta={}; } } meta=meta||{};
  const rep={sessions:0, added:0, skipped:0, mbf:0}, fresh=[];
  for(const key of Object.keys(d)){
    const m=key.match(/^session(\d+)$/); if(!m || !Array.isArray(d[key]) || !d[key].length) continue;
    const info=meta[m[1]]||{}, opt=info.opt||{}, type=opt.scrType||"333";
    if(type!=="333ni" && type!=="333mbf"){ rep.skipped++; continue; }
    const name = info.name!=null ? String(info.name) : "sesja "+m[1];
    const srcKey = "cs:"+m[1]+":"+name;
    let sess = DB.sessions.find(s=>s.src && s.src.key===srcKey);
    if(!sess){ sess=newSession(name+" (csTimer)", type); sess.src={key:srcKey, from:"csTimer"}; DB.sessions.push(sess); fresh.push(sess); rep.sessions++; }
    const have=new Set(sess.solves.map(s=>s.d+"|"+(Array.isArray(s.s)?s.s.join("\n"):s.s)));
    for(const r of d[key]){
      if(!Array.isArray(r) || !Array.isArray(r[0])) continue;
      const t=r[0], pen=t[0], ms=t[1], date=tsToMs(r[3]||0);
      let sv;
      if(type==="333mbf"){
        const list=parseMbfScrambles(r[1]); const cm=String(r[2]||""), mm=cm.match(/(\d+)\s*\/\s*(\d+)/);
        const n = mm ? +mm[2] : list.length || null;
        sv={id:uid(), t:ms, m: t.length>=3 ? t[t.length-1] : null, p: pen===-1?-1:0, d:date, s:list, n: n||list.length||2, ok: mm? +mm[1] : null, fail:null, c:cm};
        if(sv.m!=null && (sv.m<=0 || sv.m>=ms)) sv.m=null;
        rep.mbf++;
      } else {
        const scr=String(r[1]||"").trim(); if(!scr) continue;
        sv={id:uid(), t:ms, m: t.length===3 && t[2]>0 && t[2]<ms ? t[2] : null, p: pen===-1?-1: pen===2000?2000:0, d:date, s:scr, c:String(r[2]||"")};
      }
      const k=sv.d+"|"+(Array.isArray(sv.s)?sv.s.join("\n"):sv.s); if(have.has(k)) continue; have.add(k);
      sess.solves.push(sv); rep.added++;
    }
    sess.solves.sort((a,b)=>a.d-b.d);
  }
  autoFile(fresh);
  return rep;
}
function importFolders(list){ // zwraca mapę: id folderu w kopii -> id folderu tutaj
  const map=new Map(), fresh=[];
  for(const f of list){
    if(!f || !f.id || !EV[f.event]) continue;
    let x=DB.folders.find(y=>y.event===f.event && (y.id===f.id || (f.auto && y.auto===f.auto)));
    if(!x){ x={id:String(f.id), name:String(f.name||"folder"), event:f.event, parent:null}; if(f.auto) x.auto=String(f.auto); if(KINDS[f.kind]) x.kind=f.kind; DB.folders.push(x); fresh.push([x,f.parent]); }
    map.set(f.id, x.id);
  }
  for(const [x,p] of fresh) x.parent=map.get(p)||null;
  normFolders(); return map;
}
function importOwn(d){
  const rep={sessions:0, added:0, skipped:0}, hasF=Array.isArray(d.folders), fmap=importFolders(hasF?d.folders:[]), fresh=[];
  for(const s of d.sessions||[]){
    if(!s || !Array.isArray(s.solves) || !EV[s.event]) { rep.skipped++; continue; }
    let sess=DB.sessions.find(x=>x.id===s.id);
    if(!sess){ sess=Object.assign(newSession(s.name, s.event), {id:s.id, created:s.created||Date.now(), opts:s.opts||{}, src:s.src}); sess.solves=[]; DB.sessions.push(sess); rep.sessions++; if(!hasF && fromCs(sess)) fresh.push(sess); }
    if(!fidOf(sess) && fmap.has(s.fid)) sess.fid=fmap.get(s.fid);
    const have=new Set(sess.solves.map(x=>x.id));
    for(const x of s.solves){ if(have.has(x.id)) continue; sess.solves.push(x); rep.added++; }
    sess.solves.sort((a,b)=>a.d-b.d);
  }
  autoFile(fresh); // kopia sprzed folderów
  if(Array.isArray(d.pins)) for(const id of d.pins) if(!DB.pins.includes(id) && DB.sessions.some(s=>s.id===id)) DB.pins.push(id);
  if(d.palace && Array.isArray(d.palace.palaces) && (!DB.palace || d.palace.at>DB.palace.at)) DB.palace=d.palace;
  if(d.turns && typeof d.turns==="object") DB.turns=Object.assign({}, d.turns, DB.turns);
  for(const l of Array.isArray(d.layouts)?d.layouts:[]) if(l && !DB.layouts.some(x=>x.id===l.id)) DB.layouts.push(l);
  normMbld();
  return rep;
}
function importCsv(name, text){
  const rows = Core.parseCsTimer(text, name);
  const sess=newSession(name.replace(/\.csv$/i,""), "333ni"); sess.src={key:"csv:"+name, from:"CSV"};
  const exist=DB.sessions.find(s=>s.src && s.src.key===sess.src.key); const target = exist || sess;
  const have=new Set(target.solves.map(s=>s.d+"|"+s.s)); let added=0;
  for(const r of rows){
    const d = r.date ? new Date(r.date.replace(" ","T")).getTime() : Date.now();
    const t = r.time!=null ? Math.round((r.time - (r.plus2?2:0))*1000) : 0;
    const sv={id:uid(), t, m: r.memo!=null ? Math.round(r.memo*1000) : null, p: r.dnf?-1: r.plus2?2000:0, d: isNaN(d)?Date.now():d, s:r.scramble, c:r.comment||""};
    const k=sv.d+"|"+sv.s; if(have.has(k)) continue; have.add(k); target.solves.push(sv); added++;
  }
  target.solves.sort((a,b)=>a.d-b.d);
  if(!exist) DB.sessions.push(target);
  return {sessions: exist?0:1, added, skipped:0};
}
async function importFiles(files){
  const parts=[];
  for(const f of files){
    if(/\.xlsx$/i.test(f.name)){ parts.push(await importPalace(f) ? `${f.name}: wczytano pałac` : `${f.name}: nie udało się wczytać pałacu`); continue; }
    try{
      const text=await f.text();
      if(/^\s*\{/.test(text)){
        const d=JSON.parse(text);
        const r = d.app==="bld-timer" ? importOwn(d) : importCsBackup(d);
        parts.push(`${f.name}: ${r.sessions} nowych sesji, +${r.added} ułożeń/podejść${r.skipped?`, pominięto ${r.skipped} sesji innych konkurencji`:""}`);
      } else { const r=importCsv(f.name, text); parts.push(`${f.name}: +${r.added} ułożeń`); }
    }catch(e){ parts.push(`${f.name}: błąd — ${e.message}`); }
  }
  saveDB(); anaMark(); if(isM(cur())) syncSet(); renderAllTimer(); renderPalaceInfo();
  const msg=parts.join(" · "); $("dMsg").textContent=msg; try{ $("importMsg").textContent=msg; }catch(e){}
  toast(msg, 6000);
}
function exportCs(sessions){
  const out={}, meta={};
  sessions.forEach((s,i)=>{ const k=i+1;
    out["session"+k] = s.solves.map(sv=>{
      if(isM(s)){ const r=mbldRes(sv); const t=[sv.p===-1?-1:0, sv.t]; if(sv.m!=null) t.push(sv.m);
        return [t, (sv.s||[]).map((x,j)=>`${j+1}) ${x}`).join("\n"), (r.ok!=null?`${r.ok}/${r.n}`:"")+(sv.c?" "+sv.c:""), Math.floor(sv.d/1000)]; }
      const t=[sv.p, sv.t]; if(sv.m!=null) t.push(sv.m);
      return [t, sv.s||"", sv.c||"", Math.floor(sv.d/1000)]; });
    meta[k] = {name:s.name, opt:{scrType:s.event}, rank:k};
  });
  out.properties = {sessionData: JSON.stringify(meta)};
  return JSON.stringify(out);
}
const exportOwn = sessions => JSON.stringify({app:"bld-timer", v:1, exported:Date.now(), sessions, folders:DB.folders, pins:DB.pins, layouts:DB.layouts, palace:DB.palace, turns:DB.turns});

/* ===================== analiza: integracja z analizatorem ===================== */
let VIEW="timer", ANATAB="3bld", anaDataDirty=true;
window.anaVisible = () => VIEW==="ana" && ANATAB==="3bld";
function anaMark(){ anaDataDirty=true; if(VIEW==="ana") refreshAna(); }
const anaObjs = new Map();
function anaSync(){
  anaDataDirty=false;
  const solves=[], sessions={};
  for(const sess of DB.sessions){
    if(isM(sess)) continue;
    const list=[];
    sess.solves.forEach((sv,i)=>{
      const short = sv.t<5000;
      if(short && sv.p!==-1) return;                       // pomyłka timera (jak w analizatorze)
      const key=sess.id+":"+sv.id;
      let o=anaObjs.get(key);
      if(!o || o.scramble!==sv.s){ o={id:key, f:null, err:null, pyHash:null}; anaObjs.set(key,o); }
      Object.assign(o, {sess:sess.id, file:sess.name, no:i+1, date:fmtDate(sv.d), scramble:sv.s, comment:sv.c||"", dnf:sv.p===-1, plus2:sv.p===2000,
        time: short ? null : Math.floor((sv.t+(sv.p===2000?2000:0))/10)/100,
        memo: (!short && sv.m!=null) ? Math.floor(sv.m/10)/100 : null, exec: (!short && sv.m!=null) ? Math.floor((sv.t-sv.m)/10)/100 : null});
      if(!o.scramble){ o.f=null; o.err="brak scrambla"; o.pyHash=PY_HASH; }
      list.push(o);
    });
    solves.push(...list);
    sessions[sess.id]=sessMeta(sess.id, sess.name, sess.src?"cs":"timer", list);
  }
  solves.sort((a,b)=> a.date<b.date?-1: a.date>b.date?1:0);
  state.solves=solves; state.sessions=sessions; state.ver++;
}
function refreshAna(){
  if(ANATAB==="3bld"){ if(anaDataDirty) anaSync(); render(); analyzePending().catch(()=>{}); }
  else renderMbld();
}
function setAnaTab(t){
  ANATAB=t;
  document.querySelectorAll("[data-anatab]").forEach(b=>b.classList.toggle("on", b.dataset.anatab===t));
  $("ana3").classList.toggle("hidden", t!=="3bld"); $("anaM").classList.toggle("hidden", t!=="mbld");
  refreshAna();
}
function anaScope(kind){
  const c=cur(); if(isM(c)){ toast("Bieżąca sesja to MBLD — wybierz sesję 3BLD w timerze."); return; }
  if(anaDataDirty) anaSync();
  for(const k of ["trainFrom","trainTo","testFrom","testTo"]) $(k).value="";
  state.overrides={};
  if(kind==="cur") for(const id of Object.keys(state.sessions)) state.overrides[id]={train:id===c.id, test:false};
  if(kind==="test"){ for(const id of Object.keys(state.sessions)) state.overrides[id]={train:id!==c.id, test:id===c.id}; $("testFrom").value="2000-01-01"; }
  dataChanged();
  toast(kind==="cur"?`Analiza: tylko sesja „${c.name}”`: kind==="all"?"Analiza: wszystkie sesje 3BLD":`Test: „${c.name}”, trening: pozostałe sesje`);
}

/* ===================== analiza MBLD ===================== */
function mbldAttempts(){
  const scope=$("mScope").value, c=cur(), from=$("mFrom").value, to=$("mTo").value;
  const sess = scope==="cur" && isM(c) ? [c] : DB.sessions.filter(s=>isM(s) && (KINDS[scope] ? kindOf(s)===scope : !isSingle(s)));
  const out=[]; for(const s of sess) for(const sv of s.solves){ const dd=fmtDate(sv.d).slice(0,10); if((from&&dd<from)||(to&&dd>to)) continue; out.push({sess:s, sv, r:mbldRes(sv)}); }
  out.sort((a,b)=>a.sv.d-b.sv.d); return out;
}
function lineChart(pts, opts){ // pts: [{x:i, y}], proste SVG
  if(pts.length<2) return `<p class="muted small">Za mało podejść na wykres.</p>`;
  const W=640, H=180, P=34, ys=pts.map(p=>p.y), lo=Math.min(...ys), hi=Math.max(...ys), span=(hi-lo)||1;
  const X=i=>P+(W-P-10)*i/(pts.length-1), Y=v=>H-22-(H-34)*(v-lo)/span;
  const ticks=[lo, lo+span/2, hi];
  return `<div class="chbox"><svg viewBox="0 0 ${W} ${H}">${ticks.map(t=>`<line class="gr" x1="${P}" x2="${W-10}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${P-4}" y="${Y(t)+4}" text-anchor="end">${esc(opts.f(t))}</text>`).join("")}
    <polyline fill="none" stroke="${opts.color||"var(--s1)"}" stroke-width="2" points="${pts.map((p,i)=>`${X(i)},${Y(p.y)}`).join(" ")}"/>
    ${pts.map((p,i)=>`<circle cx="${X(i)}" cy="${Y(p.y)}" r="3" fill="${p.bad?"var(--bad)":(opts.color||"var(--s1)")}"><title>${esc(p.t||"")}</title></circle>`).join("")}
    <text class="ttl" x="${P}" y="${H-4}">${esc(opts.title||"")}</text></svg></div>`;
}
function renderMbld(){
  const A=mbldAttempts(), body=$("mBody");
  if(!A.length){ body.innerHTML=`<div class="panel muted">Brak podejść MBLD w wybranych danych.</div>`; return; }
  const known=A.filter(a=>a.r.known), succ=known.filter(a=>!a.r.dnf);
  const cubes=known.reduce((s,a)=>s+a.r.n,0), ok=known.reduce((s,a)=>s+a.r.ok,0);
  const best=A.filter(a=>mbldKey(a.sv)!==Infinity).sort((a,b)=>mbldKey(a.sv)-mbldKey(b.sv))[0];
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const tpc=A.filter(a=>a.r.n).map(a=>a.sv.t/a.r.n), mpc=A.filter(a=>a.sv.m!=null&&a.r.n).map(a=>a.sv.m/a.r.n), epc=A.filter(a=>a.sv.m!=null&&a.r.n).map(a=>(a.sv.t-a.sv.m)/a.r.n);
  const tile=(l,v,sub)=>`<div class="mtile"><div class="l">${l}</div><div class="v">${v}</div>${sub?`<div class="sub">${sub}</div>`:""}</div>`;
  let html=`<section class="panel"><div class="mtiles">
    ${tile("Podejścia", A.length, `z wynikiem ${known.length}`)}
    ${tile("Najlepszy wynik", best?esc(mbldStr(best.sv)):"–", best?fmtDate(best.sv.d).slice(0,10):"")}
    ${tile("Udane podejścia", known.length?Math.round(100*succ.length/known.length)+"%":"–", `${succ.length}/${known.length}`)}
    ${tile("Śr. punkty", known.length?(avg(known.map(a=>a.r.pts))).toFixed(2):"–", `mediana ${known.length?[...known.map(a=>a.r.pts)].sort((a,b)=>a-b)[Math.floor((known.length-1)/2)]:"–"}`)}
    ${tile("Skuteczność kostek", cubes?Math.round(100*ok/cubes)+"%":"–", `${ok}/${cubes} kostek`)}
    ${tile("Czas / kostkę", fmt(avg(tpc)), mpc.length?`memo ${fmt(avg(mpc))} · wyk. ${fmt(avg(epc))}`:"bez podziału memo")}
  </div></section>`;
  html += `<div class="grid2"><div class="panel"><h3 class="h3">Punkty w kolejnych podejściach</h3>${lineChart(known.map(a=>({y:a.r.pts, bad:a.r.dnf, t:`${fmtDate(a.sv.d).slice(0,10)} · ${mbldStr(a.sv)}`})), {f:v=>v.toFixed(0), color:"var(--s3)"})}</div>
    <div class="panel"><h3 class="h3">Czas na kostkę</h3>${lineChart(A.filter(a=>a.r.n).map(a=>({y:a.sv.t/a.r.n, bad:a.r.dnf, t:`${fmtDate(a.sv.d).slice(0,10)} · ${mbldStr(a.sv)}`})), {f:v=>fmt(v,{noCs:true}), color:"var(--s1)"})}</div></div>`;
  // pozycja kostki i cechy nieułożonych
  const marked=A.filter(a=>Array.isArray(a.sv.fail) && (a.sv.s||[]).length && a.r.known);
  if(marked.length){
    const maxN=Math.max(...marked.map(a=>a.sv.s.length)), pos=Array.from({length:maxN},()=>({n:0,f:0}));
    const cubesF=[], cubesOk=[];
    for(const a of marked){ const fs=new Set(a.sv.fail); a.sv.s.forEach((s,i)=>{ pos[i].n++; if(fs.has(i)) pos[i].f++; const f=featOf(s); if(f&&f.ok) (fs.has(i)?cubesF:cubesOk).push(f); }); }
    const mx=Math.max(...pos.map(p=>p.n?p.f/p.n:0), 0.01);
    html += `<div class="panel"><h3 class="h3">Nieułożone kostki wg pozycji w zestawie</h3><p class="note" style="margin:-4px 0 6px">${marked.length} podejść z oznaczonymi kostkami. Wysokość = odsetek podejść, w których kostka z tej pozycji nie wyszła (pozycja = numer scrambla; zwykle też kolejność memo).</p>
      <div class="posbars">${pos.map((p,i)=>`<div class="pb" title="kostka ${i+1}: ${p.f}/${p.n} nieułożonych"><i style="height:${p.n?Math.max(2,100*(p.f/p.n)/mx):0}%"></i><span>${i+1}</span></div>`).join("")}</div></div>`;
    const feats=[["algorithms","Algorytmy"],["edge_targets","Targety krawędzi"],["corner_targets","Targety rogów"],["flips","Flipy"],["twists","Twisty"],["parity","Parity"],["edge_breaks","Cycle breaki kr."],["corner_breaks","Cycle breaki rogów"],["ltct","LTCT"]];
    const m=(arr,k)=>arr.length?arr.reduce((s,f)=>s+(+f[k]||0),0)/arr.length:null;
    html += `<div class="grid2"><div class="panel"><h3 class="h3">Cechy kostek: nieułożone vs ułożone</h3><table><thead><tr><th>Cecha</th><th class="num">nieułożone (${cubesF.length})</th><th class="num">ułożone (${cubesOk.length})</th><th class="num">różnica</th></tr></thead><tbody>
      ${feats.map(([k,l])=>{ const a=m(cubesF,k), b=m(cubesOk,k); const dd=a!=null&&b!=null?a-b:null; const fmtV=v=>v==null?"–":(k==="parity"||k==="ltct")?Math.round(v*100)+"%":v.toFixed(2);
        return `<tr><td>${l}</td><td class="num">${fmtV(a)}</td><td class="num">${fmtV(b)}</td><td class="num"><span class="delta ${dd>0?"bad":dd<0?"good":""}">${dd==null?"–":(k==="parity"||k==="ltct")?(dd>0?"+":"")+Math.round(dd*100)+" p.p.":(dd>0?"+":"")+dd.toFixed(2)}</span></td></tr>`; }).join("")}
      </tbody></table><p class="note">Czerwona różnica = nieułożone kostki miały średnio więcej danej cechy. Mało oznaczonych podejść = wyniki orientacyjne.</p></div>`;
    // pary liter w nieułożonych
    const cnt=new Map(); const add=(f,isF)=>{ const g=uf(f); for(const p of [...g.edge_pairs.map(x=>"K "+x), ...g.corner_pairs.map(x=>"R "+x)]){ const c=cnt.get(p)||{n:0,f:0}; c.n++; if(isF) c.f++; cnt.set(p,c); } };
    cubesF.forEach(f=>add(f,true)); cubesOk.forEach(f=>add(f,false));
    const base=cubesF.length/Math.max(1,cubesF.length+cubesOk.length);
    const top=[...cnt.entries()].filter(([,c])=>c.f>0).sort((a,b)=>(b[1].f/b[1].n - a[1].f/a[1].n) || b[1].f-a[1].f).slice(0,30);
    html += `<div class="panel"><h3 class="h3">Pary w nieułożonych kostkach</h3><p class="note" style="margin:-4px 0 6px">Odsetek kostek z daną parą, które nie wyszły (średnio: ${Math.round(base*100)}%). K = krawędzie, R = rogi.</p>
      <div class="scroll" style="max-height:340px;overflow-y:auto"><table><thead><tr><th>Para</th><th class="num">nieułożone</th><th class="num">wystąpień</th><th class="num">odsetek</th></tr></thead><tbody>
      ${top.map(([p,c])=>`<tr><td><code class="pc ${c.f/c.n>base?"weak":""}">${esc(p)}</code></td><td class="num">${c.f}</td><td class="num">${c.n}</td><td class="num">${Math.round(100*c.f/c.n)}%</td></tr>`).join("")}
      </tbody></table></div></div></div>`;
  } else html += `<div class="panel muted small">Oznaczaj kostki, które nie wyszły (w oknie wyniku po podejściu albo w szczegółach podejścia), żeby zobaczyć analizę wg pozycji kostki i cech scrambli.</div>`;
  // tabela podejść
  html += `<div class="panel"><h3 class="h3">Podejścia</h3><div class="scroll"><table><thead><tr><th>Data</th><th>Sesja</th><th class="num">Wynik</th><th class="num">Punkty</th><th class="num">Czas/kostkę</th><th class="num">Memo</th><th class="num">Wykonanie</th><th>Komentarz</th></tr></thead><tbody>
    ${A.slice().reverse().map(a=>`<tr class="click" data-sid="${a.sess.id}" data-id="${a.sv.id}"><td>${fmtDate(a.sv.d).slice(0,16)}</td><td class="small">${esc(a.sess.name)}</td><td class="num ${a.r.dnf?"warn":""}">${esc(mbldStr(a.sv))}</td><td class="num">${a.r.known?a.r.pts:"–"}</td>
      <td class="num">${a.r.n?fmt(a.sv.t/a.r.n):"–"}</td><td class="num">${a.sv.m!=null?fmt(a.sv.m):"–"}</td><td class="num">${a.sv.m!=null?fmt(a.sv.t-a.sv.m):"–"}</td><td class="small muted">${esc(a.sv.c||"")}</td></tr>`).join("")}
    </tbody></table></div></div>`;
  body.innerHTML=html;
  body.querySelectorAll("tr[data-id]").forEach(tr=>tr.onclick=()=>{ const s=DB.sessions.find(x=>x.id===tr.dataset.sid); const sv=s&&s.solves.find(x=>x.id===tr.dataset.id); if(sv) openSolve(s, sv); });
}

/* ===================== scrambler (filtry) ===================== */
const FILTERS_EDGE = [
  {id:"edges", label:"Targety", min:0, max:14}, {id:"flips", label:"Flipy", min:0, max:11},
  {id:"breaks_e", label:"Cycle breaki", min:0, max:6}, {id:"solved_e", label:"Ułożone", min:0, max:11},
  {id:"floats_e", label:"Floaty", min:0, max:3},
  {id:"buf_tgt_uf", label:"Targety UF", min:0, max:14}, {id:"buf_tgt_ub", label:"Targety UB", min:0, max:14},
  {id:"buf_tgt_ur", label:"Targety UR", min:0, max:14}, {id:"buf_tgt_ul", label:"Targety UL", min:0, max:14}];
const FILTERS_CORNER = [
  {id:"corners", label:"Targety", min:0, max:12}, {id:"twists", label:"Twisty", min:0, max:7},
  {id:"breaks_c", label:"Cycle breaki", min:0, max:6}, {id:"solved_c", label:"Ułożone", min:0, max:8},
  {id:"floats_c", label:"Floaty", min:0, max:3},
  {id:"buf_tgt_ufr", label:"Targety UFR", min:0, max:12}, {id:"buf_tgt_ufl", label:"Targety UFL", min:0, max:12},
  {id:"buf_tgt_ubr", label:"Targety UBR", min:0, max:12}, {id:"buf_tgt_ubl", label:"Targety UBL", min:0, max:12}];
const FILTERS_ALGS = [{id:"algs", label:"Liczba algów", min:0, max:20}];
const FILTERS = [...FILTERS_ALGS, ...FILTERS_EDGE, ...FILTERS_CORNER];
const ADV = [
  {id:"flipped-e", k:"flipped_e", side:"e", label:"Flipnięte krawędzie", kind:"pos"},
  {id:"solved-e", k:"solved_e", side:"e", label:"Ułożone krawędzie", kind:"pos"},
  {id:"memo-e", k:"memo_e", side:"e", label:"Pary memo (krawędzie)", kind:"pairE"},
  {id:"twisted-c", k:"twisted_c", side:"c", label:"Obrócone rogi", kind:"pos"},
  {id:"solved-c", k:"solved_c", side:"c", label:"Ułożone rogi", kind:"pos"},
  {id:"memo-c", k:"memo_c", side:"c", label:"Pary memo (rogi)", kind:"pairC"},
  {id:"memo-ltct", k:"memo_ltct", side:"c", label:"LTCT (parity + twist)", kind:"ltct"}];
const POS_OPTS = {"flipped-e":['UB','UL','UR','DF','DL','DB','DR','FR','FL','BR','BL'], "solved-e":['UB','UL','UR','DF','DL','DB','DR','FR','FL','BR','BL'],
  "twisted-c":['UBR','UBL','UFL','DBR','DBL','DFL','DFR'], "solved-c":['UBR','UBL','UFL','DBR','DBL','DFL','DFR']};
const SF = {flt:{}, algsExt:false, parity:"any", float:"any", floatE:"any", bufE:"any", bufC:"any", adv:{}, logic:{}, results:[], job:null};
function sfReset(){ FILTERS.forEach(f=>SF.flt[f.id]={mode:"any", exact:"", min:"", max:""}); SF.algsExt=false; SF.parity="any"; SF.float="any"; SF.floatE="any"; SF.bufE="any"; SF.bufC="any"; ADV.forEach(a=>{ SF.adv[a.id]=[]; SF.logic[a.id]="or"; }); }
sfReset();
const letters = t => [...new Set(Object.values(state.scheme[t]))].sort();
function advOptions(a){
  if(a.kind==="pos") return POS_OPTS[a.id];
  if(a.kind==="pairE"||a.kind==="pairC"){ const L=letters(a.kind==="pairE"?"e":"c"); const o=[]; for(const x of L) for(const y of L) if(x!==y) o.push(x+y); return o; }
  const L=letters("c"); const o=[]; for(const x of L) for(const y of L) if(x!==y) o.push(x+y.toLowerCase()); return o;
}
function normTag(a, v){
  v=v.trim(); if(!v) return null;
  if(a.kind==="pos" || a.kind==="pairE" || a.kind==="pairC") v=v.toUpperCase();
  else if(v.length===2) v=v[0].toUpperCase()+v[1].toLowerCase();
  return advOptions(a).includes(v) ? v : null;
}
function seg(opts, val, on){ return `<span class="seg">${opts.map(([l,v])=>`<button data-v='${JSON.stringify(v)}' class="${JSON.stringify(v)===JSON.stringify(val)?"on":""}">${l}</button>`).join("")}</span>`; }
function renderFilters(){
  const fr = f => { const s=SF.flt[f.id];
    return `<div class="frow" data-f="${f.id}"><div class="ftop"><label>${f.label}</label>${seg([["dow.","any"],["=","exact"],["od–do","range"]], s.mode)}</div>
      ${s.mode==="exact"?`<div class="fin one"><input type="number" min="${f.min}" max="${f.max}" data-k="exact" value="${s.exact}" placeholder="dokładnie"></div>`:s.mode==="range"?`<div class="fin"><input type="number" min="${f.min}" max="${f.max}" data-k="min" value="${s.min}" placeholder="min"><input type="number" min="${f.min}" max="${f.max}" data-k="max" value="${s.max}" placeholder="maks"></div>`:""}</div>`; };
  $("fAlgs").innerHTML = FILTERS_ALGS.map(fr).join("") + `<div class="frow" data-o="algsExt"><div class="ftop"><label>Sposób liczenia algów</label>${seg([["podstawowy",false],["rozszerzony",true]], SF.algsExt)}</div>
    <div class="small muted">${SF.algsExt ? "Z floatami i LTCT: 4 targety z innego bufora to 2 algi, a parity z twistem to 1 alg." : "Bez floatów i LTCT: 4 targety z innego bufora to włamanie, czyli 3 algi, a parity i twist to 2 algi."} 1 lub 2 flipy to 1 alg, 3 lub 4 to 2 algi; twisty tak samo, osobno.</div></div>`;
  $("fEdge").innerHTML = FILTERS_EDGE.map(fr).join("");
  $("fCorner").innerHTML = FILTERS_CORNER.map(fr).join("");
  $("fOther").innerHTML = `<div class="frow" data-o="parity"><div class="ftop"><label>Parity</label>${seg([["dow.","any"],["nie",false],["tak",true]], SF.parity)}</div></div>
    <div class="frow" data-o="float"><div class="ftop"><label title="Memo przechodzi na ten bufor (float)">Float bufora rogów</label>${seg([["dow.","any"],["nie",false],["UFL","UFL"],["UBR","UBR"],["UBL","UBL"]], SF.float)}</div></div>
    <div class="frow" data-o="floatE"><div class="ftop"><label title="Memo przechodzi na ten bufor (float)">Float bufora krawędzi</label>${seg([["dow.","any"],["nie",false],["UB","UB"],["UR","UR"],["UL","UL"]], SF.floatE)}</div></div>
    <div class="frow" data-o="bufE"><div class="ftop"><label>UF ułożony (bufor krawędzi)</label>${seg([["dow.","any"],["tak",true],["nie",false]], SF.bufE)}</div></div>
    <div class="frow" data-o="bufC"><div class="ftop"><label>UFR ułożony (bufor rogów)</label>${seg([["dow.","any"],["tak",true],["nie",false]], SF.bufC)}</div></div>`;
  const advHtml = a => `<div class="advrow" data-a="${a.id}"><div class="ftop"><span>${a.label}</span><span style="display:flex;gap:4px;align-items:center">${seg([["OR","or"],["AND","and"]], SF.logic[a.id])}<button class="linkbtn" data-imp title="Wczytaj z .txt">📂</button></span></div>
    <div class="tagbox">${SF.adv[a.id].map(v=>`<span class="tagi">${esc(v)}<button data-rm="${esc(v)}">×</button></span>`).join("")}<input type="text" list="dl-${a.id}" placeholder="${a.kind==="pos"?"np. UB":a.kind==="ltct"?"np. Az":"np. AB"}"></div>
    <datalist id="dl-${a.id}">${advOptions(a).slice(0,600).map(o=>`<option value="${esc(o)}">`).join("")}</datalist></div>`;
  $("advEdge").innerHTML = ADV.filter(a=>a.side==="e").map(advHtml).join("");
  $("advCorner").innerHTML = ADV.filter(a=>a.side==="c").map(advHtml).join("");
  validateFilters();
}
function bindFilters(){
  const onSeg = (root, fn) => root.addEventListener("click", e=>{ const b=e.target.closest(".seg button"); if(!b) return; fn(b, JSON.parse(b.dataset.v)); });
  onSeg($("fAlgs"), (b,v)=>{ const f=b.closest("[data-f]"); if(f) SF.flt[f.dataset.f].mode=v; else SF.algsExt=v; renderFilters(); });
  onSeg($("fEdge"), (b,v)=>{ SF.flt[b.closest("[data-f]").dataset.f].mode=v; renderFilters(); });
  onSeg($("fCorner"), (b,v)=>{ SF.flt[b.closest("[data-f]").dataset.f].mode=v; renderFilters(); });
  onSeg($("fOther"), (b,v)=>{ SF[b.closest("[data-o]").dataset.o]=v; renderFilters(); });
  for(const id of ["fAlgs","fEdge","fCorner"]) $(id).addEventListener("input", e=>{ const i=e.target; if(!i.dataset.k) return; SF.flt[i.closest("[data-f]").dataset.f][i.dataset.k] = i.value===""?"":+i.value; validateFilters(); });
  for(const id of ["advEdge","advCorner"]){
    const root=$(id);
    onSeg(root, (b,v)=>{ SF.logic[b.closest("[data-a]").dataset.a]=v; renderFilters(); });
    root.addEventListener("click", e=>{ const rm=e.target.closest("[data-rm]"); if(rm){ const a=rm.closest("[data-a]").dataset.a; SF.adv[a]=SF.adv[a].filter(x=>x!==rm.dataset.rm); renderFilters(); return; }
      const im=e.target.closest("[data-imp]"); if(im){ tagImportTarget=im.closest("[data-a]").dataset.a; $("tagFile").value=""; $("tagFile").click(); return; }
      const box=e.target.closest(".tagbox"); if(box) box.querySelector("input").focus(); });
    const addFrom = inp => { const id2=inp.closest("[data-a]").dataset.a, a=ADV.find(x=>x.id===id2); const vals=inp.value.split(/[\s,;]+/).filter(Boolean); let bad=0;
      for(const raw of vals){ const v=normTag(a, raw); if(!v){ bad++; continue; } if(!SF.adv[id2].includes(v)) SF.adv[id2].push(v); }
      if(bad) toast(`Pominięto ${bad} nieznanych wartości`); renderFilters(); const n=$(id).querySelector(`[data-a="${id2}"] input`); n && n.focus(); };
    root.addEventListener("keydown", e=>{ if(e.target.tagName!=="INPUT") return; if(e.key==="Enter"){ e.preventDefault(); addFrom(e.target); }
      else if(e.key==="Backspace" && !e.target.value){ const a=e.target.closest("[data-a]").dataset.a; SF.adv[a].pop(); renderFilters(); const n=$(id).querySelector(`[data-a="${a}"] input`); n && n.focus(); } });
    root.addEventListener("change", e=>{ if(e.target.tagName==="INPUT" && e.target.value && normTag(ADV.find(x=>x.id===e.target.closest("[data-a]").dataset.a), e.target.value)) addFrom(e.target); });
  }
}
let tagImportTarget=null;
function filtersToSpec(){
  const filters={};
  for(const f of FILTERS){ const s=SF.flt[f.id];
    if(s.mode==="any") filters[f.id]=null;
    else if(s.mode==="exact") filters[f.id]= s.exact===""?null:{exact:+s.exact};
    else filters[f.id]={min: s.min===""?null:+s.min, max: s.max===""?null:+s.max}; }
  // litery użytkownika -> wewnętrzny schemat silnika
  const m = schemeMaps(state.scheme, INTERNAL_SCHEME);
  const tr = (a, v) => a.kind==="pairE" ? [...v].map(m.e).join("") : a.kind==="pairC" ? [...v].map(m.c).join("") : a.kind==="ltct" ? m.c(v[0]) + m.c(v[1].toUpperCase()).toLowerCase() : v;
  const adv={};
  for(const a of ADV){ adv[a.k]=SF.adv[a.id].map(v=>tr(a,v)); adv[a.k+"_logic"]=SF.logic[a.id]; }
  adv.buffer_edge = SF.bufE==="any"?null:SF.bufE; adv.buffer_corner = SF.bufC==="any"?null:SF.bufC;
  return {filters, algsExt: SF.algsExt, parity: SF.parity==="any"?null:SF.parity, float: SF.float==="any"?null:SF.float, floatE: SF.floatE==="any"?null:SF.floatE, adv};
}
function getConflict(){
  const cs=SF.flt.corners; let ex=null, lo=null, hi=null;
  if(cs.mode==="exact" && cs.exact!=="") ex=+cs.exact;
  if(cs.mode==="range"){ if(cs.min!=="") lo=+cs.min; if(cs.max!=="") hi=+cs.max; }
  if(SF.parity===true){ if(ex!==null && ex%2===0) return `Parity = tak wymaga nieparzystej liczby targetów rogów, a ustawiono ${ex}.`;
    if(lo!==null && hi!==null && lo===hi && lo%2===0) return `Parity = tak wymaga nieparzystej liczby targetów rogów.`; if(hi===0) return "Parity = tak: targety rogów nie mogą być 0."; }
  if(SF.parity===false){ if(ex!==null && ex%2===1) return `Parity = nie wymaga parzystej liczby targetów rogów, a ustawiono ${ex}.`;
    if(lo!==null && hi!==null && lo===hi && lo%2===1) return `Parity = nie wymaga parzystej liczby targetów rogów.`; }
  return null;
}
function validateFilters(){ const c=getConflict(); $("fConflict").textContent = c ? "⚠ "+c : ""; $("sGo").disabled=!!c; $("sUse").disabled=!!c; }
function collectPreset(name){ // zgodny z presetami BLD Scramble Generatora
  const filters={}; FILTERS.forEach(f=>{ filters[f.id]={...SF.flt[f.id]}; });
  const adv={}; ADV.forEach(a=>adv[a.id]=[...SF.adv[a.id]]);
  return {name, filters, algsExt:SF.algsExt, parity:SF.parity, nScrambles:$("sN").value, adv, logic:{...SF.logic}, advOpen:$("advBox").open, bufferEdge:SF.bufE, bufferCorner:SF.bufC, floatFilter:SF.float, floatFilterE:SF.floatE, scheme: state.scheme};
}
function applyPreset(d){
  sfReset();
  for(const f of FILTERS){ const s=(d.filters||{})[f.id]; if(s) SF.flt[f.id]={mode:s.mode||"any", exact:s.exact??"", min:s.min??"", max:s.max??""}; }
  SF.algsExt = !!d.algsExt; SF.parity = d.parity ?? "any"; SF.float = d.floatFilter ?? "any"; SF.floatE = d.floatFilterE ?? "any"; SF.bufE = d.bufferEdge ?? "any"; SF.bufC = d.bufferCorner ?? "any";
  for(const a of ADV){ const vals=(d.adv||{})[a.id]||[]; SF.adv[a.id]=vals.map(v=>normTag(a,String(v))).filter(Boolean); if(d.logic && d.logic[a.id]) SF.logic[a.id]=d.logic[a.id]; }
  if(d.nScrambles) $("sN").value=d.nScrambles;
  if(d.advOpen) $("advBox").open=true;
  renderFilters();
}
function scrCard(it, i){
  const x=it.x, g=uf(featOf(it.scramble));
  const tags = x ? [...(x.algs ? [`algi ${x.algs.basic} (rozsz. ${x.algs.ext})`] : []), `K: ${x.edges}`, `R: ${x.corners}`, `flip ${x.flips} / twist ${x.twists}`, `cb ${x.breaks_e}/${x.breaks_c}`, `float ${x.floats_e||0}/${x.floats_c||0}`, `ułożone ${x.solved_e}/${x.solved_c}`, x.parity?(x.parity_buffer?"PARITY "+x.parity_buffer:"parity"):"bez parity"] : [];
  if(x && x.buf_info && x.buf_info.memoswap) tags.push("memoswap "+x.buf_info.memoswap);
  let ltct=""; if(x && x.ltct.length){ const m=schemeMaps(INTERNAL_SCHEME, state.scheme); ltct = x.ltct.map(c=>m.c(c[0])+m.c(c[1].toUpperCase()).toLowerCase()).join(" "); tags.push("LTCT "+ltct); }
  return `<div class="scard"><div><div class="s">${i+1}. ${esc(it.scramble)}</div><div class="meta">${howHtml(it.how)}${tags.map(t=>`<span class="tag">${esc(t)}</span>`).join("")}</div>${bufPanel(x)}
    ${g&&g.ok?`<div class="small muted" style="margin-top:4px">memo: ${esc(g.edge_pairs.join(" "))} <span class="muted">|</span> ${esc(g.corner_pairs.join(" "))}</div>`:""}</div>
    <div><button data-copy="${i}">kopiuj</button></div></div>`;
}
function bufPanel(x){
  if(!x || !x.buf_info) return "";
  const m=schemeMaps(INTERNAL_SCHEME, state.scheme), bi=x.buf_info;
  const sec = (label, items, t) => { if(!items.length) return "";
    return `<div class="bl">${label}</div>` + items.map(sc=>{ const L=sc.letters||[], lets=L.map(c=>m[t](c)).join(""), tg=L.length;
      const st = sc.status==="ulozony" ? "<span class='ok'>ułożony</span>" : sc.twisted ? "<span class='no' title='bufor obrócony w miejscu: cykl musi zacząć się od niego'>obrócony</span>" : "";
      return `<div>${sc.buffer} ${st} ${lets?`<span class="ok">${esc(lets)}</span> <span title="liczba targetów z tego bufora">(${tg})</span>`:""}${sc.parity?` <b class="parb">PARITY ${sc.buffer}</b>`:""}</div>`; }).join(""); };
  const h = sec("Rogi", bi.corners||[], "c") + sec("Krawędzie", bi.edges||[], "e") + (bi.memoswap?`<div class="muted small">memoswap krawędzi: ${esc(bi.memoswap)}</div>`:"");
  return h ? `<div class="bufp">${h}</div>` : "";
}
function runScrList(){
  if(SF.job){ cancelJob(SF.job); SF.job=null; }
  const n=Math.max(1,Math.min(500, +$("sN").value||10)), spec=filtersToSpec(), active=BLD.specActive(spec);
  SF.results=[]; $("sRes").innerHTML=""; $("sBar").classList.remove("hidden"); $("sBar").firstElementChild.style.width="0%";
  ["sCopy","sTxt","sTrain"].forEach(id=>$(id).classList.add("hidden")); $("sCancel").classList.remove("hidden");
  const t0=Date.now();
  const upd = job => { $("sCount").textContent = `${SF.results.length}/${n} scrambli · sprawdzono ${job.tries.toLocaleString("pl-PL")} stanów${active&&job.tries&&!job.built?` · trafienia ${(100*SF.results.length/job.tries).toFixed(2)}%`:""}${job.chance?" · "+chanceText(job):""}`; $("sBar").firstElementChild.style.width=Math.round(100*SF.results.length/n)+"%"; };
  SF.job = genJob({count:n, spec: active?spec:null, rot:$("sRot").checked, withInfo:true, maxTries: Math.max(200000, n*50000),
    onItems: (items, job) => { for(const it of items){ SF.results.push(it); $("sRes").insertAdjacentHTML("beforeend", scrCard(it, SF.results.length-1)); } upd(job); },
    onProgress: upd,
    onDone: job => { SF.job=null; upd(job); $("sCancel").classList.add("hidden"); if(SF.results.length) ["sCopy","sTxt","sTrain"].forEach(id=>$(id).classList.remove("hidden"));
      $("sCount").textContent += ` · ${((Date.now()-t0)/1000).toFixed(1)} s` + (job.impossible?" · filtr jest sprzeczny: taki scramble nie istnieje":SF.results.length<n?" · limit prób — złagodź filtry":""); $("sBar").classList.add("hidden"); }});
  if(!G.ready) $("sCount").textContent="Ładowanie generatora…";
}
/** Włącza w timerze filtry ustawione teraz w Scramblerze albo je wyłącza; false = nic się nie zmieniło. */
function setTimerFilter(on){
  if(on){
    const spec=filtersToSpec(), bad=getConflict();
    if(bad || !BLD.specActive(spec)){ toast(bad || "Najpierw ustaw jakiś filtr w zakładce Scrambler."); return false; }
    if(isM(cur()) && !dropSetOk()) return false;
    SET.filterSpec=spec; SET.filterUi=collectPreset("timer");
  } else if(isM(cur()) && !dropSetOk()) return false;
  SET.filterOn=on; saveSet(); renewScrambles();
  renderScrUseNote(); return true;
}
/** po zmianie filtra albo orientacji: nowe scramble w timerze; rozpoczęty trening z listy zostaje na swoim scramblu */
function renewScrambles(){
  TS.pool=[];
  if(!TS.train) TS.scr=null;
  if(isM(cur())){ refill(); newMbldSet(); }
  else if(TS.scr){ refill(); renderScramble(); }
  else nextScramble();
}
/** losowa orientacja: jedno ustawienie dla listy w Scramblerze, timera 3BLD i MBLD (checkbox w Scramblerze = pole w Ustawieniach) */
function setRotation(on){
  if(on!==SET.rot && (!isM(cur()) || dropSetOk())){ SET.rot=on; saveSet(); renewScrambles(); }
  $("sRot").checked=SET.rot; $("setRot").value=SET.rot?"1":"0";
}
/** krótki opis filtra aktywnego w timerze; mbld = bez warunków pomijanych w MBLD */
function filterText(mbld){
  const u=SET.filterUi; if(!filterActive() || !u) return "";
  const out=[], yes=v=>v===true?"tak":v===false?"nie":v;
  for(const f of FILTERS){ const x=(u.filters||{})[f.id]; if(!x || x.mode==="any" || (mbld && BLD.MBLD_SKIP.includes(f.id))) continue;
    const side=FILTERS_EDGE.includes(f) ? " kr." : FILTERS_CORNER.includes(f) ? " rogów" : "", has=v=>v!=null && v!=="";
    const val=x.mode==="exact" ? (has(x.exact)?x.exact:"") : has(x.min)&&has(x.max) ? `${x.min}–${x.max}` : has(x.min) ? `min. ${x.min}` : has(x.max) ? `maks. ${x.max}` : "";
    if(val!=="") out.push(`${f.label}${side}: ${val}`); }
  for(const [k,l] of [["parity","Parity"],["floatFilterE","Float kr."],["floatFilter","Float rogów"],["bufferEdge","Bufor kr."],["bufferCorner","Bufor rogów"]]) if(!(mbld && k.startsWith("float")) && u[k]!=null && u[k]!=="any") out.push(`${l}: ${yes(u[k])}`);
  for(const a of ADV){ const v=(u.adv||{})[a.id]||[]; if(v.length) out.push(`${a.label}: ${v.slice(0,6).join(", ")}${v.length>6?` i ${v.length-6} więcej`:""}`); }
  return out.join(" · ");
}
function renderScrUseNote(){
  const on=filterActive();
  $("sUse").textContent = on ? "Wyłącz filtr w timerze" : "Użyj filtra w timerze";
  $("sUse").classList.toggle("primary", on);
  $("sUseNote").textContent = on ? "Filtr jest aktywny w timerze (3BLD i MBLD): każdy kolejny scramble spełnia filtry zapisane w chwili włączenia. W sesjach MBLD liczy się memo z multi (weak swap, bez floatów), a warunki na floaty i dodatkowe bufory są pomijane. Lista poniżej liczy jak w 3BLD. Żeby zmienić filtr, wyłącz i włącz go ponownie." : "";
}

/* ===================== widoki ===================== */
function showView(v){
  VIEW=v;
  document.querySelectorAll("#nav button").forEach(b=>b.classList.toggle("on", b.dataset.view===v));
  for(const id of ["timer","ana","scr","set"]) $("view-"+id).classList.toggle("hidden", id!==v);
  if(v==="ana"){ const c=cur(); $("anaSwitchNote").textContent = `bieżąca sesja: ${c.name} (${EV[c.event]})`; refreshAna(); }
  if(v==="timer") renderAllTimer();
  if(v==="scr"){ renderFilters(); renderScrUseNote(); }
  if(v==="set"){ renderSettings(); renderDeepStats(); }
}
function applyLook(){
  const r=document.documentElement.style;
  const set=(k,v)=>{ if(v) r.setProperty(k,v); else r.removeProperty(k); };
  set("--ui-font", SET.uiFont); set("--timer-font", SET.timerFont); set("--timer-size", SET.timerSize); set("--scr-font", SET.scrFont); set("--scr-size", SET.scrSize);
}
function applySwap(){   // zmiana memoswapu = inne memo krawędzi przy parity: przelicz cechy
  BLD.setOptions({swap:SET.swap}); fCache.clear();
  for(const o of anaObjs.values()){ o.pyHash=null; o.f=null; }
  anaDataDirty=true; toast("Memoswap zmieniony — memo i analiza przeliczą się");
}
function renderDnfSet(){
  $("dnfList").innerHTML = DNF_BASE.map(r=>`<span class="dnfchip base">${esc(r[1])}</span>`).join("")
    + (SET.dnfCustom||[]).map(c=>`<span class="dnfchip">${esc(c.l)}<button data-dnfdel="${c.k}" title="Usuń kategorię">✕</button></span>`).join("")
    + `<span class="dnfchip base">Inne</span>`;
}
function renderSettings(){ renderDnfSet(); for(const b of ["UFR","UFL","UBR","UBL"]) $("sw"+b).value = SET.swap[b]||"";
  $("setTheme").value=document.documentElement.dataset.theme||"dim"; $("setAskMemo").checked=!!SET.askMemo; $("setAskMemoM").checked=!!SET.askMemoM; $("setShowImp").checked=!!SET.showImported;
  $("setUiFont").value=SET.uiFont; $("setTimerFont").value=SET.timerFont; $("setTimerSize").value=SET.timerSize; $("setScrFont").value=SET.scrFont; $("setScrSize").value=SET.scrSize;
  $("setHold").value=SET.hold; $("setUpdate").value=SET.update; $("setSplit").value=SET.split?"1":"0"; $("setHide").value=SET.hideUi?"1":"0"; $("setRot").value=SET.rot?"1":"0"; $("setReveal").value=SET.reveal?"1":"0"; $("setPostDlg").value=SET.postDlg?"1":"0"; $("setPrep").value=SET.mbldPrep?"1":"0"; $("setStage").value=SET.mbldStage?"1":"0"; renderPalaceInfo(); $("setShowNet").value=SET.showNet?"1":"0"; $("setShowHist").value=SET.showHist?"1":"0";
}
function bindSettings(){
  const on=(id,fn)=>$(id).addEventListener("change", ()=>{ fn($(id).value); saveSet(); });
  on("setHold", v=>SET.hold=Math.max(0,Math.min(2,+v||0)));
  on("setUpdate", v=>SET.update=v);
  on("setSplit", v=>SET.split=v==="1");
  on("setHide", v=>SET.hideUi=v==="1");
  on("setRot", v=>setRotation(v==="1"));
  $("sRot").addEventListener("change", ()=>setRotation($("sRot").checked));
  on("setReveal", v=>{ SET.reveal=v==="1"; renderLast(); });
  on("setPostDlg", v=>SET.postDlg=v==="1"); on("setPrep", v=>SET.mbldPrep=v==="1"); on("setStage", v=>SET.mbldStage=v==="1");
  on("setShowNet", v=>{ SET.showNet=v==="1"; applyWidgets(); }); on("setShowHist", v=>{ SET.showHist=v==="1"; applyWidgets(); });
  $("tWidgets").addEventListener("click", e=>{ const b=e.target.closest("[data-wx]"); if(!b) return; SET[b.dataset.wx]=false; saveSet(); applyWidgets(); toast("Ukryto — przywrócisz w Ustawieniach → Timer"); });
  applyWidgets();
  on("setUiFont", v=>{ SET.uiFont=v; applyLook(); }); on("setTimerFont", v=>{ SET.timerFont=v; applyLook(); }); on("setTimerSize", v=>{ SET.timerSize=v; applyLook(); });
  on("setScrFont", v=>{ SET.scrFont=v; applyLook(); }); on("setScrSize", v=>{ SET.scrSize=v; applyLook(); });
  $("setAskMemo").addEventListener("change", ()=>{ SET.askMemo=$("setAskMemo").checked; saveSet(); });
  $("setAskMemoM").addEventListener("change", ()=>{ SET.askMemoM=$("setAskMemoM").checked; saveSet(); });
  const addDnf=()=>{ const i=$("dnfNew"), l=i.value.trim().slice(0,30); if(!l) return;
    SET.dnfCustom=SET.dnfCustom||[];
    if(dnfReasons().some(r=>r[1].toLowerCase()===l.toLowerCase())){ toast("Taka kategoria już jest"); return; }
    SET.dnfCustom.push({k:"c_"+uid(), l}); saveSet(); i.value=""; renderDnfSet(); };
  for(const b of ["UFR","UFL","UBR","UBL"]) $("sw"+b).addEventListener("change", ()=>{ SET.swap[b]=$("sw"+b).value; saveSet(); applySwap(); });
  $("dnfAdd").onclick=addDnf; $("dnfNew").addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); addDnf(); } });
  $("dnfList").onclick=e=>{ const b=e.target.closest("[data-dnfdel]"); if(!b) return; SET.dnfCustom=(SET.dnfCustom||[]).filter(c=>c.k!==b.dataset.dnfdel); saveSet(); renderDnfSet(); };
  $("setShowImp").addEventListener("change", ()=>{ SET.showImported=$("setShowImp").checked; saveSet(); renderSessSel(); });
  $("setTheme").addEventListener("change", ()=>{ const th=$("theme"); th.value=$("setTheme").value; th.dispatchEvent(new Event("change")); });
  $("theme").addEventListener("change", ()=>{ $("setTheme").value=$("theme").value; });
  $("setSub").onclick=e=>{ const b=e.target.closest("button[data-sp]"); if(!b) return; document.querySelectorAll("#setSub button").forEach(x=>x.classList.toggle("on", x===b));
    $("sp-gen").classList.toggle("hidden", b.dataset.sp!=="gen"); $("sp-deep").classList.toggle("hidden", b.dataset.sp!=="deep"); if(b.dataset.sp==="deep") renderDeepStats(); };
  $("dImport").onclick=()=>{ $("impFile").value=""; $("impFile").click(); };
  $("impFile").onchange=()=>{ const f=[...$("impFile").files]; if(f.length) importFiles(f); };
  $("dExportCs").onclick=()=>download(`bld_timer_cstimer_${stamp()}.txt`, exportCs(DB.sessions));
  $("dExportJson").onclick=()=>download(`bld_timer_kopia_${stamp()}.json`, exportOwn(DB.sessions), "application/json");
  $("dClear").onclick=()=>{ if(!confirm("Usunąć WSZYSTKIE sesje i ułożenia z tej przeglądarki? Tego nie da się cofnąć.")) return; if(!confirm("Na pewno? Najpierw zrób kopię (przyciski obok).")) return;
    DB={v:1, sessions:[], cur:null, folders:[], pins:[], layouts:[], palace:null}; DB.sessions.push(newSession("3BLD","333ni")); DB.sessions.push(newSession("MBLD","333mbf")); DB.cur=DB.sessions[0].id; saveDB(true); anaMark(); switchSession(DB.cur); renderPalaceInfo(); toast("Dane usunięte"); };
}

/* ===================== start ===================== */
async function boot(){
  await loadAll();
  await anaInit();
  applyLook(); renderSettings(); bindSettings(); bindInput(); bindFilters();
  if(SET.filterUi) try{ applyPreset(SET.filterUi); }catch(e){}
  $("sRot").checked = SET.rot;
  $("nav").onclick = e => { const b=e.target.closest("button[data-view]"); if(b) showView(b.dataset.view); };
  document.querySelectorAll("[data-anatab]").forEach(b=>b.onclick=()=>setAnaTab(b.dataset.anatab));
  ["mScope","mFrom","mTo"].forEach(id=>$(id).addEventListener("change", renderMbld));
  $("anaScopeCur").onclick=()=>anaScope("cur"); $("anaScopeAll").onclick=()=>anaScope("all"); $("anaScopeTest").onclick=()=>anaScope("test");
  $("anaImport").onclick=()=>{ $("impFile").value=""; $("impFile").click(); };
  $("genTrain").onclick=()=>{ const list=gen.results.map(a=>a.scramble); if(!list.length) return; const d=$("genDlg"); d.close?d.close():d.removeAttribute("open"); startTraining(list, "segmenty "+gen.plan.map(p=>"S"+p.leaf.leaf).join("+")); };
  // po zmianie schematu oznaczeń odśwież widoki timera i scramblera
  $("schemeApply").addEventListener("click", ()=>setTimeout(()=>{ renderLast(); renderFilters(); }, 0));
  // sesje
  bindPanel(); bindPrep(); bindScrPanel();
  $("evBar").onclick = e => { const b=e.target.closest("button[data-ev]"); if(b && !b.disabled) switchEvent(b.dataset.ev); };
  $("sessNew").onclick = () => createSession(isM(cur())?"333mbf":"333ni");
  $("sessMore").onclick = () => { $("sessOpts").classList.toggle("hidden"); renderSessOpts(); };
  $("sessRename").onclick = () => { const s=cur(), n=$("sessName").value.trim(); if(n){ s.name=n; saveDB(); anaMark(); renderSide(); toast("Zmieniono nazwę"); } };
  $("sessDel").onclick = () => { const s=cur(); if(!confirm(`Usunąć sesję „${s.name}” (${s.solves.length} wyników)? Tego nie da się cofnąć.`)) return;
    DB.sessions=DB.sessions.filter(x=>x!==s); DB.pins=DB.pins.filter(x=>x!==s.id); if(!DB.sessions.length) DB.sessions.push(newSession("3BLD","333ni"));
    const same=DB.sessions.filter(x=>x.event===s.event && sessShown(x)), next=same.filter(x=>fidOf(x)===fidOf(s)).pop() || same.pop() || DB.sessions[0]; // ostatnia z tego samego folderu
    saveDB(); anaMark(); switchSession(next.id); $("sessOpts").classList.add("hidden"); };
  $("sessExport").onclick = () => { const s=cur(); download(`${s.name.replace(/[^\w\-]+/g,"_")}_${stamp()}.txt`, exportCs([s])); };
  $("addManual").onclick = addManual;
  // scramble
  $("scrNext").onclick = () => nextScramble();
  $("scrPrev").onclick = () => prevScramble();
  $("scrEdit").onclick = editScramble;
  $("scrCopy").onclick = async () => { if(TS.scr){ await copyText(TS.scr.s); toast("Skopiowano scramble"); } };
  $("mbldN").addEventListener("change", ()=>{ const s=cur(); MB.setCount(planOf(s), DB.palace, +$("mbldN").value); syncSet(); });
  $("sessKind").onchange = () => { const s=cur(), k=$("sessKind").value;
    if(k==="single" && s.solves.some(x=>(x.n||(x.s||[]).length)!==1)){ toast("Ta sesja ma próby na więcej kostek, więc nie może być typu Single"); renderSessOpts(); return; }
    if(k) s.opts.kind=k; else delete s.opts.kind; syncSet(); renderAllTimer(); };
  $("mbldPrep").onclick = ()=>openPrep();
  $("mbldShow").onclick = openScrPanel;
  $("mbldNew").onclick = () => { if(dropSetOk()) newMbldSet(); };
  // scrambler
  $("sGo").onclick = runScrList;
  $("sCancel").onclick = () => { cancelJob(SF.job); SF.job=null; $("sCancel").classList.add("hidden"); $("sBar").classList.add("hidden"); if(SF.results.length) ["sCopy","sTxt","sTrain"].forEach(id=>$(id).classList.remove("hidden")); };
  $("sCopy").onclick = async () => { await copyText(SF.results.map(r=>r.scramble).join("\n")); toast("Skopiowano"); };
  $("sTxt").onclick = () => download(`bld_scrambles_${stamp()}.txt`, SF.results.map(r=>r.scramble).join("\n")+"\n");
  $("sTrain").onclick = () => startTraining(SF.results.map(r=>({s:r.scramble, how:r.how})), "lista ze Scramblera");
  $("sRes").addEventListener("click", async e=>{ const b=e.target.closest("[data-copy]"); if(!b) return; await copyText(SF.results[+b.dataset.copy].scramble); b.textContent="✓"; setTimeout(()=>b.textContent="kopiuj",1200); });
  $("sUse").onclick = () => { if(setTimerFilter(!filterActive())) toast(SET.filterOn?"Filtr włączony w timerze":"Filtr w timerze wyłączony"); };
  $("pReset").onclick = () => { sfReset(); renderFilters(); };
  $("pSave").onclick = () => { const name=prompt("Nazwa presetu:", "preset"); if(name==null) return; download((name.replace(/[^a-z0-9_\-]/gi,"_")||"preset")+".json", JSON.stringify(collectPreset(name),null,2), "application/json"); };
  $("pLoad").onclick = () => { $("presetFile").value=""; $("presetFile").click(); };
  $("presetFile").onchange = async () => { const f=$("presetFile").files[0]; if(!f) return; try{ applyPreset(JSON.parse(await f.text())); toast("Wczytano preset "+f.name); }catch(e){ toast("Nieprawidłowy plik presetu"); } };
  $("tagFile").onchange = async () => { const f=$("tagFile").files[0]; if(!f||!tagImportTarget) return; const a=ADV.find(x=>x.id===tagImportTarget); let add=0, bad=0;
    for(const line of (await f.text()).split(/\r?\n/)){ const v=normTag(a, line); if(!line.trim()) continue; if(!v){ bad++; continue; } if(!SF.adv[a.id].includes(v)){ SF.adv[a.id].push(v); add++; } }
    renderFilters(); toast(`Dodano ${add}${bad?`, pominięto ${bad} nieznanych`:""}`); };
  startWorker();
  renderAllTimer();
  if(!isM(cur())) refill(); else syncSet();
}
window.BLDTimer = {get DB(){return DB;}, get SET(){return SET;}, TS, TM, G, featOf, fmt, importFiles, exportCs, exportOwn, anaSync, showView, startTraining, mbldRes};
boot().catch(e=>{ console.error(e); alert("Błąd startu: "+e.message); });
})();
