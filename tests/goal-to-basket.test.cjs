const fs = require("fs");
const vm = require("vm");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const catalogSource = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data.json"), "utf8"));
const dNow = new Date().toISOString();
const makeOffer = (store, product, sale_mode, price) => ({
  store, product, sale_mode, price, unit_price: price, effective_unit_price: price,
  unit: 'ק"ג', price_updated: dNow.slice(0, 10), promo: null
});
const appData = {
  updated_at: dNow,
  stores: [{label: "Loose and packs", short_name: "Both", tier: "neighborhood"}, {label: "Packs only", short_name: "Packs", tier: "big_box"}],
  items: catalogSource.items.map(({name, category}) => {
    const weight = /^(Tomatoes|Onions|Chicken|Ground Beef|Potatoes|Carrots|Cucumbers|Bananas|Lemons|Sweet Potato|Zucchini)/.test(name);
    const primary = makeOffer("Loose and packs", name, weight ? "weight" : "count", 10);
    const packed = makeOffer("Packs only", name + " fixed pack", "count", 6);
    const matches = [primary, packed];
    if (/^Onions/.test(name)) matches.pop();
    if (/^White \/ Bread Flour/.test(name)) primary.promo = { promo_unit_price: 8, min_qty: 2, desc: "2 bags for 16" };
    if (/^Tomatoes/.test(name)) primary.promo = { promo_unit_price: 4, min_qty: 1, desc: "Unverified loose offer" };
    return { name, category, matches };
  })
};

function makeEl() {
  return {
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {}, style: {}, dataset: {},
    textContent: "", innerHTML: "", value: ""
  };
}
const els = {};
const store = {};
const sandbox = {
  console,
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  },
  document: {
    getElementById: (id) => els[id] || (els[id] = makeEl()),
    createElement: () => ({
      _v: "",
      set textContent(v) { this._v = String(v === undefined || v === null ? "" : v); },
      get innerHTML() {
        return this._v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      }
    }),
    querySelectorAll: () => []
  },
  window: { open() {}, addEventListener() {} },
  URL, location: { hash: "" }, navigator: { onLine: true },
  fetch: async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(appData)) }),
  Date, Math, JSON, Number, String, Array, Object, RegExp, parseInt, parseFloat, isNaN, Promise, Error
};
vm.createContext(sandbox);
vm.runInContext(script, sandbox);
// loadPrices() is async; seed appData synchronously for deterministic tests
sandbox.__data = JSON.parse(JSON.stringify(appData));
vm.runInContext("appData = __data;", sandbox);

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (extra !== undefined ? "  | " + JSON.stringify(extra) : "")); }
}
function R(name) { return vm.runInContext(name, sandbox); }
function findRow(draft, refPrefix) {
  return draft.rows.find(r => (r.itemName || r.ref || "").indexOf(refPrefix) === 0 || (r.rawLabel || "") === refPrefix);
}

// ---------- 1. English meal goal ----------
let d = vm.runInContext(`gtbBuildDraft(gtbParseGoal("shakshuka for four"))`, sandbox);
check("shakshuka: recipe matched", d.parsed.recipe && d.parsed.recipe.id === "shakshuka");
check("shakshuka: servings 4", d.parsed.servings === 4, d.parsed.servings);
check("shakshuka: 750 g tomatoes", findRow(d, "Tomatoes").mode === "weight" && findRow(d, "Tomatoes").qty === 750, findRow(d, "Tomatoes").qty);
check("shakshuka: eggs qty 1", findRow(d, "Eggs").qty === 1, findRow(d, "Eggs").qty);
check("shakshuka: eggs matched to catalog", findRow(d, "Eggs").kind === "catalog");
check("shakshuka: spices untracked + excluded by default", (() => {
  const r = d.rows.find(r => r.kind === "custom");
  return r && r.rawLabel === "פפריקה או כמון" && r.include === false;
})());
check("shakshuka: oil optional excluded", (() => {
  const r = findRow(d, "Neutral Oil");
  return r && r.optional === true && r.include === false;
})());

