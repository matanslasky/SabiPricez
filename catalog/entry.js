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
  const prefsKey = 'sabi-prices-stores-v1';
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
  const saved = read(prefsKey);
  let custom = Array.isArray(saved) ? cleanStores(saved) : null;
  const products = new Map();
  const savedProducts = read(productsKey);
  if (Array.isArray(savedProducts)) for (const pair of savedProducts) {
    if (Array.isArray(pair) && typeof pair[0] === 'string' && pair[0].startsWith('catalog:') && typeof pair[1] === 'string' && state.basket[pair[0]]) products.set(...pair);
  }
  const dialog = $('storesDialog'), grid = $('catalogGrid');
  const timestamp = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Jerusalem', dateStyle:'medium', timeStyle:'short'});
  function isFresh(stamp) {
    const age = Date.now() - Date.parse(stamp);
    return Number.isFinite(age) && age >= -600000 && age <= 48 * 3600000;
  }
  function cleanStores(entries) {
    return new Map(entries.filter(x => Array.isArray(x) && /^[a-z-]+-\d+$/.test(x[0]) && ['walk','drive'].includes(x[1])).slice(0,MAX_STORES));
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
    seen.set(b.id,b);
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
      rules = (Array.isArray(m.staples) ? m.staples : []).filter(x=>typeof x?.name==='string' && Array.isArray(x.keywords) && Array.isArray(x.exclude) && [...x.keywords,...x.exclude].every(y=>typeof y==='string' && y.length)).map(r=>({...r, patterns:r.keywords.map(k=>new RegExp(`(?<![א-ת])${k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![א-ת])`,'u'))}));
      manifestState = 'ready';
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
    const store = (id, travel) => {
      const b = available.get(id) || unpriced.get(id);
      return {id, label:id, short_name:b?.name || id, tier:travel==='walk' ? 'neighborhood' : 'big_box'};
    };
    return custom ? Array.from(custom, ([id,travel])=>store(id,travel)) : (base?.stores || []).map(s=>({...s,id:defaultId(s)}));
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
      effective_unit_price:rate, unit:p.mode==='kg' ? 'kg' : 'item', catalogAsOf:b.asOf,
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
  function refresh() {
    if (custom) {
      appData = priceView(basePriceData);
      $('freshnessText').textContent = 'By store';
      $('freshnessPill').classList.remove('stale');
    } else if (basePriceData && appData !== basePriceData) {
      appData = basePriceData;
      updateFreshness(appData.updated_at, false);
    }
    renderScope(); renderStoreFilters(); renderCategories(); renderCards();
    if ($('drawerBackdrop').classList.contains('open')) renderBasketDrawer();
    if ($('goalBackdrop').classList.contains('open')) gtbRenderBody();
  }
  function renderScope() {
    const selection = selectedStores();
    const walk = selection.filter(x=>x.tier==='neighborhood').length;
    const drive = selection.length - walk;
    const common = [...new Set(selection.map(s=>available.get(s.id)?.city || unpriced.get(s.id)?.city).filter(Boolean))];
    $('storeScope').textContent = custom ? (common.length===1 ? `${cities[common[0]][0]} · My stores` : 'My stores') : 'Tel Aviv defaults';
    $('storeScopeDetail').textContent = selection.length ? `${walk} Walk · ${drive} Drive${custom && (selection.some(s=>!snapshots.has(s.id)) || selection.some(s=>!isFresh(available.get(s.id)?.asOf))) ? ' · Some files loading, older or missing' : ''}` : 'Your original Walk and Drive stores';
    $('searchHint').textContent = 'Search your stores by name or barcode. Catalog results show shelf prices, not stock or promos.';
    $('staplesDetail').textContent = custom ? 'The same staples, using shelf prices at your stores. No promo or price history data for custom stores.' : 'Your regular groceries, with available deals and price history.';
    $('toggleDeals').hidden = $('toggleLows').hidden = !!custom;
  }
  function safeSource(src) {
    try {
      const url = new URL(src);
      if (url.protocol==='https:' && ['efratlocal.com','www.efrata-market.co.il','laibcatalog.co.il','www.over.org.il','url.publishedprices.co.il','shuk-hayir.binaprojects.com','prices.shufersal.co.il','prices.carrefour.co.il'].includes(url.hostname)) return url.href;
    } catch { /* unsupported */ }
    return null;
  }
  function renderChoose() {
    const select = $('branchCity'), status = $('branchCoverage'), list = $('branchOptions'), sources = $('branchSourceList');
    const old = select.value, selectedId = draft?.keys().next().value;
    select.replaceChildren(); list.replaceChildren(); sources.replaceChildren();
    $('applyStores').disabled = !draft?.size || (manifestState !== 'ready');
    if (manifestState !== 'ready') {
      select.disabled = true;
      status.textContent = manifestState==='failed' ? 'Store coverage could not load. Your saved stores have not changed. ' : 'Loading available stores…';
      if (manifestState==='failed') status.append(button('Retry', () => { loadDirectory(); renderChoose(); }));
      return;
    }
    select.disabled = false;
    for (const [id, names] of Object.entries(cities).sort(([,a],[,b])=>a[0].localeCompare(b[0]))) {
      const option = node('option',names.join(' · ')); option.value=id; select.append(option);
    }
    select.value = cities[old] ? old : (available.get(selectedId)?.city || '5000');
    if (!select.value) select.selectedIndex = 0;
    status.textContent = `${draft.size} of ${MAX_STORES} selected across all cities. Only verified branches are selectable. Missing other stores? Coverage is limited to the cities listed.`;
    const current = [...available.values(), ...unpriced.values()].filter(b=>b.city===select.value).sort((a,b)=>Number(available.has(b.id))-Number(available.has(a.id)) || a.name.localeCompare(b.name,'he'));
    for (const b of current) {
      const row = node('div','','branch-option'), info=node('div');
      const name=node('strong',b.name); name.dir='auto'; info.append(name,node('small',b.address));
      const usable=available.has(b.id);
      if (!usable) {
        info.append(node('small','No verified full price file')); row.append(info); list.append(row); continue;
      }
      const detail = isFresh(b.asOf) ? `${b.count.toLocaleString('en')} listings` : 'Older file · excluded from basket estimates';
      info.append(node('small',detail)); row.append(info);
      const travel=node('select'); travel.id=`price-travel-${b.id}`; travel.setAttribute('aria-label',`Travel to ${b.name}`);
      for (const [value,label] of [['','Not used'],['walk','Walk'],['drive','Drive']]) {
        const opt=node('option',label); opt.value=value;
        if (value && !draft.has(b.id) && draft.size===MAX_STORES) opt.disabled=true;
        travel.append(opt);
      }
      travel.value=draft.get(b.id) || '';
      travel.addEventListener('change',() => {
        if (travel.value) draft.set(b.id,travel.value); else draft.delete(b.id);
        renderChoose(); $(travel.id)?.focus();
      });
      row.append(travel); list.append(row);
      const line=node('p',`${b.name} · ${timestamp.format(new Date(b.asOf))} (Israel) · `,'price-note');
      for (const [title,src] of [['Retailer PriceFull source',b.source],['Via OVER public archive',b.via]]) {
        const url=safeSource(src);
        if (url) { const a=node('a',title); a.href=url; a.target='_blank'; a.rel='noopener noreferrer'; line.append(a,' '); }
      }
      sources.append(line);
    }
    if (!current.length) list.append(node('p','No verified branches for this area yet.','price-note'));
  }
  function selectCustom(next) {
    custom = next;
    write(prefsKey,custom ? [...custom] : null);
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
    if (query.length<2) { status.textContent='Type at least 2 characters to search store catalogs.'; return; }
    if (manifestState==='failed') {
      status.textContent='Full price files could not load. Staples still use their available data. ';
      status.append(button('Retry',()=>{loadDirectory();renderResults();})); return;
    }
    if (manifestState!=='ready') { status.textContent='Loading store coverage…'; return; }
    ensureCatalogs();
    const selected=selectedStores().filter(availableForSelection);
    if (!selected.length) { status.textContent='No stores match the current store and Walk filters.'; return; }
    const pending=selected.filter(x=>loading.has(x.id));
    const errors=selected.filter(x=>failed.has(x.id));
    const missing=selected.filter(x=>!available.has(x.id));
    const ready=selected.filter(x=>snapshots.has(x.id));
    const results=groupedProducts(query,ready);
    const older=ready.filter(x=>!isFresh(available.get(x.id).asOf));
    const text=results.length ? `${results.length} matching ${results.length===1?'product':'products'}` : ready.length ? 'No matches in the loaded stores. Try Hebrew, a shorter name, or a barcode.' : 'No full files loaded yet.';
    status.textContent=`${text}${results.length ? ` · ${ready.length} stores loaded.` : ''}${pending.length ? ` Loading ${pending.length} more…` : ''}${missing.length ? ` No verified full file for ${missing.map(s=>s.short_name).join(', ')}.` : ''}${errors.length ? ` ${errors.length} could not load. ` : ''}${older.length ? ' Older prices are marked and excluded from estimates.' : ''}`;
    if (errors.length) status.append(button('Retry',()=>{errors.forEach(s=>loadBranch(s.id));renderResults();}));
    if (!results.length) return;
    for (const p of results.slice(0,pageSize)) {
      const id=`catalog:${p.key}`, mode=p.mode==='kg' ? 'weight' : p.mode==='unit' ? 'count' : 'legacy';
      const entry=node('article','','card');
      const header=node('div','','card-header');
      const title=node('div'); const name=node('h3',p.name,'card-title'); name.dir='auto'; title.append(name);
      const unit=p.mode==='kg' ? 'By weight · per kg' : p.mode==='unit' ? `Per item${p.size ? ` · ${p.size}` : ''}` : 'Purchase unit unverified';
      title.append(node('small',unit,'price-note')); header.append(title);
      if (mode!=='legacy' && p.offers.some(({s})=>isFresh(available.get(s.id).asOf))) {
        const qty=node('div');
        qty.innerHTML=basketQuantityControls(id,mode,state.basket[id]?.[mode] || 0);
        qty.addEventListener('click',e=>{
          if (!e.target.closest('[data-basket-mode]')) return;
          products.set(id,p.name);
          handleBasketQuantity(e);
          if (!state.basket[id]) products.delete(id);
          write(productsKey,[...products]);
          // Keep the focused shopper on the same action after replacing the grid.
          [...grid.querySelectorAll('[data-basket-mode]')].find(el=>el.dataset.item===id)?.focus({preventScroll:true});
        });
        header.append(qty);
      }
      entry.append(header);
      const offers=node('div','','matches-list');
      for (const {s,p:item} of p.offers.sort((a,b)=>Number(isFresh(available.get(b.s.id).asOf))-Number(isFresh(available.get(a.s.id).asOf)) || a.p.cents-b.p.cents)) {
        const row=node('div','','match-row'), info=node('div','','match-info');
        const branch=node('span',`${s.tier==='neighborhood' ? 'Walk' : 'Drive'} · ${s.short_name}`,'store-pill store-default'); branch.dir='auto';
        const stamp=available.get(s.id).asOf;
        const when=node('div',`${isFresh(stamp) ? '' : 'Older file · '}${timestamp.format(new Date(stamp))}`, 'price-note'); when.dir='ltr';
        info.append(branch,when);
        const price=node('strong',`₪${(item.cents/100).toFixed(2)}${mode==='weight' ? ' / kg' : mode==='legacy' ? ' listed' : ''}`,'num'); price.dir='ltr';
        row.append(info,price); offers.append(row);
      }
      entry.append(offers); grid.append(entry);
    }
    more.hidden=results.length<=pageSize;
    more.textContent=`Show more (${Math.min(pageSize,results.length)} of ${results.length})`;
  }
  priceCatalog={get custom(){return !!custom;}, priceView, isFresh, renderResults, basketItem,
    basketName:key=>products.get(key), searchChanged:()=>{pageSize=PAGE;ensureCatalogs();}};
  $('chooseStores').addEventListener('click',()=>{
    draft=custom ? new Map(custom) : new Map();
    dialog.showModal();
    if (manifestState!=='ready') loadDirectory();
    renderChoose();
  });
  $('closeStores').addEventListener('click',()=>dialog.close());
  $('branchCity').addEventListener('change',renderChoose);
  $('resetStores').addEventListener('click',()=>selectCustom(null));
  $('applyStores').addEventListener('click',()=>{if(draft?.size)selectCustom(new Map(draft));});
  $('moreCatalog').addEventListener('click',()=>{pageSize+=PAGE;renderResults();});
  renderScope(); loadDirectory();
})();
