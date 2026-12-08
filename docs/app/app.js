(() => {
'use strict';
// La configuración de cada certificación la pone su index.html en window.CERT
const C = window.CERT;
const TOTAL_EXAMS = C.totalExams;
const KEY = C.storageKey;
const $app = document.getElementById('app');
let index = [];            // entries from exams/index.json
const cache = {};          // id -> exam json
let ui = { sheet:false, confirmReset:false, confirmRestart:false, confirmFinish:false }; let keepUi=false;

/* ---------- storage ---------- */
function load(){ try{ return JSON.parse(localStorage.getItem(KEY)) || {exams:{}, last:null}; }catch(e){ return {exams:{}, last:null}; } }
let store = load();
// C.resetOnce = {flag, ids, at, repaso}: borra el progreso de esos exámenes anterior a la fecha fija "at" (ms),
// igual en todos los dispositivos. Cuenta como un "empezar de cero" (reset) que además borra los intentos
// (wipe): al fusionar con la nube lo anterior a "at" se descarta y lo respondido después se conserva.
function wipeOld(exams){
  const R = C.resetOnce; if(!R || !R.at) return;
  for(const id of R.ids){ if(((exams[id]||{}).wipe||0) < R.at) exams[id] = {answers:{}, checked:{}, flagged:{}, current:1, updated:R.at, reset:R.at, wipe:R.at, attempts:[]}; }
}
if(C.resetOnce && C.resetOnce.at){
  wipeOld(store.exams);
  if(C.resetOnce.repaso && !(store.flags||{})[C.resetOnce.flag]){ delete store.repasoHist; delete store.repasoDef; delete store.exams[99]; }
  (store.flags ||= {})[C.resetOnce.flag] = 1;
  try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){}
}
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){} schedulePush(); }
// marca cuándo cambió cada pregunta, para fusionar bien el progreso de varios dispositivos
function touch(p, n){ (p.t ||= {})[n] = Date.now(); }
// el registro del repaso (log) se conserva al empezar otra tanda: de él sale la necesidad de cada subtema
const blankProgress = (old) => ({answers:{}, checked:{}, flagged:{}, current:1, updated:Date.now(), reset:Date.now(), attempts:(old&&old.attempts)||[], ...(old&&old.log?{log:old.log}:{})});
const attemptsOf = p => (p && p.attempts) || [];
const answeredCount = p => p ? new Set([...Object.keys(p.checked||{}), ...Object.keys(p.answers||{}).filter(n=>(p.answers[n]||[]).length)]).size : 0;
function prog(id){ return store.exams[id] || (store.exams[id] = {answers:{}, checked:{}, flagged:{}, current:1, updated:0}); }

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const same = (a,b) => a.length===b.length && [...a].sort().join()==[...b].sort().join();
/* tipos de pregunta: choice (por defecto, una o varias), hotspot y dragdrop (una opción por casilla,
   respuestas "casilla:opción") y order (secuencia de pasos, cuenta el orden). Ver exams/FORMATO.md */
const qtype = q => q.type || 'choice';
const isBoxes = q => qtype(q)==='hotspot' || qtype(q)==='dragdrop';
const boxOpts = (q, b) => (b.options && b.options.length) ? b.options : (q.options || []);
function isRight(q, ans){ ans = ans || []; return qtype(q)==='order' ? ans.join('|')===q.correct.join('|') : same(ans, q.correct); }
// cómo se muestra una respuesta guardada: A, B · 1: A, 2: C · C → A → D
function fmtAns(q, arr){
  arr = arr || []; if(!arr.length) return '-';
  if(qtype(q)==='order') return arr.join(' → ');
  if(isBoxes(q)) return (q.boxes||[]).map(b => { const v = arr.find(x=>x.split(':')[0]===String(b.key)); return `${b.key}: ${v ? v.split(':').slice(1).join(':') : '-'}`; }).join(' · ');
  return arr.join(', ');
}
const imgSrc = u => /^(https?:|data:)/.test(u) ? u : 'exams/' + u;
function toast(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.hidden=false; clearTimeout(toast.h); toast.h=setTimeout(()=>t.hidden=true,2200); }
function entry(id){ return index.find(e=>e.id===id); }

async function getExam(id){
  if(cache[id]) return cache[id];
  if(id===REPASO_ID) return buildRepasoExam();
  const e = entry(id); if(!e) return null;
  const r = await fetch('exams/'+e.file, {cache:'no-cache'});
  if(!r.ok) throw new Error('No se pudo cargar '+e.file);
  return cache[id] = await r.json();
}

// color de la nota: hasta 50% rojo, hasta 80% amarillo, más de 80% verde
const notaCls = (ok, total) => { const v = total ? ok/total*100 : 0; return v<=50 ? 'n-bad' : v<=80 ? 'n-mid' : 'n-ok'; };
const notaVar = (ok, total) => ({'n-bad':'var(--bad)','n-mid':'var(--warn)','n-ok':'var(--ok)'})[notaCls(ok,total)];
function stats(id, exam){
  const p = store.exams[id]; const total = exam ? exam.questions.length : (entry(id)?.count || 0);
  let ok=0, bad=0;
  if(p && exam){ for(const q of exam.questions){ if(p.checked[q.n]){ isRight(q, p.answers[q.n]) ? ok++ : bad++; } } }
  else if(p){ for(const n in p.checked){ p.checked[n]==='ok'?ok++:bad++; } }
  return {ok, bad, done:ok+bad, total};
}

/* ---------- routing ---------- */
function go(hash){ if(location.hash!=='#'+hash) location.hash = hash; else render(); }
window.addEventListener('hashchange', render);

async function render(){
  const h = location.hash.slice(1);
  let m;
  $app.classList.remove('qscreen');
  ui.sheet=false; ui.confirmReset=false; if(!keepUi){ ui.confirmRestart=false; ui.confirmFinish=false; } keepUi=false;
  if((m = h.match(/^exam-(\d+)$/))) return renderExam(+m[1]);
  if((m = h.match(/^result-(\d+)$/))) return renderResult(+m[1]);
  if(h==='repaso') return renderHome('repaso');
  if(h==='apuntes') return renderHome('apuntes');
  return renderHome('exams');
}

