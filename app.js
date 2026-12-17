{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
const RES={ok:'Localizado no local',mov:'Localizado em outro local',nl:'Não localizado',bx:'Baixado / sucata'};
const RESC={ok:'c-ok',mov:'c-mov',nl:'c-nl',bx:'c-bx'};
const POSSE=['PRÓPRIO','LOCADO','COMODATO','EMPRESTADO'];
const COND=['Em uso','Reserva / guardado','Com defeito','Em manutenção externa','Inservível'];
const CATS=['Geral','Plaqueta / etiqueta','Patrimônio / QR','Outra'];
const REQ=['desc','fab','mod','unid','sala','pos'];
const REQN={desc:'Descrição',fab:'Fabricante',mod:'Modelo',unid:'Unidade',sala:'Setor/sala',pos:'Situação'};
const EMPN={EC:'NPEC - ENGENHARIA CLÍNICA',RF:'NPEC - REFRIGERAÇÃO'};
let EQ=[],BY={},C={},view='busca',prev='busca',shown=60,cur=null,busy=false,cloudOk=false,lastErr='';
let CFG={};try{CFG=JSON.parse(localStorage.getItem('npec-cfg')||'{}')}catch(e){}
let me='';try{me=localStorage.getItem('npec-conf')||''}catch(e){}
const toast=t=>{const e=$('#toast');e.textContent=t;e.classList.remove('hidden');clearTimeout(toast.h);toast.h=setTimeout(()=>e.classList.add('hidden'),t.length>90?9000:3500)};
const ask=(t,input)=>new Promise(r=>{$('#dlg-t').textContent=t;const i=$('#dlg-i');i.classList.toggle('hidden',input===undefined);i.value=input||'';$('#dlg').classList.remove('hidden');if(input!==undefined)i.focus();
  const done=v=>{$('#dlg').classList.add('hidden');$('#dlg-y').onclick=$('#dlg-n').onclick=null;r(v)};$('#dlg-y').onclick=()=>done(input===undefined?true:i.value.trim());$('#dlg-n').onclick=()=>done(input===undefined?false:null)});
const now=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
const sKey=r=>norm([r.desc,r.fab,r.mod,r.unid,r.sala,r.ns,r.pat,r.qr,r.obs].join(' '));

/* ---------- configuração (link #cfg=) ---------- */
(function(){const m=location.hash.match(/^#cfg=([\w-]+=*)$/);if(!m)return;
  try{const j=JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g,'+').replace(/_/g,'/')))));if(j.u&&j.k){CFG=j;localStorage.setItem('npec-cfg',JSON.stringify(CFG))}}catch(e){}
  history.replaceState(null,'',location.pathname)})();

