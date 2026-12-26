/* ===== MBLD: pałace pamięci (import .xlsx) i plan próby =====
   Czysta logika bez interfejsu. Pałace to prywatne dane użytkownika: wczytuje je sam, nie ma ich w tym repozytorium.

   data  = {v, file, at, palaces:[palace], pairs:{AC:{p,o,pd,od}}}      p = postać, o = obiekt, pd/od = szczegóły
   palace= {id, name, un, packs:[{id, label, cubes:[[{l,a}|null ×3], …]}]}   l = lokacja, a = akcja, un = niesklasyfikowane
   plan  = {blocks:[{id,pal,pack,from,to}], memo:[id…], exec:[id…], cuts?}
   cuts  = {m, e, x}: gdzie w próbie naciskasz spację. m / x = numery kafelków memo / układania, po których jest znacznik (true = po każdym),
           e = znacznik na końcu memo. Brak cuts = domyślne znaczniki typu sesji.
   tpl   = {n, passes, cut:"pass"|"memo", order:"seq"|"rand"|"same", packs:[[pal,pack]…], at}: wzorzec sesji Paczka, at = klucz miejsca następnej próby
   Plan wskazuje miejsca przez identyfikatory (pałac, paczka, numer kostki), nie przez kopie danych,
   więc ponowne wczytanie pliku nie psuje układów ani zapisanych prób. */