/* ---------- home ---------- */
function renderHome(tab){
  if(store.last){ store.last = null; save(); }
  try{ localStorage.setItem('cert-last', C.code); }catch(e){}
  const inProgress = Object.entries(store.exams)
    .filter(([id,p]) => entry(+id) && p.updated && !p.finished && answeredCount(p)>0 && stats(+id).done < (entry(+id).count||0))
    .sort((a,b)=>b[1].updated-a[1].updated)[0];
  let html = `<header class="bar"><div class="wrap"><a class="iconbtn" href="../" aria-label="Elegir otra certificación" style="text-decoration:none">‹</a>${C.icon ? `<img src="${esc(C.icon)}" alt="" width="34" height="34" style="border-radius:8px;box-shadow:0 0 0 1px var(--line)">` : `<span class="badge" aria-hidden="true">${esc(C.badge)}</span>`}<h1>${esc(C.name)}</h1><span class="mono muted">${esc(C.code)}</span></div></header>
  <main class="wrap">
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="${tab==='exams'}" data-go="home">Exámenes</button>
      <button role="tab" aria-selected="${tab==='repaso'}" data-go="repaso">Repaso</button>
      <button role="tab" aria-selected="${tab==='apuntes'}" data-go="apuntes">Apuntes</button>
    </div>`;
  if(tab==='exams'){
    html += accountSection();
    if(C.examInfo) html += `<details class="note-box exam-info"><summary>Cómo es el examen ${esc(C.code)}</summary><ul>${C.examInfo.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details>`;
    if(!index.length) html += `<div class="note-box">Todavía no hay exámenes de ${esc(C.code)}. Aparecerán aquí en cuanto se añadan.</div>`;
    if(inProgress){
      const [id,p] = inProgress;
      html += `<button class="resume" data-go="exam-${id}"><div><b>Continuar ${esc(entry(+id).title)}</b><span>Pregunta ${p.current} de ${entry(+id).count}</span></div><span class="go" aria-hidden="true">›</span></button>`;
    }
    html += `<div class="list">`;
    // los exámenes de ejemplo (sample) van primero, fuera de la numeración del banco
    const ids = [...index.filter(e=>e.sample && (e.id<1 || e.id>TOTAL_EXAMS)).map(e=>e.id)];
    for(let id=1; id<=TOTAL_EXAMS; id++) ids.push(id);
    for(const id of ids){
      const e = entry(id);
      if(!e){ html += `<button class="row" disabled><span class="num">${id}</span><span class="t"><strong>Examen ${id}</strong><span class="muted" style="font-size:.85rem">Aún no extraído del banco</span></span><span class="chip na">Pendiente</span></button>`; continue; }
      const s = stats(id); const pe = store.exams[id]; const att = attemptsOf(pe); const fin = !!(pe && pe.finished);
      const la = att.slice(-1)[0];
      const chip = fin ? (la ? `<span class="chip ${notaCls(la.ok,la.total)}">${la.pct}%</span>` : `<span class="chip ${notaCls(s.ok,s.total)}">${Math.round(s.ok/s.total*100)}%</span>`) : s.done===0 ? (att.length?`<span class="chip retry">Intento ${att.length+1}</span>`:'<span class="chip new">Nuevo</span>') : s.done<s.total ? `<span class="chip prog">${s.done}/${s.total}</span>` : `<span class="chip ${notaCls(s.ok,s.total)}">${Math.round(s.ok/s.total*100)}%</span>`;
      html += `<button class="row" data-go="${fin || (s.done===s.total&&s.total)? 'result-'+id : 'exam-'+id}"><span class="num">${e.sample?'·':id}</span><span class="t"><strong>${esc(e.title)} ${e.sample?'<span class="chip sample">Ejemplo</span>':''}</strong>
        <span class="mono muted">${s.total} preguntas${s.done? ` · ${s.ok} bien · ${s.bad} mal`:''}${att.length? ` · hecho ${att.length} ${att.length===1?'vez':'veces'}`:''}</span>
        <span class="meter"><i class="g" style="width:${s.total?s.ok/s.total*100:0}%"></i><i class="r" style="width:${s.total?s.bad/s.total*100:0}%"></i></span></span>${chip}</button>`;
    }
    html += `</div>`;
    html += backupSection();
  } else if(tab==='apuntes'){
    html += apuntesSection();
  } else {
    html += repasoSection();
  }
  html += `</main>`;
  $app.innerHTML = html;
}

function accountSection(){
  if(!sync.enabled) return '';
  if(sync.user) return `<section class="note-box"><div style="display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center"><span style="flex:1;min-width:0">Usuario: <b>${esc(sync.user)}</b>. Tu progreso se guarda en la nube y lo verás en cualquier dispositivo con este nombre.<br><span class="mono muted">${esc(sync.status)}</span></span><button class="btn" data-act="logout">Cambiar de usuario</button></div></section>`;
  return `<section class="note-box"><form id="login-form" style="display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center"><label for="user-box" style="flex:1 1 100%">Escribe tu nombre de usuario para ver y guardar tu progreso en cualquier dispositivo.</label><input id="user-box" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="por ejemplo: usuario123" style="flex:1;min-width:0;font:inherit;padding:11px 12px;border:1.5px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink)"><button class="btn primary" style="flex:none" type="submit">Entrar</button></form></section>`;
}

function backupSection(){
  return `<section><h2>Copia de seguridad</h2>
  <p class="muted" style="margin:0;font-size:.92rem">${sync.user?'Además de la nube, puedes':'Sin iniciar sesión, el progreso se guarda solo en este dispositivo. Para pasarlo a otro,'} copiar el código aquí y pegarlo en el otro dispositivo.</p>
  <div class="confirm"><button class="btn" data-act="export">Copiar mi progreso</button></div>
  <textarea id="import-box" placeholder="Pega aquí un código de progreso"></textarea>
  <div class="confirm"><button class="btn" data-act="import">Restaurar desde el código</button></div></section>`;
}

