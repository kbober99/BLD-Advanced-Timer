/* ===== BLD engine: wierny port skryptów Pythona (cube_rings / cube_moves / cube / solve / bld_bridge
   oraz wersji z floatem bufora rogów i get_buffer_info ze scramblera) na JavaScript.
   Działa offline, w wątku głównym i w workerze. ===== */
var BLD = (function(){
  "use strict";
  const RINGS = {
    U: [['UF','UL','UB','UR'],['FU','LU','BU','RU'],['UFR','UFL','UBL','UBR'],['FUR','LUF','BUL','RUB'],['RUF','FUL','LUB','BUR']],
    D: [['DF','DR','DB','DL'],['FD','RD','BD','LD'],['DFR','DBR','DBL','DFL'],['FDR','RDB','BDL','LDF'],['RDF','BDR','LDB','FDL']],
    R: [['UR','BR','DR','FR'],['RU','RB','RD','RF'],['UFR','BUR','DBR','FDR'],['FUR','UBR','BDR','DFR'],['RUF','RUB','RDB','RDF']],
    L: [['UL','FL','DL','BL'],['LU','LF','LD','LB'],['UFL','FDL','DBL','BUL'],['FUL','DFL','BDL','UBL'],['LUF','LDF','LDB','LUB']],
    F: [['UF','RF','DF','LF'],['FU','FR','FD','FL'],['UFR','RDF','DFL','LUF'],['FUR','FDR','FDL','FUL'],['RUF','DFR','LDF','UFL']],
    B: [['UB','LB','DB','RB'],['BU','BL','BD','BR'],['UBR','LUB','DBL','RDB'],['BUR','BUL','BDL','BDR'],['RUB','UBL','LDB','DBR']],
    M: [['UF','FD','DB','BU'],['FU','DF','BD','UB']],
    S: [['UR','RD','DL','LU'],['RU','DR','LD','UL']],
    E: [['FL','RF','BR','LB'],['LF','FR','RB','BL']],
  };
  const ROTATIONS = {
    'M':'x','S':'z','E':'y',
    'x2':['R2','L2','M2'],'z2':['F2','B2','S2'],'y2':['U2','D2','E2'],
    "x'":["R'","L","M"],"y'":["U'","D","E"],"z":["F'","S'","B"],
    "x":["R","L'","M'"],"y":["U","D'","E'"],"z'":["F","S","B'"],
  };
  const MIDDLES = {"Rw2":["R2","M2"],"Uw2":["U2","E2"],"Fw2":["F2","S2"],"Rw'":["R'","M"],"Uw'":["U'","E"],"Fw'":["F'","S'"],"Rw":["R","M'"],"Uw":["U","E'"],"Fw":["F","S"]};
  // kolejność kluczy = kolejność słownika w cube.py (ma znaczenie dla wyboru celu włamania)
  const SOLVED = {
    UF:'bufferX',FU:'buffer1',UB:'A',BU:'B',UL:'E',LU:'F',UR:'G',RU:'H',DF:'I',FD:'J',DL:'M',LD:'N',DB:'O',BD:'P',DR:'K',RD:'L',
    FR:'R',RF:'S',FL:'T',LF:'U',BL:'W',LB:'C',BR:'D',RB:'Z',
    UFR:'bufferX',FUR:'buffer1',RUF:'buffer2',UFL:'G',FUL:'H',LUF:'I',UBR:'A',BUR:'B',RUB:'C',UBL:'D',BUL:'E',LUB:'F',
    DBR:'J',BDR:'K',RDB:'M',DFR:'N',FDR:'O',RDF:'P',DFL:'R',FDL:'S',LDF:'T',DBL:'U',BDL:'W',LDB:'Z'
  };
  const KEYS = Object.keys(SOLVED);
  const GROUPS = (()=>{ const g={}, e=KEYS.filter(k=>k.length===2), c=KEYS.filter(k=>k.length===3);
    for(let i=1;i<e.length;i+=2) g[e[i-1]]=[e[i-1],e[i]];
    for(let i=2;i<c.length;i+=3) g[c[i-2]]=[c[i-2],c[i-1],c[i]];
    return g; })();
  const GROUP_KEYS = Object.keys(GROUPS);
  const GROUP_OF = {}; for(const g of GROUP_KEYS) for(const k of GROUPS[g]) GROUP_OF[k]=g;
  // litera -> naklejka (osobno krawędzie / rogi)
  const BY_LETTER = {e:{}, c:{}}; for(const k of KEYS){ const v=SOLVED[k]; if(v.startsWith('buffer')) continue; BY_LETTER[k.length===2?'e':'c'][v]=k; }
  const perms = s => { const a=[...s]; if(a.length===2) return [a[0]+a[1], a[1]+a[0]];
    return [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]].map(p=>p.map(i=>a[i]).join('')); };
  const isBuf = v => typeof v==='string' && v.slice(0,6)==='buffer';

  function applyMove(st, move){
    const layer = move[0];
    const dir = move.length===1 ? 1 : move[move.length-1]==='2' ? 2 : -1;
    for(const g of RINGS[layer]){
      const c = dir===1 ? [g[3],g[0],g[1],g[2]] : dir===-1 ? [g[1],g[2],g[3],g[0]] : [g[2],g[3],g[0],g[1]];
      const vals = c.map(t=>st[t]);
      for(let i=0;i<4;i++) st[g[i]] = vals[i];
    }
  }
  /** Cube.scrambling: zwraca słownik naklejek po scramblu (z powrotem do orientacji biało-zielonej) */
  function scrambleStickers(scramble){
    const st = Object.assign({}, SOLVED);
    const raw = String(scramble).trim().split(/\s+/).filter(Boolean);
    const ed = [], ret = [], path = [];
    for(const m of raw){ if(m.indexOf('w')===-1) ed.push(m); else { const mv=MIDDLES[m]; if(!mv) throw new Error('nieobsługiwany ruch '+m); ed.push(mv[0], mv[1]); } }
    for(const m of ed){ if(ROTATIONS[m[0]]!==undefined){ path.push(m.length===1 ? ROTATIONS[m[0]] : ROTATIONS[m[0]] + m[m.length-1]); } }
    for(let i=path.length-1;i>=0;i--){ const r=ROTATIONS[path[i]]; for(let j=0;j<3;j++) ret.push(r[j]); }
    for(const m of ed.concat(ret)){ if(!RINGS[m[0]]) throw new Error('nieobsługiwany ruch '+m); applyMove(st, m); }
    return st;
  }

  /* ===== float buforów: wspólne funkcje ===== */
  const CORNER_ORDER = ['UFR','UFL','UBR','UBL'], EDGE_ORDER = ['UF','UB','UR','UL'];
  const BUFFERS = new Set(['UF','UFR']);   // „ułożone” liczone jak dotąd bez głównych buforów
  const OPTS = {swap:{UFR:'UR', UFL:'UL', UBR:'', UBL:''}};
  function setOptions(o){ if(o && o.swap) OPTS.swap = Object.assign({}, OPTS.swap, o.swap); return OPTS; }
  /** pozycja naklejki -> naklejka (klucz), która tam leży */
  function homeMap(st, type){
    const len = type==='c'?3:2, h={};
    const BUF = type==='c' ? {bufferX:'UFR', buffer1:'FUR', buffer2:'RUF'} : {bufferX:'UF', buffer1:'FU'};
    for(const k of KEYS){ if(k.length!==len) continue; const v=st[k]; h[k] = isBuf(v) ? BUF[v] : BY_LETTER[type][v]; }
    return h;
  }
  /** memoswap: klocki A i B zamieniają się oznaczeniami (wszystkie kombinacje naklejek) */
  function swapHome(h, A, B){
    const a=GROUPS[A], b=GROUPS[B], m={}; a.forEach((k,i)=>{ m[k]=b[i]; m[b[i]]=k; });
    const o={}; for(const p in h) o[p] = m[h[p]] || h[p]; return o;
  }
  const letterOf = k => SOLVED[k];
  /* naklejki klocka w kolejności zgodnej z ruchem wskazówek zegara, zaczynając od danej naklejki (do śledzenia orientacji bufora) */
  let CW_=null;
  function cw(k){
    if(!CW_){ CW_={};
      for(const pos of CORNER_POS){ const lf=pos.map(i=>FACE_AT[i]), ks=lf.map(f=>keyOf(f,lf)); ks.forEach((x,i)=>{ CW_[x]=[0,1,2].map(o=>ks[(i+o)%3]); }); }
      for(const x of KEYS) if(x.length===2) CW_[x]=[x, x[1]+x[0]]; }
    return CW_[k];
  }
  function memoType(home, type, order, track){
    const len = type==='c'?3:2, groups = GROUP_KEYS.filter(g=>g.length===len);
    const solvedG = g => GROUPS[g].every(p=>home[p]===p);
    const twistedG = g => !solvedG(g) && GROUPS[g].every(p=>GROUP_OF[home[p]]===g);
    const done = new Set(), letters=[], segs=[], used=[];
    let breaks=0, floats=0, fb=null, bi=0, cb=order[0], seg=null, cnt=0;
    const push = s => { letters.push(letterOf(s)); seg.letters.push(letterOf(s)); cnt++; done.add(GROUP_OF[s]); };
    const remaining = () => groups.some(g=>g!==cb && !done.has(g) && !solvedG(g) && !twistedG(g));
    const freeTarget = () => groups.find(g=>g!==cb && !done.has(g) && !solvedG(g) && !twistedG(g)) || null;
    const start = () => { seg={buffer:cb, letters:[], solved:solvedG(cb), twisted:twistedG(cb), parity:false}; segs.push(seg); used.push(cb); cnt=0; };
    const walkMain = () => { let p=cb, guard=0; while(guard++<60){ const s=home[p]; if(GROUP_OF[s]===cb) return s; push(s); p=s; } return cb; };
    start();
    let sEnd = walkMain(), guard=0;
    while(guard++<100){
      if(!remaining()) break;
      if(sEnd===cb && cnt%2===0){
        let ni=-1; for(let i=bi+1;i<order.length;i++){ if(!done.has(order[i])){ ni=i; break; } }
        if(ni>=0){
          if(cnt>0 || segs.length===1) floats++;      // przejście przez kolejny ułożony bufor nie jest osobnym floatem
          done.add(cb); bi=ni; cb=order[ni]; start(); sEnd=walkMain(); continue;
        }
      }
      const t = freeTarget(); if(!t) break;
      if(fb===null) fb=letters.length; breaks++;
      push(t); let p=t, g2=0, close=null;
      while(g2++<60){ const s=home[p]; push(s); if(GROUP_OF[s]===t){ close=s; break; } p=s; }
      // bufor dostaje naklejkę z pozycji zamykającej -> orientacja bufora może się zmienić
      if(close){ const k=cw(t).indexOf(close); if(k>0) sEnd = cw(sEnd)[k]; }
    }
    seg.parity = cnt%2===1;
    return {letters, segs, used, breaks, floats, fb};
  }

  const TYPE_GROUPS = {e:GROUP_KEYS.filter(g=>g.length===2), c:GROUP_KEYS.filter(g=>g.length===3)};
  /** klocki ułożone (bez głównych buforów) i obrócone w miejscu (bez buforów, z których zaczynaliśmy cykl) */
  function inPlace(home, type, used){
    const solved=[], turned=[];
    for(const g of TYPE_GROUPS[type]){
      if(GROUP_OF[home[g]]!==g) continue;
      if(home[g]===g){ if(!BUFFERS.has(g)) solved.push(g); } else if(!used.includes(g)) turned.push(g);
    }
    return {solved, turned};
  }

  class Solve {
    constructor(stickers, opts){
      opts = opts||{};
      this.float = !!opts.float;
      this.track = !!opts.track;
      this.scrambled = Object.assign({}, stickers);
      this._fb_c = null; this._fb_e = null;
      this.findSolved(); this.findFlips();
      if(!opts.noMemo) this.memo();
    }
    findSolved(){
      this.solved_edges=0; this.solved_corners=0; this.solved_groups=[];
      for(const g of GROUP_KEYS){
        if(SOLVED[g]===this.scrambled[g] && !isBuf(SOLVED[g])){ this.solved_groups.push(g); if(g.length===2) this.solved_edges++; else this.solved_corners++; }
      }
    }
    findFlips(){
      this.flips=0; this.twists=0; this.flipped_groups=[];
      for(const g of GROUP_KEYS){
        const a = GROUPS[g].map(k=>SOLVED[k]), b = GROUPS[g].map(k=>this.scrambled[k]);
        if(a.every(v=>b.includes(v)) && a.some((v,i)=>v!==b[i]) && g!=='UF' && g!=='UFR'){ this.flipped_groups.push(g); if(a.length===2) this.flips++; else this.twists++; }
      }
      const base = ['A','D','G','J','N','R','U'], out=[];
      for(const t of this.flipped_groups){
        if(t.length===2){ out.push(t); continue; }
        for(const p of perms(t)){ if(p in this.scrambled && base.includes(this.scrambled[p])){ out.push(p); break; } }
      }
      this.flipped_groups = out;
    }
    returnTarget(letter, type){
      const k = BY_LETTER[type][letter];
      if(!k) return null;
      return [k, GROUP_OF[k]];
    }
    returnGroup(t){ return GROUP_OF[t]; }
    flipsPerms(){ const s=new Set(); for(const f of this.flipped_groups) for(const p of perms(f)) s.add(p); return s; }
    findFreeTarget(memoed, type){
      const fp = this.flipsPerms(), len = type==='c'?3:2;
      let r = null;
      for(const g of GROUP_KEYS){
        if(g==='UF'||g==='UFR'||g.length!==len) continue;
        if(!memoed.includes(g) && !this.solved_groups.includes(g) && !fp.has(g)){ r=g; break; }
      }
      if(r!==null && this.track){
        if(type==='c'){ if(this._fb_c===null) this._fb_c = this.memorized_corners.length; }
        else { if(this._fb_e===null) this._fb_e = this.memorized_edges.length; }
      }
      return r;
    }
    /* ===== memo z floatem buforów (reguły zawodnika) =====
       Kolejność buforów: rogi UFR→UFL→UBR→UBL, krawędzie UF→UB→UR→UL.
       Float na kolejny bufor tylko gdy cykl wraca DOKŁADNIE na naklejkę bieżącego bufora po parzystej liczbie targetów
       (ułożony bufor = cykl 0-elementowy) i zostały jeszcze nieułożone elementy (bez obróconych w miejscu).
       Trafienie w klocek buforowy inną naklejką = zwykłe włamanie. Bufor obrócony w miejscu = trzeba zacząć z niego cykl. */
    memo(){
      this.corner_breaks=0; this.edge_breaks=0; this.corner_floats=0; this.edge_floats=0; this.parity=0;
      const hc = homeMap(this.scrambled, 'c');
      const C = memoType(hc, 'c', CORNER_ORDER, this.track);
      this.setCorners(C);
      let he = homeMap(this.scrambled, 'e');
      this.memoswap_pair = '';
      if(this.parity){ const p = swapPartner(this.parity_buffer); if(p){ he = swapHome(he, 'UF', p); this.memoswap_pair = 'UF-'+p; } }
      this.setEdges(hc, C, he, memoType(he, 'e', EDGE_ORDER, this.track));
    }
    setCorners(C){
      this.memorized_corners = C.letters; this.corner_breaks=C.breaks; this.corner_floats=C.floats; this._fb_c=C.fb;
      this.corner_segments=C.segs; this.corner_used=C.used;
      this.corner_floated = C.floats>0; this.corner_float_buffers = C.segs.slice(1).filter(s=>!s.solved||s.letters.length).map(s=>s.buffer);
      this.parity = C.letters.length%2 ? 1 : 0;
      this.parity_buffer = this.parity ? C.segs[C.segs.length-1].buffer : '';
    }
    /** zapisuje memo krawędzi oraz listy ułożonych i obróconych w miejscu */
    setEdges(hc, C, he, E){
      this.memorized_edges = E.letters; this.edge_breaks=E.breaks; this.edge_floats=E.floats; this._fb_e=E.fb;
      this.edge_segments=E.segs; this.edge_used=E.used;
      this.edge_floated = E.floats>0; this.edge_float_buffers = E.segs.slice(1).filter(s=>!s.solved||s.letters.length).map(s=>s.buffer);
      this.edge_memo_pairs = pairsOf(this.memorized_edges);
      this.corner_memo_pairs = pairsOf(this.memorized_corners);
      this.memorized_edges_str = this.edge_memo_pairs.join('');
      // obrócone w miejscu: bez buforów, z których zaczynaliśmy cykl; krawędzie po memoswapie
      const ic = inPlace(hc, 'c', C.used), ie = inPlace(he, 'e', E.used), twC = new Set(ic.turned), twE = new Set(ie.turned);
      this.flipped_groups = this.flipped_groups.filter(g=>{ const G=GROUP_OF[g]||g; return G.length===3 ? twC.has(G) : twE.has(G); });
      for(const g of twE) if(!this.flipped_groups.some(x=>(GROUP_OF[x]||x)===g)) this.flipped_groups.push(g);
      this.flips = this.flipped_groups.filter(g=>g.length===2).length; this.twists = this.flipped_groups.filter(g=>g.length===3).length;
      // ułożone (bez buforów, jak wcześniej) — krawędzie liczone po memoswapie
      this.solved_groups = GROUP_KEYS.filter(g=>(g.length===3?ic:ie).solved.includes(g));
      this.solved_edges = this.solved_groups.filter(g=>g.length===2).length; this.solved_corners = this.solved_groups.filter(g=>g.length===3).length;
    }
    summary(){
      this.corner_targets = this.memorized_corners.length;
      this.edge_targets = this.memorized_edges_str.length;
      this.flipped_elements = this.flipped_groups.length;
      this.algorithms = Math.trunc(this.flipped_elements + this.edge_targets/2 + Math.ceil(this.corner_targets/2));
    }
  }
  function pairsOf(arr){ const out=[]; for(let i=0;i<arr.length;i+=2) out.push(arr.slice(i,i+2).join('')); return out; }
  function certain(pairs, fb){ if(fb===null||fb===undefined) return pairs.length; let n=0,pos=0; for(const p of pairs){ if(pos+p.length>fb) break; pos+=p.length; n++; } return n; }
  function ltctOf(s){
    const none={ltct:0, ltct_code:"", ltct_group:""};
    if(!s.parity) return none;
    const tw=s.flipped_groups.filter(g=>g.length===3);
    if(tw.length!==1 || !s.corner_memo_pairs.length || s.corner_memo_pairs[s.corner_memo_pairs.length-1].length!==1) return none;
    const pl=s.corner_memo_pairs[s.corner_memo_pairs.length-1], pk=BY_LETTER.c[pl], tk=tw[0], tl=SOLVED[tk]||"";
    if(!pk || tl.length!==1) return none;
    const layer = k => k.indexOf('U')>=0 ? 'U' : 'D';
    return {ltct:1, ltct_code: pl + tl.toLowerCase(), ltct_group: layer(pk)+layer(tk)};
  }
  function features(s){
    s.summary();
    let fi='', ci=''; for(const t of s.flipped_groups){ if(t.length===2) fi+="'"; else ci+="'"; }
    return Object.assign({
      ok:true, edge_targets:s.edge_targets, corner_targets:s.corner_targets, flips:s.flips, twists:s.twists, parity:s.parity,
      edge_breaks:s.edge_breaks, corner_breaks:s.corner_breaks, edge_floats:s.edge_floats, corner_floats:s.corner_floats,
      parity_buffer:s.parity_buffer||'', memoswap:s.memoswap_pair||'',
      corner_buffers:(s.corner_segments||[]).map(g=>({b:g.buffer, n:g.letters.length, solved:g.solved})), edge_buffers:(s.edge_segments||[]).map(g=>({b:g.buffer, n:g.letters.length, solved:g.solved})),
      solved_edges:s.solved_edges, solved_corners:s.solved_corners,
      algorithms:s.algorithms, notation: `${s.edge_targets}${fi}/${s.corner_targets}${ci}`,
      edge_pairs:[...s.edge_memo_pairs], corner_pairs:[...s.corner_memo_pairs],
      flip_edges: s.flipped_groups.filter(g=>g.length===2).map(g=>SOLVED[g]||'?'),
      twist_corners: s.flipped_groups.filter(g=>g.length===3).map(g=>(SOLVED[g]||'?').toLowerCase()),
      edge_pairs_certain: certain(s.edge_memo_pairs, s._fb_e), corner_pairs_certain: certain(s.corner_memo_pairs, s._fb_c),
      ltct_certain: s.corner_breaks===0 ? 1 : 0,
    }, ltctOf(s));
  }
  const MOVE_RE = /^(?:[UDRLFB]|[RUF]w)(?:'|2)?$/;
  /** bld_bridge.analyze_one */
  function analyze(scramble){
    scramble = String(scramble||'').trim();
    if(!scramble) return {ok:false, error:'pusty scramble'};
    const bad = scramble.split(/\s+/).filter(m=>!MOVE_RE.test(m));
    if(bad.length) return {ok:false, error:'nieobsługiwane ruchy: '+[...new Set(bad)].sort().join(' ')};
    try{ return features(new Solve(scrambleStickers(scramble), {track:true})); }
    catch(e){ return {ok:false, error:'błąd skryptu: '+e.message}; }
  }
  /* stan z 54 faceletów (kolejność URFDLB jak w cubejs) -> naklejki */
  const FACE_AT = 'U'.repeat(9)+'R'.repeat(9)+'F'.repeat(9)+'D'.repeat(9)+'L'.repeat(9)+'B'.repeat(9);
  const EDGE_POS = [[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
  const CORNER_POS = [[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
  const keyCache = {};
  function keyOf(first, faces){
    const id = first+'|'+[...faces].sort().join('');
    if(id in keyCache) return keyCache[id];
    const fs=new Set(faces);
    for(const k of KEYS){ if(k[0]===first && k.length===faces.length && [...k].every(c=>fs.has(c))) return keyCache[id]=k; }
    throw new Error('brak naklejki '+first+'/'+faces.join(''));
  }
  function stickersFromFacelets(fl){
    const st={};
    for(const pos of EDGE_POS.concat(CORNER_POS)){
      const lf=pos.map(i=>FACE_AT[i]), cols=pos.map(i=>fl[i]);
      pos.forEach((i,j)=>{ st[keyOf(lf[j], lf)] = SOLVED[keyOf(fl[i], cols)]; });
    }
    const o={}; for(const k of KEYS) o[k]=st[k]; return o;
  }
  function analyzeStickers(st){
    try{ return features(new Solve(st, {track:true})); } catch(e){ return {ok:false, error:e.message}; }
  }

  /* ===== memo w MBLD: weak swap =====
     W multi krawędzie zapamiętuje się przed rogami, więc parity nie jest jeszcze znane. Śledzimy krawędzie normalnie, a jeśli klocek UF
     trafi się przed klockiem UR (także gdy UF siedzi u siebie), od tego miejsca traktujemy go jak UR, czyli jak w memoswapie UF–UR.
     Klocek UR jest dzięki temu zawsze w cyklu bufora. Nieparzystą liczbę targetów dopełnia UR; ostatni target UR = nic, RU = flip UR.
     Bez floatów (decyzja zawodnika na teraz): zawsze z UF i UFR, każdy inny bufor to włamanie. 3BLD liczy floaty po swojemu. */
  function weakHome(st){
    const raw=homeMap(st,'e'); let p='UF', clean=false;
    for(let i=0;i<12;i++){ const x=raw[p], g=GROUP_OF[x]; if(g==='UR'){ clean=true; break; } if(g==='UF') break; p=x; }
    return {home: clean ? raw : swapHome(raw,'UF','UR'), clean};
  }
  /** memo krawędzi po weak swapie (home z weakHome) z dopełnioną nieparzystą liczbą targetów; tail = co się stało z ostatnim targetem */
  function memoWeak(home, track){
    const E=memoType(home,'e',['UF'],track); E.tail='';
    if(E.letters.length%2){ const last=E.letters[E.letters.length-1];
      if(last===SOLVED.UR || last===SOLVED.RU){ E.letters.pop(); E.tail = last===SOLVED.UR ? 'skip' : 'flip'; } else { E.letters.push(SOLVED.UR); E.tail='pair'; } }
    E.segs[0].letters=E.letters.slice(); E.segs[0].parity=false;
    return E;
  }
  /** Solve z memo według zasad MBLD */
  function solveMbld(st, track){
    const s=new Solve(st, {noMemo:true}), w=weakHome(st), hc=homeMap(st,'c'), C=memoType(hc,'c',['UFR'],track), E=memoWeak(w.home, track);
    s.setCorners(C); s.setEdges(hc, C, w.home, E); s.memoswap_pair=''; s.mbld=true; s.weak=w; s.tail=E.tail;
    if(E.tail==='flip'){ s.flipped_groups.push('UR'); s.flips++; }
    return s;
  }
  function analyzeMbld(scramble){
    const base=analyze(scramble); if(!base.ok) return base;
    const s=solveMbld(scrambleStickers(String(scramble).trim()), true);
    return Object.assign(features(s), {weak: s.weak.clean ? 'clean' : 'swap', tail:s.tail});
  }
  /* Sprawdza podane memo naklejka po naklejce, zamiast porównywać je z jednym wzorem: cel włamania jest dowolny.
     Strzał = zamiana bufora z targetem. Dopóki w buforze leży obcy klocek, target jest wymuszony; gdy cykl się zamknie, wybiera zawodnik.
     Zwraca {ok:true, tail} albo {ok:false, at: numer litery, want: oczekiwana litera ('' = bez jednej odpowiedzi), why}. */
  function checkMemo(scramble, type, letters){
    const st=scrambleStickers(String(scramble).trim()), b = type==='e' ? 'UF' : 'UFR', B=cw(b), n=letters.length;
    const h=Object.assign({}, type==='e' ? weakHome(st).home : homeMap(st,'c'));
    const inHome=g=>GROUP_OF[h[g]]===g, turned=new Set(TYPE_GROUPS[type].filter(g=>inHome(g) && h[g]!==g));
    const shoot=t=>{ const T=cw(t), o=B.map(k=>h[k]); B.forEach((k,i)=>{ h[k]=h[T[i]]; }); T.forEach((k,i)=>{ h[k]=o[i]; }); };
    const done=()=>TYPE_GROUPS[type].every(g=>h[g]===g || (inHome(g) && (g===b || turned.has(g))));
    const fail=(at,want,why)=>({ok:false, at, want, why});
    for(let i=0;i<n;i++){
      const open=!inHome(b), t=BY_LETTER[type][letters[i]];
      if(!t) return fail(i, open ? letterOf(h[b]) : '', 'letter');
      if(open){ if(t!==h[b]) return fail(i, letterOf(h[b]), 'target'); }
      else if(done()) return type==='e' && t==='UR' && i===n-1 && n%2===0 ? {ok:true, tail:'pair'} : fail(i, '', 'extra');
      else if(GROUP_OF[t]===b || inHome(GROUP_OF[t])) return fail(i, '', 'solved');
      shoot(t);
    }
    if(done()) return {ok:true, tail:''};
    const x=h[b], open=!inHome(b);   // pominięty ostatni target UR (nic do zrobienia) albo RU (flip zamiast pary)
    if(type==='e' && open && n%2===0 && GROUP_OF[x]==='UR'){ shoot(x); if(done()) return {ok:true, tail: x==='UR' ? 'skip' : 'flip'}; }
    return fail(n, open ? letterOf(x) : '', 'short');
  }

  /* ===== scrambler: cechy do filtrów (wersja z floatem) + get_buffer_info ===== */
  /** informacje o buforach (segmenty memo): {corners:[{buffer,status,letters,parity}], edges:[...]} */
  function segInfo(s){
    const f = g => ({buffer:g.buffer, status: g.solved && !g.letters.length ? 'ulozony' : null, letters:g.letters.slice(), parity:g.parity, twisted:g.twisted});
    return {corners:(s.corner_segments||[]).map(f), edges:(s.edge_segments||[]).map(f), parity_buffer:s.parity_buffer||'', memoswap:s.memoswap_pair||''};
  }
  function bufferInfo(st){ return segInfo(new Solve(st)); }
  /* ===== liczba algów (zasady zawodnika) =====
     targety/2 w górę (parity = ostatni pojedynczy target rogów) + flipy/2 w górę + twisty/2 w górę; flipów z twistami nie łączymy.
     Podstawowa: bez floatów (inny bufor = włamanie) i bez LTCT, parity zawsze z UFR, więc krawędzie z memoswapem ustawionym dla UFR.
     Rozszerzona: memo z floatami, a parity zabiera jeden twist (LTCT). */
  const algsPart = (targets, turned, ltct) => Math.ceil(targets/2) + Math.ceil((turned - (ltct && turned ? 1 : 0))/2);
  function algCounts(s){
    if(s.mbld){ // memo z multi nie ma floatów ani memoswapu, więc oba sposoby różnią się tylko LTCT
      const a = ltct => algsPart(s.memorized_edges.length, s.flips, false) + algsPart(s.memorized_corners.length, s.twists, ltct);
      return {basic:a(false), ext:a(!!s.parity)};
    }
    const basic = (home, type, main) => { const m=memoType(home, type, [main], false); return {n:m.letters.length, a:algsPart(m.letters.length, inPlace(home, type, [main]).turned.length, false)}; };
    const c = basic(homeMap(s.scrambled,'c'), 'c', 'UFR');
    let he = homeMap(s.scrambled,'e');
    const p = c.n%2 ? swapPartner('UFR') : ''; if(p) he = swapHome(he, 'UF', p);
    return {basic: c.a + basic(he, 'e', 'UF').a,
      ext: algsPart(s.memorized_edges.length, s.flips, false) + algsPart(s.memorized_corners.length, s.twists, !!s.parity)};
  }
  /** cechy scramblera (generate_scrambles) dla stanu naklejek; mbld = według memo z multi (weak swap, bez floatów) */
  function scramblerFeatures(st, mbld){
    const s = mbld ? solveMbld(st) : new Solve(st);
    const tw = s.flipped_groups.filter(g=>g.length===3);
    const ltct = (s.parity && tw.length && s.corner_memo_pairs.length) ? tw.map(t=>s.corner_memo_pairs[s.corner_memo_pairs.length-1].slice(-1) + SOLVED[t].toLowerCase()) : [];
    return {
      s, ltct, edges: s.memorized_edges_str.length, corners: s.corner_memo_pairs.join('').length, flips:s.flips, twists:s.twists,
      breaks_e:s.edge_breaks, breaks_c:s.corner_breaks, solved_e:s.solved_edges, solved_c:s.solved_corners, parity:!!s.parity,
      floats_e:s.edge_floats, floats_c:s.corner_floats, parity_buffer:s.parity_buffer||'',
      corner_floated: !!s.corner_floated, corner_float_buffers: s.corner_float_buffers.slice(),
      edge_floated: !!s.edge_floated, edge_float_buffers: s.edge_float_buffers.slice(),
      // po memoswapie (parity) „ułożony UF” = na UF stoi klocek z pary swapu (np. biało-czerwony przy UF–UR)
      // przy weak swapie klocek UR jest zawsze w cyklu bufora, więc w MBLD liczy się prawdziwe miejsce klocka UF
      uf_solved: mbld ? st.UF===SOLVED.UF : !!(s.edge_segments[0] && s.edge_segments[0].solved), ufr_solved: !!(s.corner_segments[0] && s.corner_segments[0].solved),
    };
  }
  function matchF(v, f){ if(f==null) return true; if('exact' in f){ return f.exact==null || v===f.exact; }
    if(f.min!=null && v<f.min) return false; if(f.max!=null && v>f.max) return false; return true; }
  function checkSet(req, act, logic){ if(!req || !req.length) return true; const s=new Set(act); return logic==='and' ? req.every(x=>s.has(x)) : req.some(x=>s.has(x)); }
  /** spec = {filters:{edges:{...}|null,...}, parity:null|bool, float:null|false|'UFL'.., adv:{...}}; zwraca obiekt cech albo null */
  function scramblerMatch(st, spec){
    const x = scramblerFeatures(st, spec.mbld);
    if(!featuresMatch(x, spec)) return null;
    x.algs = algCounts(x.s);
    x.buf_info = segInfo(x.s);
    delete x.s;
    return x;
  }
  /** czy cechy z scramblerFeatures spełniają filtr (nie zmienia x) */
  function featuresMatch(x, spec){
    const F = spec.filters||{}, adv = spec.adv||{}, s = x.s;
    if(!matchF(x.edges, F.edges)) return false;
    if(!matchF(x.corners, F.corners)) return false;
    if(!matchF(x.flips, F.flips)) return false;
    if(!matchF(x.twists, F.twists)) return false;
    if((adv.memo_ltct||[]).length && !checkSet(adv.memo_ltct, x.ltct, adv.memo_ltct_logic)) return false;
    if((adv.memo_e||[]).length){ if(s.edge_breaks!==0) return false; } else if(!matchF(s.edge_breaks, F.breaks_e)) return false;
    if((adv.memo_c||[]).length || (adv.memo_ltct||[]).length){ if(s.corner_breaks!==0) return false; } else if(!matchF(s.corner_breaks, F.breaks_c)) return false;
    if(!matchF(x.solved_e, F.solved_e)) return false;
    if(!matchF(x.solved_c, F.solved_c)) return false;
    if(spec.parity!=null && x.parity!==!!spec.parity) return false;
    if(spec.float!=null){ if(spec.float===false){ if(x.corner_floated) return false; } else if(!x.corner_float_buffers.includes(spec.float)) return false; }
    if(spec.floatE!=null){ if(spec.floatE===false){ if(x.edge_floated) return false; } else if(!x.edge_float_buffers.includes(spec.floatE)) return false; }
    if(!matchF(x.floats_e, F.floats_e)) return false;
    if(!matchF(x.floats_c, F.floats_c)) return false;
    if(!checkSet(adv.flipped_e, s.flipped_groups, adv.flipped_e_logic)) return false;
    if(F.algs!=null && !matchF(algCounts(s)[spec.algsExt ? 'ext' : 'basic'], F.algs)) return false;
    // twisty: porównujemy po grupie (UBR), nie po zorientowanej naklejce (BUR/RUB) — w oryginale filtr nigdy nie trafiał
    if(!checkSet(adv.twisted_c, s.flipped_groups.map(g=>GROUP_OF[g]||g), adv.twisted_c_logic)) return false;
    if(!checkSet(adv.solved_e, s.solved_groups, adv.solved_e_logic)) return false;
    if(!checkSet(adv.solved_c, s.solved_groups, adv.solved_c_logic)) return false;
    if(!checkSet(adv.memo_e, s.edge_memo_pairs, adv.memo_e_logic)) return false;
    if(!checkSet(adv.memo_c, s.corner_memo_pairs, adv.memo_c_logic)) return false;
    if(adv.buffer_edge!=null && !!adv.buffer_edge!==x.uf_solved) return false;
    if(adv.buffer_corner!=null && !!adv.buffer_corner!==x.ufr_solved) return false;
    const BT = {buf_tgt_ufr:['corners','UFR'], buf_tgt_ufl:['corners','UFL'], buf_tgt_ubr:['corners','UBR'], buf_tgt_ubl:['corners','UBL'],
                buf_tgt_uf:['edges','UF'], buf_tgt_ub:['edges','UB'], buf_tgt_ur:['edges','UR'], buf_tgt_ul:['edges','UL']};
    const needBuf = ['buf_alg_ufr','buf_alg_ufl','buf_alg_ubr','buf_alg_ubl', ...Object.keys(BT)].some(k=>F[k]!=null);
    if(needBuf){
      const bi = segInfo(s);
      const ba = name => { for(const e of bi.corners) if(e.buffer===name) return Math.floor((e.letters.length+1)/2); return 0; };
      if(!matchF(ba('UFR'), F.buf_alg_ufr) || !matchF(ba('UFL'), F.buf_alg_ufl) || !matchF(ba('UBR'), F.buf_alg_ubr) || !matchF(ba('UBL'), F.buf_alg_ubl)) return false;  // stare presety (algi)
      const bt = (t, name) => { for(const e of bi[t]) if(e.buffer===name) return e.letters.length; return 0; };   // liczba targetów z danego bufora
      for(const k in BT) if(F[k]!=null && !matchF(bt(BT[k][0], BT[k][1]), F[k])) return false;
    }
    return true;
  }
  /** ten sam filtr dla sesji MBLD: liczony według memo z multi, bez warunków na floaty i na bufory, których w multi nie ma */
  const MBLD_SKIP = ['floats_e','floats_c','buf_tgt_ufl','buf_tgt_ubr','buf_tgt_ubl','buf_tgt_ub','buf_tgt_ur','buf_tgt_ul','buf_alg_ufl','buf_alg_ubr','buf_alg_ubl'];
  function mbldSpec(spec){
    const filters=Object.assign({}, spec.filters); for(const k of MBLD_SKIP) delete filters[k];
    return Object.assign({}, spec, {mbld:true, filters, float:null, floatE:null});
  }
  function specActive(spec){
    if(!spec) return false;
    if(spec.parity!=null || spec.float!=null || spec.floatE!=null) return true;
    if(Object.values(spec.filters||{}).some(f=>f!=null && (('exact' in f && f.exact!=null) || f.min!=null || f.max!=null))) return true;
    const a=spec.adv||{};
    if(a.buffer_edge!=null || a.buffer_corner!=null) return true;
    return ['flipped_e','twisted_c','solved_e','solved_c','memo_e','memo_c','memo_ltct'].some(k=>(a[k]||[]).length);
  }
  /* losowy scramble ruchowy (main.py) — awaryjnie, gdy solver jeszcze się ładuje */
  function randomMoveScramble(len){
    len = len||25; const moves=['U','D','L','R','F','B'], dir=['',"'","2"], opp={U:'D',D:'U',L:'R',R:'L',F:'B',B:'F'};
    const out=[]; let last=null, prev=null;
    while(out.length<len){ const m=moves[Math.floor(Math.random()*6)];
      if(m===last) continue; if(m===opp[last] && prev===m) continue;
      out.push(m+dir[Math.floor(Math.random()*3)]); prev=last; last=m; }
    return out.join(' ');
  }
  /** kostka z mapy „pozycja naklejki -> naklejka, która tam leży” (odwrotność homeMap): 54 facelety w kolejności URFDLB */
  function faceletsFromHome(home){
    const fl = [...FACE_AT];
    for(const pos of EDGE_POS.concat(CORNER_POS)){ const lf=pos.map(i=>FACE_AT[i]); pos.forEach((i,j)=>{ fl[i] = home[keyOf(lf[j], lf)][0]; }); }
    return fl.join('');
  }
  function stickersFromHome(home){ const o={}; for(const k of KEYS) o[k]=SOLVED[home[k]]; return o; }
  /** krawędź, z którą UF zamienia się w memoswapie przy parity z danego bufora rogów ('' = bez memoswapu) */
  function swapPartner(parityBuffer){ const p=(OPTS.swap||{})[parityBuffer]; return p && GROUPS[p] && p!=='UF' ? p : ''; }
  return {SOLVED, KEYS, GROUPS, scrambleStickers, Solve, analyze, analyzeStickers, stickersFromFacelets, features,
    analyzeMbld, checkMemo, memoWeak, mbldSpec, MBLD_SKIP,
    scramblerFeatures, scramblerMatch, featuresMatch, matchF, algsPart, algCounts, memoType, inPlace, faceletsFromHome, stickersFromHome, swapPartner, swapHome, cw, GROUP_OF, BY_LETTER, CORNER_ORDER, EDGE_ORDER, bufferInfo, segInfo, setOptions, specActive, randomMoveScramble, MOVE_RE};
})();
if(typeof module!=='undefined') module.exports = BLD;