var MB = (function(){
  "use strict";
  const MAX_CUBES = 100, MAX_PASSES = 10, PACK = 10, NONE = "-", UNCL = "x";
  const norm = t => String(t??"").trim().toLowerCase().replace(/ł/g,"l").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ");
  const text = v => v==null ? "" : String(v).trim().replace(/\s+/g," ");

  /* ---------- .xlsx: zip + XML, bez bibliotek ---------- */
  async function inflate(bytes){
    if(typeof DecompressionStream==="undefined") throw new Error("ta przeglądarka nie umie rozpakować pliku .xlsx, zaktualizuj ją");
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  }
  function zipIndex(buf){
    const dv=new DataView(buf), n=buf.byteLength, files=new Map(), dec=new TextDecoder();
    let e=n-22; while(e>=0 && e>n-65558 && dv.getUint32(e,true)!==0x06054b50) e--;
    if(e<0 || dv.getUint32(e,true)!==0x06054b50) throw new Error("to nie jest plik .xlsx");
    const count=dv.getUint16(e+10,true); let p=dv.getUint32(e+16,true);
    for(let i=0;i<count;i++){
      if(dv.getUint32(p,true)!==0x02014b50) throw new Error("uszkodzony plik .xlsx");
      const nl=dv.getUint16(p+28,true), xl=dv.getUint16(p+30,true), cl=dv.getUint16(p+32,true);
      files.set(dec.decode(new Uint8Array(buf,p+46,nl)), {method:dv.getUint16(p+10,true), size:dv.getUint32(p+20,true), at:dv.getUint32(p+42,true)});
      p+=46+nl+xl+cl;
    }
    return async name => {
      const f=files.get(name); if(!f) return null;
      const start=f.at+30+dv.getUint16(f.at+26,true)+dv.getUint16(f.at+28,true), raw=new Uint8Array(buf,start,f.size);
      if(f.method!==0 && f.method!==8) throw new Error("nieobsługiwana kompresja w pliku .xlsx");
      return dec.decode(f.method===8 ? await inflate(raw) : raw);
    };
  }
  const tags = (node, name) => [...node.getElementsByTagNameNS("*", name)];
  const richText = node => tags(node,"t").filter(t=>t.parentNode.localName!=="rPh").map(t=>t.textContent).join("");
  const colIndex = ref => { let n=0; for(const ch of ref){ const c=ch.charCodeAt(0); if(c<65||c>90) break; n=n*26+c-64; } return n-1; };
  /** arkusze jako [{name, rows}]; rows[i][j] = tekst, liczba albo undefined */
  async function readXlsx(buf){
    const read=zipIndex(buf);
    const xml=async name=>{ const t=await read(name); if(t==null) return null; const d=new DOMParser().parseFromString(t,"application/xml"); if(d.getElementsByTagName("parsererror").length) throw new Error("uszkodzony plik .xlsx"); return d; };
    const wb=await xml("xl/workbook.xml"), rels=await xml("xl/_rels/workbook.xml.rels");
    if(!wb || !rels) throw new Error("to nie jest skoroszyt Excela");
    const target=new Map(tags(rels,"Relationship").map(r=>[r.getAttribute("Id"), r.getAttribute("Target")]));
    const sst=await xml("xl/sharedStrings.xml"), strings=sst ? tags(sst,"si").map(richText) : [];
    const out=[];
    for(const s of tags(wb,"sheet")){
      const rid=[...s.attributes].find(a=>a.localName==="id" && a.name!=="id"), t=rid && target.get(rid.value); if(!t) continue;
      const doc=await xml(t[0]==="/" ? t.slice(1) : "xl/"+t); if(!doc) continue;
      const rows=[];
      for(const r of tags(doc,"row")){
        const row=[]; let j=-1;
        for(const c of tags(r,"c")){
          const ref=c.getAttribute("r"), type=c.getAttribute("t"); j=ref ? colIndex(ref) : j+1;
          if(type==="inlineStr"){ row[j]=richText(c); continue; }
          const v=tags(c,"v")[0]; if(!v || type==="e") continue;
          row[j] = type==="s" ? strings[+v.textContent] : type==="str" ? v.textContent : +v.textContent;
        }
        rows.push(row);
      }
      out.push({name:s.getAttribute("name")||"", rows});
    }
    return out;
  }

  /* ---------- arkusze -> pałace i pary ---------- */
  function header(rows, need){ // wiersz nagłówka zawierający wszystkie nazwy z need -> {at, col(nazwa)}
    for(let i=0;i<Math.min(rows.length,15);i++){
      const names=Array.from(rows[i], norm); if(need.every(x=>names.includes(x))) return {at:i, col:x=>names.indexOf(x)};
    }
    return null;
  }
  const palaceKey = name => text(name).replace(/^pa[łl]ac(\s+pami[ęe]ci)?[\s\-–:]*/i,"") || text(name);
  function readPalaceSheet(sheet, h, warn){
    const c={pack:h.col("paczka"), cube:h.col("kostka"), room:h.col("pokoj"), loc:h.col("lokacja"), act:h.col("akcja")};
    const body=sheet.rows.slice(h.at+1), lettered=body.some(r=>text(r[c.pack]));
    const packs=[], byLabel=new Map(); let label="", pack=null, lastCube=0;
    for(const r of body){
      const cube=Math.round(+r[c.cube]), loc=text(r[c.loc]), act=c.act<0 ? "" : text(r[c.act]);
      if(!(cube>=1 && cube<=MAX_CUBES)){ if(loc) warn.push(`${sheet.name}: pominięto „${loc}”, bo brakuje numeru kostki`); continue; }
      if(lettered){
        label=text(r[c.pack])||label; pack=byLabel.get(label);
        if(!pack){ pack={label, cubes:[]}; byLabel.set(label,pack); packs.push(pack); }
      } else if(!pack || cube<lastCube){ pack={label:"", cubes:[]}; packs.push(pack); } // numeracja od nowa = kolejny zestaw
      lastCube=cube;
      while(pack.cubes.length<cube) pack.cubes.push([null,null,null]);
      if(!loc && !act) continue;
      const rooms=pack.cubes[cube-1], want=Math.round(+r[c.room]), where=`${sheet.name}: ${pack.label ? `paczka ${pack.label}` : `zestaw ${packs.length}`}, kostka ${cube}`;
      let k=want-1;
      if(!(want>=1 && want<=3) || rooms[k]){
        k=rooms.indexOf(null);
        if(k<0){ warn.push(`${where} ma więcej niż 3 lokacje, pominięto „${loc}”`); continue; }
        warn.push(`${where}: „${loc}” wczytano jako pokój ${k+1} (w pliku ${want>=1 && want<=3 ? `drugi raz pokój ${want}` : "brak numeru pokoju"})`);
      }
      rooms[k]={l:loc, a:act};
    }
    return {lettered, packs};
  }
  function readPairs(sheet, h){
    const c={k:h.col("para"), o:h.col("obiekt"), p:h.col("postac"), od:h.col("szczegoly obiektu"), pd:h.col("szczegoly postaci")}, out={};
    for(const r of sheet.rows.slice(h.at+1)){
      const k=text(r[c.k]).toUpperCase(); if(!/^\p{L}{2}$/u.test(k)) continue;
      const e={p:text(r[c.p]), o:text(r[c.o])}; if(!e.p && !e.o) continue;
      if(c.pd>=0 && text(r[c.pd])) e.pd=text(r[c.pd]); if(c.od>=0 && text(r[c.od])) e.od=text(r[c.od]);
      out[k]=e;
    }
    return out;
  }
  const locsOf = p => p.cubes.flat().filter(r=>r && r.l).map(r=>norm(r.l));
  /** Zestawy bez liter nie mają nazwy w pliku, więc przy ponownym imporcie rozpoznajemy je po lokacjach (kolejność mogła się zmienić). */
  function keepSetIds(sets, old){
    const free=new Map((old||[]).map(p=>[p.id, new Set(locsOf(p))])), left=[];
    for(const s of sets){
      const locs=locsOf(s); let best=null, hit=0;
      for(const [id,o] of free){ const n=locs.filter(x=>o.has(x)).length; if(n>hit){ hit=n; best=id; } }
      if(best!=null && hit*2>=Math.min(locs.length, free.get(best).size)){ s.id=best; free.delete(best); } else left.push(s);
    }
    let n=Math.max(0, ...(old||[]).map(p=>+p.id||0), ...sets.map(p=>+p.id||0));
    for(const s of left) s.id=String(++n);
    for(const s of sets) s.label=s.id;
    return sets.sort((a,b)=>a.id-b.id);
  }
  /** Wczytuje skoroszyt i łączy z poprzednimi danymi: pałace z pliku zastępują te o tej samej nazwie. */
  function buildData(sheets, old, file){
    const warn=[], fresh=[], sets=[]; let pairs=null;
    for(const s of sheets){
      const h=header(s.rows, ["paczka","kostka","pokoj","lokacja"]);
      if(h){
        const r=readPalaceSheet(s, h, warn); if(!r.packs.length) continue;
        if(!r.lettered){ sets.push(...r.packs); continue; }
        const id=palaceKey(s.name); for(const p of r.packs) p.id=p.label;
        fresh.push({id, name:/^pa[łl]ac/i.test(s.name) ? `Pałac ${id}` : id, packs:r.packs});
        continue;
      }
      const hp=header(s.rows, ["para","obiekt","postac"]);
      if(hp && (!pairs || norm(s.name)==="lista")){ const p=readPairs(s, hp); if(Object.keys(p).length) pairs=p; }
    }
    if(!fresh.length && !sets.length && !pairs) throw new Error("nie znalazłem w pliku pałacu (kolumny Paczka, Kostka, Pokój, Lokacja) ani listy par (Para, Obiekt, Postać)");
    const prev=old ? old.palaces : [];
    if(sets.length){ const o=prev.find(p=>p.id===UNCL); fresh.push({id:UNCL, name:"Niesklasyfikowane", un:true, packs:keepSetIds(sets, o && o.packs)}); }
    const ids=new Set(fresh.map(p=>p.id)), palaces=[...fresh, ...prev.filter(p=>!ids.has(p.id))].sort((a,b)=>(a.un?1:0)-(b.un?1:0));
    return {data:{v:1, file:file||"", at:Date.now(), palaces, pairs:pairs || (old && old.pairs) || {}}, warn};
  }
  const importXlsx = async (buf, old, file) => buildData(await readXlsx(buf), old, file);
  const summary = data => data.palaces.map(p=>{ const cubes=p.packs.flatMap(k=>k.cubes), rooms=cubes.flat(), locs=rooms.filter(r=>r && r.l).length, acts=rooms.filter(r=>r && r.a).length;
    return {id:p.id, name:p.name, packs:p.packs.length, cubes:cubes.length, empty:cubes.filter(c=>!c.some(Boolean)).length, locs, acts}; });

  /* ---------- miejsca w pałacu ---------- */
  // bez pliku: same litery A, B, C…, żeby ekran przed próbą działał od razu
  const VIRTUAL = {id:NONE, name:"Bez pałacu", virtual:true, packs:Array.from({length:MAX_CUBES/PACK},(_,i)=>{ const l=String.fromCharCode(65+i); return {id:l, label:l, cubes:Array.from({length:PACK},()=>[null,null,null])}; })};
  const palaces = data => data && data.palaces.length ? data.palaces : [VIRTUAL];
  const palaceOf = (data, id) => palaces(data).find(p=>p.id===id) || (id===NONE ? VIRTUAL : undefined);
  const packOf = (data, pal, pack) => { const p=palaceOf(data,pal); return p && p.packs.find(k=>k.id===pack); };
  const roomsOf = (data, pal, pack, c) => { const p=packOf(data,pal,pack); return (p && p.cubes[c-1]) || null; };
  const keyOf = (pal, pack, c) => `${pal}:${pack}:${c}`;

  /* ---------- plan próby ---------- */
  const size = b => b.to-b.from+1;
  const count = plan => plan.blocks.reduce((a,b)=>a+size(b),0);
  const blockOf = (plan, id) => plan.blocks.find(b=>b.id===id);
  const newId = plan => { let i=1; while(blockOf(plan,"b"+i)) i++; return "b"+i; };
  const copyCuts = c => ({m:c.m===true || [...c.m], e:c.e, x:c.x===true || [...c.x]});
  const copy = plan => ({blocks:plan.blocks.map(b=>({...b})), memo:[...plan.memo], exec:[...plan.exec], ...(plan.cuts ? {cuts:copyCuts(plan.cuts)} : {})});

  /* ---------- znaczniki spacji ---------- */
  const CUT = {memo:"m", exec:"x"};
  /** znaczniki po kolejnych kafelkach; po ostatnim nigdy (tam jest koniec memo albo koniec próby) */
  const cutFlags = (v, len) => Array.from({length:len}, (_,i)=>i<len-1 && (v===true || (Array.isArray(v) && v.includes(i))));
  const cutList = flags => flags.flatMap((on,i)=>on && i<flags.length-1 ? [i] : []);
  /** Każda zmiana kolejności idzie tędy, żeby znaczniki zostały przy swoich miejscach. fn: [{id,cut}] -> [{id,cut}] */
  function editRow(plan, row, fn){
    const k=CUT[row], c=plan.cuts, f=c ? cutFlags(c[k], plan[row].length) : [];
    const out=fn(plan[row].map((id,i)=>({id, cut:!!f[i]})));
    plan[row]=out.map(x=>x.id); if(c && c[k]!==true) c[k]=cutList(out.map(x=>x.cut));
  }
  /** usuwa kafelki; znacznik usuniętego przechodzi na poprzedni, bo granica etapu zostaje */
  const dropFrom = keep => items => { const out=[]; items.forEach((x,i)=>{ if(keep(x.id,i)) out.push(x); else if(x.cut && out.length) out[out.length-1].cut=true; }); return out; };
  const insertAt = (at, ids) => items => { items.splice(at,0,...ids.map(id=>({id,cut:false}))); return items; };
  const insertIds = (plan, row, at, ids) => editRow(plan, row, insertAt(at, ids));
  /** nowa kolejność tych samych kafelków: znaczniki zostają na swoich pozycjach */
  const setOrder = (plan, row, ids) => editRow(plan, row, items=>ids.map((id,i)=>({id, cut:!!(items[i] && items[i].cut)})));
  const dropRepeats = plan => { const seen=new Set(); editRow(plan, "memo", dropFrom(id=>!seen.has(id) && seen.add(id))); };
  function setCut(plan, row, i, on){
    const f=cutFlags(plan.cuts[CUT[row]], plan[row].length); f[i]=on;
    plan.cuts[CUT[row]] = f.slice(0,-1).every(Boolean) || cutList(f);
  }
  /** etapy między naciśnięciami spacji: [[{id, memo, n}…]…], n = które to przejście paczki */
  function stages(plan, cuts){
    const seen={}, m=cutFlags(cuts.m, plan.memo.length), x=cutFlags(cuts.x, plan.exec.length), out=[[]];
    const add=(it, cut)=>{ out[out.length-1].push(it); if(cut) out.push([]); };
    plan.memo.forEach((id,i)=>add({id, memo:true, n:seen[id]=(seen[id]||0)+1}, i===m.length-1 ? cuts.e : m[i]));
    plan.exec.forEach((id,i)=>add({id, memo:false, n:1}, x[i]));
    return out;
  }
  function sortBlocks(plan, data){ // scramble idą w kolejności pałacu, niezależnie od kolejności memo i układania
    const ps=palaces(data), rank=b=>{ const i=ps.findIndex(p=>p.id===b.pal), j=i<0 ? -1 : ps[i].packs.findIndex(k=>k.id===b.pack); return [i<0?999:i, j<0?999:j, b.from]; };
    const r=new Map(plan.blocks.map(b=>[b.id,rank(b)]));
    plan.blocks.sort((a,b)=>{ const x=r.get(a.id), y=r.get(b.id); return x[0]-y[0] || x[1]-y[1] || (a.pal+a.pack<b.pal+b.pack ? -1 : a.pal+a.pack>b.pal+b.pack ? 1 : 0) || x[2]-y[2]; });
    return plan;
  }
  /** kostki próby w kolejności scrambli */
  const cubes = plan => plan.blocks.flatMap(b=>Array.from({length:size(b)},(_,i)=>({k:keyOf(b.pal,b.pack,b.from+i), pal:b.pal, pack:b.pack, c:b.from+i, b:b.id})));
  /** naprawia plan z kopii zapasowej lub starszej wersji; null = nic nie zostało */
  function normPlan(plan, data){
    if(!plan || !Array.isArray(plan.blocks)) return null;
    const out={blocks:[], memo:[], exec:[]}, used=new Set(), ids=new Map();
    for(const b of plan.blocks){
      if(!b || b.pal==null || b.pack==null) continue;
      const from=Math.max(1,Math.round(+b.from)||1), to=Math.min(MAX_CUBES,Math.round(+b.to)||from); if(to<from || ids.has(b.id)) continue;
      const ks=[]; for(let c=from;c<=to;c++) ks.push(keyOf(b.pal,b.pack,c));
      if(ks.some(k=>used.has(k)) || used.size+ks.length>MAX_CUBES) continue;
      ks.forEach(k=>used.add(k)); const id=newId(out); ids.set(b.id,id); out.blocks.push({id, pal:String(b.pal), pack:String(b.pack), from, to});
    }
    if(!out.blocks.length) return null;
    const pick=a=>(Array.isArray(a)?a:[]).map(x=>ids.get(x)).filter(Boolean);
    out.memo=pick(plan.memo); out.exec=[...new Set(pick(plan.exec))];
    if(plan.cuts && typeof plan.cuts==="object"){
      const src={memo:Array.isArray(plan.memo)?[...plan.memo]:[], exec:Array.isArray(plan.exec)?[...plan.exec]:[], cuts:{m:plan.cuts.m===true||[], e:!!plan.cuts.e, x:plan.cuts.x===true||[]}};
      for(const row of ["memo","exec"]){ const k=CUT[row], v=plan.cuts[k]; if(v!==true) src.cuts[k]=cutList(cutFlags(v, src[row].length)); editRow(src, row, dropFrom((id,i)=>ids.has(id) && (row==="memo" || src.exec.indexOf(id)===i))); }
      out.cuts=src.cuts;
    }
    for(const b of out.blocks){ if(!out.memo.includes(b.id)) out.memo.push(b.id); if(!out.exec.includes(b.id)) out.exec.push(b.id); }
    return sortBlocks(out, data);
  }
  /** wolne zakresy paczki [[od,do]…] */
  function freeRanges(plan, data, pal, pack, skip){
    const p=packOf(data,pal,pack), out=[]; if(!p) return out;
    const busy=new Set(); for(const b of plan.blocks) if(b!==skip && b.pal===pal && b.pack===pack) for(let c=b.from;c<=b.to;c++) busy.add(c);
    for(let c=1;c<=p.cubes.length;c++) if(!busy.has(c)){ const l=out[out.length-1]; if(l && l[1]===c-1) l[1]=c; else out.push([c,c]); }
    return out;
  }
  const clampAt = (at, len) => at==null ? len : Math.max(0,Math.min(at,len));
  function addBlock(plan, data, pal, pack, from, to, at){ // at: {memo, exec} = pozycje w kolejnościach, domyślnie na koniec
    const room=MAX_CUBES-count(plan); if(room<1) return null;
    const b={id:newId(plan), pal, pack, from, to:Math.min(to, from+room-1)}; at=at||{};
    plan.blocks.push(b);
    insertIds(plan, "memo", clampAt(at.memo,plan.memo.length), [b.id]); insertIds(plan, "exec", clampAt(at.exec,plan.exec.length), [b.id]);
    sortBlocks(plan,data); return b;
  }
  function removeBlock(plan, id){
    plan.blocks=plan.blocks.filter(b=>b.id!==id); for(const row of ["memo","exec"]) editRow(plan, row, dropFrom(x=>x!==id));
  }
  /** usuwa jedno przejście memo; ostatnie przejście = paczka wypada z próby */
  function removePass(plan, i){ const id=plan.memo[i]; if(plan.memo.filter(x=>x===id).length<2) removeBlock(plan,id); else editRow(plan, "memo", dropFrom((_,j)=>j!==i)); }
  /** nowy zakres paczki, przycięty do wolnych kostek i limitu; false = zakres koliduje z inną częścią paczki */
  function setRange(plan, data, id, from, to){
    const b=blockOf(plan,id), free=freeRanges(plan,data,b.pal,b.pack,b).find(r=>r[0]<=from && from<=r[1]); if(!free) return false;
    b.to=Math.max(from, Math.min(to, free[1], from+size(b)+MAX_CUBES-count(plan)-1)); b.from=from; sortBlocks(plan,data); return true;
  }
  function splitBlock(plan, data, id, first){ // pierwsza część: `first` kostek; druga trafia zaraz za pierwszą w obu kolejnościach
    const b=blockOf(plan,id); if(!(first>=1 && first<size(b))) return null;
    const n={id:newId(plan), pal:b.pal, pack:b.pack, from:b.from+first, to:b.to}; b.to=b.from+first-1; plan.blocks.push(n);
    for(const row of ["memo","exec"]) editRow(plan, row, items=>items.flatMap(x=>x.id===id ? [{id,cut:false},{id:n.id,cut:x.cut}] : [x]));
    sortBlocks(plan,data); return n;
  }
  /** ustawia liczbę kostek: ubywa od końca, przybywa do pełnych paczek, potem kolejne paczki tego samego pałacu, potem następne pałace */
  function setCount(plan, data, n, pal){
    n=Math.max(1,Math.min(MAX_CUBES,Math.round(n)||1));
    let extra=count(plan)-n;
    while(extra>0){ const b=plan.blocks[plan.blocks.length-1], s=size(b); if(s<=extra){ removeBlock(plan,b.id); extra-=s; } else { b.to-=extra; extra=0; } }
    let need=-extra; if(need<=0) return plan;
    const last=plan.blocks[plan.blocks.length-1];
    if(last){ const r=freeRanges(plan,data,last.pal,last.pack).find(x=>x[0]===last.to+1); if(r){ const k=Math.min(need, r[1]-r[0]+1); last.to+=k; need-=k; } }
    const all=palaces(data), start=(last && palaceOf(data,last.pal)) || palaceOf(data,pal) || all[0];
    const order=[]; for(const p of [start, ...all.filter(x=>x!==start)]){
      const i=last && p===start ? p.packs.findIndex(k=>k.id===last.pack)+1 : 0;
      for(const k of [...p.packs.slice(i), ...p.packs.slice(0,i)]) order.push([p,k]);
    }
    for(const whole of [true,false]) for(const [p,k] of order) for(const r of freeRanges(plan,data,p.id,k.id)){
      if(need<=0) return plan;
      if(whole && r[1]-r[0]+1<k.cubes.length) continue;
      const s=Math.min(need, r[1]-r[0]+1); addBlock(plan,data,p.id,k.id,r[0],r[0]+s-1); need-=s;
    }
    return plan;
  }
  const makePlan = (data, n, pal) => setCount({blocks:[],memo:[],exec:[]}, data, n, pal);
  const singlePlan = (pal, pack, c) => ({blocks:[{id:"b1",pal,pack,from:c,to:c}], memo:["b1"], exec:["b1"]});
  /** Pierwszy import: litery bez pałacu (A, B…) przechodzą na paczki pierwszego pałacu o tych samych literach. */
  function adoptPlan(plan, data){
    const first=data.palaces.find(p=>!p.un); if(!first) return plan;
    for(const b of plan.blocks) if(b.pal===NONE){ const k=first.packs.find(x=>x.id===b.pack); if(k && b.to<=k.cubes.length) b.pal=first.id; }
    return sortBlocks(plan,data);
  }

  /* ---------- wzorzec sesji: ta sama próba w kolejnych miejscach pałacu ---------- */
  const clampInt = (v, max, def) => Math.max(1, Math.min(max, Math.round(+v)||def));
  function normTpl(t){
    if(!t || typeof t!=="object" || !Array.isArray(t.packs)) return null;
    return {n:clampInt(t.n,MAX_CUBES,5), passes:clampInt(t.passes,MAX_PASSES,1), cut:t.cut==="memo"?"memo":"pass", order:["rand","same"].includes(t.order)?t.order:"seq",
      packs:t.packs.filter(x=>Array.isArray(x) && x.length===2).map(x=>x.map(String)), at:t.at==null ? null : String(t.at)};
  }
  /** Miejsca na n kostek w kolejności pałacu: [{k, blocks:[{pal,pack,from,to}]}]. Miejsce mieści się w jednej paczce, a reszta paczki,
      która nie starcza na całą próbę, odpada. Gdy n jest większe od każdej paczki, próba bierze kostki z kolejnych paczek. */
  function places(tpl, data){
    const want=new Set(tpl.packs.map(x=>x.join(":"))), n=tpl.n, out=[];
    const list=palaces(data).flatMap(p=>p.packs.filter(k=>want.has(`${p.id}:${k.id}`)).map(k=>({pal:p.id, pack:k.id, len:k.cubes.length})));
    const push=blocks=>out.push({k:keyOf(blocks[0].pal,blocks[0].pack,blocks[0].from), blocks});
    if(list.some(x=>x.len>=n)){ for(const {pal,pack,len} of list) for(let c=1;c+n-1<=len;c+=n) push([{pal,pack,from:c,to:c+n-1}]); return out; }
    let part=[], need=n;
    for(const {pal,pack,len} of list) for(let c=1;c<=len;){ const s=Math.min(need,len-c+1); part.push({pal,pack,from:c,to:c+s-1}); c+=s; need-=s; if(!need){ push(part); part=[]; need=n; } }
    return out;
  }
  function tplPlan(tpl, place){
    const blocks=place.blocks.map((b,i)=>({id:"b"+(i+1), ...b})), ids=blocks.map(b=>b.id), pass=Array.from({length:tpl.passes},(_,i)=>i);
    return {blocks, memo:pass.flatMap(()=>ids), exec:[...ids], cuts:{m:tpl.cut==="pass" ? pass.slice(1).map(i=>i*ids.length-1) : [], e:true, x:[]}};
  }
  /** miejsce po bieżącym; losowe nigdy nie powtarza się od razu */
  function nextPlace(tpl, list){
    const i=list.findIndex(p=>p.k===tpl.at); if(i<0) return list[0];
    if(tpl.order==="same" || list.length<2) return list[i];
    return list[(i+(tpl.order==="rand" ? 1+Math.floor(Math.random()*(list.length-1)) : 1))%list.length];
  }
  function adoptTpl(tpl, data){ // jak adoptPlan: litery bez pałacu przechodzą na pierwszy wczytany pałac
    const first=data.palaces.find(p=>!p.un); if(!first) return;
    tpl.packs=tpl.packs.flatMap(([pal,pack])=>pal!==NONE ? [[pal,pack]] : first.packs.some(k=>k.id===pack) ? [[first.id,pack]] : []);
    if(tpl.at && tpl.at.startsWith(NONE+":")) tpl.at=first.id+tpl.at.slice(NONE.length);
  }

  /* ---------- nazwy ---------- */
  const packName = (pal, pack) => pal===UNCL ? `Z${pack}` : pack;
  /** krótka nazwa paczki; multi = w próbie jest więcej niż jeden pałac */
  const blockName = (b, multi) => (multi && b.pal!==NONE && b.pal!==UNCL ? b.pal+" " : "") + packName(b.pal,b.pack);
  const rangeName = (b, data) => { const p=packOf(data,b.pal,b.pack); return p && b.from===1 && b.to===p.cubes.length ? "" : b.from===b.to ? String(b.from) : `${b.from}–${b.to}`; };
  const isMulti = plan => new Set(plan.blocks.map(b=>b.pal)).size>1;
  const cubeName = (c, multi) => blockName(c,multi) + (c.pal===UNCL ? "-" : "") + c.c;

  /** Zdanie z akcji pokoju: obrazy wchodzą kolejno w miejsca P1, O1, P2. Przy mniejszej liczbie obrazów dalsza część akcji odpada,
      a obrazy bez miejsca w akcji dopisujemy na końcu. Zwraca kawałki [{t}] i [{i}], gdzie i = numer obrazu. */
  function story(action, n){
    const SLOT=["P1","O1","P2"], out=[], used=new Set(); let a=text(action);
    if(!n) return out;
    const cut=Math.min(...SLOT.slice(n).map(x=>a.search(new RegExp(x+"(?!\\d)"))).filter(p=>p>=0), Infinity);
    if(cut<Infinity){ // tnij na granicy części zdania, ale nie przed ostatnim obrazem, który ma swoje miejsce
      const head=a.slice(0,cut), last=Math.max(...SLOT.slice(0,n).map(x=>head.lastIndexOf(x))), ends=[...head.matchAll(/,|\s(?:i|a|oraz)\s/g)].map(m=>m.index).filter(p=>p>last);
      a = (ends.length ? head.slice(0,ends[ends.length-1]) : head.trim().replace(/\s+(?:we?|ze?|na|do|od|o|u|po|pod|nad|za|przez|przed|używając)$/i,"")).trim().replace(/,$/,"") + (ends.length ? "" : "…");
    }
    for(const part of a.split(/(P1|O1|P2)(?!\d)/)){ const i=SLOT.indexOf(part); if(i>=0 && i<n){ out.push({i}); used.add(i); } else if(part) out.push({t:part}); }
    const rest=Array.from({length:n},(_,i)=>i).filter(i=>!used.has(i));
    rest.forEach((i,j)=>{ if(j || out.length) out.push({t: j ? ", " : a ? "; dalej: " : ""}); out.push({i}); });
    return out;
  }

  return {MAX_CUBES, MAX_PASSES, normTpl, places, tplPlan, nextPlace, adoptTpl, story, NONE, UNCL, readXlsx, buildData, importXlsx, summary, palaces, palaceOf, packOf, roomsOf, size, count, blockOf, copy, cubes, normPlan, freeRanges,
    addBlock, removeBlock, removePass, setRange, splitBlock, setCount, makePlan, singlePlan, adoptPlan, copyCuts, cutFlags, insertIds, setOrder, dropRepeats, setCut, stages, blockName, rangeName, isMulti, cubeName};
})();