/* ---------- repaso: temas flojos, explicación y práctica ---------- */
const REPASO_ID = 99;
let temas = [];            // exams/temas.json
let temasLoaded = false;
let extra = null;          // exams/repaso-extra.json (opcional)
async function loadTemas(){ try{ const r=await fetch('exams/temas.json',{cache:'no-cache'}); temas = r.ok ? await r.json() : []; }catch(e){ temas=[]; } temasLoaded = true; }
async function loadExtra(){ if(extra) return extra; try{ const r=await fetch('exams/repaso-extra.json',{cache:'no-cache'}); extra = r.ok ? await r.json() : {questions:[]}; }catch(e){ extra={questions:[]}; } return extra; }
function areaOf(topic){ const t=temas.find(a=>a.area===topic || a.temas.includes(topic)); return t ? t.area : (topic||'Otros'); }
async function loadAllExams(){ await Promise.all(index.map(e=>getExam(e.id).catch(()=>null))); }
function qByRef(ref){
  const [k,n]=ref.split(':');
  const ex = k==='x' ? extra : cache[+k]; if(!ex) return null;
  return ex.questions.find(q=>q.n===+n) || null;
}
// resultado más reciente de cada pregunta: el repaso manda sobre el examen (withRepaso=false: solo exámenes)
function results(withRepaso=true){
  const out = {};
  for(const id in store.exams){
    if(+id===REPASO_ID || !cache[id]) continue;
    const p=store.exams[id];
    const last = attemptsOf(p).slice(-1)[0];
    if(last && last.res) for(const n in last.res) out[id+':'+n] = last.res[n];
    for(const n in p.checked) out[id+':'+n] = p.checked[n];
  }
  if(withRepaso) Object.assign(out, store.repasoHist||{});
  return out;
}
function areaStats(){
  const res = results(); const st = {};
  for(const a of temas) st[a.area] = {ok:0,bad:0,failed:[]};
  for(const ref in res){
    const q = qByRef(ref); if(!q) continue;
    const a = areaOf(q.topic); st[a] ||= {ok:0,bad:0,failed:[]};
    if(res[ref]==='ok') st[a].ok++; else { st[a].bad++; st[a].failed.push(ref); }
  }
  for(const a in st){ const v=st[a]; v.n=v.ok+v.bad; v.acc = v.n ? v.ok/v.n : null; }
  return st;
}
const isWeak = v => v.n>=3 && v.acc<0.7;
function topicCard(t, v, weak){
  const tag = v.acc===null ? '<span class="chip na">Sin datos</span>' : v.n<3 ? '<span class="chip na">Pocos datos</span>' : weak ? '<span class="chip prog">Repasar</span>' : v.acc<0.8 ? '<span class="chip new">Regular</span>' : '<span class="chip done">Bien</span>';
  return `<div class="topic-card${weak?' weak':''}">
    <div class="tc-head"><strong>${esc(t.area)}${t.peso?` <span class="mono muted" style="font-weight:400;font-size:.85rem">${esc(t.peso)}</span>`:''}</strong>${tag}</div>
    ${v.n?`<span class="mono muted">${v.ok} de ${v.n} bien · ${Math.round(v.acc*100)}%${v.bad?` · ${v.bad} por repasar`:''}</span><span class="meter"><i class="g" style="width:${v.acc*100}%"></i><i class="r" style="width:${(1-v.acc)*100}%"></i></span>`:'<span class="mono muted">Aún no has respondido preguntas de este tema</span>'}
    <details ${weak?'open':''}><summary>Explicación breve</summary><p>${esc(t.resumen)}</p><ul>${t.claves.map(c=>`<li>${esc(c)}</li>`).join('')}</ul></details>
    <button class="btn${weak?' primary':''}" data-act="practice" data-area="${esc(t.area)}">Practicar 10 preguntas${v.bad?` (empieza por tus ${Math.min(v.bad,MAX_FAILED)} falladas)`:''}</button>
  </div>`;
}
function repasoSection(){
  if(!temasLoaded) return `<p class="muted">Cargando temas…</p>`;
  if(!temas.length) return `<div class="note-box">Todavía no hay temas de repaso para ${esc(C.code)}.</div>`;
  const st = areaStats();
  const total = Object.values(st).reduce((s,v)=>s+v.n,0);
  const weak = temas.filter(t=>isWeak(st[t.area])).sort((a,b)=>st[a.area].acc-st[b.area].acc);
  const rest = temas.filter(t=>!weak.includes(t)).sort((a,b)=>(st[a.area].acc??2)-(st[b.area].acc??2));
  let html = `<div class="note-box">Esta sección se actualiza sola con tus respuestas de todos los exámenes${sync.user?' (también las guardadas en la nube)':''}. Llevas <b>${total}</b> preguntas corregidas.</div>`;
  const s99 = store.repasoDef && store.exams[REPASO_ID];
  if(s99 && answeredCount(s99)>0){ const d=Object.keys(s99.checked).length; const N=store.repasoDef.refs.length; if(d<N) html += `<button class="resume" data-go="exam-${REPASO_ID}"><div><b>Continuar repaso de ${esc(store.repasoDef.area)}</b><span>Pregunta ${s99.current} de ${N}</span></div><span class="go" aria-hidden="true">›</span></button>`; }
  if(total<10) html += `<p class="muted" style="margin:0">Con pocas respuestas todavía no se puede saber qué temas te cuestan. Haz algún examen más y aquí aparecerán. Mientras, puedes leer y practicar cualquier tema.</p>`;
  if(weak.length) html += `<section><h2>Temas que deberías repasar</h2>${weak.map(t=>topicCard(t,st[t.area],true)).join('')}</section>`;
  else if(total>=10) html += `<p style="margin:0">Ahora mismo no tienes ningún tema por debajo del 70%. ¡Bien!</p>`;
  html += `<section><h2>${weak.length?'Resto de temas':'Todos los temas'}</h2>${rest.map(t=>topicCard(t,st[t.area],false)).join('')}</section>`;
  return html;
}
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
/* Subtemas: cada pregunta lleva un subtema interno (q.sub) que no se muestra. La necesidad de cada subtema
   es su proporción de fallos: cuenta lo último de cada pregunta en los exámenes (peso 1) y las respuestas del
   repaso de ese subtema (peso 2, las 30 últimas). Así, acertar en el repaso baja la necesidad aunque las
   preguntas del examen sigan marcadas como falladas. */
const REPASO_LOG_MAX = 400;
const subOf = q => q.sub || 'general';
function repasoLog(){ return (store.exams[REPASO_ID] && store.exams[REPASO_ID].log) || []; }
function subNeeds(refsBySub){
  const exRes = results(false); const need = {};
  const log = repasoLog();
  for(const s in refsBySub){
    let bad = 0, tot = 0;
    for(const ref of refsBySub[s]){ if(ref.startsWith('x:')) continue; const r = exRes[ref]; if(r){ tot++; if(r==='bad') bad++; } }
    for(const e of log.filter(e=>e.s===s).slice(-30)){ tot += 2; if(!e.r) bad += 2; }
    need[s] = (bad + 0.5) / (tot + 2);
  }
  return need;
}
// reparte n huecos entre subtemas según su peso (D'Hondt), sin pasar del tope de cada uno
function allot(n, items){
  const out = {}; for(const i of items) out[i.k] = 0;
  for(let left=n; left>0; left--){
    const open = items.filter(i=>out[i.k]<i.cap && i.w>0); if(!open.length) break;
    open.sort((a,b)=> b.w/(out[b.k]+1) - a.w/(out[a.k]+1));
    out[open[0].k]++;
  }
  return out;
}
const PRACTICE_N = 10, MAX_FAILED = 7;
async function startPractice(area){
  toast('Preparando preguntas…');
  await loadAllExams(); await loadExtra();
  const res = results(); const inArea = q => areaOf(q.topic)===area;
  const all = [];   // [ref, sub]
  for(const e of index){ const ex=cache[e.id]; if(ex) for(const q of ex.questions) if(inArea(q)) all.push([e.id+':'+q.n, subOf(q)]); }
  for(const q of (extra.questions||[])) if(inArea(q)) all.push(['x:'+q.n, subOf(q)]);
  if(!all.length){ toast('No hay preguntas de este tema'); return; }
  const refsBySub = {}; for(const [r,s] of all) (refsBySub[s] ||= []).push(r);
  const need = subNeeds(refsBySub); const jit = {}; for(const s in need) jit[s] = need[s] * (1 + Math.random()*0.01);
  // por subtema: falladas, nuevas sin ver, del banco sin ver y acertadas
  const G = {};
  for(const s in refsBySub){
    const rs = refsBySub[s];
    G[s] = { F: shuffle(rs.filter(r=>res[r]==='bad')),
             R: [...shuffle(rs.filter(r=>r.startsWith('x:') && !res[r])), ...shuffle(rs.filter(r=>!r.startsWith('x:') && !res[r])), ...shuffle(rs.filter(r=>res[r]==='ok'))] };
  }
  const subs = Object.keys(G);
  const nF = subs.reduce((a,s)=>a+G[s].F.length,0), nR = subs.reduce((a,s)=>a+G[s].R.length,0);
  // primero las falladas (hasta 7 si hay preguntas para reforzar), repartidas por necesidad del subtema
  const takeF = Math.min(nF, nR >= PRACTICE_N-MAX_FAILED ? MAX_FAILED : PRACTICE_N);
  const aF = allot(takeF, subs.map(s=>({k:s, w:jit[s], cap:G[s].F.length})));
  const failed = shuffle(subs.flatMap(s=>G[s].F.slice(0,aF[s])));
  // el resto, preguntas de los subtemas que más necesitas (primero las nuevas, luego las no vistas)
  const aR = allot(PRACTICE_N-failed.length, subs.map(s=>({k:s, w:jit[s], cap:G[s].R.length})));
  const more = shuffle(subs.flatMap(s=>G[s].R.slice(0,aR[s])));
  // si aún faltan, más falladas
  const spare = subs.flatMap(s=>G[s].F.slice(aF[s]));
  const refs = [...new Set([...failed, ...more, ...spare])].slice(0,PRACTICE_N);
  store.repasoDef = {area, refs, created: Date.now()};
  store.exams[REPASO_ID] = blankProgress(store.exams[REPASO_ID]);
  delete cache[REPASO_ID]; save();
  go('exam-'+REPASO_ID);
}
async function buildRepasoExam(){
  const def = store.repasoDef; if(!def) return null;
  const need = [...new Set(def.refs.map(r=>r.split(':')[0]))];
  if(need.includes('x')) await loadExtra();
  await Promise.all(need.filter(k=>k!=='x').map(k=>getExam(+k).catch(()=>null)));
  const questions = def.refs.map((ref,i)=>{ const q=qByRef(ref); if(!q) return null; const [k,n]=ref.split(':');
    return {...q, n:i+1, src:ref, from: k==='x' ? 'Pregunta nueva' : `Examen ${k} · P${n}`}; }).filter(Boolean);
  return cache[REPASO_ID] = {id:REPASO_ID, title:'Repaso · '+def.area, questions};
}
// termina el examen: corrige lo respondido y guarda la nota como un intento
function finishExam(id){
  const ex = cache[id]; const p = prog(id); if(!ex || p.finished) return;
  for(const q of ex.questions){ if(!p.checked[q.n] && (p.answers[q.n]||[]).length) markChecked(id, q, p); }
  const s = stats(id, ex); const N = ex.questions.length; const now = Date.now();
  (p.attempts ||= []).push({at:now, ok:s.ok, total:N, pct:Math.round(s.ok/N*100), res:{...p.checked}});
  p.finished = now; p.updated = now; save();
  toast('Examen terminado: intento '+p.attempts.length); renderResult(id);
}
function markChecked(id, q, p){
  const r = isRight(q, p.answers[q.n])?'ok':'bad';
  p.checked[q.n] = r; touch(p, q.n);
  if(id===REPASO_ID && q.src){
    (store.repasoHist ||= {})[q.src] = r;
    (p.log ||= []).push({s:subOf(q), r:r==='ok'?1:0, t:Date.now()});
    if(p.log.length > REPASO_LOG_MAX) p.log = p.log.slice(-REPASO_LOG_MAX);
  }
}