/* ---------- armazenamento local ---------- */
let idb=null;
const idbOpen=()=>new Promise(res=>{try{const r=indexedDB.open('npec-inv-gh',1);r.onupgradeneeded=()=>{r.result.createObjectStore('conf',{keyPath:'id'});r.result.createObjectStore('ph',{keyPath:'p'});r.result.createObjectStore('th',{keyPath:'p'})};r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch(e){res(null)}});
const tx=(st,mode,fn)=>new Promise((res,rej)=>{if(!idb)return res(null);try{const t=idb.transaction(st,mode),s=t.objectStore(st);const q=fn(s);t.oncomplete=()=>res(q&&q.result);t.onerror=()=>rej(t.error)}catch(e){rej(e)}});
const putC=r=>tx('conf','readwrite',s=>s.put(r)).catch(()=>{});
const PH={},TH={},URLS={};
const putPh=(p,blob)=>{PH[p]=blob;return tx('ph','readwrite',s=>s.put({p,blob})).catch(()=>{})};
const delPh=p=>{delete PH[p];return tx('ph','readwrite',s=>s.delete(p)).catch(()=>{})};
const putTh=(p,blob)=>{TH[p]=blob;return tx('th','readwrite',s=>s.put({p,blob})).catch(()=>{})};
const objUrl=(k,b)=>URLS[k]||(URLS[k]=URL.createObjectURL(b));
const thumbUrl=f=>TH[f.p]?objUrl('t'+f.p,TH[f.p]):PH[f.p]?objUrl('f'+f.p,PH[f.p]):'';
const fullUrl=f=>PH[f.p]?objUrl('f'+f.p,PH[f.p]):thumbUrl(f);
async function mkThumb(blob){try{const b=await createImageBitmap(blob),sc=Math.min(1,420/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*sc);c.height=Math.round(b.height*sc);c.getContext('2d').drawImage(b,0,0,c.width,c.height);return await new Promise(r=>c.toBlob(r,'image/jpeg',.75))}catch(e){return null}}
const pendPh=()=>Object.values(C).reduce((n,r)=>n+(r.fotos||[]).filter(f=>!f.a).length,0);
const pendCount=()=>Object.values(C).filter(r=>r._d).length+pendPh();

/* ---------- servidor Google ---------- */
async function api(a,body={}){
  if(!CFG.u)throw new Error('sem configuração');
  const r=await fetch(CFG.u,{method:'POST',body:JSON.stringify({a,k:CFG.k,...body})});
  const j=await r.json();if(!j.ok)throw new Error(j.err||'erro');return j;
}
function status(){
  const n=$('#net'),p=pendCount(),off=!navigator.onLine;
  n.className='pill '+(off?'off':!CFG.u?'off':p?'pend':cloudOk?'on':'');
  n.textContent=!CFG.u?'Não configurado':off?`Sem internet · ${p} na fila`:p?`${p} pendente(s) de envio`:cloudOk?'Tudo salvo no Drive':'Conectando…';
  $('#who').textContent='Conferente: '+(me||'toque para informar');
}
addEventListener('online',()=>{status();sync()});addEventListener('offline',status);
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(blob)});
async function sync(){
  if(busy||!navigator.onLine||!CFG.u)return;busy=true;
  try{
    for(const r of Object.values(C)){
      if(r._del){try{await api('del',{id:r.id});delete C[r.id];await tx('conf','readwrite',s=>s.delete(r.id))}catch(e){lastErr=e.message;break}continue}
      let fail=false;
      for(const f of (r.fotos||[])){
        if(f.a||!PH[f.p])continue;
        try{const blob=PH[f.p];const j=await api('photo',{id:r.id,p:f.p,c:f.c,t:f.t,mime:blob.type||'image/jpeg',desc:r.desc||'',data:await b64(blob)});f.a=j.fid;r.pasta=j.pasta;r._d=1;await putC(r);status()}
        catch(e){lastErr=e.message;fail=true;break}
      }
      if(fail)break;
      if(r._d){
        const v=r.v,body={...r};delete body._d;delete body._s;
        try{await api('save',{r:body});if(C[r.id]&&C[r.id].v===v){delete C[r.id]._d;await putC(C[r.id]);for(const f of r.fotos||[])if(f.a&&PH[f.p])await delPh(f.p)}cloudOk=true}
        catch(e){lastErr=e.message;break}
      }
    }
  }finally{busy=false;status();if(view==='prog')renderProg();if(view==='exp')renderExp()}
}
async function pull(){
  if(!navigator.onLine||!CFG.u)return;
  try{const j=await api('list');cloudOk=true;
    for(const r of j.rs){const l=C[r.id];if(l&&(l._d||(l.v||0)>(r.v||0)))continue;r._s=sKey(r);C[r.id]=r;putC(r)}
    status();refresh();
  }catch(e){lastErr=e.message;status()}
}
setInterval(()=>{if(pendCount())sync()},30000);
setInterval(pull,180000);