// ---------- 2. Hebrew meal goal ----------
d = vm.runInContext(`gtbBuildDraft(gtbParseGoal("\\u05E9\\u05E7\\u05E9\\u05D5\\u05E7\\u05D4 \\u05DC\\u05D0\\u05E8\\u05D1\\u05E2\\u05D4"))`, sandbox);
check("hebrew shakshuka: recipe matched", d.parsed.recipe && d.parsed.recipe.id === "shakshuka");
check("hebrew shakshuka: servings 4", d.parsed.servings === 4, d.parsed.servings);
check("hebrew shakshuka: 750 g tomatoes", findRow(d, "Tomatoes").mode === "weight" && findRow(d, "Tomatoes").qty === 750);

// ---------- 3. Budget dinner goal (EN) ----------
d = vm.runInContext(`gtbBuildDraft(gtbParseGoal("three dinners under 150"))`, sandbox);
check("dinners: count 3", d.parsed.dinners === 3, d.parsed.dinners);
check("dinners: budget 150", d.parsed.budgetIls === 150);
check("dinners: onions merged to 2 kg", findRow(d, "Onions").mode === "weight" && findRow(d, "Onions").qty === 2000, findRow(d, "Onions").qty);
check("dinners: has chicken + beef + thighs", !!(findRow(d, "Chicken Breast") && findRow(d, "Ground Beef") && findRow(d, "Chicken Thighs")));

// ---------- 4. Budget dinner goal (HE) ----------
d = vm.runInContext(`gtbBuildDraft(gtbParseGoal("3 \\u05D0\\u05E8\\u05D5\\u05D7\\u05D5\\u05EA \\u05E2\\u05E8\\u05D1 \\u05E2\\u05D3 150"))`, sandbox);
check("hebrew dinners: count 3", d.parsed.dinners === 3, d.parsed.dinners);
check("hebrew dinners: budget 150", d.parsed.budgetIls === 150);

// ---------- 5. Direct items with quantities ----------
d = vm.runInContext(`gtbBuildDraft(gtbParseGoal("2 tomatoes and eggs"))`, sandbox);
check("direct: tomatoes qty 2", findRow(d, "Tomatoes").mode === "count" && findRow(d, "Tomatoes").qty === 2, findRow(d, "Tomatoes").qty);
check("direct: eggs qty 1", findRow(d, "Eggs").qty === 1);

// ---------- 6. Unclear goal ----------
d = vm.runInContext(`gtbBuildDraft(gtbParseGoal("party"))`, sandbox);
check("unclear: no rows + intent unclear", d.rows.length === 0 && d.parsed.intent === "unclear", d.parsed.intent);

// ---------- 7. Unknown price handling ----------
vm.runInContext(`__draft = gtbBuildDraft(gtbParseGoal("shakshuka for two"))`, sandbox);
let storeLabel = vm.runInContext("gtbActiveStores()[0].label", sandbox);
vm.runInContext(`(() => {
  const item = appData.items.find(it => it.name.indexOf("Tomatoes") === 0);
  item.matches = item.matches.filter(m => m.store !== ${JSON.stringify(storeLabel)});
})()`, sandbox);
let summary = vm.runInContext(`gtbPriceDraft(__draft, ${JSON.stringify(storeLabel)})`, sandbox);
let tRow = vm.runInContext(`__draft.rows.find(r => (r.itemName||"").indexOf("Tomatoes") === 0)`, sandbox);
check("unknown price: tomatoes row unknown at stripped store", tRow.priceStatus === "unknown" && tRow.lineCost === null, tRow.priceStatus);
check("unknown price: excluded from total", summary.unknown >= 1, summary);
vm.runInContext(`__draft.parsed.budgetIls = 100`, sandbox);
let bs = vm.runInContext(`gtbBudgetStatus(gtbPriceDraft(__draft, ${JSON.stringify(storeLabel)}), 100)`, sandbox);
check("unknown price: budget claim blocked (partial)", bs && bs.kind === "partial", bs);

// restore data
vm.runInContext(`appData = __fresh`, Object.assign(sandbox, { __fresh: JSON.parse(JSON.stringify(appData)) }));