/* ---------- apuntes: resumen por tema ---------- */
let apuntes = null;
async function loadApuntes(){ try{ const r=await fetch('exams/apuntes.json',{cache:'no-cache'}); apuntes = r.ok ? await r.json() : []; }catch(e){ apuntes=[]; } }
const slug = t => 'ap-' + t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'-');
function apuntesSection(){
  if(apuntes===null){ loadApuntes().then(()=>{ if(location.hash==='#apuntes') render(); }); return '<p class="muted">Cargando apuntes…</p>'; }
  // sin archivo de apuntes, usa las claves de cada tema
  const list = apuntes.length ? apuntes : temas.map(t=>({area:t.area, puntos:t.claves, pistas:[]}));
  const st = areaStats();
  const weak = a => st[a.area] && isWeak(st[a.area]);
  let sel = null; try{ sel = localStorage.getItem(C.apselKey); }catch(e){}
  const cur = list.find(a=>a.area===sel) || list[0];
  if(!cur) return `<div class="note-box">Todavía no hay apuntes para ${esc(C.code)}.</div>`;
  let html = `<nav class="ap-index" aria-label="Temas">${list.map(a=>`<button class="ap-chip${weak(a)?' weak':''}${a===cur?' on':''}" data-ap="${esc(a.area)}" aria-pressed="${a===cur}">${esc(a.area)}</button>`).join('')}</nav>`;
  html += `<section class="ap-sec${weak(cur)?' weak':''}">
    <h2>${esc(cur.area)}${cur.peso?` <span class="chip na">${esc(cur.peso)} del examen</span>`:''}${weak(cur)?' <span class="chip prog">Te cuesta</span>':''}</h2>
    ${cur.intro?`<p class="muted" style="margin:0">${esc(cur.intro)}</p>`:''}
    <ul class="ap-list">${(cur.puntos||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
    ${(cur.pistas&&cur.pistas.length)?`<div class="ap-pistas">${cur.pistas.map(p=>`<div class="ap-pista"><span>Si ves</span> ${esc(p.si)} <span>→</span> <b>${esc(p.entonces)}</b></div>`).join('')}</div>`:''}
  </section>`;
  return html;
}

