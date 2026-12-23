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
  const fmt = new Intl.NumberFormat('he-IL', {style:'currency', currency:'ILS', currencyDisplay:'narrowSymbol'});
  const stamp = new Intl.DateTimeFormat('he-IL', {timeZone:'Asia/Jerusalem', dateStyle:'medium', timeStyle:'short'});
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
      chip.append(bidi(info.name), button('×', `הסרת ${info.name}`, () => {
        const index=[...selected.children].indexOf(chip);
        removeBranch(id);
        (selected.children[Math.min(index,selected.children.length-1)]?.querySelector('button') || $('branchHeading')).focus({preventScroll:true});
      }));
      selected.append(chip);
    }
    const cities = new Set(directory.map(b => b.city));
    $('coverage').textContent = `${directory.length} סניפים עם קובצי מחירים ב־${cities.size} יישובים · נבחרו ${state.selected.size}`;
    const list = $('branches'); list.replaceChildren();
    const filtered = directory.filter(b => words.every(w => b.index.includes(w)));
    const unpriced=$('unpricedBranches');
    const other = words.length ? state.directoryOnly.filter(b => words.every(w=>b.index.includes(w))) : [];
    unpriced.hidden=!other.length; unpriced.replaceChildren();
    if (other.length) {
      unpriced.append(make('h3','חנויות ללא קובץ מחירים מאומת'), make('p', 'מוצגות לידיעה ואינן נכללות בהשוואת המחירים.', 'quiet'));
      const directory=make('ul');
      for (const b of other) {
        const li=make('li'), place=make('span'), link=make('a','פרטים');
        place.append(bidi(b.name),make('small',b.address)); link.href=b.source;
        li.append(place,link); directory.append(li);
      }
      unpriced.append(directory);
    } else if (!words.length && state.directoryOnly.length) {
      unpriced.hidden=false;
      unpriced.append(make('p', 'חיפוש לפי יישוב מציג גם חנויות ללא מחירים, כשיש מידע עליהן.', 'quiet'));
    }
    if (!filtered.length) list.append(make('p', 'לא נמצאו סניפים. כדאי לנסות יישוב או רחוב אחר.', 'quiet'));
    for (const b of filtered) {
      const row = make('div', '', 'branch'), details = make('div');
      const strong = make('strong'); strong.tabIndex=-1; strong.id=`branch-name-${b.id}`; strong.append(bidi(b.name));
      const small = make('small'); small.append(bidi(b.address), ` · ${b.cityName}`);
      details.append(strong, small); row.append(details);
      if (state.selected.has(b.id)) {
        const s = make('select');
        s.setAttribute('aria-label', `הגעה אל ${b.name}`);
        for (const [v,t] of [['any','דרך הגעה'],['walk','הליכה'],['drive','נסיעה'],['both','שתיהן']]) {
          const option = make('option', t); option.value = v; s.append(option);
        }
        s.value = state.selected.get(b.id);
        s.addEventListener('change', () => { state.selected.set(b.id, s.value); save(); renderBasket(); });
        row.append(s);
      } else {
        const select = button('בחירה', `בחירת ${b.name}`, () => {
          addBranch(b.id);
          document.getElementById(`branch-name-${b.id}`)?.focus({preventScroll:true});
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
    if (!totals.length) { status.textContent = 'כדי לחפש, יש לבחור לפחות סניף אחד.'; return; }
    if (reset) { state.results = productGroups(q); state.page = 0; }
    const loading = totals.filter(id => state.pending.has(id) || (!state.ok.has(id) && !state.errors.has(id))).length;
    const loaded = totals.filter(id => state.ok.has(id));
    const errors = totals.filter(id => state.errors.has(id));
    const count = state.results.length;
    status.textContent = loading ? `בטעינה: ${loading} קובצי מחירים…` : !loaded.length ? 'לא ניתן היה לטעון קובצי מחירים.' : text(q).length < 2 ? `אפשר לחפש לפי שם או ברקוד. נטענו ${loaded.length} קובצי מחירים.` : count ? `${count} מוצרים מתאימים ב־${loaded.length} קובצי מחירים.` : 'לא נמצאו התאמות בקובצי המחירים שנטענו. כדאי לנסות שם קצר יותר או ברקוד.';
    if (errors.length) status.append(` ${errors.length} קובצי מחירים לא נטענו. `, button('ניסיון חוזר', 'טעינה מחדש של קובצי המחירים', () => errors.forEach(loadBranch)));
    if (loaded.some(id => !isFresh(state.directory.get(id)))) status.append(' אפשר לחפש בקבצים ישנים, אבל המחירים שלהם אינם נכללים בהשוואה.');
    if (loaded.length && !loading && !errors.length) {
      const fmtDate = new Intl.DateTimeFormat('he-IL', {timeZone:'Asia/Jerusalem', day:'numeric', month:'short'});
      const dates = [...new Set(loaded.map(id => fmtDate.format(Date.parse(state.directory.get(id).asOf))))];
      if (dates.length === 1) status.append(` תאריך קובצי המחירים: ${dates[0]}.`);
    }
    if (text(q).length < 2 || !count) return;
    const start = state.page*PAGE_SIZE;
    for (const p of state.results.slice(start,start+PAGE_SIZE)) {
      const card = make('article','','result'), name = make('strong'); name.append(bidi(p.name));
      const preview = make('div'); preview.append(name, make('small', p.mode === 'kg' ? 'לפי משקל · לק״ג' : p.mode === 'unit' ? `ליחידה${p.size ? ' · '+p.size : ''}` : 'יחידת מכירה לא מאומתת'));
      const add = button(state.basket.has(p.key)?'ברשימה':'＋ הוספה', `הוספת ${p.name} לרשימה`, () => {
        if (state.basket.size === MAX_LINES || state.basket.has(p.key)) return;
        state.basket.set(p.key, {name:p.name,mode:p.mode,qty:p.mode==='kg'?1000:1});
        save(); add.disabled=true; add.textContent='ברשימה'; renderBasket();
      });
      add.disabled = p.mode==='?' || state.basket.has(p.key) || state.basket.size === MAX_LINES;
      card.append(preview, add);
      const offers = make('ul','','offers');
      for (const offer of p.offers) {
        const b = state.directory.get(offer.id), li = make('li');
        const branch = make('span'); branch.append(bidi(b.name), isFresh(b)?'':' · מחיר ישן');
        li.append(branch, make('b', `${money(offer.cents)}${p.mode==='kg'?' לק״ג':p.mode==='?'?' · מחיר מדווח':''}`)); offers.append(li);
      }
      card.append(offers); grid.append(card);
    }
    if (count > PAGE_SIZE) {
      const go = direction => { state.page += direction; renderProducts(false); $('pages').focus({preventScroll:true}); };
      const prev = button('הקודם', '', () => go(-1)); prev.disabled = !state.page;
      const next = button('הבא', '', () => go(1)); next.disabled = start + PAGE_SIZE >= count;
      pages.append(prev, make('span', `${start+1}–${Math.min(start+PAGE_SIZE,count)} מתוך ${count}`), next);
    }
  }
  function renderBasket() {
    const body = $('basket'), outcome = $('outcome');
    body.replaceChildren(); outcome.replaceChildren();
    $('jumpCount').textContent = state.basket.size ? `(${state.basket.size})` : '';
    $('jump').hidden = !state.basket.size;
    if (!state.basket.size) { body.append(make('p', 'הוספת מוצרים מקובצי המחירים תיצור רשימה נפרדת. הסל בעמוד המחירים לא משתנה.', 'quiet')); return; }
    for (const [key,p] of state.basket.entries()) {
      const row = make('div','','line'), controls = make('div','','qty');
      const step = p.mode==='kg'?250:1, max = p.mode==='kg'?50000:100;
      const set = qty => { if (qty<=0) state.basket.delete(key); else p.qty=qty; save(); renderProducts(false); renderBasket(); document.querySelectorAll('.line button')[qty>0 ? [...state.basket.keys()].indexOf(key)*2+1 : 0]?.focus(); };
      const add = button('+', `הוספת כמות של ${p.name}`, () => set(p.qty+step)); add.disabled = p.qty+step>max;
      controls.append(button(p.qty<=step?'×':'−', p.qty<=step?`הסרת ${p.name}`:`הפחתת כמות של ${p.name}`, () => set(p.qty-step)), make('span', p.mode==='kg'?`${p.qty/1000} ק״ג`:String(p.qty)), add);
      row.append(bidi(p.name),controls); body.append(row);
    }
    const travel = $('travel').value;
    const ids = [...state.selected.keys()].filter(id => travel==='all' || state.selected.get(id)===travel || state.selected.get(id)==='both');
    if (!ids.length) { outcome.append(make('p', 'אין סניפים בדרך ההגעה שנבחרה.', 'quiet')); return; }
    const eligible = [], comparisons = [];
    for (const id of ids) {
      const b = state.directory.get(id), found = state.ok.get(id);
      if (!found) { comparisons.push([b,state.errors.has(id)?'קובץ המחירים לא זמין':'בטעינה…']); continue; }
      if (!isFresh(b)) { comparisons.push([b,'קובץ מחירים ישן']); continue; }
      let total=0, missing=0;
      for (const [key,p] of state.basket) {
        const row=found.get(key);
        if (!row || row.mode!==p.mode) { missing++; continue; }
        total += p.mode==='kg' ? Math.round(row.cents*p.qty/1000) : row.cents*p.qty;
      }
      if (!missing) eligible.push({b,total});
      comparisons.push([b, missing ? `${missing} מתוך ${state.basket.size} ללא מחיר` : money(total)]);
    }
    const ranked = eligible.sort((a,b) => a.total-b.total || a.b.name.localeCompare(b.b.name,'he'));
    if (ranked.length) {
      const best = ranked[0], ties = ranked.filter(x => x.total===best.total);
      const box = make('div','','suggest');
      box.append(make('small', ranked.length===1 ? (ids.length===1?'אומדן בסניף שנבחר':'הסניף היחיד עם מחיר לכל הרשימה') : ties.length>1 ? 'אותו מחיר לסל המלא' : 'האומדן הזול ביותר לסל המלא'), make('div',money(best.total),'money'));
      for (const t of ties) { const name=make('strong'); name.append(bidi(t.b.name)); box.append(name); }
      const pending = ids.filter(id => !state.ok.has(id) && !state.errors.has(id)).length;
      if (pending) box.append(make('small', 'ההשוואה עדיין בטעינה.'));
      box.append(make('small', `ב־${ranked.length} מתוך ${ids.length} הסניפים שנבחרו יש מחיר לכל הרשימה.`));
      outcome.append(box);
    } else {
      outcome.append(make('p', 'באף סניף שנבחר אין מחיר עדכני לכל הרשימה, לכן עדיין אין סניף זול ביותר.', 'quiet'));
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
        if (b.id==='rami-levy-17') continue; // Never revive the retired Ayalon attribution.
        b.cityName=m.cities[b.city][1];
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
      info.replaceChildren(make('p', 'ההשוואה מוגבלת לסניפים עם קובץ מחירים מאומת. הרשתות מפרסמות מחירי מדף, לא נתוני מלאי בזמן אמת. הבחירה בהליכה או בנסיעה נשמרת במכשיר.'));
      for (const b of state.directory.values()) {
        const line=make('p'), link=make('a','קובץ המחירים של הרשת','site-link');
        if (safeUrl(b.source)) link.href=safeUrl(b.source);
        line.append(bidi(b.name),` · ${stamp.format(Date.parse(b.asOf))} שעון ישראל · ${b.count.toLocaleString('he-IL')} מוצרים מתומחרים · `,link);
        if (safeUrl(b.via)) {const via=make('a','ארכיון אובר (OVER)','site-link');via.href=safeUrl(b.via);line.append(' · מקור נוסף: ',via);}
        info.append(line);
      }
      $('cityQuery').disabled=false;
      renderBranches(); renderProducts(true); renderBasket();
      for (const id of state.selected.keys()) loadBranch(id);
    } catch { $('coverage').replaceChildren(make('span','רשימת הסניפים לא זמינה כרגע. '),button('ניסיון חוזר','טעינה מחדש של רשימת הסניפים',start)); }
  }
  $('cityQuery').addEventListener('input',renderBranches);
  $('cityQuick').addEventListener('click',e=>{
    const shortcut=e.target.closest('button');
    if (shortcut?.dataset.city && state.directory.size) { shortcut.focus({preventScroll:true}); $('cityQuery').value=shortcut.dataset.city; renderBranches(); }
  });
  $('productQuery').addEventListener('input',() => renderProducts(true));
  $('travel').addEventListener('change',renderBasket);
  $('quickSearches').addEventListener('click',e => {
    const shortcut=e.target.closest('button');
    if (shortcut?.dataset.search) { shortcut.focus({preventScroll:true}); $('productQuery').value=shortcut.dataset.search; renderProducts(true); }
  });
  start();
})();
