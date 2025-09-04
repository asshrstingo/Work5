(function(){
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const byId = id => document.getElementById(id);

  // PWA
  const installBtn = byId('installBtn');
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (installBtn) installBtn.style.display='inline-block'; });
  installBtn && installBtn.addEventListener('click', async () => { if(!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; installBtn.style.display='none'; });
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('./sw.js'); }

  // Toast
  const toastEl = byId('toast');
  function toast(msg){ toastEl.textContent=msg; toastEl.classList.remove('hidden'); setTimeout(()=>toastEl.classList.add('hidden'), 1600); }

  // Storage
  const SafeStorage = {
    getItem:k=>{ try{ return localStorage.getItem(k); }catch{ return null; } },
    setItem:(k,v)=>{ try{ localStorage.setItem(k,v); return true; }catch{ return false; } },
    removeItem:k=>{ try{ localStorage.removeItem(k); }catch{} },
    keys:()=>{ const arr=[]; try{ for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k) arr.append(k); } }catch{} return arr; }
  };

  // Helpers
  const DIGIT_MAP={'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9'};
  const normalizeDigits = s => String(s).replace(/[٠-٩۰-۹]/g, ch => DIGIT_MAP[ch] ?? ch);
  const normalizeNumericInput = el => el && el.addEventListener('input', ()=>{ const cur=el.value, norm=normalizeDigits(cur); if(cur!==norm){ const p=el.selectionStart; el.value=norm; try{ el.setSelectionRange(p,p);}catch{} } });
  const slugify = s => (s||'').trim().toLowerCase().replace(/\s+/g,'-').replace(/[^-\w\u0590-\u05FF\u0600-\u06FF]/g,'');

  // Keys
  
  // --- Multi-place per day helpers ---
  function primaryWageForDate(dateStr){
    const primary = document.querySelector(`#tableContainer tbody tr[data-date="${'${dateStr}'}"]:not([data-extra="1"]) .wage`);
    return primary ? (+normalizeDigits(primary.value||'0')||0) : 0;
  }
  function syncWagesForDate(dateStr){
    const primary = document.querySelector(`#tableContainer tbody tr[data-date="${'${dateStr}'}"]:not([data-extra="1"]) .wage`);
    let val = primary ? primary.value : '';
    const n = +normalizeDigits(val||'0')||0;
    if(!n){
      // fallback to global default wage
      val = normalizeDigits(defaultWageEl && defaultWageEl.value || '');
    }
    document.querySelectorAll(`#tableContainer tbody tr[data-date="${'${dateStr}'}"][data-extra="1"] .wage`).forEach(w=>{
      // update if shared/readonly or empty
      if(w.readOnly || !w.value || +normalizeDigits(w.value||'0')===0){ w.value = val; }
    });
  }'}"]:not([data-extra="1"]) .wage`);
    if(!primary) return;
    const val = primary.value;
    document.querySelectorAll(`#tableContainer tbody tr[data-date="${'${dateStr}'}"][data-extra="1"] .wage`).forEach(w=>{ w.value = val; });
  }