/* ---------- busca ---------- */
function inc(r){return (r.res==='ok'||r.res==='mov')&&REQ.some(k=>!r[k])}
function card(e,r){
  const st=r?r.res:'pend';
  const ch=r?`<span class="chip ${RESC[st]}">${esc(RES[st])}</span>${inc(r)?' <span class="chip c-inc">Falta campo</span>':''}`:'<span class="chip c-pend">Não conferido</span>';
  const t=r&&r.desc||e&&(e.desc||e.tipo)||'—';
  const fm=[r?r.fab:e.fab,r?r.mod:e.mod].filter(Boolean).join(' · ');
  const loc=r?[r.unid,r.sala].filter(Boolean).join(' › '):[e.unid,e.sala].filter(Boolean).join(' › ');
  const ids=e?[`ID ${e.id}`,e.qr,e.pat&&'Pat. '+e.pat,e.ns&&'NS '+e.ns,e.emp==='RF'?'Refrigeração':'Eng. Clínica',e.st!=='Ativo'&&e.st&&'Arkmeds: '+e.st].filter(Boolean):['Novo'];
  return `<button class="item" type="button" data-id="${esc(e?'A'+e.id:r.id)}"><b>${esc(t)}</b><span>${r&&!e?'<span class="chip c-novo">Novo</span> ':''}${ch}</span><span>${esc(fm||'sem fabricante/modelo')}</span><span></span><span class="meta">${esc(loc||'sem local')}<br>${esc(ids.join(' · '))}${r&&r.fotos&&r.fotos.length?` · ${r.fotos.length} foto(s)`:''}</span></button>`;
}
function search(){
  const q=norm($('#q').value).trim(),emp=$('#f-emp').value,un=$('#f-unid').value,st=$('#f-st').value;
  const terms=q.split(/\s+/).filter(Boolean);
  let out=[];
  if(st!=='novo')for(const e of EQ){
    if(emp&&e.emp!==emp)continue;if(un&&e.unid!==un)continue;
    const r=C['A'+e.id];
    if(st==='pend'&&r)continue;if(st==='feito'&&!r)continue;if(st==='nl'&&!(r&&r.res==='nl'))continue;if(st==='inc'&&!(r&&inc(r)))continue;
    if(terms.length&&!terms.every(t=>e._s.includes(t)||(r&&r._s&&r._s.includes(t))))continue;
    out.push([e,r]);
  }
  if(!st||st==='novo'||st==='feito'||st==='inc')for(const r of Object.values(C)){
    if(r.ark||r._del)continue;if(emp&&r.emp!==emp)continue;if(un&&r.unid!==un)continue;if(st==='inc'&&!inc(r))continue;
    if(terms.length&&!terms.every(t=>(r._s||'').includes(t)))continue;
    out.unshift([null,r]);
  }
  $('#count').textContent=`${out.length} equipamento(s)`;
  $('#res').innerHTML=out.slice(0,shown).map(([e,r])=>card(e,r)).join('')||'<p class="muted">Nada encontrado. Se o equipamento está na sua frente e não aparece, cadastre como não cadastrado.</p>';
  $('#mais').classList.toggle('hidden',out.length<=shown);
}
let qt;$('#q').addEventListener('input',()=>{clearTimeout(qt);qt=setTimeout(()=>{shown=60;const v=$('#q').value.trim();
  if(/^https?:\/\//i.test(v)||/^QR\s*\d+$/i.test(v)||/^\d{6}$/.test(v)){const h=findCode(v);if(h.length===1){openFicha('A'+h[0].id);return}}
  search()},250)});
['#f-emp','#f-unid','#f-st'].forEach(s=>$(s).addEventListener('change',()=>{shown=60;search()}));
$('#mais').onclick=()=>{shown+=60;search()};
document.addEventListener('click',ev=>{const b=ev.target.closest('.item[data-id]');if(b)openFicha(b.dataset.id)});

/* ---------- códigos ---------- */
function findCode(v){
  v=String(v).trim();const dig=s=>norm(s).replace(/[^0-9A-Z]/g,'');const nd=dig(v);
  const idm=v.match(/^0*(\d{1,6})$/);if(idm&&v.length===6&&BY[+idm[1]])return [BY[+idm[1]]];
  const idu=v.match(/^https?:.*?(\d{6})\/?$/);if(idu&&BY[+idu[1]])return [BY[+idu[1]]];
  let hit=EQ.filter(e=>[e.qr,e.tag,e.ns,e.pat].some(f=>f&&dig(f)===nd));
  if(!hit.length){const m=v.match(/QR\s*0*(\d+)/i);if(m)hit=EQ.filter(e=>(e.qr&&dig(e.qr)==='QR'+m[1].padStart(6,'0'))||(e.tag&&dig(e.tag).includes(m[1].padStart(6,'0'))))}
  if(!hit.length&&/^https?:/i.test(v)){const m=v.match(/(\d+)\/?(?:[?#].*)?$/);if(m&&BY[m[1]])hit=[BY[m[1]]]}
  if(!hit.length&&nd.length>=4)hit=EQ.filter(e=>[e.qr,e.tag,e.ns,e.pat].some(f=>f&&dig(f).includes(nd)));
  return hit;
}
function gotCode(v,target){
  if(target){const i=$(`#v-ficha input[data-k=${target}]`);if(i){i.value=v;cur.r[target]=v;toast('Código lido: '+v)}return}
  const hit=findCode(v);
  if(hit.length===1){toast('Código lido: '+v);openFicha('A'+hit[0].id);return}
  show('busca');const m=String(v).match(/QR\s*0*\d+/i);$('#q').value=m?m[0]:v;shown=60;search();
  toast(hit.length?`Código lido: ${v} (${hit.length} possíveis)`:`Código lido: ${v}. Nenhum equipamento com esse código: confira ou cadastre como novo.`);
}

/* ---------- leitor ao vivo ---------- */
let stream=null,det=null,zx=null,scanT=null,scanTarget=null;
const loadJs=src=>new Promise(ok=>{const s=document.createElement('script');s.src=src;s.onload=()=>ok(true);s.onerror=()=>ok(false);document.head.append(s)});
async function readers(){
  if(det||zx)return;
  if('BarcodeDetector' in window){try{det=new BarcodeDetector({formats:await BarcodeDetector.getSupportedFormats()})}catch(e){det=null}}
  if(!det){if(!window.ZXing)await loadJs('zxing.min.js');if(window.ZXing){const Z=ZXing,h=new Map();h.set(Z.DecodeHintType.TRY_HARDER,true);const r=new Z.MultiFormatReader();r.setHints(h);zx={Z,r,h}}}
}
async function openScan(target){
  scanTarget=target||null;$('#scan').classList.remove('hidden');$('#scan .frame').classList.remove('hit');$('#scan-msg').textContent='Abrindo câmera…';
  await readers();
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
    const v=$('#scan video');v.srcObject=stream;await v.play();
    const tr=stream.getVideoTracks()[0];try{const c=tr.getCapabilities&&tr.getCapabilities();if(c&&c.focusMode&&c.focusMode.includes('continuous'))await tr.applyConstraints({advanced:[{focusMode:'continuous'}]})}catch(e){}
    $('#scan-msg').textContent=target?'Aponte para o código que vai preencher o campo.':'Aponte para o QR ou código de barras da etiqueta.';
    scanLoop();
  }catch(e){$('#scan-msg').textContent='Não consegui abrir a câmera. Libere a câmera para este site (cadeado ao lado do endereço) e tente de novo.'}
}
function closeScan(){clearTimeout(scanT);scanT=null;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}$('#scan video').srcObject=null;$('#scan').classList.add('hidden')}
const scv=document.createElement('canvas'),scx=scv.getContext('2d',{willReadFrequently:true});
async function scanLoop(){
  if(!stream)return;const v=$('#scan video');
  if(v.readyState>=2){
    const W=v.videoWidth,H=v.videoHeight,sw=W*.8,sh=H*.6,sx=(W-sw)/2,sy=(H-sh)/2.4;
    scv.width=sw;scv.height=sh;scx.drawImage(v,sx,sy,sw,sh,0,0,sw,sh);
    let val=null;
    try{if(det){const r=await det.detect(scv);if(r.length)val=r[0].rawValue}
      else if(zx){try{const res=zx.r.decode(new zx.Z.BinaryBitmap(new zx.Z.HybridBinarizer(new zx.Z.HTMLCanvasElementLuminanceSource(scv))),zx.h);if(res)val=res.getText()}catch(e){}}}catch(e){}
    if(val){$('#scan .frame').classList.add('hit');try{navigator.vibrate&&navigator.vibrate(120)}catch(e){}const t=scanTarget;setTimeout(()=>{closeScan();gotCode(val,t)},250);return}
  }
  scanT=setTimeout(scanLoop,det?120:250);
}
$('#scan-x').onclick=closeScan;
$('#scan-open').onclick=()=>openScan();

/* ---------- ficha ---------- */
const F=[['desc','Descrição (Plano de Descrição)',1,'l-desc'],['fab','Fabricante',1,'l-fab'],['mod','Modelo',1,'l-mod'],['unid','Unidade',1,'l-unid2'],['sala','Setor / sala',1,'l-sala'],['ns','Nº de série',0,'',1],['pat','Patrimônio (número completo)',0,'',1],['qr','QR / etiqueta física',0,'',1],['dono','Proprietário / locador',0,'l-dono']];
function base(e){return e?{emp:e.emp,desc:e.desc||e.tipo||'',fab:e.fab||'',mod:e.mod||'',unid:e.unid||'',sala:e.sala||'',ns:e.ns||'',pat:e.pat||'',qr:e.qr||'',pos:e.pos||'',dono:e.dono||''}:{emp:'EC'}}
function openFicha(id){
  const e=id[0]==='A'?BY[id.slice(1)]:null,saved=C[id];
  cur={id,e,r:saved&&!saved._del?JSON.parse(JSON.stringify(saved)):{id,ark:e?e.id:null,res:'',...base(e),cond:'',obs:'',fotos:[]}};
  delete cur.r._d;delete cur.r._s;delete cur.r._del;
  show('ficha');renderFicha();scrollTo(0,0);
}
function opts(list,v){return ['<option value=""></option>',...list.map(o=>`<option${o===v?' selected':''}>${esc(o)}</option>`)].join('')}
function renderFicha(){
  const {e,r}=cur,b=base(e),saved=C[cur.id]&&!C[cur.id]._del?C[cur.id]:null;
  const ark=e?`<div class="ark"><div class="row"><h3 class="grow" style="font-size:22px">No Arkmeds · ID ${esc(e.id)}</h3><span class="chip ${e.st==='Ativo'?'c-ok':'c-bx'}">${esc(e.st||'')}</span></div><dl>${[
    ['Tipo',e.tipo],['Fabricante',e.fab],['Modelo',e.mod],['Unidade',e.unid],['Identificação / TAG',e.tag],['QR',e.qr],['Nº série',e.ns],['Patrimônio',e.pat],['Posse',e.pos],['Proprietário',e.dono],['Criticidade',e.crit],['Reg. ANVISA',e.anv],['Observações',e.obs],['Faltava no Arkmeds',e.pend]
  ].filter(x=>x[1]).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div>`:'<div class="ark"><h3 style="font-size:22px">Equipamento novo</h3><p class="muted small" style="margin:4px 0 0">Não estava no Arkmeds. Preencha tudo o que conseguir ver na plaqueta.</p></div>';
  const fld=([k,l,req,dl,sc])=>{const ch=e&&r[k]!==b[k],ms=req&&!r[k]&&(r.res==='ok'||r.res==='mov');return `<label class="${ch?'chg':''} ${ms?'miss':''}">${esc(l)}${req?' <span class="req">*</span>':''}${sc?` <button type="button" class="btn sm" data-scan="${k}" style="min-height:32px;padding:2px 10px;margin-left:6px">ler código</button>`:''}<input data-k="${k}" value="${esc(r[k])}" ${dl?`list="${dl}"`:''} autocomplete="off"></label>`};
  $('#v-ficha').innerHTML=`
  <div class="row"><button class="btn" id="back" type="button">‹ Voltar</button><h2 class="grow" style="font-size:30px">${esc(r.desc||'Conferência')}</h2></div>
  ${ark}
  <div class="sec"><h3>1. O que você encontrou?</h3><div class="seg" id="seg">${Object.entries(RES).map(([k,v])=>`<button type="button" data-v="${k}" aria-pressed="${r.res===k}">${esc(v)}</button>`).join('')}</div></div>
  <div class="sec"><h3>2. Fotos</h3><p class="muted small" style="margin:0 0 8px">Sem limite e na qualidade original. Tire pelo menos uma geral e uma da plaqueta com série e modelo.</p>
    <div class="row">${CATS.map((c,i)=>`<label class="btn dark" style="display:flex;align-items:center" for="cam-${i}">${esc(c)}</label><input id="cam-${i}" data-cat="${esc(c)}" class="hidden cam" type="file" accept="image/*" capture="environment">`).join('')}
      <label class="btn" style="display:flex;align-items:center" for="gal">Da galeria</label><input id="gal" data-cat="Galeria" class="hidden cam" type="file" accept="image/*" multiple></div>
    <div class="photos" id="photos"></div></div>
  <div class="sec"><h3>3. Dados para o Neovero</h3><p class="muted small" style="margin:0 0 8px">Já vem com o que estava no Arkmeds. Corrija o que estiver diferente da etiqueta e do local. Borda azul = alterado; laranja = obrigatório vazio.</p>
    <div class="grid">
      <label>Empresa no Neovero <span class="req">*</span><select data-k="emp"><option value="EC"${r.emp==='EC'?' selected':''}>Engenharia Clínica</option><option value="RF"${r.emp==='RF'?' selected':''}>Refrigeração</option></select></label>
      ${F.map(fld).join('')}
      <label class="${e&&r.pos!==b.pos?'chg':''} ${!r.pos&&(r.res==='ok'||r.res==='mov')?'miss':''}">Situação (posse) <span class="req">*</span><select data-k="pos">${opts(POSSE,r.pos)}</select></label>
      <label>Condição de uso<select data-k="cond">${opts(COND,r.cond)}</select></label>
    </div>
    <label style="margin-top:12px">Observações<textarea data-k="obs">${esc(r.obs)}</textarea></label>
  </div>
  <div class="stick"><button class="btn pri grow" id="save" type="button">Salvar conferência</button><button class="btn" id="save-scan" type="button">Salvar e ler próximo</button>${saved?'<button class="btn" id="undo" type="button">Apagar conferência</button>':''}</div>
  <p class="muted small">${saved&&saved.por?`Última conferência: ${esc(saved.por)} em ${esc(saved.em)}`:''}${saved&&saved.pasta?` · <a href="${esc(saved.pasta)}" target="_blank" rel="noopener">fotos no Drive</a>`:''}</p>`;
  fillSala();renderPhotos();
}
function fillSala(){const u=cur&&cur.r.unid;$('#l-sala').innerHTML=[...new Set(EQ.filter(e=>!u||e.unid===u).map(e=>e.sala).filter(Boolean).concat(Object.values(C).filter(r=>!u||r.unid===u).map(r=>r.sala).filter(Boolean)))].sort().map(s=>`<option value="${esc(s)}">`).join('');
  const f=cur&&cur.r.fab;$('#l-mod').innerHTML=[...new Set(EQ.filter(e=>!f||e.fab===f).map(e=>e.mod).filter(Boolean))].sort().map(s=>`<option value="${esc(s)}">`).join('')}
function renderPhotos(){
  const el=$('#photos');if(!el)return;
  el.innerHTML=cur.r.fotos.map((f,i)=>{const u=thumbUrl(f);return `<button class="ph" type="button" data-i="${i}">${u?`<img loading="lazy" alt="${esc(f.c)}" src="${esc(u)}">`:'<span style="top:40%;bottom:auto;background:none;color:inherit">no Drive</span>'}${f.a?'':'<span class="q">na fila</span>'}<span>${esc(f.c)}</span></button>`}).join('')||'<p class="muted small">Nenhuma foto ainda.</p>';
}
$('#v-ficha').addEventListener('input',ev=>{const k=ev.target.dataset.k;if(!k||!cur)return;cur.r[k]=ev.target.value;if(k==='unid'||k==='fab')fillSala()});
$('#v-ficha').addEventListener('change',ev=>{const k=ev.target.dataset.k;if(k&&cur)cur.r[k]=ev.target.value;if(ev.target.classList.contains('cam'))addPhotos(ev.target)});
$('#v-ficha').addEventListener('click',async ev=>{
  const t=ev.target;
  if(t.id==='back'){show(prev);return}
  if(t.dataset.scan){ev.preventDefault();openScan(t.dataset.scan);return}
  const sb=t.closest('#seg button');if(sb){cur.r.res=sb.dataset.v;if(sb.dataset.v==='mov'&&cur.e&&cur.r.sala===cur.e.sala)cur.r.sala='';renderFicha();if(cur.r.res==='mov')setTimeout(()=>$('input[data-k=sala]').focus(),50);return}
  const ph=t.closest('.ph');if(ph){openViewer(+ph.dataset.i);return}
  if(t.id==='save')save(false);
  if(t.id==='save-scan')save(true);
  if(t.id==='undo'&&await ask('Apagar esta conferência? O equipamento volta para "não conferido". As fotos já enviadas continuam no Drive.')){const r=C[cur.id];r._del=1;r._d=1;await putC(r);toast('Conferência apagada');sync();show(prev)}
});
async function addPhotos(inp){
  const files=[...inp.files];inp.value='';
  for(const f of files){
    const p='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
    await putPh(p,f);const th=await mkThumb(f);if(th)await putTh(p,th);
    cur.r.fotos.push({p,a:null,c:inp.dataset.cat,t:now()});
  }
  renderPhotos();
  if(C[cur.id]&&!C[cur.id]._del)await persist(false);else toast(`${files.length} foto(s) adicionada(s). Toque em Salvar para registrar.`);
}
let vi=-1;
function openViewer(i){vi=i;const f=cur.r.fotos[i],u=fullUrl(f);$('#v-img').src=u||'';$('#v-cap').textContent=`${f.c} · ${f.t}${f.a?' · no Drive':' · na fila de envio'}${u?'':' · (foto só no Drive)'}`;$('#viewer').classList.remove('hidden')}
$('#v-x').onclick=()=>{$('#viewer').classList.add('hidden');$('#v-img').removeAttribute('src')};
$('#v-del').onclick=async()=>{$('#viewer').classList.add('hidden');if(!await ask('Tirar esta foto da conferência? (se já foi enviada, o arquivo continua na pasta do Drive)'))return;const[f]=cur.r.fotos.splice(vi,1);if(!f.a)delPh(f.p);renderPhotos();if(C[cur.id])persist(false)};

async function persist(msg){
  const r=cur.r,old=C[r.id];
  if(old)for(const f of r.fotos){const o=(old.fotos||[]).find(x=>x.p===f.p);if(o&&o.a)f.a=o.a}
  if(old&&old.pasta)r.pasta=old.pasta;
  r.por=me;r.em=now();r.v=Date.now();r._d=1;r._s=sKey(r);
  C[r.id]=JSON.parse(JSON.stringify(r));cur.r=JSON.parse(JSON.stringify(r));delete cur.r._d;
  await putC(C[r.id]);status();sync();
  if(msg)toast(navigator.onLine&&CFG.u?'Salvo. Enviando para o Drive…':'Salvo no tablet. Envia quando a internet voltar.');
}
async function save(next){
  const r=cur.r;
  if(!r.res){toast('Escolha primeiro o que você encontrou (passo 1)');$('#seg').scrollIntoView({block:'center'});return}
  if(!me){const n=await ask('Seu nome (fica registrado em cada conferência):','');if(!n)return;me=n;try{localStorage.setItem('npec-conf',me)}catch(e){};status()}
  const miss=(r.res==='ok'||r.res==='mov')?REQ.filter(k=>!r[k]):[];
  if(miss.length&&!await ask(`Faltam campos obrigatórios do Neovero: ${miss.map(k=>REQN[k]).join(', ')}. Salvar mesmo assim? (fica marcado como "Falta campo")`))return;
  await persist(true);show(prev);if(next)openScan();
}
$('#novo').onclick=()=>{const id='N'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);cur={id,e:null,r:{id,ark:null,res:'ok',emp:$('#f-emp').value||'EC',desc:'',fab:'',mod:'',unid:$('#f-unid').value||'',sala:'',ns:'',pat:'',qr:'',pos:'',dono:'',cond:'',obs:'',fotos:[]}};show('ficha');renderFicha()};

/* ---------- por local ---------- */
let openSala='';
function renderLocal(){
  const u=$('#l-unid').value,out=$('#l-out');
  if(!u){out.innerHTML='<p class="muted">Escolha a unidade para ver as salas e o que o Arkmeds diz que existe em cada uma.</p>';return}
  const g={};for(const e of EQ.filter(e=>e.unid===u))(g[e.sala||'(sem sala no Arkmeds)']??=[]).push(e);
  const novos=Object.values(C).filter(r=>!r.ark&&!r._del&&r.unid===u);
  const live=id=>{const r=C[id];return r&&!r._del?r:null};
  out.innerHTML=Object.keys(g).sort().map(s=>{const l=g[s],d=l.filter(e=>live('A'+e.id)).length;
    return `<details class="ark" style="margin:0"${openSala===s?' open':''} data-s="${esc(s)}"><summary style="min-height:44px;display:flex;gap:10px;align-items:center;cursor:pointer"><b class="grow">${esc(s)}</b><span class="chip ${d===l.length?'c-ok':'c-pend'}">${d}/${l.length}</span></summary><div class="list">${l.map(e=>card(e,live('A'+e.id))).join('')}</div></details>`}).join('')
    +(novos.length?`<h3 style="margin-top:12px">Novos nesta unidade</h3><div class="list">${novos.map(r=>card(null,r)).join('')}</div>`:'');
}
$('#l-unid').addEventListener('change',renderLocal);
$('#l-out').addEventListener('toggle',ev=>{if(ev.target.open)openSala=ev.target.dataset.s},true);

/* ---------- progresso ---------- */
function renderProg(){
  const conf=Object.values(C).filter(r=>!r._del),ark=conf.filter(r=>r.ark),cnt=k=>ark.filter(r=>r.res===k).length;
  const fotos=conf.reduce((n,r)=>n+(r.fotos||[]).length,0);
  const units=[...new Set(EQ.map(e=>e.unid))].map(u=>{const l=EQ.filter(e=>e.unid===u),rs=l.map(e=>C['A'+e.id]).filter(r=>r&&!r._del);return{u,t:l.length,ok:rs.filter(r=>r.res==='ok').length,mov:rs.filter(r=>r.res==='mov').length,nl:rs.filter(r=>r.res==='nl'||r.res==='bx').length}}).sort((a,b)=>b.t-a.t);
  $('#v-prog').innerHTML=`<h2 style="font-size:40px">${ark.length} de ${EQ.length} conferidos</h2>
  <div class="hero"><div><b>${cnt('ok')}</b>no local certo</div><div><b>${cnt('mov')}</b>em outro local</div><div><b>${cnt('nl')+cnt('bx')}</b>não localizados ou baixados</div><div><b>${conf.filter(r=>!r.ark).length}</b>novos, fora do Arkmeds</div><div><b>${conf.filter(inc).length}</b>com campo faltando</div><div><b>${fotos}</b>fotos (${pendPh()} na fila)</div></div>
  <p class="small muted">Verde: no local · Azul: em outro local · Vermelho: não localizado/baixado</p>
  <table><tbody>${units.map(x=>`<tr><td style="width:45%">${esc(x.u)}</td><td style="width:55%"><div class="bar">${[[x.ok,'var(--ok)'],[x.mov,'var(--blue)'],[x.nl,'var(--bad)']].map(([n,c])=>`<i style="width:${n/x.t*100}%;background:${c}"></i>`).join('')}</div><span class="small muted">${x.ok+x.mov+x.nl}/${x.t}</span></td></tr>`).join('')}</tbody></table>`;
}

/* ---------- exportar ---------- */
const COLS=[['Empresa no Neovero',r=>EMPN[r.emp]||''],['Resultado',r=>RES[r.res]||''],['ID Arkmeds',r=>r.ark||''],['Descrição (Plano)',r=>r.desc],['Fabricante',r=>r.fab],['Modelo',r=>r.mod],['Unidade',r=>r.unid],['Setor/sala',r=>r.sala],['Nº série',r=>r.ns],['Patrimônio',r=>r.pat],['QR/etiqueta',r=>r.qr],['Situação (posse)',r=>r.pos],['Proprietário/locador',r=>r.dono],['Condição',r=>r.cond],['Observações',r=>r.obs],['Fotos',r=>(r.fotos||[]).length],['Campos faltando',r=>inc(r)?'SIM':''],['Conferido por',r=>r.por],['Data',r=>r.em]];
function dl(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.append(a);a.click();a.remove();$('#exp-msg').textContent='Arquivo gerado: '+name}
$('#csv').onclick=()=>{const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const rows=Object.values(C).filter(r=>!r._del).map(r=>COLS.map(([,f])=>q(f(r))).join(';'));dl(`conferencia_${now().slice(0,10)}.csv`,'﻿'+[COLS.map(c=>q(c[0])).join(';'),...rows].join('\r\n'),'text/csv')};
$('#json').onclick=()=>dl(`conferencia_backup_${now().slice(0,10)}.json`,JSON.stringify(Object.values(C).map(r=>{const x={...r};delete x._s;return x}),null,1),'application/json');
$('#sync').onclick=async()=>{if(!navigator.onLine)return toast('Sem internet agora');toast('Sincronizando…');await sync();await pull();toast(lastErr&&pendCount()?'Ainda há pendências: '+lastErr:'Sincronizado')};
function renderExp(){$('#exp-info').innerHTML=`<p style="margin:0"><b>${Object.values(C).filter(r=>!r._del).length}</b> conferências neste tablet · <b>${pendCount()}</b> item(ns) aguardando envio${lastErr&&pendCount()?` · último erro: ${esc(lastErr)}`:''}.</p><p class="small muted" style="margin:6px 0 0">Sem internet, continue trabalhando: tudo fica guardado no tablet e sobe sozinho quando a internet voltar. Pode até fechar o app.</p>`}

/* ---------- navegação ---------- */
function refresh(){if(view==='busca')search();if(view==='local')renderLocal();if(view==='prog')renderProg();if(view==='exp')renderExp()}
function show(v){if(v==='ficha'&&view!=='ficha')prev=view;else if(v!=='ficha')prev=v;view=v;
  for(const s of ['busca','local','prog','exp','ficha','cfg'])$('#v-'+s).classList.toggle('hidden',s!==v);
  document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===v));
  if(v!=='ficha')cur=null;refresh();}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.t));