// ---------- 8. Stale prices ----------
vm.runInContext(`(() => {
  const item = appData.items.find(it => it.name.indexOf("Eggs") === 0);
  item.matches[0].price_updated = "2000-01-01";
})()`, sandbox);
let st = vm.runInContext(`(() => {
  const item = appData.items.find(it => it.name.indexOf("Eggs") === 0);
  return gtbStaleInfo(item.matches[0]);
})()`, sandbox);
check("stale: old date flagged with date", st.stale === true && st.date === "2000-01-01", st);
st = vm.runInContext(`(() => {
  const item = appData.items.find(it => it.name.indexOf("Eggs") === 0);
  return gtbStaleInfo({...item.matches[1], price_updated: ""});
})()`, sandbox);
check("stale: empty date flagged, no date", st.stale === true && st.date === null, st);
st = vm.runInContext(`gtbStaleInfo({price_updated: new Date().toISOString().slice(0, 10)})`, sandbox);
check("stale: fresh date not flagged", st.stale === false, st);

// ---------- 9. Promo rules ----------
let promoRes = vm.runInContext(`(() => {
  const item = appData.items.find(it => it.name.indexOf("White / Bread Flour") === 0);
  const m = item.matches.find(m => m.promo && m.promo.promo_unit_price != null && m.promo.min_qty >= 2 && !m.promo.is_club && !m.promo.is_conditional);
  if (!m) return { skip: true };
  const row = { kind: "catalog", itemName: item.name, mode: "count", qty: 1, customPrice: null, include: true };
  gtbPriceRow(row, m.store);
  const r1 = { applied: row.promoApplied, nudge: !!row.nudge, cost: row.lineCost, shelf: m.price };
  row.qty = Math.ceil(m.promo.min_qty);
  gtbPriceRow(row, m.store);
  const r2 = { applied: row.promoApplied, cost: row.lineCost, expect: m.price * (m.promo.promo_unit_price / m.unit_price) * row.qty };
  m.promo.is_club = true;
  row.qty = Math.ceil(m.promo.min_qty);
  gtbPriceRow(row, m.store);
  const r3 = { applied: row.promoApplied };
  return { r1, r2, r3 };
})()`, sandbox);
if (promoRes.skip) {
  console.log("SKIP  promo test: no qualifying promo in data");
} else {
  check("promo: qty<min not applied, nudge shown", promoRes.r1.applied === false && promoRes.r1.nudge === true && Math.abs(promoRes.r1.cost - promoRes.r1.shelf) < 0.001, promoRes.r1);
  check("promo: qty>=min applied with promo price", promoRes.r2.applied === true && Math.abs(promoRes.r2.cost - promoRes.r2.expect) < 0.001, promoRes.r2);
  check("promo: club promo never applied", promoRes.r3.applied === false, promoRes.r3);
}

// ---------- 10. Cancel leaves basket untouched ----------
let cancelOk = vm.runInContext(`(() => {
  state.basket = { "Eggs 12-Pack (\\u05D1\\u05D9\\u05E6\\u05D9\\u05DD)": {count: 2} };
  state.customItems = [{ id: "c_x", name: "Dish soap", price: 10, qty: 1 }];
  saveState();
  const before = localStorage.getItem("sabipricez_basket_v3") + "|" + localStorage.getItem("sabipricez_custom_v1");
  goalState.draft = gtbBuildDraft(gtbParseGoal("shakshuka for four"));
  goalState.selectedStore = gtbActiveStores()[0].label;
  goalState.draft.rows[0].qty = 5;           // edit draft
  gtbClearDraft();                            // cancel
  const after = localStorage.getItem("sabipricez_basket_v3") + "|" + localStorage.getItem("sabipricez_custom_v1");
  return before === after && state.basket["Eggs 12-Pack (\\u05D1\\u05D9\\u05E6\\u05D9\\u05DD)"].count === 2;
})()`, sandbox);
check("cancel: localStorage basket/custom untouched", cancelOk === true);