/* ---------- exam ---------- */
async function renderExam(id){
  let exam;
  try{ exam = await getExam(id); }catch(e){ $app.innerHTML = errorView(e.message); return; }
  if(!exam){ go('home'); return; }
  const p = prog(id);
  const N = exam.questions.length;
  p.current = Math.min(Math.max(1, p.current||1), N);
  store.last = 'exam-'+id; p.updated = p.updated || Date.now(); save();
  const q = exam.questions[p.current-1];
  const sel = p.answers[q.n] || [];
  const checked = !!p.checked[q.n];
  const locked = checked || !!p.finished;
  const isOk = checked && isRight(q, sel);
  const s = stats(id, exam);
  const multi = qtype(q)==='choice' && (q.multi || q.correct.length>1);

  const whyMap = (q.nota && (q.nota.why || q.nota.why_not)) || {};
  const whyFor = k => (checked && whyMap[k]) ? `<span class="why"><b>${q.correct.includes(k)?'Según Claude no es correcta:':'Por qué no:'}</b> ${esc(whyMap[k])}</span>` : '';
  const optView = (o, key, name, isMulti) => {
    let cls = 'opt' + (isMulti?' multi':'');
    if(checked){ cls += ' locked'; if(q.correct.includes(key)) cls+=' right'; else if(sel.includes(key)) cls+=' wrong'; if(q.nota && q.nota.agrees===false && (q.nota.answer||[]).includes(key) && !q.correct.includes(key)) cls+=' cpick'; }
    else if(p.finished){ cls += ' locked'; if(sel.includes(key)) cls += ' sel'; }
    else if(sel.includes(key)) cls += ' sel';
    return `<label class="${cls}"><input type="${isMulti?'checkbox':'radio'}" name="${name}" value="${esc(key)}" ${sel.includes(key)?'checked':''} ${locked?'disabled':''}><span class="k">${esc(o.key)}</span><span>${esc(o.text)}${cls.includes('cpick')?' <span class="chip prog">Según Claude</span>':''}${whyFor(key)}</span></label>`;
  };
  let opts;
  if(isBoxes(q)){
    // una casilla por desplegable/hueco: se elige una opción en cada una
    opts = (q.boxes||[]).map(b => `<fieldset class="hs-box"><legend><span class="mono">${esc(b.key)}</span> ${esc(b.label||'')}</legend>
      ${boxOpts(q,b).map(o => optView(o, b.key+':'+o.key, 'opt-'+b.key, false)).join('')}</fieldset>`).join('');
  } else if(qtype(q)==='order'){
    opts = orderView(q, sel, checked, locked);
  } else {
    opts = q.options.map(o => optView(o, o.key, 'opt', multi)).join('');
  }

  let fb = '';
  if(checked){
    const c = q.nota || {};
    const agrees = c.agrees !== false;
    const note = String(c.note || '').replace(/^\s*(in)?correct[oa]?\s*[.:,;!-]*\s*/i, '');
    const claudeAns = (c.answer && c.answer.length) ? c.answer : q.correct;
    fb = `<div class="fb ${isOk?'ok':'bad'}" id="fb">
      <div class="verdict">${isOk?'✓ Has acertado':'✗ Has fallado'}</div>
      <div class="ans"><span>Tu respuesta: <b class="mono">${esc(fmtAns(q, sel))}</b></span><span>Respuesta del banco: <b class="mono">${esc(fmtAns(q, q.correct))}</b></span></div>
      <div class="agree ${agrees?'yes':'no'}">${agrees?'Claude está de acuerdo con el banco':`Claude no está de acuerdo con el banco: cree que es la <b class="mono">${esc(fmtAns(q, claudeAns))}</b>`}</div>
      <div class="expl"><div class="who">Explicación de Claude</div>
      <p>${esc(note || 'Sin explicación todavía.')}</p></div></div>`;
  }

  $app.innerHTML = `<header class="bar"><div class="wrap">
      ${id===REPASO_ID?`<button class="iconbtn" data-go="repaso" aria-label="Volver a repaso">‹ Repaso</button>`:`<button class="iconbtn" data-go="home" aria-label="Volver a exámenes">‹ Exámenes</button>`}
      <h1>${esc(exam.title)}</h1>
      <button class="iconbtn mono" data-act="sheet" aria-label="Ver todas las preguntas">${p.current}/${N}</button></div>
      <div class="meter" style="border-radius:0;height:3px"><i class="g" style="width:${s.ok/N*100}%"></i><i class="r" style="width:${s.bad/N*100}%"></i></div></header>
    <main class="wrap">
      <div class="qhead"><span class="mono muted">Pregunta ${q.n}</span>${q.from?`<span class="chip na">${esc(q.from)}</span>`:''}${q.topic?`<span class="chip new">${esc(q.topic)}</span>`:''}${multi?`<span class="chip prog">Elige ${q.correct.length}</span>`:''}${typeChip(q)}${exam.sample?'<span class="chip sample">Ejemplo</span>':''}
        <span class="qtools">${(sel.length && !p.finished) ? `<button class="iconbtn clearbtn" data-act="clear" aria-label="Limpiar respuesta: dejar la pregunta sin responder">✕ Limpiar</button>` : ''}<button class="iconbtn" data-act="flag" aria-pressed="${!!p.flagged[q.n]}">${p.flagged[q.n]?'★ Destacado':'☆ Destacar'}</button></span></div>
      ${q.case?`<details class="case"${locked?'':' open'}><summary>${esc(q.caseTitle||'Caso práctico')}</summary><p class="qtext">${esc(q.case)}</p></details>`:''}
      ${q.series?`<div class="series-note">Esta pregunta forma parte de una serie con el mismo escenario y distintas soluciones. En el examen real no podrás volver a ella una vez respondida.</div>`:''}
      <p class="qtext">${esc(q.text)}</p>
      ${(q.images||[]).map(u=>`<a class="qimg" href="${esc(imgSrc(u))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"><img src="${esc(imgSrc(u))}" alt="Imagen de la pregunta" loading="lazy" referrerpolicy="no-referrer"></a>`).join('')}
      <div class="opts" id="opts">${opts}</div>
      ${fb}
    </main>
    <nav class="actions"><div class="wrap">
      <button class="btn" data-act="prev" ${p.current===1?'disabled':''} aria-label="Pregunta anterior">‹</button>
      ${locked
        ? (p.current<N ? `<button class="btn primary" data-act="next">Siguiente</button>` : `<button class="btn primary" data-go="result-${id}">Ver resultado</button>`)
        : `<button class="btn primary" data-act="check" ${sel.length?'':'disabled'}>Comprobar</button>`}
      ${locked ? `<button class="btn" data-act="next" ${p.current===N?'disabled':''} aria-label="Pregunta siguiente">›</button>`
        : (p.current<N ? `<button class="btn" data-act="next">Siguiente ›</button>` : `<button class="btn" data-go="result-${id}">Terminar</button>`)}
    </div></nav>
    ${ui.sheet ? sheetView(id, exam) : ''}`;
  $app.dataset.exam = id;
  $app.classList.add('qscreen');
}

function typeChip(q){
  const t = qtype(q);
  if(t==='hotspot') return '<span class="chip prog">Hotspot</span>';
  if(t==='dragdrop') return '<span class="chip prog">Arrastrar y soltar</span>';
  if(t==='order') return `<span class="chip prog">Ordena ${q.correct.length} pasos</span>`;
  return q.series ? '<span class="chip prog">Serie Sí/No</span>' : '';
}
// ordenar: se tocan las acciones en el orden correcto; tocar una ya puesta la quita
function orderView(q, sel, checked, locked){
  const text = k => (q.options.find(o=>o.key===k)||{}).text || k;
  const N = q.correct.length;
  const slots = Array.from({length:N}, (_, i) => {
    const k = sel[i];
    let cls = 'ord-slot' + (k ? ' filled' : '');
    if(checked) cls += k && q.correct[i]===k ? ' right' : ' wrong';
    return k ? `<button class="${cls}" ${locked?'disabled':''} data-act="ord-del" data-k="${esc(k)}" aria-label="Quitar el paso ${i+1}"><span class="k">${i+1}</span><span>${esc(text(k))}</span>${locked?'':'<span class="x" aria-hidden="true">✕</span>'}</button>`
      : `<div class="${cls}"><span class="k">${i+1}</span><span class="muted">${locked?'Sin responder':'Toca una acción de abajo'}</span></div>`;
  }).join('');
  const pool = q.options.filter(o=>!sel.includes(o.key));
  const poolHtml = locked ? '' : `<div class="ord-pool"><div class="muted ord-h">Acciones disponibles</div>${pool.map(o=>`<button class="opt" data-act="ord-add" data-k="${esc(o.key)}" ${sel.length>=N?'disabled':''}><span class="k">${esc(o.key)}</span><span>${esc(o.text)}</span></button>`).join('')}</div>`;
  const sol = checked && !isRight(q, sel) ? `<div class="ord-sol"><div class="muted ord-h">Orden del banco</div><ol>${q.correct.map(k=>`<li><b class="mono">${esc(k)}</b> ${esc(text(k))}</li>`).join('')}</ol></div>` : '';
  return `<div class="muted ord-h">Tu orden</div><div class="ord-list">${slots}</div>${sol}${poolHtml}`;
}

const disagrees = q => !!(q.nota && q.nota.agrees===false);
function sheetView(id, exam){
  const p = prog(id);
  const cells = exam.questions.map(q => {
    let c = 'cell';
    if(p.checked[q.n]) c += isRight(q, p.answers[q.n])?' g':' r'; else if((p.answers[q.n]||[]).length) c+=' a';
    if(p.flagged[q.n]) c+=' f'; if(disagrees(q)) c+=' k'; if(q.n===p.current) c+=' cur';
    return `<button class="${c}" data-jump="${q.n}">${q.n}</button>`;
  }).join('');
  return `<div class="sheet" data-act="close"><div role="dialog" aria-label="Preguntas del examen">
    <div style="display:flex;align-items:center"><h2 style="flex:1">${esc(exam.title)}</h2><button class="iconbtn" data-act="close">Cerrar</button></div>
    <div class="legend"><span style="--c:var(--ok)">Bien</span><span style="--c:var(--bad)">Mal</span><span style="--c:var(--accent)">Sin comprobar</span><span class="dot" style="--c:var(--star)">Destacado</span><span class="bar" style="--c:var(--claude)">Marcada por Claude</span></div>
    <div class="grid">${cells}</div>
    <div class="confirm"><button class="btn" data-go="result-${id}">${p.finished||id===REPASO_ID?'Ver resultado':'Terminar examen'}</button>
    ${ui.confirmReset ? `<span>¿Borrar todas las respuestas de este examen?</span><button class="btn danger" data-act="reset-yes">Sí, empezar de cero</button><button class="btn" data-act="reset-no">Cancelar</button>` : `<button class="btn danger" data-act="reset">Empezar de cero</button>`}</div>
  </div></div>`;
}

