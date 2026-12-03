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

  class Solve {
    constructor(stickers, opts){
      opts = opts||{};
      this.float = !!opts.float;
      this.track = !!opts.track;
      this.scrambled = Object.assign({}, stickers);
      this._fb_c = null; this._fb_e = null;
      this.findSolved(); this.findFlips();
      if(!opts.noMemo){ if(this.float) this.memoFloat(); else this.memo(); }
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
        const sa=[...a].sort().join('|'), sb=[...b].sort().join('|');
        if(sa===sb && a.join('|')!==b.join('|') && g!=='UF' && g!=='UFR'){ this.flipped_groups.push(g); if(a.length===2) this.flips++; else this.twists++; }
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
    _edges(memoed){
      const cyc=['UF']; let pob='';
      for(let i=0;i<cyc.length;i++){
        const cur=cyc[i]; let ts=this.scrambled[cur];
        if(isBuf(ts) || this.returnGroup(cur)===pob){
          const t=this.findFreeTarget(memoed,'e'); if(t===null) break;
          this.edge_breaks++; this.memorized_edges.push(SOLVED[t]); pob=t; this.memorized_edges.push(this.scrambled[t]);
          ts=this.scrambled[t]; const [nt,grp]=this.returnTarget(ts,'e'); cyc.push(nt); memoed.push(grp); continue;
        }
        this.memorized_edges.push(ts); const [nt,grp]=this.returnTarget(ts,'e'); cyc.push(nt); memoed.push(grp);
      }
      this.edge_memo_pairs = pairsOf(this.memorized_edges);
      this.corner_memo_pairs = pairsOf(this.memorized_corners);
      const ep=this.edge_memo_pairs;
      if(ep.includes('GG')||ep.includes('HH')){ this.edge_memo_pairs=ep.filter(x=>x!=='GG'&&x!=='HH'); this.solved_groups.push('UR'); this.solved_edges++; }
      else if(ep.includes('GH')||ep.includes('HG')){ this.edge_memo_pairs=ep.filter(x=>x!=='GH'&&x!=='HG'); this.flipped_groups.push('UR'); this.flips++; }
      this.memorized_edges_str = this.edge_memo_pairs.join('');
    }
    memo(){
      this.memorized_edges=[]; this.memorized_corners=[]; this.edge_breaks=0; this.corner_breaks=0; this.parity=0;
      const memoed=[]; const cyc=['UFR']; let pob='';
      for(let i=0;i<cyc.length;i++){
        const cur=cyc[i]; let ts=this.scrambled[cur];
        if(isBuf(ts) || this.returnGroup(cur)===pob){
          const t=this.findFreeTarget(memoed,'c'); if(t===null) break;
          this.corner_breaks++; this.memorized_corners.push(SOLVED[t]); pob=t; this.memorized_corners.push(this.scrambled[t]);
          ts=this.scrambled[t]; const [nt,grp]=this.returnTarget(ts,'c'); cyc.push(nt); memoed.push(grp); continue;
        }
        this.memorized_corners.push(ts); const [nt,grp]=this.returnTarget(ts,'c'); cyc.push(nt); memoed.push(grp);
      }
      if(this.memorized_corners.length%2===1){ this.memoswap(); this.parity=1; }
      this._edges(memoed);
    }
    memoFloat(){
      this.memorized_edges=[]; this.memorized_corners=[]; this.edge_breaks=0; this.corner_breaks=0; this.parity=0;
      this.corner_floated=false; this.corner_float_buffers=[];
      const CB=['UFR','UFL','UBR','UBL'];
      const fp=this.flipsPerms();
      const gSolved = g => GROUPS[g].every(p=>this.scrambled[p]===SOLVED[p]);
      const gFlipped = g => perms(g).some(p=>fp.has(p));
      const nextBuf = (from, memoed) => { for(let i=from+1;i<CB.length;i++){ const b=CB[i]; if(!gSolved(b) && !memoed.includes(b)) return [b,i]; } return [null,null]; };
      const memoed=[]; let bufIdx=0;
      if(gSolved('UFR')){ const [nb,ni]=nextBuf(0,[]); if(nb!==null) bufIdx=ni; }
      let curBuf=CB[bufIdx], pob=curBuf, cnt=0, direct=true, steps=0, curPos=null;
      const cyc=['UFR'];
      const breakTo = () => { // klasyczne włamanie; zwraca false gdy brak celu
        const t=this.findFreeTarget(memoed,'c'); if(t===null) return false;
        this.corner_breaks++; this.memorized_corners.push(SOLVED[t]); this.memorized_corners.push(this.scrambled[t]);
        const [nt,grp]=this.returnTarget(this.scrambled[t],'c'); cyc.push(nt); memoed.push(grp);
        curPos=nt; pob=t; cnt=2; return true; };
      const floatTo = () => { // po przejściu na kolejny bufor; zwraca 'break' | 'cont'
        if(gFlipped(curBuf)){ memoed.push(curBuf); if(!breakTo()) return 'break'; }
        else { curPos=GROUPS[curBuf][0]; pob=curBuf; cnt=0; }
        return 'cont'; };
      if(gFlipped(curBuf)){
        const t=this.findFreeTarget(memoed,'c');
        if(t!==null){ this.corner_breaks++; this.memorized_corners.push(SOLVED[t]); this.memorized_corners.push(this.scrambled[t]);
          const [nt,grp]=this.returnTarget(this.scrambled[t],'c'); cyc.push(nt); memoed.push(grp); memoed.push(curBuf); curPos=nt; pob=t; cnt=2; }
      } else curPos=GROUPS[curBuf][0];
      outer: while(steps<200 && curPos!==null){
        steps++;
        const ts=this.scrambled[curPos];
        if(isBuf(ts)){
          const n=cnt;
          if(ts==='bufferX' && n>0 && n%2===0){
            const [nb,ni]=nextBuf(bufIdx, memoed.concat([curBuf]));
            if(nb!==null){ memoed.push(curBuf); bufIdx=ni; curBuf=nb; this.corner_floated=true; this.corner_float_buffers.push(curBuf);
              if(floatTo()==='break') break outer; continue; }
          }
          if(!breakTo()) break; direct=false; continue;
        }
        const [nt,grp]=this.returnTarget(ts,'c');
        const isClose = this.returnGroup(nt)===pob && cnt>0;
        const before=cnt;
        this.memorized_corners.push(ts); cyc.push(curPos); cnt++; memoed.push(grp);
        if(isClose){
          const cg=this.returnGroup(nt); if(!memoed.includes(cg)) memoed.push(cg);
          const n=before+1;
          if(n>0 && n%2===0 && direct){
            const [nb,ni]=nextBuf(bufIdx, memoed.concat([curBuf]));
            if(nb!==null){ memoed.push(curBuf); bufIdx=ni; curBuf=nb; this.corner_floated=true; this.corner_float_buffers.push(curBuf);
              if(floatTo()==='break') break outer; continue; }
          }
          if(!breakTo()) break; direct=false; continue;
        }
        curPos=nt;
      }
      if(this.memorized_corners.length%2===1){ this.memoswap(); this.parity=1; }
      this._edges(memoed);
    }
    memoswap(){
      let nG,nH,nX,n1;
      for(const k of KEYS){ if(k.length!==2) continue; const v=this.scrambled[k];
        if(v==='bufferX') nG=k; else if(v==='buffer1') nH=k; else if(v==='G') nX=k; else if(v==='H') n1=k; }
      this.scrambled[nX]='bufferX'; this.scrambled[n1]='buffer1'; this.scrambled[nG]='G'; this.scrambled[nH]='H';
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
      edge_breaks:s.edge_breaks, corner_breaks:s.corner_breaks, solved_edges:s.solved_edges, solved_corners:s.solved_corners,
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

  /* ===== scrambler: cechy do filtrów (wersja z floatem) + get_buffer_info ===== */
  function bufferInfo(st, parity){
    const raw = st;
    const s = new Solve(raw, {noMemo:true});
    const CBUF=new Set(['bufferX','buffer1','buffer2']), EBUF=new Set(['bufferX','buffer1']), UR=new Set(['G','H']);
    const setEq=(a,b)=>a.size===b.size && [...a].every(x=>b.has(x));
    const cStatus = g => { const pos=GROUPS[g], th=new Set(pos.map(p=>raw[p])); if(setEq(th,CBUF)) return raw[pos[0]]==='bufferX'?'ulozony':'zajety'; return null; };
    const eStatus = g => { const pos=GROUPS[g], th=new Set(pos.map(p=>raw[p]));
      if(g==='UF' && parity){ if(setEq(th,UR)) return raw[pos[0]]==='G'?'ulozony':'zajety'; return null; }
      if(setEq(th,EBUF)) return raw[pos[0]]==='bufferX'?'ulozony':'zajety'; return null; };
    const trace = (et, start, init, skip) => {
      const cyc=[start], memoed=[...init]; let pob='', cur=[], subs=[], main=null, isMain=true, cbg=null;
      for(let i=0;i<cyc.length;i++){
        const ct=cyc[i], sticker=s.scrambled[ct];
        if(isBuf(sticker) || s.returnGroup(ct)===pob){
          const free=s.findFreeTarget(memoed, et);
          if(isMain){ main={letters: skip?[]:cur.slice()}; isMain=false; }
          else { const mid=cur.length>2?cur.slice(1,-1):[], cl=cur.length?cur[cur.length-1]:null;
            if(cbg && (!subs.length || subs[subs.length-1].group!==cbg)) subs.push({group:cbg, letters:mid, closing:cl}); }
          if(free===null) break;
          cbg=free; pob=free; const ns=s.scrambled[free]; cur=[SOLVED[free], ns];
          const [nt,grp]=s.returnTarget(ns, et); cyc.push(nt); memoed.push(grp);
        } else { cur.push(sticker); const [nt,grp]=s.returnTarget(sticker, et); cyc.push(nt); memoed.push(grp); }
      }
      if(!isMain && cur.length && cbg){ const mid=cur.length>2?cur.slice(1,-1):[], cl=cur[cur.length-1];
        if(!subs.length || subs[subs.length-1].group!==cbg) subs.push({group:cbg, letters:mid, closing:cl}); }
      if(isMain && cur.length) main={letters: skip?[]:cur.slice()};
      return [main, subs, memoed];
    };
    const res={corners:[], edges:[]};
    const [mc, sc, cm] = trace('c','UFR',[]);
    const su=cStatus('UFR'), ml=mc?mc.letters:[];
    if(su || ml.length) res.corners.push({buffer:'UFR', status:su, letters:ml});
    for(const sub of sc){ const g=sub.group; if(['UFL','UBR','UBL'].includes(g)){ const st2=cStatus(g); if(sub.letters.length||sub.closing||st2) res.corners.push({buffer:g, type:'secondary', status:st2, letters:sub.letters, closing:sub.closing}); } }
    const uf=eStatus('UF'), skip=!!(parity && uf==='ulozony');
    const [me, se] = trace('e','UF',cm,skip);
    const mle=me?me.letters:[];
    if(uf || mle.length) res.edges.push({buffer:'UF', status:uf, letters:mle});
    for(const sub of se){ const g=sub.group; if(['UB','UR','UL'].includes(g)){ const st2=eStatus(g); if(sub.letters.length||sub.closing||st2) res.edges.push({buffer:g, type:'secondary', status:st2, letters:sub.letters, closing:sub.closing}); } }
    return res;
  }
  /** cechy scramblera (generate_scrambles) dla stanu naklejek */
  function scramblerFeatures(st){
    const s = new Solve(st, {float:true});
    const tw = s.flipped_groups.filter(g=>g.length===3);
    const ltct = (s.parity && tw.length && s.corner_memo_pairs.length) ? tw.map(t=>s.corner_memo_pairs[s.corner_memo_pairs.length-1].slice(-1) + SOLVED[t].toLowerCase()) : [];
    return {
      s, ltct, edges: s.memorized_edges_str.length, corners: s.corner_memo_pairs.join('').length, flips:s.flips, twists:s.twists,
      breaks_e:s.edge_breaks, breaks_c:s.corner_breaks, solved_e:s.solved_edges, solved_c:s.solved_corners, parity:!!s.parity,
      corner_floated: !!s.corner_floated, corner_float_buffers: s.corner_float_buffers.slice(),
      uf_solved: st.UF==='bufferX' && st.FU==='buffer1', ufr_solved: st.UFR==='bufferX' && st.FUR==='buffer1' && st.RUF==='buffer2',
    };
  }
  function matchF(v, f){ if(f==null) return true; if('exact' in f){ return f.exact==null || v===f.exact; }
    if(f.min!=null && v<f.min) return false; if(f.max!=null && v>f.max) return false; return true; }
  function checkSet(req, act, logic){ if(!req || !req.length) return true; const s=new Set(act); return logic==='and' ? req.every(x=>s.has(x)) : req.some(x=>s.has(x)); }
  /** spec = {filters:{edges:{...}|null,...}, parity:null|bool, float:null|false|'UFL'.., adv:{...}}; zwraca obiekt cech albo null */
  function scramblerMatch(st, spec){
    const F = spec.filters||{}, adv = spec.adv||{};
    const x = scramblerFeatures(st), s = x.s;
    if(!matchF(x.edges, F.edges)) return null;
    if(!matchF(x.corners, F.corners)) return null;
    if(!matchF(x.flips, F.flips)) return null;
    if(!matchF(x.twists, F.twists)) return null;
    if((adv.memo_ltct||[]).length && !checkSet(adv.memo_ltct, x.ltct, adv.memo_ltct_logic)) return null;
    if((adv.memo_e||[]).length){ if(s.edge_breaks!==0) return null; } else if(!matchF(s.edge_breaks, F.breaks_e)) return null;
    if((adv.memo_c||[]).length || (adv.memo_ltct||[]).length){ if(s.corner_breaks!==0) return null; } else if(!matchF(s.corner_breaks, F.breaks_c)) return null;
    if(!matchF(x.solved_e, F.solved_e)) return null;
    if(!matchF(x.solved_c, F.solved_c)) return null;
    if(spec.parity!=null && x.parity!==!!spec.parity) return null;
    if(spec.float!=null){ if(spec.float===false){ if(x.corner_floated) return null; } else if(!x.corner_float_buffers.includes(spec.float)) return null; }
    if(!checkSet(adv.flipped_e, s.flipped_groups, adv.flipped_e_logic)) return null;
    // twisty: porównujemy po grupie (UBR), nie po zorientowanej naklejce (BUR/RUB) — w oryginale filtr nigdy nie trafiał
    if(!checkSet(adv.twisted_c, s.flipped_groups.map(g=>GROUP_OF[g]||g), adv.twisted_c_logic)) return null;
    if(!checkSet(adv.solved_e, s.solved_groups, adv.solved_e_logic)) return null;
    if(!checkSet(adv.solved_c, s.solved_groups, adv.solved_c_logic)) return null;
    if(!checkSet(adv.memo_e, s.edge_memo_pairs, adv.memo_e_logic)) return null;
    if(!checkSet(adv.memo_c, s.corner_memo_pairs, adv.memo_c_logic)) return null;
    if(adv.buffer_edge!=null && !!adv.buffer_edge!==x.uf_solved) return null;
    if(adv.buffer_corner!=null && !!adv.buffer_corner!==x.ufr_solved) return null;
    let bi=null;
    const BT = {buf_tgt_ufr:['corners','UFR'], buf_tgt_ufl:['corners','UFL'], buf_tgt_ubr:['corners','UBR'], buf_tgt_ubl:['corners','UBL'],
                buf_tgt_uf:['edges','UF'], buf_tgt_ub:['edges','UB'], buf_tgt_ur:['edges','UR'], buf_tgt_ul:['edges','UL']};
    const needBuf = ['buf_alg_ufr','buf_alg_ufl','buf_alg_ubr','buf_alg_ubl', ...Object.keys(BT)].some(k=>F[k]!=null);
    if(needBuf || spec.withBufInfo){ try{ bi=bufferInfo(st, s.parity); }catch(e){ bi={corners:[],edges:[]}; } }
    if(needBuf){
      const ba = name => { for(const e of bi.corners) if(e.buffer===name) return Math.floor((e.letters.length+1)/2); return 0; };
      if(!matchF(ba('UFR'), F.buf_alg_ufr) || !matchF(ba('UFL'), F.buf_alg_ufl) || !matchF(ba('UBR'), F.buf_alg_ubr) || !matchF(ba('UBL'), F.buf_alg_ubl)) return null;  // stare presety (algi)
      const bt = (t, name) => { for(const e of bi[t]) if(e.buffer===name) return e.letters.length; return 0; };   // liczba targetów z danego bufora
      for(const k in BT) if(F[k]!=null && !matchF(bt(BT[k][0], BT[k][1]), F[k])) return null;
    }
    delete x.s;
    x.buf_info = bi;
    return x;
  }
  function specActive(spec){
    if(!spec) return false;
    if(spec.parity!=null || spec.float!=null) return true;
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
  return {SOLVED, KEYS, GROUPS, scrambleStickers, Solve, analyze, analyzeStickers, stickersFromFacelets, features,
    scramblerFeatures, scramblerMatch, bufferInfo, specActive, randomMoveScramble, MOVE_RE};
})();
if(typeof module!=='undefined') module.exports = BLD;