// ---------- 11. Confirm merges additively ----------
let mergeRes = vm.runInContext(`(() => {
  state.basket = { "Eggs 12-Pack (\\u05D1\\u05D9\\u05E6\\u05D9\\u05DD)": {count: 2} };
  state.customItems = [{ id: "c_x", name: "Dish soap", price: 10, qty: 1 }];
  state.checkedIds = { "staple:count:Eggs 12-Pack (\\u05D1\\u05D9\\u05E6\\u05D9\\u05DD)": true };
  goalState.draft = gtbBuildDraft(gtbParseGoal("shakshuka for four"));
  goalState.selectedStore = gtbActiveStores()[0].label;
  // include the optional untracked spice row with a manual price
  const spice = goalState.draft.rows.find(r => r.kind === "custom");
  spice.include = true;
  spice.customPrice = 5;
  gtbConfirmDraft();
  const eggs = state.basket["Eggs 12-Pack (\\u05D1\\u05D9\\u05E6\\u05D9\\u05DD)"].count;
  const tomatoes = state.basket["Tomatoes (\\u05E2\\u05D2\\u05D1\\u05E0\\u05D9\\u05D5\\u05EA)"].weight;
  const oil = state.basket["Neutral Oil (\\u05E9\\u05DE\\u05DF \\u05E7\\u05E0\\u05D5\\u05DC\\u05D4 / \\u05D7\\u05DE\\u05E0\\u05D9\\u05D5\\u05EA)"];
  const customs = state.customItems;
  const stored = JSON.parse(localStorage.getItem("sabipricez_basket_v3"));
  return {
    eggs, tomatoes, oilExcluded: oil === undefined,
    spiceAdded: customs.some(c => c.name === "פפריקה או כמון" && c.price === 5),
    dishSoapKept: customs.some(c => c.name === "Dish soap"),
    checkedCleared: !state.checkedIds["staple:count:Eggs 12-Pack (\\u05D1\\u05D9\\u05E6\\u05D9\\u05DD)"],
    persisted: stored["Eggs 12-Pack (\\u05D1\\u05D9\\u05E6\\u05D9\\u05DD)"].count === 3
  };
})()`, sandbox);
check("merge: eggs 2+1=3", mergeRes.eggs === 3, mergeRes.eggs);
check("merge: 750 g tomatoes added", mergeRes.tomatoes === 750, mergeRes.tomatoes);
check("merge: excluded optional oil not added", mergeRes.oilExcluded === true);
check("merge: approved custom spice appended with price", mergeRes.spiceAdded === true);
check("merge: pre-existing custom item preserved", mergeRes.dishSoapKept === true);
check("merge: stale checkedIds cleared", mergeRes.checkedCleared === true);
check("merge: persisted to localStorage", mergeRes.persisted === true);

// ---------- 12. Budget over / under ----------
d = vm.runInContext(`(() => {
  const draft = gtbBuildDraft(gtbParseGoal("shakshuka for 4 under 5"));
  const store = gtbActiveStores()[0].label;
  const s = gtbPriceDraft(draft, store);
  return gtbBudgetStatus(s, 5);
})()`, sandbox);
check("budget: over flagged with exact overage", d && d.kind === "over" && d.over > 0, d);
d = vm.runInContext(`(() => {
  const draft = gtbBuildDraft(gtbParseGoal("shakshuka for 4 under 500"));
  const store = gtbActiveStores()[0].label;
  const s = gtbPriceDraft(draft, store);
  const b = gtbBudgetStatus(s, 500);
  return { kind: b.kind, unknown: s.unknown, total: s.total };
})()`, sandbox);
check("budget: under only when fully priced", d.kind === "under" && d.unknown === 0 && d.total > 0, d);

const extraCases = [
  ["unsupported dinner count rejected", `gtbParseGoal("7 dinners under 150").intent === "unclear"`],
  ["unsupported dietary constraints rejected", `gtbParseGoal("shakshuka without eggs").intent === "unclear"`],
  ["non-ILS currency is rejected", `gtbParseGoal("3 dinners under $150").intent === "unclear"`],
  ["budget-only goal stays editable", `gtbBuildDraft(gtbParseGoal("עד 150.50")).parsed.budgetIls === 150.5`],
  ["mixed item list preserves untracked request", `gtbBuildDraft(gtbParseGoal("tomatoes, cumin")).rows.some(r=>r.kind==="custom" && r.rawLabel==="cumin" && !r.include)`],
  ["Hebrew conjunction list matches both items", `gtbBuildDraft(gtbParseGoal("ביצים ועגבניות")).rows.every(r=>r.kind==="catalog") && gtbBuildDraft(gtbParseGoal("ביצים ועגבניות")).rows.length===2`],
  ["one bundle maximum; extra returns to shelf price", `estimatePurchase({price:10,unit_price:10,promo:{promo_unit_price:8,min_qty:2}},3).total===26`],
  ["conditional promo does not count", `estimatePurchase({price:10,unit_price:10,promo:{promo_unit_price:8,min_qty:2,is_conditional:true}},3).total===30`],
  ["feed description revealing spend minimum blocks a deal", `!estimatePurchase({price:10,unit_price:10,promo:{promo_unit_price:5,min_qty:1,desc:"מעל 75"}},1).applied`],
  ["zero-price promo is not a discount", `!estimatePurchase({price:10,unit_price:10,promo:{promo_unit_price:0,min_qty:1}},1).applied`]
];
for (const [name, expr] of extraCases) check(name, R(expr));