$('#who').onclick=async()=>{const n=await ask('Nome do conferente:',me);if(n){me=n;try{localStorage.setItem('npec-conf',me)}catch(e){}status()}};
$('#net').onclick=()=>show('exp');

/* ---------- lista criptografada ---------- */
const ub=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function decrypt(enc,pin){
  const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:ub(enc.s),iterations:enc.n,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:ub(enc.i)},key,ub(enc.d))));
}
function lists(){
  const u=[...new Set(EQ.map(e=>e.unid).concat(Object.values(C).map(r=>r.unid)).filter(Boolean))].sort();
  const o=u.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
  $('#f-unid').innerHTML='<option value="">Todas as unidades</option>'+o;$('#l-unid').innerHTML='<option value="">Escolha a unidade</option>'+o;
  const dl=(id,a)=>{let d=document.getElementById(id);if(!d){d=document.createElement('datalist');d.id=id;document.body.append(d)}d.innerHTML=[...new Set(a.filter(Boolean))].sort().map(s=>`<option value="${esc(s)}">`).join('')};
  dl('l-desc',EQ.map(e=>e.desc||e.tipo));dl('l-fab',EQ.map(e=>e.fab));dl('l-mod',[]);dl('l-unid2',u);dl('l-sala',[]);dl('l-dono',EQ.map(e=>e.dono));
}
async function start(){
  let enc;try{enc=await (await fetch('equip.enc')).json()}catch(e){$('#res').innerHTML='<p>Não consegui carregar a lista de equipamentos. Abra o app uma vez com internet.</p>';return}
  let pin=CFG.p;
  while(true){
    if(pin){try{EQ=await decrypt(enc,pin);break}catch(e){toast('Senha da lista incorreta')}}
    pin=await ask('Senha da lista de equipamentos (vem no QR de configuração):','');if(pin===null)return;
  }
  if(CFG.p!==pin){CFG.p=pin;try{localStorage.setItem('npec-cfg',JSON.stringify(CFG))}catch(e){}}
  for(const e of EQ){BY[e.id]=e;e._s=norm([e.id,e.tipo,e.desc,e.fab,e.mod,e.unid,e.sala,e.tag,e.qr,e.ns,e.pat,e.dono].join(' '))}
  lists();search();
}
$('#cfg-save').onclick=()=>{const u=$('#cfg-u').value.trim(),k=$('#cfg-k').value.trim();if(!/^https:\/\/script\.google\.com\//.test(u)||!k)return toast('Preencha o endereço do script e a chave');CFG.u=u;CFG.k=k;try{localStorage.setItem('npec-cfg',JSON.stringify(CFG))}catch(e){}cloudOk=false;status();show('busca');sync();pull()};
$('#cfg-open').onclick=()=>{$('#cfg-u').value=CFG.u||'';$('#cfg-k').value=CFG.k||'';show('cfg')};
(async()=>{
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
  $('#res').innerHTML='<p class="muted">Carregando equipamentos…</p>';
  idb=await idbOpen();
  if(idb){try{for(const r of await tx('conf','readonly',s=>s.getAll())||[])C[r.id]=r;for(const p of await tx('ph','readonly',s=>s.getAll())||[])PH[p.p]=p.blob;for(const p of await tx('th','readonly',s=>s.getAll())||[])TH[p.p]=p.blob}catch(e){}}
  status();
  await start();
  if(!CFG.u){toast('Configure o envio para o Google: leia o QR de configuração ou toque em Configurar envio.')}
  await sync();await pull();
})();
}