/* ---------- result ---------- */
async function renderResult(id){
  let exam; try{ exam = await getExam(id); }catch(e){ $app.innerHTML = errorView(e.message); return; }
  if(!exam){ go('home'); return; }
  const p = prog(id); const s = stats(id, exam); const N = exam.questions.length;
  store.last = 'result-'+id; save();
  const wrong = exam.questions.filter(q => p.checked[q.n] && !isRight(q, p.answers[q.n]));
  const pending = N - s.done;
  const unchecked = exam.questions.filter(q => !p.checked[q.n] && (p.answers[q.n]||[]).length);
  const flagged = exam.questions.filter(q=>p.flagged[q.n]);
  const byClaude = exam.questions.filter(disagrees);
  const pct = Math.round(s.ok/N*100);
  const isRep = id===REPASO_ID; const att = attemptsOf(p); const fin = !isRep && !!p.finished;
  const cur = fin ? att.slice(-1)[0] : null;
  const fecha = ts => new Date(ts).toLocaleDateString('es-ES',{day:'numeric',month:'short'});
  const hist = !isRep && att.length ? `<section><h2>Intentos</h2><div class="list">${att.map((a,i)=>`<div class="row" style="cursor:default"><span class="num">${i+1}</span><span class="t"><strong>Intento ${i+1}</strong><span class="mono muted">${fecha(a.at)} · ${a.ok} de ${a.total} bien · ${passes(a.pct)?'aprobado':'suspendido'}</span></span><span class="chip ${notaCls(a.ok,a.total)}">${a.pct}%</span></div>`).reverse().join('')}</div></section>` : '';
  const list = (qs) => `<div class="list">${qs.map(q=>`<button class="row" data-jump-exam="${id}:${q.n}"><span class="num">${q.n}</span><span class="t"><span style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(q.text)}</span><span class="mono muted">${esc(q.topic||'')}</span></span><span class="iconbtn" aria-hidden="true">›</span></button>`).join('')}</div>`;
  $app.innerHTML = `<header class="bar"><div class="wrap"><button class="iconbtn" data-go="${id===REPASO_ID?'repaso':'home'}">‹ ${id===REPASO_ID?'Repaso':'Exámenes'}</button><h1>${esc(exam.title)} · resultado</h1></div></header>
  <main class="wrap">
    ${isRep?'':`<p class="mono muted" style="margin:0">${fin?`Intento ${att.length} terminado`:`<span style="color:var(--orange)">Intento ${att.length+1} en curso</span>`}</p>`}
    <div class="score"><b style="color:${notaVar(s.ok,N)}">${pct}%</b><span class="muted">${s.ok} de ${N} bien${pending?` · ${pending-unchecked.length} sin responder${unchecked.length?` · ${unchecked.length} sin corregir`:''}`:''}</span></div>
    ${isRep ? '' : passBox(fin ? cur.pct : pct, fin)}
    ${fin ? `<button class="btn primary" data-act="repeat" data-id="${id}">Repetir examen (intento ${att.length+1})</button><button class="btn" data-go="exam-${id}">Revisar respuestas</button>` : `
    ${!isRep ? `<div class="confirm">${ui.confirmFinish ? `<span>${pending-unchecked.length?`Las ${pending-unchecked.length} preguntas sin responder contarán como falladas. `:''}¿Terminar el examen?</span><button class="btn primary" data-act="finish-yes" data-id="${id}">Sí, terminar</button><button class="btn" data-act="finish-no" data-id="${id}">Cancelar</button>` : `<button class="btn primary" data-act="finish" data-id="${id}">Terminar examen y guardar nota</button>`}</div>` : ''}
    ${unchecked.length?`<button class="btn${isRep?' primary':''}" data-act="check-all" data-id="${id}">Corregir las ${unchecked.length} respondidas sin comprobar</button>`:''}
    ${pending?`<button class="btn" data-go="exam-${id}">Seguir con el examen</button>`:''}`}
    ${id===REPASO_ID && store.repasoDef?`<button class="btn primary" data-act="practice" data-area="${esc(store.repasoDef.area)}">Otra tanda de ${esc(store.repasoDef.area)}</button>`:''}
    ${hist}
    ${fin?'':`<div class="confirm" id="restart-box">${ui.confirmRestart ? `<span>¿Borrar todas tus respuestas de este examen y empezar de cero?</span><button class="btn danger" data-act="restart-yes" data-id="${id}">Sí, empezar de cero</button><button class="btn" data-act="restart-no" data-id="${id}">Cancelar</button>` : `<button class="btn danger" data-act="restart" data-id="${id}">Empezar de cero</button>`}</div>`}
    ${wrong.length?`<section><h2>Falladas (${wrong.length})</h2>${list(wrong)}</section>`:''}
    ${flagged.length?`<section><h2>Destacadas (${flagged.length})</h2>${list(flagged)}</section>`:''}
    ${byClaude.length?`<section><h2>Marcadas por Claude (${byClaude.length})</h2><p class="muted" style="margin:0 0 8px;font-size:.9rem">Preguntas en las que Claude no está de acuerdo con la respuesta del banco.</p>${list(byClaude)}</section>`:''}
  </main>`;
}

/* ---------- nota mínima para aprobar ---------- */
// C.pass = {pct: % de aciertos que equivale al aprobado, official: si la nota de corte es oficial,
//           label: cómo se muestra la nota mínima, scale: escala de la nota oficial (p. ej. 1000)}
const passes = pct => pct >= C.pass.pct;
function passBox(pct, final){
  const P = C.pass; const ok = passes(pct);
  const min = `<div>Nota mínima para aprobar: <b>${esc(P.label)}</b></div>`;
  // si la nota no es oficial, label debe decirlo (p. ej. "70% (estimado, ...)"); estimateNote añade una aclaración opcional
  const how = P.estimateNote ? `<div class="muted" style="font-size:.85rem">${esc(P.estimateNote)}</div>` : '';
  if(!final) return `<div class="passbox">${min}${how}<div class="muted" style="font-size:.85rem">Termina el examen para ver si aprobarías.</div></div>`;
  const scaled = P.scale ? `<div>Tu nota en la escala del examen: <b class="mono">≈ ${Math.round(pct/100*P.scale)}/${P.scale}</b> <span class="muted" style="font-size:.85rem">(estimación a partir del ${pct}% de aciertos; la escala real no es lineal)</span></div>` : '';
  return `<div class="passbox ${ok?'pass':'fail'}"><div class="pv">${ok?'✓ Aprobado':'✗ Suspendido'}${P.official && !P.scale ? '' : ' <span class="chip na">estimado</span>'}</div>${min}${scaled}${how}</div>`;
}

function errorView(msg){ return `<main class="wrap"><div class="note-box"><b>No se ha podido cargar el examen.</b><br>${esc(msg)}. Comprueba la conexión y vuelve a intentarlo.</div><button class="btn" data-go="home">Volver</button></main>`; }

/* ---------- events ---------- */
$app.addEventListener('change', e => {
  if(!String(e.target.name).startsWith('opt')) return;
  const id = +$app.dataset.exam; const exam = cache[id]; const p = prog(id); const q = exam.questions[p.current-1];
  if(p.finished){ renderExam(id); return; }
  p.answers[q.n] = [...document.querySelectorAll('#opts input:checked')].map(i=>i.value); touch(p, q.n);
  p.updated = Date.now(); save(); renderExam(id);
});

