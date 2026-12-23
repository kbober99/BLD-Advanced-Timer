/* ===== Generator scrambli (random-state, Kociemba z cubejs) + filtry scramblera =====
   Ten sam kod działa w Web Workerze (domyślnie) i awaryjnie w wątku głównym. */
var GenCore = (function(){
  "use strict";
  // sufiksy orientacji jak w scramblach WCA dla BLD; SUFFIX_EQ = równoważny stan po powrocie do biało-zielonej orientacji
  const SUFFIXES = ["","Uw","Uw2","Uw'","Rw","Rw Uw","Rw Uw2","Rw Uw'","Rw2","Rw2 Uw","Rw2 Uw2","Rw2 Uw'","Rw'","Rw' Uw","Rw' Uw2","Rw' Uw'","Fw","Fw Uw","Fw Uw2","Fw Uw'","Fw'","Fw' Uw","Fw' Uw2","Fw' Uw'"];
  const SUFFIX_EQ = {"Uw":"D","Uw2":"D2","Uw'":"D'","Rw":"L","Rw Uw":"L B","Rw Uw2":"L B2","Rw Uw'":"L B'","Rw2":"L2","Rw2 Uw":"L2 U","Rw2 Uw2":"L2 U2","Rw2 Uw'":"L2 U'","Rw'":"L'","Rw' Uw":"L' F","Rw' Uw2":"L' F2","Rw' Uw'":"L' F'","Fw":"B","Fw Uw":"B R","Fw Uw2":"B R2","Fw Uw'":"B R'","Fw'":"B'","Fw' Uw":"B' L","Fw' Uw2":"B' L2","Fw' Uw'":"B' L'"};
  let ready = false;
  function init(){ if(!ready){ Cube.initSolver(); ready = true; } }
  /** jeden kandydat: losowy stan (+ sufiks); zwraca {Y, suf, st} */
  function candidate(rot){
    const Y = Cube.random(), suf = rot ? SUFFIXES[Math.floor(Math.random()*SUFFIXES.length)] : "";
    const Z = Y.clone(); if(suf) Z.move(SUFFIX_EQ[suf]);
    return {Y, suf, st: BLD.stickersFromFacelets(Z.asString())};
  }
  function solveToScramble(c){ return (Cube.inverse(c.Y.solve()) + (c.suf ? " "+c.suf : "")).trim(); }
  /* Rzadkie filtry: po SEARCH_MISSES nietrafionych stanach z rzędu przestajemy losować do skutku i budujemy stan
     od razu pod filtr (builder.js). Rozkład scrambli jest ten sam, zmienia się tylko szybkość. */
  const SEARCH_MISSES = 5000, plans = new Map();
  const planKey = spec => JSON.stringify([spec, BLD.setOptions().swap]);
  function startBuilding(job){
    const k = planKey(job.spec);
    if(!plans.has(k)){ if(plans.size>=8) plans.delete(plans.keys().next().value); plans.set(k, Builder.plan(job.spec)); }
    job.plan = plans.get(k); job.chance = job.plan.p; job.chanceExact = job.plan.exact;
    if(!job.plan.p) job.impossible = true;
  }
  function build(job, budget){
    const out = [];
    for(let i=0; i<budget && job.found + out.length < job.count; i++){
      job.tries++; job.built = (job.built||0) + 1;
      const fl = Builder.attempt(job.plan); if(!fl) continue;
      const x = BLD.scramblerMatch(BLD.stickersFromFacelets(fl), job.spec); if(!x) continue;
      // Z = stan po powrocie do biało-zielonej orientacji; cofamy sufiks, żeby dostać stan dla solvera
      const Y = Cube.fromString(fl), suf = job.rot ? SUFFIXES[Math.floor(Math.random()*SUFFIXES.length)] : "";
      if(suf) Y.move(Cube.inverse(SUFFIX_EQ[suf]));
      out.push({scramble: solveToScramble({Y, suf}), x, how:"built"});
    }
    return out;
  }
  const finished = job => job.found >= job.count || job.tries >= job.maxTries || !!job.impossible;
  /** dane o postępie wysyłane do aplikacji */
  const stats = job => ({tries:job.tries, found:job.found, built:job.built||0, chance:job.chance, chanceExact:job.chanceExact, impossible:!!job.impossible});
  /** sprawdza do `budget` stanów; zwraca znalezione (how: "found" = wyszukany, "built" = założony) */
  function search(job, budget){
    if(!job.plan && job.spec && BLD.specActive(job.spec) && ((job.misses||0) >= SEARCH_MISSES || plans.has(planKey(job.spec)))) startBuilding(job);
    if(job.impossible) return [];
    if(job.plan) return build(job, budget);
    const out = [];
    const active = BLD.specActive(job.spec);
    for(let i=0; i<budget && job.found + out.length < job.count; i++){
      job.tries++;
      const c = candidate(job.rot);
      let x = null;
      if(active){ x = BLD.scramblerMatch(c.st, Object.assign({withBufInfo:true}, job.spec)); if(!x){ job.misses = (job.misses||0) + 1; continue; } job.misses = 0; }
      else if(job.withInfo){ x = BLD.scramblerMatch(c.st, {withBufInfo:true}); }
      out.push({scramble: solveToScramble(c), x, how: active ? "found" : ""});
    }
    return out;
  }
  return {init, search, finished, stats, candidate, solveToScramble, SUFFIXES};
})();

if(typeof WorkerGlobalScope !== "undefined" && typeof self !== "undefined" && self instanceof WorkerGlobalScope){
  const jobs = new Map();
  let running = false;
  const pump = () => {
    if(running) return; running = true;
    const step = () => {
      const job = [...jobs.values()][0];
      if(!job){ running = false; return; }
      const t0 = Date.now();
      try{
        while(Date.now()-t0 < 60 && !GenCore.finished(job)){
          const items = GenCore.search(job, 200);
          if(items.length){ job.found += items.length; postMessage({type:"items", id:job.id, items}); }
        }
      }catch(e){ postMessage({type:"error", id:job.id, error:String(e && e.message || e)}); jobs.delete(job.id); }
      if(jobs.has(job.id)){
        postMessage(Object.assign({type:"progress", id:job.id}, GenCore.stats(job)));
        if(GenCore.finished(job)){ postMessage(Object.assign({type:"done", id:job.id}, GenCore.stats(job))); jobs.delete(job.id); }
      }
      setTimeout(step, 0);
    };
    step();
  };
  self.onmessage = e => {
    const m = e.data;
    if(m.type === "init"){ const t=Date.now(); GenCore.init(); postMessage({type:"ready", ms:Date.now()-t}); }
    else if(m.type === "gen"){ GenCore.init(); if(m.opts) BLD.setOptions(m.opts); jobs.set(m.id, {id:m.id, count:m.count, spec:m.spec||null, rot:m.rot!==false, withInfo:!!m.withInfo, maxTries:m.maxTries||200000, tries:0, found:0}); pump(); }
    else if(m.type === "cancel"){ jobs.delete(m.id); }
  };
}