const weightCases = [
  ["recipe: 240 g onions round up to 250 g", `gtbBuildDraft(gtbParseGoal("shakshuka for four")).rows.find(r => r.itemName?.startsWith("Onions")).qty === 250`],
  ["weighted controls set presets then step in quarters", `adjustQty("weight", adjustQty("weight", 1000, "500", 0), "plus", 0) === 750`],
  ["quarter increments go beyond a kilo", `adjustQty("weight", 1000, "plus", 0) === 1250 && weightLabel(1250) === "1.25 ק״ג"`],
  ["packs ignore weight presets", `adjustQty("count", 1, "250", 1) === 1`],
  ["pack only: kilogram label does not make a partial bag purchasable", `bestPurchase(gtbFindItem("White / Bread Flour"), "weight", 500, "Loose and packs") === null`],
  ["weighted: 500 g uses shelf rate, not unverified promo", `(() => { const best=bestPurchase(gtbFindItem("Tomatoes"), "weight", 500, "Loose and packs"); return best.cost.total===5 && !best.cost.applied && !best.cost.open; })()`],
  ["typed comparison: pack store can't price a gram row", `bestPurchase(gtbFindItem("Tomatoes"), "weight", 750, "Packs only") === null`],
  ["typed comparison: weighed tomatoes can't price a pack", `bestPurchase(gtbFindItem("Tomatoes"), "count", 2, "Loose and packs") === null`],
  ["mixed modes remain separate in basket store estimates", `(() => {
    state.basket = Object.create(null); state.customItems = []; const name=gtbFindItem("Tomatoes").name;
    setBasketQty(name,"weight",500); setBasketQty(name,"count",2);
    const {summaries,splitTotal}=computeStoreSummaries();
    return summaries.length===2 && summaries.every(s=>s.lineItems.length===2 && s.missing===1) && splitTotal===17;
  })()`],
  ["old cached rate without a feed flag is unknown", `modeOf({unit:'ק"ג', price:10, unit_price:10}) === "legacy"`],
  ["legacy migration preserves numbers and mixed amounts; old storage untouched", `(() => {
    const t=gtbFindItem("Tomatoes").name, o=gtbFindItem("Onions").name, f=gtbFindItem("White / Bread Flour").name;
    localStorage.removeItem(BASKET_KEY);
    const v2=JSON.stringify({[t]:2,[o]:1,[f]:3}); localStorage.setItem("sabipricez_basket_v2",v2);
    state.basket=loadBasket(); migrateBasketModes();
    if (state.basket[t].legacy!==2 || state.basket[o].weight!==1000 || state.basket[f].count!==3) return false;
    setBasketQty(t,"count",1); resolveBasketMode(t,"weight"); saveState(); state.basket=loadBasket();
    return !state.basket[t].legacy && state.basket[t].weight===2000 && state.basket[t].count===1 && localStorage.getItem("sabipricez_basket_v2")===v2;
  })()`],
  ["goal merge adds grams, not packs, and leaves ambiguous legacy amount unchanged", `(() => {
    state.basket=Object.create(null); state.customItems=[];
    const t=gtbFindItem("Tomatoes").name; setBasketQty(t,"weight",250); setBasketQty(t,"count",1); setBasketQty(t,"legacy",3);
    goalState.draft=gtbBuildDraft(gtbParseGoal("shakshuka for four")); goalState.selectedStore="Loose and packs"; gtbConfirmDraft();
    return state.basket[t].weight===1000 && state.basket[t].count===1 && state.basket[t].legacy===3;
  })()`],
  ["compare actual eligible line costs, not best normalized promo rate", `(() => {
    const cheap = {store:"S",sale_mode:"count",price:5,unit_price:5};
    const bundle = {store:"S",sale_mode:"count",price:9,unit_price:9,promo:{min_qty:2,promo_unit_price:4}};
    const item = {matches:[bundle,cheap]};
    return bestPurchase(item,"count",1,"S").match===cheap && bestPurchase(item,"count",2,"S").match===bundle;
  })()`]
];
for (const [name, expr] of weightCases) check(name, R(expr));