$app.addEventListener('click', async e => {
  const apb = e.target.closest('[data-ap]'); if(apb){ try{ localStorage.setItem(C.apselKey, apb.dataset.ap); }catch(err){} const y=scrollY; await render(); scrollTo(0,y); return; }
  const t = e.target.closest('[data-go],[data-act],[data-jump],[data-jump-exam]');
  if(!t) return;
  if(t.dataset.act==='close' && t!==e.target && t.classList.contains('sheet')) return; // clicks inside sheet
  if(t.dataset.go){ go(t.dataset.go); return; }
  if(t.dataset.jumpExam){ const [id,n]=t.dataset.jumpExam.split(':').map(Number); prog(id).current=n; save(); go('exam-'+id); return; }
  const id = +$app.dataset.exam; const exam = cache[id]; const p = id ? prog(id) : null;
  if(t.dataset.jump){ p.current=+t.dataset.jump; ui.sheet=false; save(); renderExam(id); scrollTo(0,0); return; }
  switch(t.dataset.act){
    case 'check': { const q = exam.questions[p.current-1]; markChecked(id, q, p); p.updated=Date.now(); save(); renderExam(id); setTimeout(()=>document.getElementById('fb')?.scrollIntoView({behavior:'smooth',block:'nearest'}),30); break; }
    case 'next': if(p.current<exam.questions.length){ p.current++; save(); renderExam(id); scrollTo(0,0);} break;
    case 'prev': if(p.current>1){ p.current--; save(); renderExam(id); scrollTo(0,0);} break;
    case 'ord-add': case 'ord-del': { if(p.finished) break; const q = exam.questions[p.current-1]; if(p.checked[q.n]) break;
      const k = t.dataset.k; const a = (p.answers[q.n]||[]).filter(x=>x!==k); if(t.dataset.act==='ord-add' && a.length<q.correct.length) a.push(k);
      p.answers[q.n] = a; touch(p, q.n); p.updated=Date.now(); save(); renderExam(id); break; }
    case 'clear': { if(p.finished) break; const n = exam.questions[p.current-1].n; delete p.answers[n]; delete p.checked[n]; touch(p, n); p.updated=Date.now(); save(); renderExam(id); toast('Respuesta borrada'); break; }
    case 'flag': { const n = exam.questions[p.current-1].n; p.flagged[n] ? delete p.flagged[n] : p.flagged[n]=true; touch(p, n); p.updated=Date.now(); save(); renderExam(id); break; }
    case 'sheet': ui.sheet=true; renderExam(id); break;
    case 'close': ui.sheet=false; ui.confirmReset=false; renderExam(id); break;
    case 'check-all': { const cid=+t.dataset.id; const ex=cache[cid]; const pp=prog(cid); for(const q of ex.questions){ if(!pp.checked[q.n] && (pp.answers[q.n]||[]).length) markChecked(cid, q, pp); } pp.updated=Date.now(); save(); renderResult(cid); toast('Respuestas corregidas'); break; }
    case 'logout': logout(); break;
    case 'practice': startPractice(t.dataset.area); break;
    case 'finish': ui.confirmFinish=true; renderResult(+t.dataset.id); break;
    case 'finish-no': ui.confirmFinish=false; renderResult(+t.dataset.id); break;
    case 'finish-yes': { const fid=+t.dataset.id; ui.confirmFinish=false; finishExam(fid); break; }
    case 'repeat': { const rid=+t.dataset.id; store.exams[rid]=blankProgress(store.exams[rid]); save(); toast('Intento '+(attemptsOf(store.exams[rid]).length+1)); go('exam-'+rid); break; }
    case 'restart': ui.confirmRestart=true; renderResult(+t.dataset.id); break;
    case 'restart-no': ui.confirmRestart=false; renderResult(+t.dataset.id); break;
    case 'restart-yes': { const rid=+t.dataset.id; store.exams[rid]=blankProgress(store.exams[rid]); save(); ui.confirmRestart=false; toast('Examen reiniciado'); go('exam-'+rid); break; }
    case 'reset': ui.sheet=true; ui.confirmReset=true; renderExam(id); break;
    case 'reset-no': ui.sheet=true; ui.confirmReset=false; renderExam(id); break;
    case 'reset-yes': store.exams[id]=blankProgress(store.exams[id]); save(); ui.sheet=false; renderExam(id); toast('Examen reiniciado'); break;
    case 'export': {
      const code = btoa(unescape(encodeURIComponent(JSON.stringify(store))));
      const box = document.getElementById('import-box');
      try{ await navigator.clipboard.writeText(code); toast('Código copiado'); }catch(err){ box.value = code; box.select(); toast('Selecciona y copia el código del cuadro'); }
      break; }
    case 'import': {
      const v = document.getElementById('import-box').value.trim();
      try{ const data = JSON.parse(decodeURIComponent(escape(atob(v)))); if(!data.exams) throw 0; store = data; save(); toast('Progreso restaurado'); render(); }
      catch(err){ toast('El código no es válido. Cópialo de nuevo entero.'); }
      break; }
  }
});
// close sheet when tapping the dark backdrop
$app.addEventListener('click', e => { if(e.target.classList?.contains('sheet')){ ui.sheet=false; ui.confirmReset=false; renderExam(+$app.dataset.exam); } }, true);


