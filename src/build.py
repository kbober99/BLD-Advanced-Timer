#!/usr/bin/env python3
"""Składa jeden plik index.html z: CSS analizatora + CSS timera, DOM analizatora (połatany),
JS analizatora (połatany: bez Pyodide, dane z sesji timera), cubejs, silnik BLD, worker, aplikacja timera."""
import re, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
_P37 = "/mnt/project-files/index (37).html"
SRC37 = os.environ.get("SRC37") or (_P37 if os.path.exists(_P37) else os.path.join(HERE, "analyzer_source.html"))
CUBEJS = os.path.join(HERE, "vendor", "cubejs") + "/"
OUT = sys.argv[1] if len(sys.argv) > 1 else ("/mnt/project-files/bld-timer/index.html" if os.path.isdir("/mnt/project-files/bld-timer") else os.path.join(HERE, "..", "index.html"))

lines = open(SRC37, encoding="utf-8").read().split("\n")
L = lambda a, b: "\n".join(lines[a-1:b])          # numeracja jak w pliku (1-based, włącznie)
ana_css = L(9, 232)
ana_dom = L(245, 537) + "\n" + L(540, 554)          # <main> bez znaczników + dialog
ana_js = L(559, 2585)                                # bez PY_FILES, bez window.App/init()

def sub(text, old, new, count=1):
    n = text.count(old)
    if n != count:
        raise SystemExit(f"PATCH FAIL ({n}x): {old[:90]!r}")
    return text.replace(old, new)

def cut(text, start, end, new):
    i = text.index(start); j = text.index(end, i)
    return text[:i] + new + text[j:]

# ---------------- DOM analizatora ----------------
d = ana_dom
d = sub(d, '<main>\n', '')
# schemat oznaczeń przenosimy do ustawień
i = d.index('<details id="schemeBox"'); j = d.index('</details>', i) + len('</details>')
scheme_box = d[i:j]; d = d[:i] + d[j:]
# panel importu -> panel danych timera
d = cut(d, '<section class="panel">\n    <div class="row">\n      <label id="drop"', '<p id="importMsg"',
  '''<section class="panel">
    <div class="row">
      <div class="stats" id="stats"></div>
      <span class="spacer"></span>
      <span id="pyStatus" class="status">Silnik: gotowy</span>
    </div>
    <div class="row" style="margin-top:10px;gap:8px">
      <span class="small muted">Szybki wybór danych:</span>
      <button id="anaScopeCur" title="Trening = tylko bieżąca sesja timera">Tylko bieżąca sesja</button>
      <button id="anaScopeAll" title="Trening = wszystkie sesje 3BLD (automatyczne rozpoznanie)">Wszystkie sesje 3BLD</button>
      <button id="anaScopeTest" title="Test = bieżąca sesja, trening = pozostałe sesje 3BLD">Bieżąca sesja jako test</button>
      <span class="spacer"></span>
      <button id="anaImport">Importuj sesje (csTimer)…</button>
      <button id="btnExport">Eksport CSV z cechami</button>
      <button id="btnReanalyze">Przelicz cechy</button>
    </div>
    ''')
d = sub(d, '<p class="note">Domyślnie: sesja należy do treningu/testu, jeśli jest rozpoznana jako 3BLD i ma ułożenia w danym zakresie dat.',
           '<p class="note">Sesje = sesje 3BLD z timera (również zaimportowane). Domyślnie: sesja należy do treningu/testu, jeśli jest rozpoznana jako 3BLD i ma ułożenia w danym zakresie dat.')
d = sub(d, '<button id="genCopy" class="hidden primary">Kopiuj wszystkie</button>',
           '<button id="genCopy" class="hidden">Kopiuj wszystkie</button>\n    <button id="genTrain" class="hidden primary" title="Te scramble pojawią się po kolei w timerze">Trenuj w timerze</button>')
ana_dom = d