const APP_PREFIX = 'attendance_v7_3_9h';
  const WORKERS_KEY = 'attendance_v6_3::workers';
  const SITES_KEY = 'attendance_v6_3::sites';
  const LAST_CTX_KEY = `${APP_PREFIX}::last_context`;
  const storageKey = ctx => ctx.slug ? `${APP_PREFIX}::${ctx.mode}::${ctx.slug}` : null;

  // Registries
  function loadWorkers(){ try{return JSON.parse(SafeStorage.getItem(WORKERS_KEY)||'[]')}catch{return[]} }
  function saveWorkers(list){ SafeStorage.setItem(WORKERS_KEY, JSON.stringify(list)); refreshNameList(); }
  function loadSites(){ try{return JSON.parse(SafeStorage.getItem(SITES_KEY)||'[]')}catch{return[]} }
  function saveSites(list){ SafeStorage.setItem(SITES_KEY, JSON.stringify(list)); refreshNameList(); refreshSiteOptionsEverywhere(); }

  // UI refs
  const workersList = byId('workersList'); const sitesList = byId('sitesList'); const siteAllSelect = byId('siteAllSelect');
  const newWorkerName = byId('newWorkerName'); const addWorkerBtn = byId('addWorkerBtn');
  const newSiteName = byId('newSiteName'); const addSiteBtn = byId('addSiteBtn');
  const modeRadios = document.querySelectorAll('input[name="mode"]'); const sitePickerRow = byId('sitePickerRow');
  const entryNameEl = byId('entryName'); const entryDefaultCountEl = byId('entryDefaultCount'); const entrySiteSelect = byId('entrySiteSelect');
  const enterBtn = byId('enterBtn'); const entryError = byId('entryError');
  const contextBar = byId('contextBar'); const contextText = byId('contextText'); const switchBtn = byId('switchBtn'); const exitBtn = byId('exitBtn');
  const monthEl = byId('month'); const yearEl = byId('year'); const defaultWageEl = byId('defaultWage');
  const tableContainer = byId('tableContainer'); const grandTotalEl = byId('grandTotal'); const extraSummaryEl = byId('extraSummary');
  const nameList = byId('nameList');
  // ---- Global default wage propagation ----
  if(defaultWageEl){
    ['input','change'].forEach(ev=>{
      defaultWageEl.addEventListener(ev, ()=>{
        const dates = new Set();
        document.querySelectorAll('#tableContainer tbody tr').forEach(tr=>{ if(tr.dataset && tr.dataset.date) dates.add(tr.dataset.date); });
        dates.forEach(d=>{ try{ syncWagesForDate(d); }catch(e){} });
        try{ recalc(); saveStateDebounced(); }catch(e){}
      });
    });
  }


  // ---- Global delegation for adding extra place rows ----
  if(tableContainer){
    tableContainer.addEventListener('click', (e)=>{
      const btn = e.target.closest && e.target.closest('.add-row');
      if(!btn) return;
      const tr = btn.closest('tr');
      let dateStr = tr && tr.dataset ? tr.dataset.date : '';
      let y, m, d;
      if(dateStr){ [y,m,d] = dateStr.split('-').map(n=>+n); }
      else {
        y = +(btn.getAttribute('data-y')||0);
        m = +(btn.getAttribute('data-m')||0);
        d = +(btn.getAttribute('data-d')||0);
      }
      if(!(y&&m&&d)) return;
      const tbody = tableContainer.querySelector('tbody');
      addRow(tbody, y, m, d, null, true, tr);
      try{ syncWagesForDate(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`);}catch(e){}
      try{ recalc(); saveStateDebounced(); }catch(e){}
    });
  }


  [entryDefaultCountEl, monthEl, yearEl, defaultWageEl].forEach(el=>el && normalizeNumericInput(el));

  // State
  let ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' };

  // Render registries + click-to-enter
  function renderWorkers(){
    workersList.innerHTML='';
    loadWorkers().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name" data-name="${name}" title="اضغط للدخول">${name}</span>
        <button class="enter" data-name="${name}">دخول</button>
        <button class="delete">حذف</button>`;
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadWorkers(); list.splice(idx,1); saveWorkers(list); renderWorkers(); toast('حُذف العامل');
      });
      workersList.appendChild(li);
    });
  }
  workersList.addEventListener('click', (e)=>{
    const t=e.target;
    if(t.classList.contains('chip-name') || t.classList.contains('enter')){
      quickEnter('worker', t.getAttribute('data-name') || t.textContent);
    }
  });

  function renderSites(){
    sitesList.innerHTML='';
    siteAllSelect.innerHTML = `<option value="">— اختر —</option>`;
    loadSites().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name" data-name="${name}">${name}</span>
        <button class="enter" data-name="${name}">دخول</button>
        <button class="delete">حذف</button>`;
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadSites(); list.splice(idx,1); saveSites(list); renderSites(); toast('حُذف المكان');
      });
      sitesList.appendChild(li);
      const opt=document.createElement('option'); opt.value=name; opt.textContent=name; siteAllSelect.appendChild(opt);
    });
    fillSitesSelects(); // entry pickers
    refreshSiteOptionsInTable(); // existing table selects
  }
  sitesList.addEventListener('click', (e)=>{
    const t=e.target;
    if(t.classList.contains('chip-name') || t.classList.contains('enter')){
      quickEnter('site', t.getAttribute('data-name') || t.textContent);
    }
  });

  function refreshNameList(){
    const mode = ([...modeRadios].find(r=>r.checked)?.value) || 'worker';
    const options = (mode==='worker'? loadWorkers() : loadSites());
    nameList.innerHTML = options.map(n => `<option value="${n}">`).join('');
  }
  function fillSitesSelects(){
    const names = loadSites();
    entrySiteSelect.innerHTML = `<option value="">— اختر —</option>` + names.map(n=>`<option>${n}</option>`).join('');
    refreshNameList();
  }
  // NEW: refresh all site <select> in the table without losing current choice
  function refreshSiteOptionsInTable(){
    const names = loadSites();
    const optionsHtml = ['<option value="">— اختر —</option>', ...names.map(n=>`<option>${n}</option>`) ].join('');
    $$('#tableContainer select.siteSelect').forEach(sel=>{
      const current = sel.value;
      sel.innerHTML = optionsHtml;
      // restore previous selection if present
      if(current && names.includes(current)){ sel.value = current; }
    });
  }
  // Also allow external trigger (saveSites already calls refreshSiteOptionsEverywhere)
  function refreshSiteOptionsEverywhere(){
    fillSitesSelects();
    refreshSiteOptionsInTable();
  }

  function addWorker(name){
    name = (name||'').trim();
    if(!name){ toast('أدخل اسم العامل'); return; }
    const list = loadWorkers();
    if(list.includes(name)){ toast('الاسم موجود مسبقًا'); return; }
    list.push(name); saveWorkers(list); renderWorkers(); toast('تمت إضافة العامل');
  }
  function addSite(name){
    name = (name||'').trim();
    if(!name){ toast('أدخل اسم المكان'); return; }
    const list = loadSites();
    if(list.includes(name)){ toast('المكان موجود مسبقًا'); return; }
    list.push(name); saveSites(list); renderSites(); toast('تمت إضافة المكان');
  }
  addWorkerBtn.addEventListener('click', ()=>{ addWorker(newWorkerName.value); newWorkerName.value=''; newWorkerName.focus(); });
  newWorkerName.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ addWorkerBtn.click(); } });
  addSiteBtn.addEventListener('click', ()=>{ addSite(newSiteName.value); newSiteName.value=''; newSiteName.focus(); });
  newSiteName.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ addSiteBtn.click(); } });

  // Context & entry
  modeRadios.forEach(r => r.addEventListener('change', ()=>{
    ctx.mode = r.value; sitePickerRow.classList.toggle('hidden', ctx.mode!=='site'); refreshNameList();
  }));
  function setContext(mode, name, defCount=0, siteName=''){
    ctx.mode = mode; ctx.name = name; ctx.slug = slugify(name); ctx.defaultCount = +normalizeDigits(defCount)||0; ctx.siteForSiteMode = siteName||'';
    if(!ctx.slug){ toast('الاسم غير صالح'); return false; }
    contextText.textContent = (ctx.mode==='worker'?'عامل رئيسي: ':'مكان عمل: ') + ctx.name;
    contextBar.classList.remove('hidden');
    SafeStorage.setItem(LAST_CTX_KEY, JSON.stringify({mode:ctx.mode, name:ctx.name, slug:ctx.slug}));
    return true;
  }
  function quickEnter(mode, name){
    const siteName = (mode==='site') ? name : '';
    if(setContext(mode, name, 0, siteName)){
      buildIfPossible();
      setTimeout(()=>byId('tableContainer').scrollIntoView({behavior:'smooth'}),50);
      toast(`فُتحت مساحة ${mode==='worker'?'العامل':'المكان'}: ${name}`);
    }
  }

  // Auto-enter on Enter/blur
  function attemptAutoEnter(){
    const name = (entryNameEl.value||'').trim();
    if(!name) return false;
    const mode = ([...modeRadios].find(r=>r.checked)?.value) || 'worker';
    const exists = (mode==='worker' ? loadWorkers() : loadSites()).includes(name);
    if(exists){ quickEnter(mode, name); return true; }
    return false;
  }
  entryNameEl.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ e.preventDefault(); if(!attemptAutoEnter()){ byId('enterBtn').click(); } } });
  entryNameEl.addEventListener('blur', ()=>{ attemptAutoEnter(); });

  // Buttons
  enterBtn.addEventListener('click', ()=>{
    entryError.textContent='';
    const picked = [...modeRadios].find(r=>r.checked)?.value || 'worker'; ctx.mode = picked;
    const name = (entryNameEl.value || '').trim();
    const defCount = +normalizeDigits(entryDefaultCountEl.value||'0')||0;
    if(!name){ entryError.textContent='اكتب الاسم أولاً'; return; }
    const siteName = (ctx.mode==='site') ? (entrySiteSelect.value || name) : '';
    if(setContext(ctx.mode, name, defCount, siteName)){ buildIfPossible(); }
  });
  function clearContext(){ contextBar.classList.add('hidden'); ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' }; SafeStorage.removeItem(LAST_CTX_KEY); }
  switchBtn.addEventListener('click', clearContext);
  exitBtn.addEventListener('click', ()=>{ saveState(); clearContext(); toast('تم الحفظ والخروج'); });

  // Table & calc
  const weekdayName = d => ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][d.getDay()];
  function siteDropdownHtml(){ const names=loadSites(); const opts=['<option value="">— اختر —</option>',...names.map(n=>`<option>${n}</option>`)].join(''); return `<select class="siteSelect">${opts}</select>`; }
  function addRow(tbody,y,m,d,rowData,isExtra,insertAfterEl){
    const tr=document.createElement('tr'); const dateStr=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`; if(!tr.dataset) tr.dataset={}; tr.dataset.date=dateStr; if(isExtra){ tr.dataset.extra='1'; }
    const thirdCell = (ctx.mode==='worker') ? siteDropdownHtml()+`<input type="text" class="siteInput" placeholder="أو اكتب مكانًا">` : `<input type="text" class="noteInput" placeholder="ملاحظة">`;
    tr.innerHTML = `<td class="date">${dateStr}</td><td class="day">${weekdayName(new Date(y,m-1,d))}</td><td>${thirdCell}</td>
      <td><input type="number" min="0" step="1" class="count" placeholder="0" value="\
{ctx.defaultCount}" inputmode="numeric"></td>
      <td><input type="number" min="0" step="0.01" class="wage" placeholder="0" inputmode="decimal"></td>
      <td class="rowTotal">0</td><td><button class="add-row" type="button" data-y="${y}" data-m="${m}" data-d="${d}">إضافة مكان إضافي</button></td>`;
    if(insertAfterEl && insertAfterEl.parentNode===tbody){ tbody.insertBefore(tr, insertAfterEl.nextSibling); } else { tbody.appendChild(tr); }
    const wage=tr.querySelector('.wage'), count=tr.querySelector('.count');
    wage.value = normalizeDigits(defaultWageEl.value || '');
    ['input','change'].forEach(ev=> wage.addEventListener(ev, ()=>{ syncWagesForDate(dateStr); recalc(); saveStateDebounced(); }));
    [wage,count].forEach(el=>el && el.addEventListener('input', ()=>{ recalc(); saveStateDebounced(); }));
    if(isExtra){
      const wageCell = tr.querySelector('.wage');
      if(wageCell){
        wageCell.readOnly = true;
        wageCell.classList.add('shared-wage');
        wageCell.placeholder = 'يومية مشتركة (من الصف الأول لليوم)';
        let base = primaryWageForDate(dateStr);
        if(!base || base===0){ base = +normalizeDigits(defaultWageEl && defaultWageEl.value || '0')||0; }
        wageCell.value = base ? String(base) : '';
        if(!base){ wageCell.readOnly = false; wageCell.classList.remove('shared-wage'); wageCell.placeholder = 'أدخل اليومية هنا (الأساسي/الافتراضي فارغ)'; }
        try{ syncWagesForDate(dateStr); }catch(e){}
      try{ recalc(); saveStateDebounced(); }catch(e){}
      }
    }

    tr.querySelector('.add-row').addEventListener('click', ()=>{ addRow(tbody,y,m,d); recalc(); saveStateDebounced(); });
    if(rowData){
      count.value = normalizeDigits(rowData.count ?? ctx.defaultCount);
      wage.value = normalizeDigits(rowData.wage ?? (defaultWageEl.value || ''));
      if(ctx.mode==='worker'){
        const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const list=loadSites();
        if(rowData.site && list.includes(rowData.site)) sel.value=rowData.site; else { sel.value=''; txt.value=rowData.site||''; }
      }
      if(ctx.mode==='site' && rowData.note) tr.querySelector('.noteInput').value=rowData.note;
      tr.querySelector('.rowTotal').textContent=(+rowData.total||0).toFixed(2);
    }
  }
  function buildTable(y,m){
  try{ if(!tableContainer) return; }catch(e){}

    const days = new Date(y,m,0).getDate();
    const table = document.createElement('table'); table.className='table';
    const thirdHeader = (ctx.mode==='worker') ? 'مكان العمل' : 'ملاحظة';
    table.innerHTML = `<thead><tr><th>التاريخ</th><th>اليوم</th><th>${thirdHeader}</th><th>عدد العمال</th><th>اليومية (₪)</th><th>المجموع (₪)</th><th>+</th></tr></thead><tbody></tbody><tfoot><tr><td colspan="5">الإجمالي</td><td id="totalCell">0</td><td></td></tr></tfoot>`;
    const tbody = table.querySelector('tbody'); tableContainer.innerHTML=''; tableContainer.appendChild(table);
    try{ recalc(); saveStateDebounced(); }catch(e){}
    try{ $$('#tableContainer input[type=number]').forEach(el=> normalizeNumericInput(el)); }catch(e){}

    for(let d=1; d<=days; d++){ const date=new Date(y,m-1,d); const dn=date.getDay(); if(dn===5||dn===6) continue; addRow(tbody,y,m,d); }
  }

  function checkDuplicates(){ const map=new Map(); let dup=false; $$('#tableContainer tbody tr').forEach(tr=>{ tr.classList.remove('dup'); const key=tr.querySelector('.date').textContent; if(map.has(key)){ tr.classList.add('dup'); dup=true; } else map.set(key,true); }); return dup; }
  function recalc(){
    let total=0, days=0, workers=0;
    $$('#tableContainer tbody tr').forEach(tr=>{
      const c=+normalizeDigits(tr.querySelector('.count').value||'0')||0;
      let w=+normalizeDigits(tr.querySelector('.wage').value||'0')||0; if(tr.dataset && tr.dataset.extra==='1'){ w = primaryWageForDate(tr.dataset.date); }
      if(tr.dataset && tr.dataset.extra==='1' && (!w || w===0)) { w = primaryWageForDate(tr.dataset.date); if(!w||w===0){ w = +normalizeDigits(defaultWageEl && defaultWageEl.value || '0')||0; } }
      const t=c*w; tr.querySelector('.rowTotal').textContent=t.toFixed(2);
      total+=t; if(c>0) days+=1; workers+=c;
    });
    const totalCell=byId('totalCell'); if(totalCell) totalCell.textContent=total.toFixed(2);
    grandTotalEl.textContent = total ? `المجموع الكلي للشهر: ₪ ${total.toFixed(2)}` : '';
    extraSummaryEl.textContent = `عدد أيام الدوام: ${days} — مجموع عدد العمال: ${workers}`;
    checkDuplicates();
  }

  // Save / Load
  function collectRows(){
    const rows=[];
    $$('#tableContainer tbody tr').forEach(tr=>{
      const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput');
      const site = sel ? (sel.value || txt.value || '') : '';
      rows.push({ date: tr.querySelector('.date').textContent, day: tr.querySelector('.day').textContent, site, note: tr.querySelector('.noteInput')?.value || '', count:+normalizeDigits(tr.querySelector('.count').value||'0')||0, wage:+normalizeDigits(tr.querySelector('.wage').value||'0')||0, total:+tr.querySelector('.rowTotal').textContent||0 });
    });
    return rows;
  }
  function saveState(){
    if(!ctx.slug) return;
    const key=storageKey(ctx);
    const state={ ctx, month:+normalizeDigits(byId('month').value||'0')||null, year:+normalizeDigits(byId('year').value||'0')||null, defaultWage:+normalizeDigits(byId('defaultWage').value||'0')||0, rows: collectRows() };
    SafeStorage.setItem(key, JSON.stringify(state));
  }
  let saveTimer=null; const saveStateDebounced = ()=>{ clearTimeout(saveTimer); saveTimer=setTimeout(()=>saveState(),180); };
  ['visibilitychange','pagehide','beforeunload'].forEach(ev=>{ window.addEventListener(ev, ()=>{ try{ saveState(); }catch{} }); });

  function loadState(){
    if(!ctx.slug) return false;
    const key=storageKey(ctx); const raw=SafeStorage.getItem(key); if(!raw) return false;
    try{
      const s=JSON.parse(raw);
      if(s.month) byId('month').value=s.month; if(s.year) byId('year').value=s.year; if(s.defaultWage!==undefined) byId('defaultWage').value=s.defaultWage;
      if(s.month && s.year){
        buildTable(s.year,s.month);
        const tbody=$('#tableContainer tbody'); const byDate={};
        (s.rows||[]).forEach(r=>{ if(!byDate[r.date]) byDate[r.date]=[]; byDate[r.date].push(r); });
        Object.entries(byDate).forEach(([date,list])=>{
          const [yy,mm,dd]=date.split('-').map(Number);
          const have = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date).length;
          for(let i=have;i<list.length;i++) addRow(tbody,yy,mm,dd);
          const rowsForDate = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date);
          list.forEach((r,idx)=>{
            const tr=rowsForDate[idx];
            tr.querySelector('.count').value=normalizeDigits(r.count||0);
            tr.querySelector('.wage').value=normalizeDigits(r.wage||0);
            if(ctx.mode==='worker'){
              const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const sites=loadSites();
              if(r.site && sites.includes(r.site)) sel.value=r.site; else { sel.value=''; txt.value=r.site||''; }
            }
            if(ctx.mode==='site') tr.querySelector('.noteInput').value=r.note||'';
            tr.querySelector('.rowTotal').textContent=(+r.total||0).toFixed(2);
          });
        });
        // After loading, make sure latest site list is applied to selects
        refreshSiteOptionsInTable();
        recalc();
      }
      return true;
    }catch{ return false; }
  }

  // Default wage propagation
  function propagateDefaultWage(){
    const newW = normalizeDigits(defaultWageEl.value || '');
    $$('#tableContainer tbody tr').forEach(tr=>{
      const wageEl = tr.querySelector('.wage');
      const val = (wageEl.value || '').trim();
      if(val === '' || Number(normalizeDigits(val)) === 0){
        wageEl.value = newW;
      }
    });
    recalc(); saveStateDebounced();
  }
  ['input','change'].forEach(ev=>{
    defaultWageEl.addEventListener(ev, propagateDefaultWage);
    [monthEl, yearEl].forEach(el=> el && el.addEventListener(ev, ()=>{ recalc(); saveStateDebounced(); }));
  });

  // Build / Restore
  const buildBtn = byId('buildBtn'); const reportBtn = byId('reportBtn');
  buildBtn.addEventListener('click', ()=>{
    if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; }
    const m = +normalizeDigits(byId('month').value), y = +normalizeDigits(byId('year').value);
    if(!m || !y){ alert('أدخل الشهر والسنة'); return; }
    buildTable(y,m); propagateDefaultWage(); refreshSiteOptionsInTable(); recalc(); saveState();
  });
  reportBtn.addEventListener('click', ()=>{ recalc(); saveState(); toast('تم تحديث الملخص'); });

  function buildIfPossible(){
    const key = storageKey(ctx);
    const saved = key ? SafeStorage.getItem(key) : null;
    if(saved){ loadState(); }
    else { const now = new Date(); monthEl.value = now.getMonth()+1; yearEl.value = now.getFullYear(); buildTable(now.getFullYear(), now.getMonth()+1); propagateDefaultWage(); refreshSiteOptionsInTable(); recalc(); saveState(); }
  }
  function restoreLastContextIfAny(){
    const raw = SafeStorage.getItem(LAST_CTX_KEY); if(!raw) return false;
    try{
      const last = JSON.parse(raw); if(!last || !last.name || !last.mode) return false;
      const ok = setContext(last.mode, last.name, 0, last.mode==='site'? last.name : ''); if(!ok) return false;
      const had = loadState(); if(!had){ const now=new Date(); monthEl.value=now.getMonth()+1; yearEl.value=now.getFullYear(); buildTable(now.getFullYear(), now.getMonth()+1); propagateDefaultWage(); refreshSiteOptionsInTable(); recalc(); saveState(); }
      return true;
    }catch{ return false; }
  }

  // Reports (same as 7.3.7)
  function ts(){ const d=new Date(); const pad=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'_'+pad(d.getHours())+'-'+pad(d.getMinutes()); }
  function monthMatches(dateStr, m, y){ const d=new Date(dateStr+'T00:00:00'); return (d.getMonth()+1)===+m && d.getFullYear()===+y; }
  function printableHtml(titleMain, titleSub, headers, rows){
    const brand = window.__BRAND__ || '';
    function trRow(arr){ return '<tr>' + arr.map(td=>`<td style="border:1px solid #ddd;padding:6px;text-align:center">${td}</td>`).join('') + '</tr>'; }
    let table = '<table style="width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed;word-wrap:break-word">';
    table += '<thead><tr>' + headers.map(h=>`<th style="border:1px solid #ddd;padding:6px;background:#f3f3f3">${h}</th>`).join('') + '</tr></thead>';
    table += '<tbody>' + rows.map(r=>trRow(r)).join('') + '</tbody></table>';
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head>
      <meta charset="UTF-8"><title>تقرير</title>
      <style>@page {{ size: A4; margin: 12mm; }} html, body {{ background:#fff; color:#000; font-size:14px; }}</style>
    </head><body>
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div style="font-weight:800;font-size:16px;color:#222">{brand}</div>
        <div style="color:#555">التاريخ: ${new Date().toISOString().slice(0,10)}</div>
      </div>
      <div style="margin-top:8px">
        <div style="font-size:20px;font-weight:800">${titleMain}</div>
        <div style="color:#444;margin-top:2px">${titleSub}</div>
      </div>
      ${table}
    </body></html>`;
    return html;
  }
  function openHtmlInNewTab(html){ const blob = new Blob([html], {type:'text/html'}); const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.target='_blank'; a.rel='noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 30000); }
  function collectRowsForReport(){ const rows=[]; $$('#tableContainer tbody tr').forEach(tr=>{
      const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput');
      const site = sel ? (sel.value || txt.value || '') : '';
      rows.push({ date: tr.querySelector('.date').textContent, day: tr.querySelector('.day').textContent, site, note: tr.querySelector('.noteInput')?.value || '', count:+normalizeDigits(tr.querySelector('.count').value||'0')||0, wage:+normalizeDigits(tr.querySelector('.wage').value||'0')||0, total:+tr.querySelector('.rowTotal').textContent||0 });
  }); return rows; }
  function buildReportWorkerMonth(){
    const y=+normalizeDigits(byId('year').value||''); const m=+normalizeDigits(byId('month').value||'');
    const rows=collectRowsForReport().filter(r=>monthMatches(r.date, m, y));
    const headers=['التاريخ','اليوم','مكان العمل','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = rows.map(r=>[r.date,r.day,(r.site||''),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = rows.reduce((s,r)=>s+(+r.total||0),0);
    const days = rows.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = rows.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='العامل الرئيسي: ' + (ctx.name||''); const titleSub='حسب شهر: '+m+' / سنة: '+y; return printableHtml(titleMain, titleSub, headers, body);
  }
  function buildReportWorkerRange(){
    const df = byId('workerFrom').value || ''; const dt = byId('workerTo').value || '';
    if(!df && !dt){ return buildReportWorkerMonth(); }
    const from = df ? new Date(df+'T00:00:00') : null; const to   = dt ? new Date(dt+'T23:59:59') : null;
    const headers=['التاريخ','اليوم','مكان العمل','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const rowsAll = collectRowsForReport();
    const rows = rowsAll.filter(r=>{ const d = new Date(r.date+'T00:00:00'); return (!from || d>=from) && (!to || d<=to); });
    const body = rows.map(r=>[r.date,r.day,(r.site||''),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = rows.reduce((s,r)=>s+(+r.total||0),0);
    const days = rows.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = rows.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='العامل الرئيسي: ' + (ctx.name||''); const titleSub='نطاق تواريخ: ' + (df||'…') + ' → ' + (dt||'…'); return printableHtml(titleMain, titleSub, headers, body);
  }
  function buildReportSiteCurrentCtx(){
    const y=+normalizeDigits(byId('year').value||''); const m=+normalizeDigits(byId('month').value||'');
    const rows=collectRowsForReport().filter(r=>monthMatches(r.date, m, y));
    const siteName = ctx.mode==='site' ? (ctx.siteForSiteMode||ctx.name) : prompt('اكتب اسم مكان العمل للطباعة:'); if(!siteName) return null;
    const filtered = rows.filter(r => (r.site||'').trim()===siteName.trim());
    const headers=['التاريخ','اليوم','العامل الرئيسي / ملاحظة','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = filtered.map(r=>[r.date,r.day,(ctx.mode==='worker'?ctx.name:(r.note||'')),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = filtered.reduce((s,r)=>s+(+r.total||0),0);
    const days = filtered.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = filtered.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='مكان العمل: ' + siteName; const titleSub='حسب شهر/سنة — ' + (ctx.mode==='worker'?'العامل: '+ctx.name:'من جدول المكان'); return printableHtml(titleMain, titleSub, headers, body);
  }
  function getAllWorkersRowsForSite(siteName, m, y, fromDate, toDate){
    const workers = loadWorkers(); const collect = []; const prefixes = ['attendance_v7_3_8','attendance_v7_3_7','attendance_v7_3_6','attendance_v7_3_5','attendance_v7_3_4'];
    workers.forEach(wName=>{
      const slug=slugify(wName); let raw=null;
      for(const p of prefixes){ const k = `${p}::worker::${slug}`; raw = SafeStorage.getItem(k); if(raw) break; }
      if(!raw) return;
      try{
        const s=JSON.parse(raw); const rows=(s.rows||[]);
        rows.forEach(r=>{
          if((r.site||'').trim()!==siteName.trim()) return;
          const d = new Date(r.date+'T00:00:00');
          if(fromDate || toDate){ if(!((!fromDate || d>=fromDate) && (!toDate || d<=toDate))) return; }
          else { if((d.getMonth()+1)!==+m || d.getFullYear()!==+y) return; }
          collect.push({ worker:wName, date:r.date, day:r.day, count:r.count, wage:r.wage, total:r.total });
        });
      }catch{}
    });
    return collect;
  }
  function buildReportSiteAllWorkers(){
    let m = +normalizeDigits(byId('month').value||''); let y = +normalizeDigits(byId('year').value||'');
    const from = (byId('dateFrom').value? new Date(byId('dateFrom').value+'T00:00:00') : null);
    const to =   (byId('dateTo').value?   new Date(byId('dateTo').value+'T23:59:59') : null);
    if(!(from||to)){ if(!m || !y){ const now=new Date(); m=now.getMonth()+1; y=now.getFullYear(); byId('month').value=m; byId('year').value=y; } }
    const siteName = byId('siteAllSelect').value || prompt('اختر/اكتب اسم مكان العمل:'); if(!siteName){ alert('اختر اسم المكان أولاً'); return null; }
    const allRows = getAllWorkersRowsForSite(siteName, m, y, from, to);
    const byWorker = {}; allRows.forEach(r=>{ (byWorker[r.worker]=byWorker[r.worker]||[]).push(r); });
    const headers=['التاريخ','اليوم','العامل الرئيسي','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = []; let grandTotal=0, grandDays=0, grandWorkers=0;
    Object.keys(byWorker).sort().forEach(name=>{
      const list = byWorker[name];
      body.push(['—','—',`▼ ${name}`,'—','—','—']);
      list.forEach(r=>{ body.push([r.date,r.day,name,r.count,r.wage,(+r.total).toFixed(2)]); });
      const subTotal = list.reduce((s,r)=>s+(+r.total||0),0);
      const subDays = list.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
      const subWorkers = list.reduce((s,r)=> s + (+r.count||0), 0);
      grandTotal += subTotal; grandDays += subDays; grandWorkers += subWorkers;
      body.push(['','','إجمالي '+name,'', '', subTotal.toFixed(2)]);
    });
    body.push(['','','الإجمالي العام','', '', grandTotal.toFixed(2)]);
    body.push(['','','عدد أيام الدوام (عام)', grandDays, 'مجموع عدد العمال (عام)', grandWorkers]);
    const titleMain='مكان العمل: ' + siteName; const titleSub = (from||to) ? ('جميع العمال — نطاق التواريخ: ' + (byId('dateFrom').value||'…') + ' → ' + (byId('dateTo').value||'…')) : ('جميع العمال — الشهر: '+m+' / السنة: '+y); return printableHtml(titleMain, titleSub, headers, body);
  }

  // Openers
  byId('openPdfWorkerBtn').addEventListener('click', ()=>{ if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; } const html = buildReportWorkerMonth(); if(html) openHtmlInNewTab(html); });
  byId('openPdfWorkerRangeBtn').addEventListener('click', ()=>{ if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; } const html = buildReportWorkerRange(); if(html) openHtmlInNewTab(html); });
  byId('openPdfSiteBtn').addEventListener('click', ()=>{ if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; } const html = buildReportSiteCurrentCtx(); if(html) openHtmlInNewTab(html); });
  byId('openPdfSiteAllBtn').addEventListener('click', ()=>{ const html = buildReportSiteAllWorkers(); if(html) openHtmlInNewTab(html); });
  byId('openPdfSiteAllBtn2')?.addEventListener('click', ()=>{ const html = buildReportSiteAllWorkers(); if(html) openHtmlInNewTab(html); });

  // Backups
  function ts(){ const d=new Date(); const pad=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'_'+pad(d.getHours())+'-'+pad(d.getMinutes()); }
  function doSpaceBackup(ctx){
    const key = storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; }
    const raw = SafeStorage.getItem(key) || '{}'; const blob=new Blob([raw],{type:'application/json;charset=utf-8;'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`backup_space_${ctx.mode}_${ctx.slug}_${ts()}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  byId('backupSpaceBtn').addEventListener('click', ()=>doSpaceBackup(ctx));
  function collectAllData(){ const snapshot = { meta: { app:'attendance', version:'7.3.8', exportedAt: new Date().toISOString() }, store: {} }; SafeStorage.keys().forEach(k=>{ if(k.startsWith('attendance_')) snapshot.store[k] = SafeStorage.getItem(k); }); return snapshot; }
  function doFullBackup(){ const data = JSON.stringify(collectAllData(), null, 2); const blob = new Blob([data], {type:'application/json;charset=utf-8;'}); const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`backup_full_attendance_${ts()}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); toast('تم تنزيل النسخة'); }
  byId('backupAllBtn').addEventListener('click', doFullBackup);
  byId('backupAllIcloudBtn').addEventListener('click', ()=>{ doFullBackup(); setTimeout(()=>alert('اختر Save to Files > iCloud Drive'), 200); });

  // Importers
  const importInput = byId('importInput'); importInput?.addEventListener('change', e=>{
    if(!e.target.files[0]) return; const reader=new FileReader(); reader.onload=()=>{ try{ const data=JSON.parse(reader.result); const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; } SafeStorage.setItem(key, JSON.stringify(data)); alert('تم الاستيراد لهذه المساحة.'); location.reload(); }catch{ alert('ملف غير صالح'); } }; reader.readAsText(e.target.files[0],'utf-8');
  });
  const importAllInput = byId('importAllInput'); importAllInput?.addEventListener('change', e=>{
    if(!e.target.files[0]) return; const reader=new FileReader();
    reader.onload=()=>{ try{ const dump = JSON.parse(reader.result); if(!dump || typeof dump !== 'object' || !dump.store){ alert('ملف غير صالح'); return; }
      const keys = Object.keys(dump.store); if(!keys.length){ alert('الملف لا يحتوي بيانات'); return; }
      if(!confirm('سيتم استبدال/إضافة مفاتيح في التخزين المحلي. متابعة؟')) return;
      keys.forEach(k => { try{ SafeStorage.setItem(k, dump.store[k]); }catch{} });
      alert('تم الاستيراد الشامل بنجاح. سيتم تحديث الصفحة.'); location.reload();
    }catch{ alert('ملف JSON غير صالح'); } };
    reader.readAsText(e.target.files[0],'utf-8');
  });

  // Init
  byId('yearNow').textContent = new Date().getFullYear();
  const now = new Date(); byId('month').value = now.getMonth()+1; byId('year').value = now.getFullYear();
  renderWorkers(); renderSites(); refreshNameList();
  restoreLastContextIfAny();
})();
  // ---- Robust initialization (iPad/Safari ready) ----
  let __inited = false;
  function __initOnce(){
    if(__inited) return;
    __inited = true;
    try { if(typeof refreshNameList==='function') refreshNameList(); } catch(e){}
    try { if(typeof refreshSiteOptionsEverywhere==='function') refreshSiteOptionsEverywhere(); } catch(e){}
    try { if(typeof loadLastContext==='function') loadLastContext(); } catch(e){}
    try { if(typeof buildCurrentTable==='function') buildCurrentTable(); } catch(e){}
    try { if(typeof recalc==='function') recalc(); } catch(e){}
  }
  function buildCurrentTable(){
    const y = +normalizeDigits(byId('year').value||new Date().getFullYear());
    const m = +normalizeDigits(byId('month').value|| (new Date().getMonth()+1));
    if(typeof buildTable==='function') buildTable(y,m);
  }
  // DOM ready + bfcache pageshow + fallback
  document.addEventListener('DOMContentLoaded', ()=>{ __initOnce(); });
  window.addEventListener('pageshow', (e)=>{ if(e.persisted) __initOnce(); });
  setTimeout(()=>{ __initOnce(); }, 300);

  // ---- Global error toast (for quick diagnosis) ----
  window.addEventListener('error', (e)=>{ try{ if(typeof toast==='function') toast('خطأ غير متوقع: '+(e.message||'')); }catch(_){} });
