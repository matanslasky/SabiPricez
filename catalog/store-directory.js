'use strict';
// Discovery only: never assigns prices, accepts location only as transient input,
// and never requests a location fix itself. The picker owns its permission UX.
(function (root) {
  const script = root.document?.currentScript;
  const directoryUrl = script ? new URL('store-directory.json', script.src) : null;
  const collator = new Intl.Collator('he');
  const cityId = /^\d{1,10}$/;
  const branchId = /^[a-z-]+-\d+$/;
  const maxCities = 5000, maxBranches = 10000;
  const normalize = (text) => String(text ?? '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/['"׳״’ʻ`“”]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const words = (query) => normalize(query).split(' ').filter(Boolean);
  function safeText(value, limit) {
    return typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
  }
  function makeDirectory(data) {
    if (!data || data.version !== 1 || !Number.isFinite(Date.parse(data.fetchedAt))) throw new Error('Store directory schema mismatch');
    if (!data.cities || !data.branches || !data.aliases || !data.coverage) throw new Error('Store directory is incomplete');
    const source = Object.freeze({branches:'https://www.over.org.il/projects/prices',localities:'https://www.cbs.gov.il/he/Settlements/Pages/%D7%99%D7%99%D7%A9%D7%95%D7%91%D7%99%D7%9D/Yishuv.aspx'});
    const cities = new Map(), branches = new Map(), cityIndex = new Map(), branchIndex = new Map(), byCity = new Map();
    const cityEntries = Object.entries(data.cities), branchEntries = Object.entries(data.branches);
    if (!cityEntries.length || cityEntries.length > maxCities || !branchEntries.length || branchEntries.length > maxBranches) throw new Error('Store directory size is invalid');
    for (const [id,row] of cityEntries) {
      if (!Array.isArray(row) || row.length !== 4 || !cityId.test(id)) throw new Error('Invalid locality');
      const [name,names,lat,lon] = row;
      if (!safeText(name,150) || !name.trim() || !Array.isArray(names) || names.length > 20 || names.some(x=>!safeText(x,150))) throw new Error('Invalid locality label');
      if (id === '0' ? lat !== null || lon !== null : !Number.isFinite(lat) || lat < 29 || lat > 34 || !Number.isFinite(lon) || lon < 33 || lon > 37) throw new Error('Invalid locality point');
      const searchNames=Object.freeze([...new Set([name,...names])]);
      cities.set(id,Object.freeze({id,name,searchNames,lat,lon}));
      cityIndex.set(id,searchNames.map(normalize));
    }
    const aliasMap = new Map(Object.entries(data.aliases));
    if (aliasMap.size > 40) throw new Error('Invalid locality aliases');
    for (const [legacy,current] of aliasMap) {
      if (!cityId.test(legacy) || cities.has(legacy) || !cities.has(current)) throw new Error('Invalid locality alias');
    }
    const canonicalCity=(id)=>aliasMap.get(String(id)) ?? String(id);
    for (const [id,row] of branchEntries) {
      if (!Array.isArray(row) || row.length !== 4 || id.length > 110 || !branchId.test(id)) throw new Error('Invalid branch ID');
      const [city,name,address,brand] = row;
      if (!cities.has(city) || !safeText(name,303) || !name.trim() || !safeText(address,150) || !safeText(brand,150)) throw new Error('Invalid branch label');
      const b=Object.freeze({id,city,name,address,brand,status:'directory-only',source:source.branches});
      branches.set(id,b);
      branchIndex.set(id,normalize(`${name} ${address} ${brand} ${cities.get(city).searchNames.join(' ')}`));
      if (!byCity.has(city)) byCity.set(city,[]);
      byCity.get(city).push(b);
    }
    const branchOrder=(a,b)=>collator.compare(a.name,b.name)||collator.compare(a.address,b.address)||a.id.localeCompare(b.id);
    const cityOrder=(a,b)=>a.id==='0' ? Number(b.id!=='0') : b.id==='0' ? -1 : collator.compare(a.name,b.name)||a.id.localeCompare(b.id);
    const ordered=[...branches.values()].sort(branchOrder);
    for (const rows of byCity.values()) rows.sort(branchOrder);
    const orderedCities=[...cities.values()].sort(cityOrder);
    const boundedInt=(v,min,max,def)=>Number.isInteger(v) ? Math.min(max,Math.max(min,v)) : def;
    function findBranches({city,query='',limit=50,offset=0} = {}) {
      const term=words(query), pool=city===undefined || city===null || city==='' ? ordered : (byCity.get(canonicalCity(city)) || []);
      const filtered=term.length ? pool.filter(b=>term.every(x=>branchIndex.get(b.id).includes(x))) : pool;
      const start=boundedInt(offset,0,maxBranches,0);
      return filtered.slice(start,start+boundedInt(limit,1,500,50));
    }
    function findCities(query='',limit=50) {
      const term=words(query);
      const score=c=>{
        const names=cityIndex.get(c.id);
        const whole=term.join(' ');
        return names.includes(whole) ? 3 : names.some(x=>x.startsWith(whole)) ? 2 : names.some(x=>term.every(w=>x.includes(w))) ? 1 : 0;
      };
      const filtered=term.length ? orderedCities.map(c=>[c,score(c)]).filter(([,s])=>s).sort((a,b)=>b[1]-a[1]).map(([c])=>c) : orderedCities;
      return filtered.slice(0,boundedInt(limit,1,maxCities,50));
    }
    function branchCount(city) { return byCity.get(canonicalCity(city))?.length || 0; }
    function nearbyCities(position,limit=5) {
      const {latitude,longitude,accuracy}=position?.coords || position || {};
      if (![latitude,longitude,accuracy].every(Number.isFinite) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 || accuracy < 0 || accuracy > 15000) return [];
      const rad=d=>d*Math.PI/180;
      const distance=c=>{
        const term=Math.sin(rad(c.lat-latitude)/2)**2+Math.cos(rad(latitude))*Math.cos(rad(c.lat))*Math.sin(rad(c.lon-longitude)/2)**2;
        return 12742*Math.asin(Math.sqrt(Math.min(1,Math.max(0,term))));
      };
      return orderedCities.filter(c=>c.id!=='0' && branchCount(c.id)>0)
        .map(c=>({id:c.id,name:c.name,distanceKm:distance(c),branchCount:branchCount(c.id)}))
        .filter(c=>c.distanceKm<=45).sort((a,b)=>a.distanceKm-b.distanceKm || collator.compare(a.name,b.name))
        .slice(0,boundedInt(limit,1,15,5)).map(c=>Object.freeze({...c,distanceKm:Math.round(c.distanceKm*10)/10}));
    }
    return Object.freeze({cities,branches,canonicalCity,findBranches,findCities,nearbyCities,branchCount,source,fetchedAt:data.fetchedAt,
      coverage:Object.freeze({...data.coverage})});
  }
  let pending;
  function load() {
    if (!pending) {
      if (!directoryUrl || directoryUrl.origin!==root.location?.origin) return Promise.reject(new Error('Store directory must be served by the app'));
      pending=root.fetch(directoryUrl.toString(),{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(12000)})
        .then(r=>{
          if (!r.ok || r.url!==directoryUrl.href) throw new Error('Store directory unavailable');
          return r.json();
        }).then(makeDirectory).catch(error=>{pending=undefined;throw error;});
    }
    return pending;
  }
  const api=Object.freeze({load,makeDirectory});
  if (typeof module==='object' && module.exports) module.exports=api;
  else root.SabiStoreDirectory=api;
})(globalThis);