# ---------------- JS analizatora ----------------
j = ana_js
j = sub(j, 'const PY_HASH = "45a9d104b99c";', 'const PY_HASH = "js-2-float";  // wersja silnika JS (zmiana = przeliczenie cech)')
j = sub(j, '  {k:"corner_breaks",  l:"Cycle breaki rogów", s:"cbR"},\n', '  {k:"corner_breaks",  l:"Cycle breaki rogów", s:"cbR"},\n  {k:"edge_floats",    l:"Floaty krawędzi", s:"flK"},\n  {k:"corner_floats",  l:"Floaty rogów", s:"flR"},\n')
j = sub(j, '["edge_breaks","Cycle breaki"],["solved_edges","Rozwiązane"]]]', '["edge_breaks","Cycle breaki"],["edge_floats","Floaty"],["solved_edges","Rozwiązane"]]]')
j = sub(j, '["corner_breaks","Cycle breaki"],["solved_corners","Rozwiązane"]]]', '["corner_breaks","Cycle breaki"],["corner_floats","Floaty"],["solved_corners","Rozwiązane"]]]')
j = sub(j, 'const PYODIDE_URL = "https://cdn.jsdelivr.net/npm/pyodide@314.0.7/";\n', '')
j = sub(j, 'const CUBEJS_URL = "https://cdn.jsdelivr.net/npm/cubejs@1.3.2/lib/";\n', '')
# zapis / odczyt: tylko ustawienia analizy (dane = sesje timera)
j = cut(j, 'function save(){', '/* ===== Sesje: rozpoznanie 3BLD',
'''function save(){
  saveSettings();
  try{ localStorage.setItem(STORE_KEY+"-roles", JSON.stringify({overrides:state.overrides})); }catch(e){}
}
async function load(){
  try{ const st=JSON.parse(localStorage.getItem(STORE_KEY+"-settings")||"null");
    if(st){ if(st.scheme && !validateScheme(st.scheme).length) state.scheme=cloneScheme(st.scheme); state.treeFeats=st.treeFeats||state.treeFeats; state.regFeats=st.regFeats||state.regFeats;
      if(st.dates) for(const k of ["trainFrom","trainTo","testFrom","testTo"]) $(k).value=st.dates[k]||""; } }catch(e){}
  try{ const r=JSON.parse(localStorage.getItem(STORE_KEY+"-roles")||"null"); if(r) state.overrides=r.overrides||{}; }catch(e){}
  if(!state.scheme) state.scheme = cloneScheme(INTERNAL_SCHEME);
  state.schemeApplied = cloneScheme(state.scheme);
}

''')
# Python -> silnik JS (ten sam interfejs co bld_bridge)
j = cut(j, 'function setPy(text, cls){', 'let analyzing = false;',
'''function setPy(text, cls){ const el=document.getElementById("pyStatus"); if(!el) return; el.textContent="Silnik: "+text; el.className="status "+(cls||""); }
const JS_BRIDGE = {
  "bld_bridge.analyze_batch": json => JSON.stringify(JSON.parse(json).map(s=>BLD.analyze(s))),
  "bld_bridge.analyze_facelets_batch": json => JSON.stringify(JSON.parse(json).map(fl=>BLD.analyzeStickers(BLD.stickersFromFacelets(fl)))),
};
async function ensurePython(){ return {runPython: name => JS_BRIDGE[name]}; }
''')
j = sub(j, '''    if(!window.Cube){ await load(CUBEJS_URL+"cube.js"); }
    if(!window.Cube.prototype.solve){ await load(CUBEJS_URL+"solve.js"); }
''', '''    if(!window.Cube || !window.Cube.prototype.solve) throw new Error("brak solvera cubejs");
''')
j = sub(j, 'genSetProgress(0, "Ładowanie Pythona i solvera (pierwszy raz kilka sekund)…");', 'genSetProgress(0, "Ładowanie solvera (pierwszy raz kilka sekund)…");')
j = sub(j, '["genAgain","genTxt","genCopy"].forEach(id=>$(id).classList.add("hidden"));', '["genAgain","genTxt","genCopy","genTrain"].forEach(id=>$(id).classList.add("hidden"));')
j = sub(j, 'if(gen.results.length) ["genAgain","genTxt","genCopy"].forEach(id=>$(id).classList.remove("hidden"));', 'if(gen.results.length) ["genAgain","genTxt","genCopy","genTrain"].forEach(id=>$(id).classList.remove("hidden"));')
# render tylko gdy widok analizy jest widoczny
j = sub(j, 'function render(){\n  renderStats();', 'function render(){\n  if(!window.anaVisible || !anaVisible()){ window.anaDirty = true; return; }\n  window.anaDirty = false;\n  renderStats();')
j = sub(j, '"Wrzuć plik CSV, żeby zacząć."', '"Brak ułożeń 3BLD w wybranych danych — ułóż kilka w timerze albo zaimportuj sesje."')
j = sub(j, '`<div class="panel muted">Najpierw wczytaj bazę ułożeń (u góry) — na niej budowane są drzewo i modele.</div>`', '`<div class="panel muted">Brak danych treningowych — na nich budowane są drzewo i modele.</div>`')
# init: bez importu plików i czyszczenia (to robi timer)
j = sub(j, 'async function init(){', 'async function anaInit(){')
j = cut(j, '  const drop=$("drop"), fi=$("fileInput");', '  ["target","inclDnf","maxDepth","minLeafPct"]', '')
j = cut(j, '  $("btnClear").onclick = () =>', '  render();\n  analyzePending()', '')
j = sub(j, '  render();\n  analyzePending().catch(()=>{});\n}', '  render();\n}')
j = sub(j, '`Zaimportowane sesje 3BLD: ${ids.length}', '`Sesje 3BLD: ${ids.length}')
j += r'''
/* ===== predykcja modeli dla pojedynczej próby (okno po próbie w timerze) ===== */
function anaPredictFor(scr, excludeId){
  for(const s of state.solves) if(s.pyHash!==PY_HASH && s.scramble){ const r=BLD.analyze(s.scramble); s.pyHash=PY_HASH; if(r.ok){ const {ok, ...f}=r; s.f=fromPy(f); s.err=null; } else { s.f=null; s.err=r.error; } }
  const r=BLD.analyze(scr); if(!r.ok) return null;
  const o=opts(); o.target=baseT(o.target);
  const pool=analyzed(filtered(o)).filter(s=>s.id!==excludeId);
  if(pool.length<30) return {n:pool.length, feats:state.regFeats};
  pairCost(o, pool); pairAnalysis(o, pool);
  const {ok, ...f}=r; const x=extX({f:fromPy(f)});
  const oo=Object.assign({}, o, {from:o.from+"|pred:"+excludeId});
  const p={}; for(const t of ["time","memo","exec","acc"]) p[t]=predict(fitModel(t, Object.assign({}, oo, {inclDnf: t==="acc" ? o.inclDnf : false}), pool), x);
  return {n:pool.length, p, feats:state.regFeats.map(k=>FEAT[k]?FEAT[k].l:k)};
}
'''
ana_js = j

