'use strict';
// Full-catalog search shares Prices' selected stores and Basket. The curated
// Tel Aviv data stays the source for the original staple view and promotions.
(() => {
  const $ = id => document.getElementById(id);
  const node = (tag, value = '', className = '') => {
    const el = document.createElement(tag);
    el.textContent = value;
    if (className) el.className = className;
    return el;
  };
  const button = (label, action) => {
    const el = node('button', label, 'price-action');
    el.type = 'button'; el.addEventListener('click', action); return el;
  };
  const prefsKey = 'sabi-prices-stores-v2', legacyPrefsKey = 'sabi-prices-stores-v1', manualKey = 'sabi-prices-manual-stores-v1';
  const productsKey = 'sabi-prices-basket-products-v1';
  const defaults = new Map([['RAMI_LEVY','rami-levy'],['OSHER_AD','osher-ad'],['DOR_ALON','dor-alon'],['SHUFERSAL','shufersal'],['YAYNO_BITAN_AND_CARREFOUR','carrefour']]);
  const defaultId = s => `${defaults.get(s.chain)}-${Number(s.store_id)}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, data) => { try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* unavailable */ } };
  const indexText = str => String(str || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\u2018\u2019'"׳״]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const aliases = new Map(Object.entries({
    pear:['אגס','אגסים'], pears:['אגס','אגסים'], אגסים:['אגס'], אגס:['אגסים'],
    lollipop:['סוכריה על מקל','סוכרייה על מקל','סוכריות על מקל','לוליפופ','לוליפפס','צופה צופס','chupa chups'],
    apple:['תפוח'], milk:['חלב'], egg:['ביצים'], tomato:['עגבני'], banana:['בננ'],
    bread:['לחם'], butter:['חמאה'], rice:['אורז'], oats:['שיבולת שועל'], cucumber:['מלפפון'],
    yogurt:['יוגורט'], chicken:['עוף'], potato:['תפוח אדמה','תפוחי אדמה'], lemon:['לימו'],
    flour:['קמח'], sugar:['סוכר'], chocolate:['שוקולד'], candy:['סוכריה','סוכריות','ממתק']
  }));
  const queryWords = query => indexText(query).split(' ').filter(Boolean);
  function productScore(p, query, words) {
    if (/^\d{4,}$/.test(query)) return p.code.replace(/^0+(?=\d)/, '') === query.replace(/^0+(?=\d)/, '') ? 9 : 0;
    let score = 1;
    for (const word of words) {
      const roots = [word, ...(aliases.get(word) || aliases.get(word.replace(/(?:es|s)$/, '')) || aliases.get(word.replace(/s$/, '')) || [])];
      const found = roots.filter(root => p.index.includes(root));
      if (!found.length) return 0;
      if (found.some(root => p.index.startsWith(root))) score += 2;
    }
    if (p.mode === 'kg' && score > 1) score++;
    return score;
  }
  const MAX_STORES = 8, PAGE = 12;
  const available = new Map(), unpriced = new Map(), snapshots = new Map(), loading = new Map(), failed = new Set();
  let cities = {}, rules = [], manifestState = '', manifestPromise, draft, pageSize = PAGE;
  let broader, broaderError = false, broaderLoad, shownBranches = 35, locationRequest = 0;
  const manualId = /^manual-[0-9]{15,18}$/;
  function manualFromStorage() {
    const value = read(manualKey);
    return new Map((Array.isArray(value) ? value : []).filter(row=>Array.isArray(row) && manualId.test(row[0]) &&
      typeof row[1]?.name==='string' && row[1].name.length<=60 && typeof row[1]?.address==='string' && row[1].address.length<=100).slice(0,MAX_STORES));
  }
  let manual = manualFromStorage(), draftManual, cityPicked = false;
  const retiredAyalon='needs-review-rami-levy-17';
  const savedVersioned=read(prefsKey);
  const saved=Array.isArray(savedVersioned?.selected) || savedVersioned?.selected===null ? savedVersioned.selected : read(legacyPrefsKey);
  let custom=Array.isArray(saved) ? cleanStores(saved) : null;
  const products = new Map();
  const savedProducts = read(productsKey);
  if (Array.isArray(savedProducts)) for (const pair of savedProducts) {
    if (Array.isArray(pair) && typeof pair[0] === 'string' && pair[0].startsWith('catalog:') && typeof pair[1] === 'string' && state.basket[pair[0]]) products.set(...pair);
  }
  const dialog = $('storesDialog'), grid = $('catalogGrid');
  const timestamp = new Intl.DateTimeFormat('he-IL', {timeZone:'Asia/Jerusalem', dateStyle:'medium', timeStyle:'short'});
  function isFresh(stamp) {
    const age = Date.now() - Date.parse(stamp);
    return Number.isFinite(age) && age >= -600000 && age <= 48 * 3600000;
  }
  function cleanStores(entries) {
    return new Map(entries.filter(x => Array.isArray(x) && typeof x[0]==='string' && /^[a-z-]+-\d+$/.test(x[0]) && ['walk','drive'].includes(x[1]))
      .map(([id,travel])=>[id==='rami-levy-17' ? retiredAyalon : id,travel]).slice(0,MAX_STORES));
  }
  const fetchJSON = async file => {
    const res = await fetch(`catalog/${file}`, {cache:'no-cache', credentials:'omit', signal:AbortSignal.timeout(18000)});
    if (!res.ok) throw new Error('No catalog');
    return res.json();
  };
  function validatedBranch(b, seen, cityMap) {
    if (!b || !/^[a-z-]+-\d+$/.test(b.id) || seen.has(b.id) || !cityMap[b.city] ||
        typeof b.name !== 'string' || typeof b.address !== 'string' || typeof b.brand !== 'string' ||
        !/^[a-z-]+-\d+-\d{8}-\d{6}\.json$/.test(b.path) || !b.path.startsWith(`${b.id}-`) ||
        !Number.isSafeInteger(b.count) || b.count < 500 || b.count > 100000 || !Number.isFinite(Date.parse(b.asOf))) throw new Error('Invalid catalog entry');
    if (b.id!=='rami-levy-17') seen.set(b.id,b);
  }
  function ruleSet(list) {
    return (Array.isArray(list) ? list : [])
      .filter(x=>typeof x?.name==='string' && Array.isArray(x.keywords) && Array.isArray(x.exclude) && [...x.keywords,...x.exclude].every(y=>typeof y==='string' && y.length))
      .map(r=>({...r, patterns:r.keywords.map(k=>new RegExp(`(?:^|[^א-ת])${k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![א-ת])`,'u'))}));
  }
  function loadDirectory() {
    if (manifestState === 'ready') return Promise.resolve();
    if (manifestPromise) return manifestPromise;
    manifestState = 'loading';
    manifestPromise = fetchJSON('branches.json').then(m => {
      if (m?.version !== 1 || m.scope !== 'jerusalem-efrat' || !Array.isArray(m.branches) || !m.branches.length || !m.cities) throw new Error('No directory');
      const cityMap = Object.fromEntries(Object.entries(m.cities).filter(([k,v])=>/^\d+$/.test(k) && Array.isArray(v) && v.length===2 && v.every(x=>typeof x==='string')));
      const seen = new Map();
      for (const b of m.branches) validatedBranch(b,seen,cityMap);
      cities = cityMap;
      for (const [id,b] of seen) available.set(id,b);
      for (const b of Array.isArray(m.directoryOnly) ? m.directoryOnly : []) {
        if (b?.id && cities[b.city] && typeof b.name === 'string' && typeof b.address === 'string') unpriced.set(b.id,b);
      }
      rules = ruleSet(m.staples);
      // The published rules win over the manifest's own copy: a reused branch
      // snapshot carries the excludes from the day it was built.
      return fetchJSON('staples-rules.json')
        .then(doc => { const current = ruleSet(doc?.version === 1 ? doc.staples : null); if (current.length) rules = current; })
        .catch(() => { /* keep the snapshot's rules */ })
        .then(() => { manifestState = 'ready'; });
    }).catch(() => { manifestState = 'failed'; }).finally(() => {
      manifestPromise = null;
      if (dialog.open) renderChoose();
      ensureCatalogs(); refresh();
    });
    return manifestPromise;
  }
  function loadBranch(id) {
    const b = available.get(id);
    if (!b || loading.has(id) || snapshots.has(id)) return;
    failed.delete(id);
    loading.set(id, fetchJSON(b.path).then(doc => {
      if (doc.id !== id || doc.asOf !== b.asOf || !Array.isArray(doc.rows) || doc.rows.length !== b.count) throw new Error('Catalog unavailable');
      const items = new Map(), staples = new Map();
      for (const [key,name,code,cents,mode,size,brand] of doc.rows) {
        if ([key,name,code,size,brand].some(x=>typeof x!=='string') || !Number.isSafeInteger(cents) || cents<=0 || !['kg','unit','?'].includes(mode) || items.has(key)) throw new Error('Invalid listing');
        const item = {key,name,code,cents,mode,size,index:indexText(`${name} ${brand}`)};
        items.set(key, item);
        for (const rule of rules) {
          if (!rule.patterns.some(p=>p.test(name)) || rule.exclude.some(x=>name.includes(x))) continue;
          if (!staples.has(rule.name)) staples.set(rule.name, []);
          staples.get(rule.name).push(item);
        }
      }
      snapshots.set(id,{items,staples});
    }).catch(() => failed.add(id)).finally(() => { loading.delete(id); refresh(); }));
  }
  function selectedStores(base = basePriceData) {
    if (!custom) return (base?.stores || []).map(s=>({...s,id:defaultId(s)}));
    // Directory listings never feed shopping estimates; only the priced manifest can admit a branch.
    return [...custom].filter(([id])=>available.has(id)).map(([id,travel])=>({
      id, label:id, short_name:available.get(id).name, tier:travel==='walk' ? 'neighborhood' : 'big_box'
    }));
  }
  function availableForSelection(s) {
    return (!state.storeFilters.length || state.storeFilters.includes(s.label)) && (!state.walkOnly || s.tier==='neighborhood');
  }
  function ensureCatalogs() {
    if (manifestState !== 'ready' || (!custom && indexText(state.search).length < 2 && !products.size)) return;
    const stores = selectedStores().filter(s => custom || products.size || availableForSelection(s));
    for (const store of stores) if (!failed.has(store.id)) loadBranch(store.id);
  }
  function getMatch(p,s) {
    const b = available.get(s.id);
    const rate = p.cents/100;
    return { store:s.label, short_store:s.short_name, product:p.name, item_code:p.code, price:rate, unit_price:rate,
      effective_unit_price:rate, unit:p.mode==='kg' ? 'ק״ג' : 'יח׳', catalogAsOf:b.asOf,
      price_updated:b.asOf.slice(0,10), sale_mode:p.mode==='kg' ? 'weight' : p.mode==='unit' ? 'count' : 'unknown' };
  }
  function priceView(base) {
    if (!custom) return base;
    const stores = selectedStores(base);
    const list = base?.items?.length ? base.items : rules;
    const items = list.map(item => {
      const offers = stores.flatMap(store => (snapshots.get(store.id)?.staples.get(item.name) || []).map(p=>getMatch(p,store)));
      // The curated list stays unchanged; keep a useful mix of weight and packs.
      const matches = stores.flatMap(store => ['weight','count','unknown'].flatMap(mode => offers.filter(m=>m.store===store.label && m.sale_mode===mode).sort((a,b)=>a.price-b.price).slice(0,3)));
      return {name:item.name, category:item.category, matches};
    });
    return {updated_at:'', stores, items};
  }
  // One "last updated" line for the whole page: the newest branch file the
  // prices on screen come from, never a per-store attribution.
  const israelStampFormat = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Jerusalem', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  function lastUpdatedStamp() {
    let latest = 0;
    for (const id of snapshots.keys()) {
      const at = Date.parse(available.get(id)?.asOf || '');
      if (Number.isFinite(at) && at > latest) latest = at;
    }
    if (!latest) return '';
    const p = Object.fromEntries(israelStampFormat.formatToParts(latest).map(x=>[x.type,x.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  }
  function refresh() {
    if (custom) {
      appData = priceView(basePriceData);
      const updated = lastUpdatedStamp();
      if (updated) updateFreshness(updated, false);
      else {
        $('freshnessText').textContent = 'עדכון מחירים…';
        $('freshnessPill').classList.remove('stale');
      }
    } else if (basePriceData && appData !== basePriceData) {
      appData = basePriceData;
      updateFreshness(appData.updated_at, false);
    }
    renderScope(); renderStoreFilters(); renderCategories(); renderCards();
    refreshShoppingPages();
  }
  const canonicalCity = city => broader?.canonicalCity(city) || city;
  const cityName = id => broader?.cities.get(canonicalCity(id))?.name || cities[id]?.[1] || 'יישוב לא ידוע';
  const cityOf = branch => canonicalCity(branch.city || '');
  const selectedBranch = (id, includeDraft = false) => id===retiredAyalon ? {name:'רמי לוי איילון, נדרשת בחירה מחדש'} : available.get(id) || unpriced.get(id) || broader?.branches.get(id) || (includeDraft ? draftManual : manual)?.get(id);
  function renderScope() {
    const selection = selectedStores();
    const walk = selection.filter(x=>x.tier==='neighborhood').length;
    const drive = selection.length - walk;
    const common = [...new Set(selection.map(s=>cityOf(available.get(s.id) || {})).filter(Boolean))];
    $('storeScope').textContent = custom ? (common.length===1 ? `${cityName(common[0])} · החנויות שלי` : 'החנויות שלי') : 'חנויות ברירת המחדל בתל אביב';
    const unavailable = (custom?.size || 0) - selection.length;
    const coverageKnown = manifestState==='ready';
    const status = selection.length ? `${walk} בהליכה · ${drive} בנסיעה` : custom ? (coverageKnown || manifestState==='failed' ? 'אין חנויות להשוואת מחירים' : 'כיסוי המחירים בטעינה…') : 'החנויות המקוריות בהליכה ובנסיעה';
    const issues = custom && selection.some(s=>!snapshots.has(s.id) || !isFresh(available.get(s.id)?.asOf));
    $('storeScopeDetail').textContent = `${status}${coverageKnown && unavailable>0 ? ` · ${unavailable} ללא מחירים להשוואה` : ''}${issues ? ' · חלק מהקבצים בטעינה, ישנים או חסרים' : ''}${custom?.has(retiredAyalon) ? ' · יש לבחור מחדש את רמי לוי איילון' : ''}`;
    $('searchHint').textContent = 'חיפוש לפי שם או ברקוד בחנויות שבחרת. קובצי המחירים מציגים מחירי מדף, לא מידע על מלאי או מבצעים.';
    $('staplesDetail').textContent = custom ? 'אותם מצרכים קבועים, לפי מחירי המדף בחנויות שלך. אין נתוני מבצעים או היסטוריית מחירים לחנויות שנבחרו ידנית.' : 'המצרכים הקבועים, עם מבצעים והיסטוריית מחירים כשיש מידע.';
    $('toggleDeals').hidden = $('toggleLows').hidden = !!custom;
  }
  function safeSource(src) {
    try {
      const url = new URL(src);
      if (url.protocol==='https:' && ['efratlocal.com','www.efrata-market.co.il','laibcatalog.co.il','www.over.org.il','url.publishedprices.co.il','shuk-hayir.binaprojects.com','prices.shufersal.co.il','prices.carrefour.co.il'].includes(url.hostname)) return url.href;
    } catch { /* unsupported */ }
    return null;
  }
  function loadBroader() {
    if (broader || broaderLoad || !window.SabiStoreDirectory) return;
    broaderError = false;
    broaderLoad = Promise.resolve().then(()=>window.SabiStoreDirectory.load()).then(data=>{broader=data;},()=>{broaderError=true;}).finally(()=>{
      broaderLoad = null;
      renderScope();
      if (dialog.open) renderChoose();
    });
  }
  let cityOptionsManifest, cityOptionsDirectory;
  function renderChoose(keepRows = false) {
    const select = $('branchCity'), status = $('branchCoverage'), list = $('branchOptions'), sources = $('branchSourceList');
    primeDraft();
    const query = indexText($('branchQuery').value), words = query.split(' ').filter(Boolean);
    if (!keepRows) list.replaceChildren();
    sources.replaceChildren();
    const cityIndex = new Map(Object.entries(cities).map(([id,names])=>[canonicalCity(id),{name:names[1],searchNames:names}]));
    for (const [id,city] of broader?.cities || []) cityIndex.set(id,city);
    // City options are independent of store/address search. Keep the native
    // picker and its options stable while someone is choosing from it.
    if (cityOptionsManifest !== cities || cityOptionsDirectory !== broader) {
      const old = canonicalCity(select.value);
      const allOption = node('option','כל היישובים'); allOption.value='';
      const options = [allOption];
      if ([...(broader?.branches.values() || [])].some(b=>!cityIndex.has(cityOf(b)))) {
        const option=node('option','יישוב לא ידוע'); option.value='unknown'; options.push(option);
      }
      for (const [id,city] of [...cityIndex].sort(([,a],[,b])=>a.name.localeCompare(b.name,'he'))) {
        const option = node('option',city.name); option.value=id; options.push(option);
      }
      select.replaceChildren(...options);
      select.value=old || '';
      if (select.selectedIndex === -1) select.value='';
      cityOptionsManifest=cities; cityOptionsDirectory=broader;
    }
    // Open on the town most of the chosen stores sit in, not on the national
    // list: the branches already in use were buried under Jerusalem shops.
    if (!keepRows && !select.value && !cityPicked) {
      const home = selectionCity();
      if (home) select.value = home;
    }
    for (const chip of $('nearbyResults').querySelectorAll('[data-city]')) {
      chip.setAttribute('aria-pressed',String(chip.dataset.city===select.value));
    }
    const hasNearby = !!broader && !!navigator.geolocation;
    $('nearbyCities').hidden = !hasNearby;
    $('applyStores').disabled = !draft?.size && !custom;
    $('manualBranchSave').disabled = draft.size >= MAX_STORES;
    status.textContent = `נבחרו ${draft.size} מתוך ${MAX_STORES} חנויות. רק חנויות עם קובץ מחירים מאומת נכללות בהשוואה.`;
    if (manifestState==='loading' || broaderLoad) status.append(' רשימת החנויות בטעינה…');
    if (manifestState==='failed') status.append(' רשימת המחירים לא נטענה. ',button('ניסיון חוזר',()=>{loadDirectory();renderChoose();}));
    if (!window.SabiStoreDirectory) status.append(' הרשימה הארצית לא זמינה כרגע. ');
    else if (broaderError) status.append(' הרשימה הארצית לא נטענה. ',button('טעינה חוזרת',()=>{loadBroader();renderChoose();}));
    const selection = $('branchSelected'); selection.replaceChildren(); selection.hidden = !draft.size;
    for (const id of draft.keys()) {
      const b = selectedBranch(id,true);
      const del = button(`${b?.name || 'סניף שמור ללא מידע'} ×`,()=>{
        const index=[...selection.children].indexOf(del);
        draft.delete(id); draftManual.delete(id); renderChoose(true);
        (selection.children[Math.min(index,selection.children.length-1)] || status).focus({preventScroll:true});
      });
      del.setAttribute('aria-label',`הסרה: ${b?.name || 'סניף שמור ללא מידע'}`); selection.append(del);
    }
    if (draft.has(retiredAyalon)) status.append(' הבחירה הקודמת ברמי לוי איילון נשמרה כרישום בלבד. יש לבחור מחדש את הסניף הרצוי.');
    const area = select.value;
    const cityMatch = b => area === 'unknown' ? !cityIndex.has(cityOf(b)) : !area || area===cityOf(b);
    const queryMatch = b => words.every(w=>indexText([b.name,b.address,b.brand,cityName(b.city),...(cityIndex.get(cityOf(b))?.searchNames || [])].join(' ')).includes(w));
    // A national-directory row and a priced catalog row can describe the same
    // physical store. Show the priced one only: two rows for one shop, one of
    // them claiming there is no price file, reads as a broken store.
    const pricedNames = new Map();
    for (const b of [...unpriced.values(), ...available.values()]) {
      if (!b.address) continue;
      const key = `${cityOf(b)}|${indexText(b.address)}`;
      if (!pricedNames.has(key)) pricedNames.set(key, []);
      pricedNames.get(key).push(indexText(b.name || ''));
    }
    const sameStoreName = (a, b) => {
      if (a && b && (a.includes(b) || b.includes(a))) return true;
      const words = new Set(a.split(' ').filter(w=>w.length >= 3));
      return b.split(' ').filter(w=>w.length >= 3 && words.has(w)).length >= 2;
    };
    const broaderRows = [...(broader?.branches || new Map())].filter(([, b]) => {
      if (!b.address) return true;
      const names = pricedNames.get(`${cityOf(b)}|${indexText(b.address)}`);
      if (!names) return true;
      const name = indexText(b.name || '');
      return !names.some(priced=>sameStoreName(priced, name));
    });
    const all = new Map([...broaderRows, ...unpriced, ...available]);
    all.delete('rami-levy-17');
    const current = [...all.values()].filter(b=>cityMatch(b) && queryMatch(b)).sort((a,b)=>Number(available.has(b.id))-Number(available.has(a.id)) || a.name.localeCompare(b.name,'he'));
    $('moreBranches').hidden = current.length <= shownBranches;
    for (const b of current.slice(0,shownBranches)) {
      const usable=available.has(b.id);
      let travel=$(`price-travel-${b.id}`);
      if (!keepRows) {
        const row = node('div','','branch-option'), info=node('div');
        const name=node('strong',b.name); name.dir='auto'; info.append(name);
        const address=[b.address,cityName(b.city)].filter(Boolean).join(' · '); info.append(node('small',address));
        const detail = usable ? (isFresh(b.asOf) ? `${b.count.toLocaleString('he-IL')} מוצרים מתומחרים` : 'קובץ ישן · לא נכלל באומדן הסל') : 'אין קובץ מחירים מלא מאומת';
        info.append(node('small',detail)); row.append(info);
        travel=node('select'); travel.id=`price-travel-${b.id}`; travel.setAttribute('aria-label',`הגעה אל ${b.name}`);
        for (const [value,label] of [['','לא נבחר'],['walk','הליכה'],['drive','נסיעה']]) {
          const opt=node('option',label); opt.value=value; travel.append(opt);
        }
        travel.addEventListener('change',() => {
          if (travel.value) draft.set(b.id,travel.value); else draft.delete(b.id);
          renderChoose(true);
        });
        row.append(travel); list.append(row);
      }
      // Updating sibling choices in place does not reopen the native picker.
      if (travel) {
        const value=draft.get(b.id) || '';
        if (travel.value !== value) travel.value=value;
        for (const opt of travel.options) opt.disabled=Boolean(opt.value && !draft.has(b.id) && draft.size>=MAX_STORES);
      }
      if (usable && (area || query || draft.has(b.id))) {
        const line=node('p',`${b.name} · ${timestamp.format(new Date(b.asOf))} (שעון ישראל) · `,'price-note');
        for (const [title,src] of [['קובץ המחירים של הרשת',b.source],['דרך ארכיון אובר (OVER)',b.via]]) {
          const url=safeSource(src);
          if (url) { const a=node('a',title); a.href=url; a.target='_blank'; a.rel='noopener noreferrer'; line.append(a,' '); }
        }
        sources.append(line);
      }
    }
    if (!keepRows && !current.length && (manifestState==='ready' || broader)) list.append(node('p','לא נמצאו חנויות בחיפוש הזה. אפשר לשנות את הסינון או להוסיף חנות ידנית.','price-note'));
    if (broader) {
      const credit=node('p','רשימת החנויות מבוססת על דיווחי רשתות דרך ','price-note');
      const link=(label,href)=>{const a=node('a',label);a.href=href;return a;};
      credit.append(link('אובר (OVER)','https://www.over.org.il/projects/prices'),
        '. היא אינה כוללת כל חנות עצמאית. שמות היישובים ונקודות המיקום עובדו מתוך שכבת היישובים לשנת 2024 של ',
        link('הלשכה המרכזית לסטטיסטיקה','https://www.cbs.gov.il/he/Settlements/Pages/%D7%99%D7%99%D7%A9%D7%95%D7%91%D7%99%D7%9D/Yishuv.aspx'),
        ' לפי ',link('רישיון השימוש הפתוח','https://www.cbs.gov.il/he/Pages/%D7%A8%D7%99%D7%A9%D7%99%D7%95%D7%9F-%D7%A9%D7%99%D7%9E%D7%95%D7%A9.aspx'),
        '. אין בכך המלצה או תמיכה מצד הלמ״ס.');
      sources.prepend(credit);
    }
  }
  function showNearby() {
    const status = $('nearbyStatus'), dst = $('nearbyResults'), control = $('nearbyCities');
    const request = ++locationRequest;
    control.focus({preventScroll:true});
    dst.replaceChildren(); dst.hidden=true; status.hidden=false;
    status.textContent='מחפשים יישובים קרובים לפי המיקום הנוכחי. המיקום לא נשמר ולא נשלח.';
    control.disabled=true;
    const current=()=>request===locationRequest && dialog.open;
    function unavailable() {
      if (!current()) return;
      control.disabled=false;
      status.textContent='המיקום לא זמין כרגע. אפשר לחפש יישוב ידנית.';
    }
    try {
      navigator.geolocation.getCurrentPosition(({coords})=>{
        if (!current()) return;
        control.disabled=false;
        const picks=broader.nearbyCities({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy},5) || [];
        status.textContent=picks.length?'יישובים לידך:':'לא נמצאו יישובים קרובים לפי המיקום שנמסר.';
        for (const city of picks) {
          const id=String(city.id ?? city.city?.id ?? '');
          const name=broader.cities.get(id)?.name;
          if (!name) continue;
          const chip=button(name,()=>{
            chip.focus({preventScroll:true});
            $('branchQuery').value='';
            $('branchCity').value=$('branchCity').value===id ? '' : id;
            shownBranches=35; renderChoose();
          });
          chip.dataset.city=id;
          chip.setAttribute('aria-pressed',String($('branchCity').value===id));
          dst.append(chip);
        }
        dst.hidden=!dst.childElementCount;
      },unavailable,{maximumAge:0,timeout:10000,enableHighAccuracy:false});
    } catch { unavailable(); }
  }
  // The dialog opens on the stores already in use, not on an empty draft: the
  // coverage line said "0 of 8" while the page compared five of them.
  function defaultSelection() {
    return new Map(selectedStores().filter(s=>available.has(s.id)).map(s=>[s.id,s.tier==='neighborhood'?'walk':'drive']));
  }
  let draftPrimed = false;
  function primeDraft() {
    if (!draft) draft = new Map();
    if (draftPrimed) return;
    if (custom) { draft = new Map(custom); draftPrimed = true; return; }
    // Wait for the directory before calling the current stores known.
    if (!available.size && manifestState !== 'failed') return;
    draft = defaultSelection(); draftPrimed = true;
  }
  function selectionCity() {
    if (!draft?.size) return '';
    const counts = new Map();
    for (const id of draft.keys()) {
      const city = cityOf(selectedBranch(id) || {});
      if (city) counts.set(city, (counts.get(city) || 0) + 1);
    }
    let best = '', bestCount = 0;
    for (const [city, count] of counts) if (count > bestCount) { best = city; bestCount = count; }
    return best;
  }
  function selectCustom(next) {
    custom = next;
    manual = next ? new Map([...draftManual].filter(([id])=>next.has(id))) : new Map();
    write(prefsKey,{selected:custom ? [...custom] : null}); write(manualKey,[...manual]);
    state.storeFilters=[]; state.walkOnly=false; state.onlyDeals=false; state.onlyLows=false;
    state.category='All'; state.selectedStore=null; pageSize=PAGE;
    for (const id of ['toggleWalkOnly','toggleDeals','toggleLows']) $(id).classList.remove('active');
    dialog.close(); $('chooseStores').focus();
    ensureCatalogs(); refresh();
  }
  function basketItem(id) {
    if (!products.has(id)) return undefined;
    const key=id.slice('catalog:'.length);
    const matches=[];
    for (const s of selectedStores()) {
      const p=snapshots.get(s.id)?.items.get(key);
      if (p) matches.push(getMatch(p,s));
    }
    return {name:products.get(id),matches};
  }
  function groupedProducts(query, stores) {
    const words=queryWords(query), hits=new Map();
    for (const s of stores) for (const p of snapshots.get(s.id)?.items.values() || []) {
      const score=productScore(p,query,words);
      if (!score) continue;
      if (!hits.has(p.key)) hits.set(p.key,{...p,score, offers:[]});
      const row=hits.get(p.key);
      row.score=Math.max(row.score,score);
      row.offers.push({s,p});
    }
    return [...hits.values()].sort((a,b)=>b.score-a.score || b.offers.length-a.offers.length || a.name.localeCompare(b.name,'he'));
  }
  function renderResults() {
    const section=$('catalogSection'), status=$('catalogStatus'), more=$('moreCatalog');
    const query=indexText(state.search);
    section.hidden=!state.search; grid.replaceChildren(); more.hidden=true;
    if (!state.search) return;
    if (query.length<2) { status.textContent='כדי לחפש, יש להקליד לפחות שני תווים.'; return; }
    if (manifestState==='failed') {
      status.textContent='קובצי המחירים המלאים לא נטענו. מחירי המצרכים הקבועים מוצגים כשיש מידע. ';
      status.append(button('ניסיון חוזר',()=>{loadDirectory();renderResults();})); return;
    }
    if (manifestState!=='ready') { status.textContent='כיסוי החנויות בטעינה…'; return; }
    ensureCatalogs();
    const selected=selectedStores().filter(availableForSelection);
    if (!selected.length) { status.textContent=custom && !selectedStores().length ? 'אין מחירים להשוואה בחנויות שבחרת. אפשר לבחור חנות עם קובץ מחירים מאומת.' : 'אין חנויות שמתאימות לסינון הנוכחי.'; return; }
    const pending=selected.filter(x=>loading.has(x.id));
    const errors=selected.filter(x=>failed.has(x.id));
    const missing=selected.filter(x=>!available.has(x.id));
    const ready=selected.filter(x=>snapshots.has(x.id));
    const results=groupedProducts(query,ready);
    const older=ready.filter(x=>!isFresh(available.get(x.id).asOf));
    const shown=Math.min(pageSize,results.length);
    const text=results.length ? (results.length===1 ? 'נמצא מוצר אחד' : shown<results.length ? `מציגים ${shown} מתוך ${results.length} מוצרים` : `נמצאו ${results.length} מוצרים`) : ready.length ? 'לא נמצאו התאמות בחנויות שנטענו. כדאי לנסות שם קצר יותר או ברקוד.' : 'עדיין לא נטענו קובצי מחירים מלאים.';
    status.textContent=`${text}${results.length ? ` · מחירים נטענו מ־${ready.length} ${ready.length===1?'חנות':'חנויות'}.` : ''}${pending.length ? ` בטעינה: עוד ${pending.length} חנויות…` : ''}${missing.length ? ` אין קובץ מחירים מלא מאומת עבור ${missing.map(s=>s.short_name).join(', ')}.` : ''}${errors.length ? ` הטעינה נכשלה ב־${errors.length} חנויות. ` : ''}${older.length ? ' מחירים ישנים מסומנים ואינם נכללים באומדן.' : ''}`;
    if (errors.length) status.append(button('ניסיון חוזר',()=>{errors.forEach(s=>loadBranch(s.id));renderResults();}));
    if (!results.length) return;
    for (const p of results.slice(0,pageSize)) {
      const id=`catalog:${p.key}`, mode=p.mode==='kg' ? 'weight' : p.mode==='unit' ? 'count' : 'legacy';
      const entry=node('article','','card');
      const header=node('div','','card-header');
      // Same card, header and row markup as the staple cards: one list, one design.
      const identity=node('div','','card-identity');
      const icon=window.itemIcon?.({name:p.name,category:''});
      if (icon) identity.insertAdjacentHTML('beforeend',icon);
      const title=node('div','','card-title-group');
      const name=node('h3',p.name,'card-title'); name.dir='auto'; title.append(name);
      const meta=node('div','','card-meta');
      const unit=p.mode==='kg' ? 'לכל ק״ג' : p.mode==='unit' ? `ליחידה${p.size ? ` · ${p.size}` : ''}` : 'יחידת מכירה לא מאומתת';
      meta.append(node('span',unit,'card-cat card-unit')); title.append(meta); identity.append(title);
      header.append(identity);
      if (mode!=='legacy' && p.offers.some(({s})=>isFresh(available.get(s.id).asOf))) {
        const qty=node('div','','card-badges');
        const add=node('button',state.basket[id]?.[mode] ? '+ עוד' : '+ לסל','add-basket-btn');
        add.type='button'; add.dataset.addCatalog=id; add.dataset.addMode=mode; add.dataset.addName=p.name;
        add.setAttribute('aria-label',`הוספת ${p.name} לסל`);
        qty.append(add); header.append(qty);
      }
      entry.append(header);
      const offers=node('div','','matches-list');
      const ordered=p.offers.slice().sort((a,b)=>Number(isFresh(available.get(b.s.id).asOf))-Number(isFresh(available.get(a.s.id).asOf)) || a.p.cents-b.p.cents);
      for (const [index,{s,p:item}] of ordered.entries()) {
        const stamp=available.get(s.id).asOf, fresh=isFresh(stamp);
        const row=node('div','','match-row'+(index===0 && fresh ? ' winner' : '')), info=node('div','','match-info');
        const top=node('div','','match-top-line');
        const branch=node('span',`${s.tier==='neighborhood' ? 'הליכה' : 'נסיעה'} · ${s.short_name}`,'store-pill store-default'); branch.dir='auto';
        top.append(branch);
        if (index===0 && fresh) top.append(node('span','המחיר הנמוך ביותר','winner-tag'));
        info.append(top);
        const desc=node('div',item.name,'product-name'); desc.dir='auto'; desc.title=item.name; info.append(desc);
        const col=node('div','','price-col num'), hero=node('div');
        const price=node('span',`₪${(item.cents/100).toFixed(2)}`,'price-hero'); price.dir='ltr';
        hero.append(price,node('span',mode==='weight' ? '/ ק״ג' : mode==='legacy' ? 'מחיר מדווח' : "/ יח'",'price-unit'));
        col.append(hero);
        col.append(node('div',`${fresh ? '' : 'קובץ ישן · '}${timestamp.format(new Date(stamp))}`,'price-sub'));
        row.append(info,col); offers.append(row);
      }
      entry.append(offers); grid.append(entry);
    }
    more.hidden=results.length<=pageSize;
    more.textContent=`הצגת עוד מוצרים (${Math.min(pageSize,results.length)} מתוך ${results.length})`;
  }
  priceCatalog={get custom(){return !!custom;}, priceView, isFresh, renderResults, basketItem,
    basketName:key=>products.get(key), searchChanged:()=>{pageSize=PAGE;ensureCatalogs();}};
  // Prices adds one default amount; the amounts themselves are chosen in the cart.
  grid.addEventListener('click',e=>{
    const add=e.target.closest('[data-add-catalog]'); if(!add) return;
    const id=add.dataset.addCatalog, mode=add.dataset.addMode, name=add.dataset.addName;
    if (!id || !['weight','count'].includes(mode)) return;
    setBasketQty(id,mode,(state.basket[id]?.[mode] || 0) + (mode==='weight' ? 1000 : 1));
    products.set(id,name); write(productsKey,[...products]);
    add.textContent='+ עוד'; add.classList.add('in-basket');
    syncBasket();
  });
  $('chooseStores').addEventListener('click',()=>{
    draft=new Map(); draftPrimed=false; draftManual=new Map(manual); shownBranches=35; cityPicked=false;
    $('branchCity').value=''; $('branchQuery').value=''; $('nearbyStatus').hidden=true; $('nearbyResults').hidden=true;
    $('nearbyCities').disabled=false; $('manualBranch').open=false; $('manualBranchForm').reset();
    $('chooseStores').focus({preventScroll:true});
    dialog.showModal();
    if (manifestState!=='ready') loadDirectory();
    loadBroader(); renderChoose();
  });
  $('closeStores').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{locationRequest++;});
  $('branchCity').addEventListener('change',()=>{ cityPicked=true; shownBranches=35; renderChoose(); });
  $('branchQuery').addEventListener('input',()=>{ shownBranches=35; renderChoose(); });
  $('moreBranches').addEventListener('click',()=>{ shownBranches+=35; renderChoose(); });
  $('nearbyCities').addEventListener('click',showNearby);
  $('manualBranchForm').addEventListener('submit',e=>{
    e.preventDefault();
    const name=$('manualBranchName').value.trim(), address=$('manualBranchAddress').value.trim();
    if (!name || !address || name.length>60 || address.length>100 || draft.size>=MAX_STORES) return;
    const id=`manual-${Date.now()}${String(Math.floor(Math.random()*100000)).padStart(5,'0')}`;
    draftManual.set(id,{id,name,address}); draft.set(id,$('manualBranchTravel').value==='drive'?'drive':'walk');
    e.currentTarget.reset(); $('manualBranch').open=false; renderChoose(true);
    $('manualBranch').querySelector('summary').focus({preventScroll:true});
  });
  $('resetStores').addEventListener('click',()=>selectCustom(null));
  $('clearStores').addEventListener('click',()=>{
    draft=new Map(); draftPrimed=true; draftManual=new Map(); cityPicked=false;
    $('branchCity').value=''; $('branchQuery').value=''; shownBranches=35;
    renderChoose(); $('branchCoverage').focus({preventScroll:true});
  });
  // Saving the untouched default selection is a no-op, not a switch to a
  // hand-picked list that happens to match it.
  function sameAsDefault(){
    const base=defaultSelection();
    if (!draft || draft.size!==base.size) return false;
    for (const [id,travel] of base) if (draft.get(id)!==travel) return false;
    return true;
  }
  $('applyStores').addEventListener('click',()=>{
    if (!custom && sameAsDefault()) { dialog.close(); $('chooseStores').focus(); return; }
    if(draft?.size || custom)selectCustom(new Map(draft));
  });
  $('moreCatalog').addEventListener('click',()=>{pageSize+=PAGE;renderResults();});
  renderScope(); loadDirectory();
})();
