'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const make = (tag, text = '', cls = '') => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const bidi = str => make('bdi', str);
  const button = (text, label, action) => {
    const el = make('button', text);
    el.type = 'button';
    if (label) el.setAttribute('aria-label', label);
    el.addEventListener('click', action);
    return el;
  };
  const storeKey = 'sabi-catalog-pilot-jerusalem-efrat-v1';
  const MAX_BRANCHES = 8;
  const MAX_LINES = 40;
  const PAGE_SIZE = 15;
  const state = {directory: new Map(), selected: new Map(), ok: new Map(), pending: new Map(), errors: new Set(), basket: new Map(), page: 0, results: [], directoryOnly: []};
  const fmt = new Intl.NumberFormat('en-IL', {style:'currency', currency:'ILS', currencyDisplay:'narrowSymbol'});
  const stamp = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Jerusalem', dateStyle:'medium', timeStyle:'short'});
  const money = cents => fmt.format(cents / 100);
  const text = str => String(str || '').normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/[\u2018\u2019'"]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const aliases = new Map(Object.entries({pear:'אגס', pears:'אגס', 'אגסים':'אגס', apple:'תפוח', apples:'תפוח', milk:'חלב', eggs:'ביצים', egg:'ביצים', tomato:'עגבני', tomatoes:'עגבני', bananas:'בננ', banana:'בננ', bread:'לחם', butter:'חמאה', rice:'אורז', oats:'שיבולת שועל', cucumber:'מלפפון', cucumbers:'מלפפון', yogurt:'יוגורט', chicken:'עוף', potatoes:'תפוח אדמה', lemon:'לימו', lemons:'לימו'}));
  function isFresh(b) {
    const ms = Date.parse(b.asOf);
    const age = Date.now() - ms;
    return Number.isFinite(ms) && age <= 48 * 3600000 && age >= -600000;
  }
  function checkedStorage() {
    try { return JSON.parse(localStorage.getItem(storeKey) || '{}') || {}; } catch { return {}; }
  }
  function save() {
    try { localStorage.setItem(storeKey, JSON.stringify({selected:[...state.selected], basket:[...state.basket]})); } catch { /* offline/private mode */ }
  }
  function runFetch(file) {
    return fetch(file, {credentials:'omit', cache:'no-cache', signal:AbortSignal.timeout(18000)}).then(r => {
      if (!r.ok) throw new Error('Not available');
      return r.json();
    });
  }
  function addBranch(id) {
    if (state.selected.has(id) || state.selected.size === MAX_BRANCHES) return;
    state.selected.set(id, 'any'); save(); renderBranches(); renderProducts(true); renderBasket(); loadBranch(id);
  }
  function removeBranch(id) {
    state.selected.delete(id); state.ok.delete(id); state.errors.delete(id); save(); renderBranches(); renderProducts(true); renderBasket();
  }
  function loadBranch(id) {
    const def = state.directory.get(id);
    if (!def || state.pending.has(id) || state.ok.has(id)) return;
    state.errors.delete(id);
    const p = runFetch(def.path).then(data => {
      if (data.id !== id || data.asOf !== def.asOf || !Array.isArray(data.rows) || data.rows.length !== def.count) throw new Error('No matching snapshot');
      const lookup = new Map();
      for (const row of data.rows) {
        const [key,name,code,cents,mode,size,brand] = row;
        if (typeof key !== 'string' || typeof name !== 'string' || typeof code !== 'string' || !Number.isSafeInteger(cents) || cents <= 0 || !['unit','kg','?'].includes(mode) || typeof size !== 'string' || typeof brand !== 'string' || lookup.has(key)) throw new Error('Bad catalog row');
        lookup.set(key, {key,name,code,cents,mode,size,brand,index:text(`${name} ${brand}`)});
      }
      if (state.selected.has(id)) state.ok.set(id, lookup);
    }).catch(() => state.errors.add(id)).finally(() => {
      state.pending.delete(id);
      if (state.selected.has(id)) { renderProducts(true); renderBasket(); }
    });
    state.pending.set(id, p);
    renderProducts(false); renderBasket();
  }
  function renderBranches() {
    const original = $('cityQuery').value;
    const words = text(original).split(' ').filter(Boolean);
    const directory = [...state.directory.values()];
    const selected = $('selected'); selected.replaceChildren();
    for (const id of state.selected.keys()) {
      const info = state.directory.get(id);
      const chip = make('span', '', 'tag');
      chip.append(bidi(info.name), button('×', `Remove ${info.name}`, () => { removeBranch(id); $('cityQuery').focus(); }));
      selected.append(chip);
    }
    const cities = new Set(directory.map(b => b.city));
    $('coverage').textContent = `${directory.length} branches with price files in ${cities.size} areas · ${state.selected.size} selected`;
    const list = $('branches'); list.replaceChildren();
    const filtered = directory.filter(b => words.every(w => b.index.includes(w)));
    const unpriced=$('unpricedBranches');
    const other = words.length ? state.directoryOnly.filter(b => words.every(w=>b.index.includes(w))) : [];
    unpriced.hidden=!other.length; unpriced.replaceChildren();
    if (other.length) {
      unpriced.append(make('h3','Also in Efrat: no verified catalog available'), make('p', 'Listed for reference, excluded from price comparisons.', 'quiet'));
      const directory=make('ul');
      for (const b of other) {
        const li=make('li'), place=make('span'), link=make('a','Details');
        place.append(bidi(b.name),make('small',b.address)); link.href=b.source;
        li.append(place,link); directory.append(li);
      }
      unpriced.append(directory);
    } else if (!words.length && state.directoryOnly.length) {
      unpriced.hidden=false;
      unpriced.append(make('p', 'Choose Efrat above to see local shops without comparable prices.', 'quiet'));
    }
    if (!filtered.length) list.append(make('p', 'No pilot branches match that search. Try another city or street.', 'quiet'));
    for (const b of filtered) {
      const row = make('div', '', 'branch'), details = make('div');
      const strong = make('strong'); strong.append(bidi(b.name));
      const small = make('small'); small.append(bidi(b.address), ` · ${b.cityName} · ${b.brand}`);
      details.append(strong, small); row.append(details);
      if (state.selected.has(b.id)) {
        const s = make('select');
        s.setAttribute('aria-label', `Travel option for ${b.name}`);
        for (const [v,t] of [['any','Travel'],['walk','Walk'],['drive','Drive'],['both','Both']]) {
          const option = make('option', t); option.value = v; s.append(option);
        }
        s.value = state.selected.get(b.id);
        s.addEventListener('change', () => { state.selected.set(b.id, s.value); save(); renderBasket(); });
        row.append(s);
      } else {
        const select = button('Select', `Select ${b.name}`, () => {
          addBranch(b.id);
          document.getElementById(`travel-${b.id}`)?.focus();
        });
        select.disabled = state.selected.size === MAX_BRANCHES;
        row.append(select);
      }
      if (row.lastChild.tagName === 'SELECT') row.lastChild.id = `travel-${b.id}`;
      list.append(row);
    }
  }
  function productGroups(q) {
    const query = text(q), words = query.split(' ').filter(Boolean);
    if (query.length < 2) return [];
    const barcode = /^\d{4,}$/.test(query) ? query.replace(/^0+(?=\d)/, '') : '';
    const groups = new Map();
    for (const id of state.selected.keys()) {
      for (const product of state.ok.get(id)?.values() || []) {
        let exact = false;
        if (barcode) {
          exact = product.code.replace(/^0+(?=\d)/, '') === barcode;
          if (!exact) continue;
        } else if (!words.every(w => product.index.includes(w) || (aliases.has(w) && product.index.includes(aliases.get(w))))) continue;
        const score = exact ? 4 : product.index.startsWith(query) ? 3 : (product.mode === 'kg' && product.index.startsWith(aliases.get(query) || query)) ? 2 : 1;
        if (!groups.has(product.key)) groups.set(product.key, {...product, score, offers:[]});
        groups.get(product.key).offers.push({id, cents:product.cents});
      }
    }
    return [...groups.values()].sort((a,b) => b.score-a.score || b.offers.length-a.offers.length || a.name.localeCompare(b.name,'he'));
  }
  function renderProducts(reset) {
    const status = $('productStatus'), grid = $('results'), pages = $('pages');
    const q = $('productQuery').value.trim();
    grid.replaceChildren(); pages.replaceChildren();
    const totals = [...state.selected.keys()];
    $('productQuery').disabled = !totals.length;
    for (const quick of $('quickSearches').querySelectorAll('button')) quick.disabled = !totals.length;
    if (!totals.length) { status.textContent = 'Choose at least one branch to search.'; return; }
    if (reset) { state.results = productGroups(q); state.page = 0; }
    const loading = totals.filter(id => state.pending.has(id) || (!state.ok.has(id) && !state.errors.has(id))).length;
    const loaded = totals.filter(id => state.ok.has(id));
    const errors = totals.filter(id => state.errors.has(id));
    const count = state.results.length;
    status.textContent = loading ? `Loading ${loading} selected ${loading===1?'catalog':'catalogs'}…` : !loaded.length ? 'No catalog could load.' : text(q).length < 2 ? `Search ${loaded.length} loaded ${loaded.length===1?'catalog':'catalogs'}. Try a Hebrew name or barcode for the widest match.` : count ? `${count} matching ${count===1?'product':'products'} in ${loaded.length} loaded ${loaded.length===1?'catalog':'catalogs'}.` : 'No matches in the loaded catalogs. Try Hebrew, a broader name or a barcode.';
    if (errors.length) status.append(` ${errors.length} ${errors.length===1?'catalog':'catalogs'} unavailable. `, button('Retry', 'Retry unavailable catalogs', () => errors.forEach(loadBranch)));
    if (loaded.some(id => !isFresh(state.directory.get(id)))) status.append(' Older snapshots can be searched but cannot win the comparison.');
    if (loaded.length && !loading && !errors.length) {
      const fmtDate = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Jerusalem', day:'numeric', month:'short'});
      const dates = [...new Set(loaded.map(id => fmtDate.format(Date.parse(state.directory.get(id).asOf))))];
      if (dates.length === 1) status.append(` Price files: ${dates[0]}.`);
    }
    if (text(q).length < 2 || !count) return;
    const start = state.page*PAGE_SIZE;
    for (const p of state.results.slice(start,start+PAGE_SIZE)) {
      const card = make('article','','result'), name = make('strong'); name.append(bidi(p.name));
      const preview = make('div'); preview.append(name, make('small', p.mode === 'kg' ? 'By weight · per kg' : p.mode === 'unit' ? `Per item${p.size ? ' · '+p.size : ''}` : 'Purchase unit not confirmed'));
      const add = button(state.basket.has(p.key)?'In list':'＋ Add', `Add ${p.name} to your list`, () => {
        if (state.basket.size === MAX_LINES || state.basket.has(p.key)) return;
        state.basket.set(p.key, {name:p.name,mode:p.mode,qty:p.mode==='kg'?1000:1});
        save(); add.disabled=true; add.textContent='In list'; renderBasket();
      });
      add.disabled = p.mode==='?' || state.basket.has(p.key) || state.basket.size === MAX_LINES;
      card.append(preview, add);
      const offers = make('ul','','offers');
      for (const offer of p.offers) {
        const b = state.directory.get(offer.id), li = make('li');
        const branch = make('span'); branch.append(bidi(b.name), isFresh(b)?'':' · older price');
        li.append(branch, make('b', `${money(offer.cents)}${p.mode==='kg'?' / kg':p.mode==='?'?' · listed':''}`)); offers.append(li);
      }
      card.append(offers); grid.append(card);
    }
    if (count > PAGE_SIZE) {
      const go = direction => { state.page += direction; renderProducts(false); $('productQuery').focus(); };
      const prev = button('Previous', '', () => go(-1)); prev.disabled = !state.page;
      const next = button('Next', '', () => go(1)); next.disabled = start + PAGE_SIZE >= count;
      pages.append(prev, make('span', `${start+1}–${Math.min(start+PAGE_SIZE,count)} of ${count}`), next);
    }
  }
  function renderBasket() {
    const body = $('basket'), outcome = $('outcome');
    body.replaceChildren(); outcome.replaceChildren();
    $('jumpCount').textContent = state.basket.size ? `(${state.basket.size})` : '';
    $('jump').hidden = !state.basket.size;
    if (!state.basket.size) { body.append(make('p', 'Add products from these catalogs to start a separate list. Your original Prices Basket is unchanged.', 'quiet')); return; }
    for (const [key,p] of state.basket.entries()) {
      const row = make('div','','line'), controls = make('div','','qty');
      const step = p.mode==='kg'?250:1, max = p.mode==='kg'?50000:100;
      const set = qty => { if (qty<=0) state.basket.delete(key); else p.qty=qty; save(); renderProducts(false); renderBasket(); document.querySelectorAll('.line button')[qty>0 ? [...state.basket.keys()].indexOf(key)*2+1 : 0]?.focus(); };
      const add = button('+', `Increase ${p.name}`, () => set(p.qty+step)); add.disabled = p.qty+step>max;
      controls.append(button(p.qty<=step?'×':'−', p.qty<=step?`Remove ${p.name}`:`Decrease ${p.name}`, () => set(p.qty-step)), make('span', p.mode==='kg'?`${p.qty/1000} kg`:String(p.qty)), add);
      row.append(bidi(p.name),controls); body.append(row);
    }
    const travel = $('travel').value;
    const ids = [...state.selected.keys()].filter(id => travel==='all' || state.selected.get(id)===travel || state.selected.get(id)==='both');
    if (!ids.length) { outcome.append(make('p', 'No branches in this travel selection.', 'quiet')); return; }
    const eligible = [], comparisons = [];
    for (const id of ids) {
      const b = state.directory.get(id), found = state.ok.get(id);
      if (!found) { comparisons.push([b,state.errors.has(id)?'Catalog unavailable':'Loading…']); continue; }
      if (!isFresh(b)) { comparisons.push([b,'Older price file']); continue; }
      let total=0, missing=0;
      for (const [key,p] of state.basket) {
        const row=found.get(key);
        if (!row || row.mode!==p.mode) { missing++; continue; }
        total += p.mode==='kg' ? Math.round(row.cents*p.qty/1000) : row.cents*p.qty;
      }
      if (!missing) eligible.push({b,total});
      comparisons.push([b, missing ? `${missing} of ${state.basket.size} unpriced` : money(total)]);
    }
    const ranked = eligible.sort((a,b) => a.total-b.total || a.b.name.localeCompare(b.b.name,'he'));
    if (ranked.length) {
      const best = ranked[0], ties = ranked.filter(x => x.total===best.total);
      const box = make('div','','suggest');
      box.append(make('small', ranked.length===1 ? (ids.length===1?'Selected branch estimate':'Only branch with a fully priced list') : ties.length>1 ? 'Tied for cheapest complete estimate' : 'Cheapest complete estimate'), make('div',money(best.total),'money'));
      for (const t of ties) { const name=make('strong'); name.append(bidi(t.b.name)); box.append(name); }
      const pending = ids.filter(id => !state.ok.has(id) && !state.errors.has(id)).length;
      if (pending) box.append(make('small', 'Comparison is still loading.'));
      box.append(make('small', `${ranked.length} of ${ids.length} selected ${ids.length===1?'branch has':'branches have'} a complete price.`));
      outcome.append(box);
    } else {
      outcome.append(make('p', 'No selected branch has a recent published price for every line. No single-store winner yet.', 'quiet'));
    }
    const list=make('ul','','compareRows');
    for (const [b,label] of comparisons) { const row=make('li'); row.append(bidi(b.name),make('span',label)); list.append(row); }
    outcome.append(list);
  }
  async function start() {
    try {
      const m=await runFetch('branches.json');
      if (m.version!==1 || m.scope!=='jerusalem-efrat' || !Array.isArray(m.branches) || !m.branches.length || !m.cities) throw new Error('Coverage missing');
      for (const b of m.branches) {
        if (!/^[a-z-]+-\d+$/.test(b.id) || typeof b.path !== 'string' || !b.path.startsWith(`${b.id}-`) || !/^[a-z-]+-\d+-\d{8}-\d{6}\.json$/.test(b.path) || !m.cities[b.city] || !b.name || !b.address || !Number.isSafeInteger(b.count) || !Number.isFinite(Date.parse(b.asOf))) throw new Error('Invalid branch');
        b.cityName=m.cities[b.city][0];
        const extra = b.city==='10044'?'efrata efrath אפרתה':'yerushalayim';
        b.index=text(`${m.cities[b.city].join(' ')} ${b.name} ${b.address} ${b.brand} ${extra}`);
        state.directory.set(b.id,b);
      }
      const allowed = new Set(['efratlocal.com','www.efrata-market.co.il','laibcatalog.co.il','www.over.org.il','url.publishedprices.co.il','shuk-hayir.binaprojects.com']);
      const safeUrl = str => { try { const url=new URL(str); return url.protocol==='https:' && allowed.has(url.hostname) ? url.href : null; } catch { return null; } };
      state.directoryOnly=(Array.isArray(m.directoryOnly)?m.directoryOnly:[]).filter(b=>b.city==='10044' && b.name && b.address && safeUrl(b.source)).map(b=>({...b, source:safeUrl(b.source), index:text(`${b.name} ${b.address} ${b.brand} Efrat Efrata אפרת אפרתה`)}));
      const remembered=checkedStorage();
      for (const [id,travel] of (Array.isArray(remembered.selected)?remembered.selected:[]).filter(Array.isArray).slice(0,MAX_BRANCHES)) {
        if (state.directory.has(id) && ['any','walk','drive','both'].includes(travel)) state.selected.set(id,travel);
      }
      for (const [key,p] of (Array.isArray(remembered.basket)?remembered.basket:[]).filter(Array.isArray).slice(0,MAX_LINES)) {
        if (typeof key==='string' && typeof p?.name==='string' && ['kg','unit'].includes(p.mode) && Number.isSafeInteger(p.qty) && p.qty>0 && p.qty<=(p.mode==='kg'?50000:100)) state.basket.set(key,{name:p.name,mode:p.mode,qty:p.qty});
      }
      const info=$('sourceText');
      info.replaceChildren(make('p', 'The Jerusalem pilot covers Rami Levy, its Beit HaPerot feed listings, and Osher Ad. The Efrat directory includes local grocery shops, with comparison limited to branches with verified files. Catalogs are the retailers’ published PriceFull files, not live stock. Walk/Drive labels are saved on this device; location is not requested. Generic English aliases cover common products; source names may be Hebrew only.'));
      for (const b of state.directory.values()) {
        const line=make('p'), link=make('a','Retailer’s feed','site-link');
        if (safeUrl(b.source)) link.href=safeUrl(b.source);
        line.append(bidi(b.name),` · ${stamp.format(Date.parse(b.asOf))} Israel time · ${b.count.toLocaleString('en')} priced listings · `,link);
        if (safeUrl(b.via)) {const via=make('a','OVER public archive','site-link');via.href=safeUrl(b.via);line.append(' · Retrieved via ',via);}
        info.append(line);
      }
      $('cityQuery').disabled=false;
      renderBranches(); renderProducts(true); renderBasket();
      for (const id of state.selected.keys()) loadBranch(id);
    } catch { $('coverage').replaceChildren(make('span','Branch coverage is temporarily unavailable. '),button('Retry','Retry coverage',start)); }
  }
  $('cityQuery').addEventListener('input',renderBranches);
  $('cityQuick').addEventListener('click',e=>{const city=e.target.closest('button')?.dataset.city; if (city && state.directory.size) {$('cityQuery').value=city;renderBranches();$('cityQuery').focus();}});
  $('productQuery').addEventListener('input',() => renderProducts(true));
  $('travel').addEventListener('change',renderBasket);
  $('quickSearches').addEventListener('click',e => {
    const value=e.target.closest('button')?.dataset.search;
    if (value) { $('productQuery').value=value; renderProducts(true); $('productQuery').focus(); }
  });
  start();
})();