# ---------------- składanie ----------------
rd = lambda p: open(os.path.join(HERE, p), encoding="utf-8").read()
cube_js = open(CUBEJS + "cube.js", encoding="utf-8").read()
solve_js = open(CUBEJS + "solve.js", encoding="utf-8").read()
for s in (cube_js, solve_js):
    assert "</script" not in s
html = rd("shell.html")
rep = {
  "/*@@ANA_CSS@@*/": ana_css,
  "/*@@APP_CSS@@*/": rd("app.css"),
  "<!--@@ANA_DOM@@-->": ana_dom,
  "<!--@@SCHEME_BOX@@-->": scheme_box,
  "/*@@CUBEJS@@*/": cube_js,
  "/*@@CUBESOLVE@@*/": solve_js,
  "/*@@ENGINE@@*/": rd("engine.js"),
  "/*@@BUILDER@@*/": rd("builder.js"),
  "/*@@WORKER@@*/": rd("worker.js"),
  "/*@@ANA_JS@@*/": ana_js,
  "/*@@MBLD@@*/": rd("mbld.js"),
  "/*@@APP_JS@@*/": rd("app.js"),
}
for k, v in rep.items():
    assert html.count(k) == 1, k
    html = html.replace(k, lambda m, v=v: v) if False else html.replace(k, v)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, "w", encoding="utf-8").write(html)
print("OK", OUT, len(html)//1024, "KB")