const carrefourCase = R(`(() => {
  const live = appData.stores[0];
  const carrefour = {label:"Dizengoff", chain:"YAYNO_BITAN_AND_CARREFOUR", store_id:"116", tier:"neighborhood"};
  const stale = {store:carrefour.label, sale_mode:"count", price:9.9, unit_price:9.9, effective_unit_price:0.11, product:"Historical product", promo:{promo_unit_price:0.11,min_qty:1,desc:"Old promo"}};
  const current = {store:live.label,sale_mode:"count",price:12,unit_price:12};
  const prior=appData;
  const originalCatalog=priceCatalog;
  try {
    appData={...appData,stores:[live,carrefour],price_sources:{Dizengoff:{kind:"carrefour_cache",day:"2026-01-02"}}};
    const item={matches:[stale,current]};
    const row=renderMatchRow(stale,true,true);
    const date=legacyCarrefourSnapshot()?.date;
    const excluded=getFilteredMatches(item)[0]===current && bestPurchase(item,"count",1,"Dizengoff")===null && bestPurchase(item,"count",1)?.match===current;
    const full={...stale, price:11, promo:null, catalogAsOf:new Date().toISOString()};
    priceCatalog={isFresh:x=>x===full.catalogAsOf};
    const fullKept=bestPurchase({matches:[stale,full]},"count",1,"Dizengoff")?.match===full;
    appData.price_sources.Dizengoff={kind:"feed",day:israelDay()};
    const nowEligible=bestPurchase(item,"count",1,"Dizengoff")?.match===stale;
    return {date,excluded,fullKept,nowEligible,safe:row.includes("02.01.2026") && row.includes("₪9.90") && !/₪0\.11|Old promo|winner-tag|walk-tag/.test(row)};
  } finally { appData=prior; priceCatalog=originalCatalog; }
})()`);
check("Carrefour legacy date, historical shelf price only, no winner or promo",carrefourCase.date==="02.01.2026" && carrefourCase.safe);
check("Carrefour legacy does not rank and cannot price Basket or Goal",carrefourCase.excluded);
check("Carrefour current exact-store full and staple files remain eligible",carrefourCase.fullKept && carrefourCase.nowEligible);
const carrefourNotice=R(`(() => {
  const before=appData;
  const selection=state.storeFilters;
  const branch={label:"Dizengoff",chain:"YAYNO_BITAN_AND_CARREFOUR",store_id:"116"};
  try {
    state.storeFilters=[];
    appData={...before,stores:[branch],items:[{matches:[]}],price_sources:{Dizengoff:{kind:"unavailable",day:"2026-01-02"}}};
    renderLegacyCarrefourNotice(legacyCarrefourSnapshot());
    const note=document.getElementById("legacyCarrefourNotice");
    const unavailable=!note.hidden && note.textContent.includes("אין כרגע") && note.textContent.includes("02.01.2026") && !note.textContent.includes("לעיון בלבד");
    appData.items=[{matches:[{store:"Dizengoff"}]}];
    renderLegacyCarrefourNotice(legacyCarrefourSnapshot());
    const reference=!note.hidden && note.textContent.includes("לעיון בלבד") && !note.textContent.includes("אין כרגע");
    return {unavailable,reference};
  } finally {appData=before; state.storeFilters=selection;}
})()`);
check("Carrefour empty payload gives a Hebrew unavailable message, not a historical-offer claim",carrefourNotice.unavailable);
check("Already-cached historical Carrefour offers retain their Hebrew reference notice",carrefourNotice.reference);

check("legacy Ayalon data with old store ID cannot return via stale browser assets",R(`!validPublicPrices({items:[{}],stores:[{chain:"RAMI_LEVY",store_id:"017"}]})`));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
