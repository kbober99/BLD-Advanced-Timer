/* ===== Budowanie stanów kostki od razu pod filtr (dla rzadkich filtrów) =====
   Rogi i krawędzie rozkładamy na „układy”: które bufory leżą w którym cyklu, długości cykli, ich orientacja,
   ile klocków jest ułożonych i obróconych w miejscu. Układ wyznacza wszystkie cechy liczbowe memo, a liczbę stanów
   w każdym układzie da się policzyć dokładnie. Losujemy więc układ z wagą = liczba stanów, a potem równomiernie stan
   w tym układzie. Wynik ma taki sam rozkład jak „losuj do skutku”: każdy stan pasujący do filtra jest równie prawdopodobny.
   Warunki na konkretne klocki i pary (AND lub jedna wartość) są wstawiane z góry, reszta (listy OR, LTCT) sprawdzana po wylosowaniu.
   MBLD (spec.mbld): jedyne bufory to UF i UFR, a krawędzie losujemy w postaci po weak swapie. Klocek UR leży wtedy zawsze w cyklu UF
   i każda taka postać pochodzi z dokładnie dwóch ułożeń o przeciwnej parzystości, więc do każdych rogów pasuje jedno z nich. */
var Builder = (function(){
  "use strict";
  const GROUPS = BLD.GROUPS, cw = BLD.cw;
  const FACT = [1]; for(let i=1;i<=12;i++) FACT.push(FACT[i-1]*i);
  const C = (n,k) => k<0 || k>n || n<0 ? 0 : FACT[n]/FACT[k]/FACT[n-k];
  const falling = (n,k) => k<0 || k>n ? 0 : FACT[n]/FACT[n-k];
  const rnd = n => Math.floor(Math.random()*n);
  const shuffle = a => { for(let i=a.length-1;i>0;i--){ const j=rnd(i+1); [a[i],a[j]]=[a[j],a[i]]; } return a; };
  const side = (len, order, own) => ({t: len===2?'e':'c', len, ori:len, order, own,
    plain: Object.keys(GROUPS).filter(g=>g.length===len && !order.includes(g))});   // kolejność GROUPS = kolejność szukania celu włamania
  const SIDES = {
    e: side(2, BLD.EDGE_ORDER, {filters:['edges','flips','breaks_e','solved_e','floats_e','buf_tgt_uf','buf_tgt_ub','buf_tgt_ur','buf_tgt_ul'],
      spec:['floatE'], adv:['flipped_e','solved_e','memo_e','buffer_edge'], solved:'solved_e', turned:'flipped_e', memo:'memo_e', breaks:'breaks_e'}),
    c: side(3, BLD.CORNER_ORDER, {filters:['corners','twists','breaks_c','solved_c','floats_c','buf_tgt_ufr','buf_tgt_ufl','buf_tgt_ubr','buf_tgt_ubl','buf_alg_ufr','buf_alg_ufl','buf_alg_ubr','buf_alg_ubl'],
      spec:['parity','float'], adv:['twisted_c','solved_c','memo_c','memo_ltct','buffer_corner'], solved:'solved_c', turned:'twisted_c', memo:'memo_c', breaks:'breaks_c'}),
  };
  // MBLD: UR nie jest buforem, ale ma stałe miejsce w cyklu UF: układ pamięta numer targetu (u) i naklejkę (uo)
  SIDES.em = Object.assign(side(2, ['UF','UR'], Object.assign({}, SIDES.e.own, {adv:SIDES.e.own.adv.filter(k=>k!=='buffer_edge')})), {mbld:true, weak:true});
  SIDES.cm = Object.assign(side(3, ['UFR'], SIDES.c.own), {mbld:true});
  const UR = cw('UR');

  /* ---------- układy ---------- */
  /** układ = {blocks:[{bufs,n,o}], fx:[ułożone, obrócone…], cyc:[{l,o}], par}; bufs i bloki w kolejności buforów, cyc w kolejności najmniejszego klocka */
  function layouts(S){
    const out=[], N=S.plain.length, O=S.ori;
    const parts=[]; (function rec(i, p){ if(i===S.order.length){ parts.push(p.map(b=>b.slice())); return; }
      for(let k=0;k<p.length;k++){ p[k].push(S.order[i]); rec(i+1,p); p[k].pop(); } p.push([S.order[i]]); rec(i+1,p); p.pop(); })(0, []);
    const cycles=(left, sum, cyc, base)=>{
      if(!left){ if(sum%O===0) out.push(Object.assign({cyc:cyc.slice()}, base)); return; }
      for(let l=2;l<=left;l++) for(let o=0;o<O;o++){ cyc.push({l,o}); cycles(left-l, sum+o, cyc, base); cyc.pop(); } };
    const fixed=(i, left, sum, fx, blocks)=>{
      if(i===O){ cycles(left, sum, [], {blocks, fx:fx.slice()}); return; }
      for(let k=0;k<=left;k++){ fx.push(k); fixed(i+1, left-k, sum+i*k, fx, blocks); fx.pop(); } };
    for(const p of S.weak ? parts.filter(p=>p.length===1) : parts) (function rec(i, left, sum, bl){
      if(i===p.length){ fixed(0, left, sum, [], bl.slice()); return; }
      for(let n=0;n<=left;n++) for(let o=0;o<O;o++){ bl.push({bufs:p[i], n, o}); rec(i+1, left-n, sum+o, bl); bl.pop(); } })(0, N, 0, []);
    if(S.weak) for(const L of out.splice(0)) for(let u=0;u<=L.blocks[0].n;u++) for(let uo=0;uo<2;uo++) out.push(Object.assign({}, L, {u, uo}));
    for(const L of out) L.par = (L.blocks.reduce((a,b)=>a+b.bufs.length+b.n-1,0) + L.cyc.reduce((a,c)=>a+c.l-1,0))%2;
    return out;
  }
  /** liczba stanów układu; r = {solved:[], turned:[]} klocki o narzuconym miejscu, j = ile z „turned” ma orientację 1 (reszta 2) */
  function weight(S, L, r, j, pairs, place){
    const O=S.ori, fx=[L.fx[0]-r.solved.length, L.fx[1]-j]; if(O===3) fx.push(L.fx[2]-(r.turned.length-j));
    if(fx.some(x=>x<0)) return 0;
    let M=S.plain.length-r.solved.length-r.turned.length, w=C(r.turned.length, j);
    if(S.weak){
      const n=L.blocks[0].n; let k=n;   // k = miejsca w cyklu UF dla zwykłych klocków
      for(let i=0;i<pairs.length;i++) for(let h=0;h<2;h++){ const at=2*place[i]+h, s=pairs[i][h];
        if(at>n){ if(s!==UR[0]) return 0; }                      // dopisany target UR
        else if(at===L.u){ if(s!==UR[L.uo]) return 0; }
        else { if(UR.includes(s) || s==='UF' || s==='FU') return 0; k--; M--; } }
      w *= falling(M,k)*Math.pow(O,k); M-=k; if(!w) return 0;
    }
    const free=S.weak ? [] : L.blocks.map(b=>b.bufs.length+b.n-1), rb=L.blocks.map(b=>b.bufs.length-1);
    if(pairs.length && !S.weak){
      const slots=slotList(L);
      for(let i=0;i<pairs.length;i++) for(let h=0;h<2;h++){ const bi=slots[2*place[i]+h], g=BLD.GROUP_OF[pairs[i][h]];
        free[bi]--;
        if(S.order.includes(g)){ if(!L.blocks[bi].bufs.slice(1).includes(g)) return 0; rb[bi]--; } else M--; }
    }
    for(let i=0;i<free.length;i++){ const n=free[i]-rb[i]; w *= falling(free[i], rb[i])*falling(M, n)*Math.pow(O, free[i]); M-=n; if(!w) return 0; }
    for(const f of fx){ w*=C(M,f); M-=f; }
    for(const c of L.cyc){ w*=C(M-1,c.l-1)*FACT[c.l-1]*Math.pow(O,c.l-1); M-=c.l; }
    return w;
  }
  /** kolejne targety memo bez włamań -> numer bloku, z którego pochodzą */
  function slotList(L){ const s=[]; L.blocks.forEach((b,i)=>{ for(let k=1;k<b.bufs.length+b.n;k++) s.push(i); }); return s; }
  /** ile targetów ma memo bez włamań; w MBLD nieparzysta liczba jest dopełniana przez UR albo traci ostatni target UR */
  function slotCount(L){ const n=slotList(L).length; return L.u==null || n%2===0 ? n : L.u===n-1 ? n-1 : n+1; }
  const NOREQ = {solved:[], turned:[]};

  /** losowy stan z warstwy (układ + narzucone klocki i pary), równomiernie; zwraca mapę pozycja -> naklejka dla jednego typu klocków */
  function sample(S, t, req, pairs){
    const L=t.L, O=S.ori, home={};
    const put=(p, s)=>{ const a=cw(p), b=cw(s); for(let i=0;i<O;i++) home[a[i]]=b[i]; };
    const link=(first, rest, o)=>{ let p=first; for(const s of rest){ put(p,s); p=s; } put(p, cw(first)[o]); };
    const anyOf=g=>GROUPS[g][rnd(O)];
    const taken=new Set([...req.solved, ...req.turned]); for(const p of pairs) for(const s of p) taken.add(BLD.GROUP_OF[s]);
    const pool=shuffle(S.plain.filter(g=>!taken.has(g)));
    const slots=slotList(L), start=[]; let n=0; for(const b of L.blocks){ start.push(n); n+=b.bufs.length+b.n-1; }
    const seq=slots.map(()=>null);
    pairs.forEach((p,i)=>{ for(let h=0;h<2;h++) if(2*t.place[i]+h<seq.length) seq[2*t.place[i]+h]=p[h]; });
    if(S.weak){ seq[L.u]=UR[L.uo]; taken.add('UR'); }
    L.blocks.forEach((b,i)=>{
      const len=b.bufs.length+b.n-1, free=[]; for(let k=0;k<len;k++) if(!seq[start[i]+k]) free.push(start[i]+k);
      shuffle(free);
      for(const g of b.bufs.slice(1)) if(!taken.has(g)) seq[free.pop()]=anyOf(g);
      for(const k of free) seq[k]=anyOf(pool.pop());
      link(b.bufs[0], seq.slice(start[i], start[i]+len), b.o);
    });
    const turn=(g,o)=>link(g, [], o);
    req.solved.forEach(g=>turn(g,0)); shuffle(req.turned.slice()).forEach((g,i)=>turn(g, i<t.j?1:2));
    const left=[L.fx[0]-req.solved.length, L.fx[1]-t.j, (L.fx[2]||0)-(req.turned.length-t.j)];
    for(let o=0;o<O;o++) for(let k=0;k<left[o];k++) turn(pool.pop(), o);
    for(const c of L.cyc){
      let m=0; pool.forEach((g,i)=>{ if(S.plain.indexOf(g)<S.plain.indexOf(pool[m])) m=i; });
      const first=pool.splice(m,1)[0]; link(first, pool.splice(0,c.l-1).map(anyOf), c.o);
    }
    return home;
  }
  const SOLVED_HOME = {}; for(const k of BLD.KEYS) SOLVED_HOME[k]=k;
  /** cechy jednego typu klocków; drugi typ jest ułożony (krawędzie w postaci po memoswapie) */
  const sideFeatures = (home, mbld) => BLD.scramblerFeatures(BLD.stickersFromHome(Object.assign({}, SOLVED_HOME, home)), mbld);

  /** cechy liczbowe jednego typu klocków prosto z silnika memo: ten sam zestaw co scramblerFeatures, ale bez liter (szybciej) */
  function layoutFeatures(type, home){
    const S=SIDES[type], c=S.t==='c', m=S.weak ? BLD.memoWeak(home, false) : BLD.memoType(home, S.t, S.order, false), pl=BLD.inPlace(home, S.t, m.used), n=m.letters.length;
    if(m.tail==='flip') pl.turned.push('UR');
    const segs=m.segs.map(g=>({buffer:g.buffer, letters:g.letters.map(()=>'?'), solved:g.solved, twisted:g.twisted, parity:g.parity}));
    const fb=m.segs.slice(1).filter(g=>!g.solved||g.letters.length).map(g=>g.buffer), parity=c && n%2===1, bufs=a=>a.filter(g=>S.order.includes(g));
    return {edges:c?0:n, corners:c?n:0, flips:c?0:pl.turned.length, twists:c?pl.turned.length:0, breaks_e:c?0:m.breaks, breaks_c:c?m.breaks:0,
      solved_e:c?0:pl.solved.length, solved_c:c?pl.solved.length:0, parity, floats_e:c?0:m.floats, floats_c:c?m.floats:0, parity_buffer: parity?segs[segs.length-1].buffer:'',
      corner_floated:c&&m.floats>0, corner_float_buffers:c?fb:[], edge_floated:!c&&m.floats>0, edge_float_buffers:c?[]:fb, uf_solved:!c&&segs[0].solved, ufr_solved:c&&segs[0].solved, ltct:[],
      s:{edge_breaks:c?0:m.breaks, corner_breaks:c?m.breaks:0, edge_segments:c?[]:segs, corner_segments:c?segs:[], solved_groups:bufs(pl.solved), flipped_groups:bufs(pl.turned), edge_memo_pairs:[], corner_memo_pairs:[]}};
  }

  /* cechy układów liczy silnik memo na przykładowym stanie; pamiętamy je w skróconej postaci */
  const tables = {};
  function table(type){
    if(tables[type]) return tables[type];
    const S=SIDES[type], uniq=new Map(), base=new Map(), list=layouts(S);
    const turnedKey = S.t==='e'?'flips':'twists', solvedKey = S.t==='e'?'solved_e':'solved_c';
    for(const L of list){
      // układy różniące się tylko podziałem „ułożone / obrócone w miejscu” mają to samo memo: wystarczy przesunąć dwa liczniki
      const id=L.blocks.map(b=>b.bufs.join('')+b.n+'.'+b.o).join()+'|'+L.cyc.map(c=>c.l+'.'+c.o).join()+(S.weak ? '|'+(L.u===L.blocks[0].n ? L.uo : 'x') : ''), turned=L.fx.slice(1).reduce((a,b)=>a+b,0), b0=base.get(id);
      if(b0){
        const dt=turned-b0.turned, k=b0.key+'|'+dt;
        if(!uniq.has(k)) uniq.set(k, Object.assign({}, b0.x, {[turnedKey]:b0.x[turnedKey]+dt, [solvedKey]:b0.x[solvedKey]-dt}));
        L.x=uniq.get(k); continue;
      }
      const x=layoutFeatures(type, sample(S, {L, j:0}, NOREQ, [])), key=JSON.stringify(x);
      if(!uniq.has(key)) uniq.set(key, x); L.x=uniq.get(key);
      base.set(id, {x:L.x, key, turned});
    }
    return tables[type]=list;
  }

  /* ---------- filtr -> plan losowania ---------- */
  function pick(o, keys){ const r={}; for(const k of keys) if(o && o[k]!=null) r[k]=o[k]; return r; }
  function sidePlan(type, spec){
    const S=SIDES[type], own=S.own, adv=spec.adv||{}, lst=k=>[...new Set(adv[k]||[])];
    const part=Object.assign({filters:pick(spec.filters, own.filters), adv:pick(adv, own.adv.concat(own.adv.map(k=>k+'_logic')))}, pick(spec, own.spec));
    const forced=k=>lst(k).length===1 || adv[k+'_logic']==='and' ? lst(k) : [];
    const ltct = S.t==='c' && lst('memo_ltct').length>0;
    // liczby sprawdzamy na układach; pary memo i LTCT wymuszają brak włamań (jak w scramblerMatch)
    const num={filters:Object.assign({}, part.filters), parity:part.parity, float:part.float, floatE:part.floatE, adv:pick(adv, ['buffer_edge','buffer_corner'].filter(k=>own.adv.includes(k)))};
    if(lst(own.memo).length || ltct) num.filters[own.breaks]={exact:0};
    const solved=forced(own.solved), turned=forced(own.turned), pairs=forced(own.memo).map(p=>[...p].map(l=>BLD.BY_LETTER[S.t][l]));
    const isBuf=g=>S.order.includes(g), req={solved:solved.filter(g=>!isBuf(g)), turned:turned.filter(g=>!isBuf(g))};
    const labelled=[...req.solved, ...req.turned, ...pairs.flat().map(s=>BLD.GROUP_OF[s])];
    const labelsOnce=S.weak ? labelled.filter(g=>g!=='UR') : labelled;   // UR może wystąpić dwa razy: w cyklu i jako dopisany target
    const clash=new Set(labelsOnce).size!==labelsOnce.length;
    const strata=[];
    if(!clash) for(const L of table(type)){
      const x=L.x;
      if(!BLD.featuresMatch(x, num)) continue;
      if(ltct && !(x.parity && x.twists)) continue;
      if(solved.some(g=>isBuf(g) && !x.s.solved_groups.includes(g)) || turned.some(g=>isBuf(g) && !x.s.flipped_groups.includes(g))) continue;
      if(S.weak && adv.buffer_edge===true && (L.u || L.uo)) continue;   // UF u siebie = cykl zaczyna się od targetu UR
      const eff = S.mbld ? 0 : type==='c' ? (L.par && !BLD.swapPartner(x.parity_buffer) ? 1 : 0) : L.par;
      const add=(j, place)=>{ const w=weight(S, L, req, j, pairs, place); if(w) strata.push({L, j, place, w, eff}); };
      const js=[]; for(let j = S.ori===2 ? req.turned.length : 0; j<=req.turned.length; j++) js.push(j);
      if(!pairs.length){ js.forEach(j=>add(j, null)); continue; }
      const P=Math.floor(slotCount(L)/2);
      (function rec(place){ if(place.length===pairs.length){ js.forEach(j=>add(j, place.slice())); return; }
        for(let k=0;k<P;k++) if(!place.includes(k)){ place.push(k); rec(place); place.pop(); } })([]);
    }
    const checks = own.adv.filter(k=>Array.isArray(adv[k])).some(k=>lst(k).length && !forced(k).length) || ltct;
    return {S, strata, req, pairs, part, checks};
  }
  const cumulate = (list, w) => { let s=0; const c=list.map(t=>s+=w(t)); return {list, c, total:s}; };
  function draw(d){ const r=Math.random()*d.total; let a=0, b=d.c.length-1; while(a<b){ const m=(a+b)>>1; if(d.c[m]>r) b=m; else a=m+1; } return d.list[a]; }

  /* ---------- liczba algów ---------- */
  /** algi podstawowe (bez floatów i LTCT) wynikają wprost z układu: każdy cykl poza cyklem głównego bufora to włamanie (długość + 1 targetów) */
  function basicAlgs(L){
    let n=0, turned=L.fx.slice(1).reduce((a,b)=>a+b,0);
    L.blocks.forEach((b,i)=>{ const len=b.bufs.length+b.n; if(!i) n+=len-1; else if(len>1) n+=len+1; else if(b.o) turned++; });
    for(const c of L.cyc) n+=c.l+1;
    return BLD.algsPart(n, turned, false);
  }
  const extAlgs = (type, L) => type==='c' ? BLD.algsPart(L.x.corners, L.x.twists, L.x.parity) : BLD.algsPart(L.x.edges, L.x.flips, false);

  const mbldAlgs = ext => (type, L) => type==='c' ? BLD.algsPart(L.x.corners, L.x.twists, ext && L.x.parity) : BLD.algsPart(L.x.edges, L.x.flips, false);

  const ALL = FACT[8]*Math.pow(3,7)*FACT[12]*Math.pow(2,11)/2;
  /** plan dla filtra: p = szansa trafienia zwykłym losowaniem (exact=false: górne ograniczenie), p=0 = taki stan nie istnieje.
      Krawędzie losujemy w postaci po memoswapie; ich źródło zależy od rogów: parzystości permutacji i algów, które rogi już zużyły. */
  function plan(spec){
    const mbld=!!spec.mbld, c=sidePlan(mbld?'cm':'c', spec), e=sidePlan(mbld?'em':'e', spec);
    const FA=(spec.filters||{}).algs, useA=BLD.specActive({filters:{algs:FA}}), ext=!!spec.algsExt, fits=n=>BLD.matchF(n, FA);
    const algs = mbld ? mbldAlgs(ext) : ext ? extAlgs : (type, L)=>basicAlgs(L);
    const edgeCond=BLD.specActive(e.part), sources=new Map();
    const late=mbld && (spec.adv||{}).buffer_edge!=null;   // czy klocek UF jest u siebie, wiadomo dopiero po połączeniu z rogami
    let exact=!c.checks && !e.checks && !late;
    const source=t=>{
      const par=t.L.par, sw=par ? BLD.swapPartner(t.L.x.parity_buffer) : '', sb=par ? BLD.swapPartner('UFR') : '';
      const a=useA ? algs('c', t.L) : 0, mixed=useA && !ext && !mbld && sw!==sb;
      const key=[t.eff, a, mixed ? sw+'/'+sb : ''].join('|');
      if(!sources.has(key)){
        let d=cumulate(e.strata.filter(q=>q.eff===t.eff && (!useA || mixed || fits(a+algs('e', q.L)))), q=>q.w), src={d, basic:false, check:false};
        if(mixed){
          /* parity z innego bufora niż UFR: algi podstawowe liczą się po innym memoswapie niż reszta cech krawędzi, więc układ nie wyznacza obu naraz.
             Losujemy z mniejszego z dwóch zbiorów (pasujące algi albo pasująca reszta), a drugi warunek sprawdzamy po wylosowaniu. */
          const eff=sb ? 0 : 1, S=SIDES.e;
          const b=cumulate(table('e').filter(L=>L.par===eff && fits(a+basicAlgs(L))).map(L=>({L, j:0, place:null, w:weight(S, L, NOREQ, 0, [], null)})), q=>q.w);
          if(!d.total || !b.total) src.d={list:[], c:[], total:0};
          else { if(b.total<d.total) src={d:b, basic:true}; src.check=!src.basic || edgeCond; if(src.check) exact=false; }
        }
        sources.set(key, src);
      }
      return sources.get(key);
    };
    for(const t of c.strata) t.src=source(t);
    const K=cumulate(c.strata.filter(t=>t.src.d.total>0), t=>t.w*t.src.d.total);
    return {spec, mbld, late, c, e, K, p:K.total/ALL, exact};
  }
  /** jedna próba: facelety stanu pasującego do filtra albo null (odrzucone przez warunek sprawdzany po wylosowaniu) */
  function attempt(P){
    const t=draw(P.K), src=t.src, hc=sample(P.c.S, t, P.c.req, P.c.pairs);
    if(P.c.checks && !BLD.featuresMatch(sideFeatures(hc, P.mbld), P.c.part)) return null;
    const te=draw(src.d); let he = src.basic ? sample(P.e.S, te, NOREQ, []) : sample(P.e.S, te, P.e.req, P.e.pairs);
    if(!src.basic && P.e.checks && !BLD.featuresMatch(sideFeatures(he, P.mbld), P.e.part)) return null;
    const sw = P.mbld ? (t.L.par!==te.L.par ? 'UR' : '') : t.L.par ? BLD.swapPartner(src.basic ? 'UFR' : t.L.x.parity_buffer) : '';
    if(sw) he=BLD.swapHome(he, 'UF', sw);      // memoswap jest odwracalny: wracamy do prawdziwego ułożenia krawędzi
    const home=Object.assign({}, hc, he);
    if((src.check || P.late) && !BLD.featuresMatch(BLD.scramblerFeatures(BLD.stickersFromHome(home), P.mbld), P.spec)) return null;
    return BLD.faceletsFromHome(home);
  }
  return {plan, attempt, table, _:{SIDES, layouts, weight, sample, sideFeatures, basicAlgs, extAlgs, NOREQ}};
})();
if(typeof module!=='undefined') module.exports = Builder;
