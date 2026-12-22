'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeDirectory}=require('../catalog/store-directory.js');
const raw=require('../catalog/store-directory.json');
const d=makeDirectory(raw);

test('countrywide locality list works beyond pilot and for towns without branches',()=>{
  assert(d.cities.size>=1201);
  for (const [query,id] of [['חיפה','4000'],['באר שבע','9000'],['הרצליה','6400'],['נצרת','7300'],['אילת','2600'],['קרית שמונה','2800']]) {
    assert.equal(d.findCities(query)[0].id,id);
    assert(d.branchCount(id)>0);
  }
  assert.equal(d.findCities('אדרת')[0].id,'1123');
  assert.equal(d.findBranches({city:'1123'}).length,0);
});
test('location and identity are exact: Efrat legacy city key and corrected Ayalon store',()=>{
  assert.equal(d.canonicalCity('10044'),'3650');
  assert.deepEqual(d.findBranches({city:'10044'}),d.findBranches({city:'3650'}));
  assert(d.findBranches({city:'3650'}).some(b=>b.id==='shuk-hayir-16'));
  assert(d.findBranches({city:'3650'}).some(b=>b.id==='mahsanei-hashuk-242'));
  assert.equal(d.branches.get('rami-levy-16').city,'6100');
  assert.match(d.branches.get('rami-levy-16').address,/מבצע קדש 68/);
  assert(!d.branches.has('rami-levy-17'));
  assert(d.findBranches({city:'2640',query:'הזית 10 רמי לוי'}).some(b=>b.status==='directory-only'));
});
test('directory-only is never pricing; unknown cities are retained, not guessed',()=>{
  assert(d.branches.size>=1900);
  for(const b of d.branches.values()) {
    assert.match(b.id,/^[a-z-]+-\d+$/);
    assert.equal(b.status,'directory-only');
    assert(!('path' in b || 'count' in b || 'asOf' in b));
  }
  assert.equal(d.branchCount('0'),d.coverage.unplacedBranches);
  assert(d.findBranches({city:'0',limit:1})[0]);
  assert.equal(d.cities.get('0').lat,null);
});
test('countrywide search and paging use name, address and city aliases',()=>{
  assert(d.findBranches({query:'רמי לוי תל אביב',limit:20}).some(b=>b.city==='5000'));
  const first=d.findBranches({city:'5000',limit:5});
  const next=d.findBranches({city:'5000',limit:5,offset:5});
  assert.equal(first.length,5);
  assert(next.every(b=>!first.some(a=>a.id===b.id)));
});
test('nearby is local math only and refuses unavailable, very coarse and distant positions',()=>{
  const {lat,lon}=d.cities.get('4000');
  const list=d.nearbyCities({latitude:lat,longitude:lon,accuracy:20},5);
  assert.equal(list[0].id,'4000');
  assert.equal(list[0].distanceKm,0);
  assert.equal(list.length,5);
  assert(list.every(x=>x.branchCount && typeof x.latitude==='undefined' && typeof x.longitude==='undefined'));
  assert.deepEqual(d.nearbyCities({latitude:lat,longitude:lon,accuracy:16000}),[]);
  assert.deepEqual(d.nearbyCities({latitude:40,longitude:40,accuracy:20}),[]);
  assert.deepEqual(d.nearbyCities(),[]);
});
test('malformed data does not create out-of-range coordinates or branches',()=>{
  const invalid=structuredClone(raw);
  invalid.cities['4000'][2]=400;
  assert.throws(()=>makeDirectory(invalid), /locality point/);
  invalid.cities['4000'][2]=raw.cities['4000'][2];
  invalid.branches['rami-levy-16'][0]='9999999999';
  assert.throws(()=>makeDirectory(invalid), /branch label/);
});