/* ---------- sincronización en la nube por nombre de usuario (Firebase, opcional) ---------- */
const UKEY='gcpde-user';
const sync = { enabled:false, user:null, status:'', timer:null, db:null };
function loadScript(src){ return new Promise((ok,ko)=>{ const el=document.createElement('script'); el.src=src; el.onload=ok; el.onerror=ko; document.head.appendChild(el); }); }
const cleanUser = v => String(v||'').trim().toLowerCase();
const validUser = v => /^[a-z0-9._-]{2,30}$/.test(v);
function schedulePush(){ if(!sync.user || !sync.db) return; clearTimeout(sync.timer); sync.status='Guardando…'; sync.timer=setTimeout(pushRemote, 1200); }
// Antes de guardar se lee lo que hay en la nube y se fusiona pregunta a pregunta,
// así un dispositivo nunca pisa lo que otro ha respondido después.
// lee el progreso de la nube; si aún no está en la colección actual, lo busca en la antigua (C.legacyCollection)
async function readRemote(){
  let doc = await sync.db.collection(C.collection).doc(sync.user).get();
  if(!doc.exists && C.legacyCollection) doc = await sync.db.collection(C.legacyCollection).doc(sync.user).get();
  return (doc.exists && doc.data().exams) || {};
}
async function pushRemote(){
  if(!sync.user || !sync.db) return;
  const ref = sync.db.collection(C.collection).doc(sync.user);
  try{
    let merged;
    await sync.db.runTransaction(async tx => {
      let doc = await tx.get(ref);
      if(!doc.exists && C.legacyCollection) doc = await tx.get(sync.db.collection(C.legacyCollection).doc(sync.user));
      const remote = (doc.exists && doc.data().exams) || {};
      merged = mergeExams(store.exams, remote);
      tx.set(ref, {exams: merged, updated: Date.now()});
    });
    applyMerged(merged);
    sync.status='Guardado en la nube ✓';
  }
  catch(e){ sync.status='Sin conexión: se guardará cuando vuelva la red'; }
  if(location.hash.slice(1)==='' || location.hash==='#home') render();
}
// fusiona el progreso de un examen de dos dispositivos
function mergeExam(a, b){
  if(!a) return b; if(!b) return a;
  const newer = (b.updated||0) > (a.updated||0) ? b : a;
  if(a === b) return newer;
  // el repaso cambia de preguntas en cada tanda: gana entero el más reciente, pero su registro se junta
  if(+a.id === REPASO_ID){
    const seen = new Map(); for(const e of [...(a.log||[]), ...(b.log||[])]) seen.set(e.t+'|'+e.s, e);
    const log = [...seen.values()].sort((x,y)=>x.t-y.t).slice(-REPASO_LOG_MAX);
    return log.length ? {...newer, log} : newer;
  }
  const R = Math.max(a.reset||0, b.reset||0);           // último "reiniciar examen"
  const W = Math.max(a.wipe||0, b.wipe||0);             // borrado total (también los intentos)
  const out = {answers:{}, checked:{}, flagged:{}, t:{}, current:newer.current||1,
               updated:Math.max(a.updated||0, b.updated||0), reset:R, wipe:W};
  const has = (x,n) => n in x.answers || n in x.checked || n in x.flagged;
  const when = (x,n) => (x.t && x.t[n]) || (has(x,n) ? (x.updated||0) : 0);
  const ns = new Set([a,b].flatMap(x=>[...Object.keys(x.answers||{}),...Object.keys(x.checked||{}),...Object.keys(x.flagged||{}),...Object.keys(x.t||{})]));
  for(const n of ns){
    const ta = when(a,n), tb = when(b,n); const w = tb > ta ? b : a; const tw = Math.max(ta,tb);
    if(tw < R) continue;                                   // respondida antes de reiniciar
    if(w.answers && n in w.answers) out.answers[n] = w.answers[n];
    if(w.checked && n in w.checked) out.checked[n] = w.checked[n];
    if(w.flagged && n in w.flagged) out.flagged[n] = w.flagged[n];
    out.t[n] = tw;
  }
  // intentos terminados: se juntan los de los dos dispositivos (cada uno tiene su hora)
  const seen = new Map(); for(const x of [...(a.attempts||[]), ...(b.attempts||[])]) seen.set(x.at, x);
  out.attempts = [...seen.values()].filter(x=>x.at>=W).sort((x,y)=>x.at-y.at);
  const fin = Math.max(a.finished||0, b.finished||0); if(fin && fin >= R) out.finished = fin;
  return out;
}
function mergeExams(a, b){
  const out = {};
  for(const id of new Set([...Object.keys(a||{}), ...Object.keys(b||{})])){
    const x = a[id] && {...a[id], id}, y = b[id] && {...b[id], id};
    const m = mergeExam(x, y); delete m.id; out[id] = m;
  }
  return out;
}
// guarda en este dispositivo lo fusionado sin perder lo que se haya tocado mientras tanto
function applyMerged(merged){
  const before = JSON.stringify(store.exams);
  store.exams = mergeExams(store.exams, merged);
  wipeOld(store.exams);
  try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){}
  return before !== JSON.stringify(store.exams);
}
// al volver a la app (otra pestaña, otro dispositivo) trae lo último de la nube
let lastPull = 0;
async function refreshFromCloud(){
  if(!sync.user || !sync.db || document.visibilityState!=='visible' || Date.now()-lastPull < 5000) return;
  lastPull = Date.now();
  try{
    const remote = await readRemote();
    if(applyMerged(remote)){
      await Promise.all(Object.keys(store.exams).filter(id=>entry(+id)).map(id=>getExam(+id).catch(()=>null)));
      const y = scrollY; await render(); scrollTo(0, y);
    }
  }catch(e){}
}
document.addEventListener('visibilitychange', refreshFromCloud);
window.addEventListener('focus', refreshFromCloud);
window.addEventListener('online', () => schedulePush());
// fresh = acabas de entrar con un usuario: se carga su progreso de la nube tal cual,
// sin compararlo ni fusionarlo con lo de este dispositivo y sin escribir nada en la nube
async function pullRemote(fresh){
  try{
    const remote = await readRemote();
    store.exams = (fresh || (store.owner && store.owner!==sync.user)) ? remote : mergeExams(store.exams, remote);
    wipeOld(store.exams);
    store.owner = sync.user;
    try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){}
    await Promise.all(Object.keys(store.exams).filter(id=>entry(+id)).map(id=>getExam(+id).catch(()=>null)));
    if(fresh) sync.status='Progreso cargado de la nube ✓'; else await pushRemote();
  }catch(e){ sync.status='No se pudo leer la nube; sigues con el progreso de este dispositivo'; }
}
async function initSync(){
  const cfg = window.FIREBASE_CONFIG; if(!cfg || !cfg.apiKey) return;
  const B='https://www.gstatic.com/firebasejs/10.12.2/';
  try{
    await loadScript(B+'firebase-app-compat.js'); await loadScript(B+'firebase-firestore-compat.js');
    if(window.APPCHECK_SITE_KEY) await loadScript(B+'firebase-app-check-compat.js');
  }catch(e){ return; }
  firebase.initializeApp(cfg);
  // App Check: solo esta web puede hablar con Firestore.
  if(window.APPCHECK_SITE_KEY){ try{ firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider(window.APPCHECK_SITE_KEY), true); }catch(e){} }
  sync.db = firebase.firestore(); sync.enabled = true;
  let u=null; try{ u=localStorage.getItem(UKEY); }catch(e){}
  // el usuario es el mismo en todas las certificaciones: si se salió desde otra, aquí también
  if(!u && store.owner){ store = {exams:{}, last:null, owner:null}; try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){} render(); }
  if(u && validUser(u)){ sync.user=u; sync.status='Sincronizando…'; render(); await pullRemote(); }
  render();
}
async function login(){
  const v = cleanUser(document.getElementById('user-box')?.value);
  if(!validUser(v)){ toast('Usa de 2 a 30 letras, números, punto, guion o guion bajo'); return; }
  sync.user=v; try{ localStorage.setItem(UKEY, v); }catch(e){}
  // al entrar (vengas de otro usuario o sin usuario) lo de este dispositivo se descarta: no se sube ni se mezcla
  store.exams = {}; store.owner = v; try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){}
  sync.status='Sincronizando…'; render(); await pullRemote(true); render(); toast('Hola, '+v);
}
function logout(){
  clearTimeout(sync.timer); sync.user=null; sync.status='';
  try{ localStorage.removeItem(UKEY); }catch(e){}
  store = {exams:{}, last:null, owner:null};
  try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){}
  render(); toast('Has salido');
}

$app.addEventListener('submit', e => { if(e.target.id==='login-form'){ e.preventDefault(); login(); } });

/* ---------- boot ---------- */
(async function boot(){
  try{ const r = await fetch('exams/index.json',{cache:'no-cache'}); index = await r.json(); }catch(e){ index = []; }
  await loadTemas();
  // preload exams with progress so Repaso and stats are accurate
  await Promise.all(Object.keys(store.exams).filter(id=>entry(+id)).map(id=>getExam(+id).catch(()=>null)));
  if(store.repasoHist && Object.keys(store.repasoHist).some(r=>r.startsWith('x:'))) await loadExtra();
  if(!location.hash && store.last) location.replace('#'+store.last);
  render();
  initSync();
  if('serviceWorker' in navigator && location.protocol==='https:'){ navigator.serviceWorker.register('../sw.js', {scope:'../'}).catch(()=>{}); }
})();
})();
