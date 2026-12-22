/* Sabi Agent browser UI. Cloudflare runs sign-in and private data APIs. */
'use strict';

// --- members-ui.js ---
'use strict';
let canJoin=false, inviteCode=null;
const roleName=role=>role==='reader'?'Reader':'Contributor';
function memberKey(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function joinMember(){
 if(!canJoin)return null;
 const field=input('key','',{type:'password',autocomplete:'new-password',minlength:'43',maxlength:'43',required:true});
 return h('details',{cls:'disclosure'},h('summary',{},'Use a household invitation'),
  form(async node=>{const d=new FormData(node);await api('/join','POST',{code:d.get('invite'),key:d.get('key')});node.reset();await refresh();say('Household invitation accepted.');},
   para('Use the one-time code the owner sent you. Generate your own key and save it in your password manager. You will use that key to sign in next time.'),
   label('Invitation code',input('invite','',{type:'password',autocomplete:'off',minlength:'43',maxlength:'43',required:true})),
   label('Your separate access key',field),div('inline',h('button',{type:'button',onclick:action(async()=>{field.value=memberKey();await navigator.clipboard.writeText(field.value);say('Personal key copied. Save it before joining.');})},'Generate and copy my key')),
   check('I saved my personal access key'),div('inline',submit('Accept household invitation'))));
}
function memberWorkspace(){
 const role=current.role;
 const rows=current.pantry.map(r=>h('li',{},`${r.name}: ${r.mode==='weight'?`${r.quantity/1000} kg`:`${r.quantity} ${r.quantity===1?'unit':'units'}`}`));
 return div('stack',card('Shared pantry',`${current.actor_label} · ${roleName(role)}. Only the owner can edit pantry counts.`,rows.length?h('ul',{cls:'list'},rows):para('The owner hasn’t added pantry counts yet.')),
  role==='contributor'?card('Suggest a shopping goal','The owner can review your suggestion. It does not change the pantry or start a plan.',form(async node=>{const d=new FormData(node);await api('/members/proposals','POST',{objective:d.get('goal'),approved:d.has('approved')});node.reset();say('Suggestion sent for the owner to review.');},label('Shopping goal',select('goal',[['Plan groceries for this week','Restock this week'],['No shopping this week','Skip shopping this week']])),check('Send this suggestion to the owner'),div('inline',submit('Send suggestion')))):null);
}
function ownerMembers(){
 if(!current.memberInfo)return null;
 const roles=select('role',[['reader','Reader'],['contributor','Contributor']]);
 const memberLabel=input('label','',{required:true,maxlength:'56',autocomplete:'off'});
 const approval=check('Share the pantry with this person');
 for(const field of [memberLabel,roles])field.addEventListener('input',()=>{approval.querySelector('input').checked=false;});
 return card('Household access','Only you can edit counts and see your budget, receipts and shopping history. You choose whom to invite.',
  form(async node=>{const d=new FormData(node);const result=await api('/members/invites','POST',{role:d.get('role'),label:d.get('label'),approved:d.has('approved')});inviteCode=result.code;await refresh();say('Invitation created. It expires in 24 hours and works once.');},label('Name or nickname',memberLabel),label('Access role',roles),para('A Reader can view the pantry. A Contributor can also suggest a shopping goal.'),approval,div('inline',submit('Create invitation'))),
  inviteCode?div('subtle stack',para('Copy the code now and share it privately with the person you named, along with the Sabi Agent link. Nothing is sent automatically.'),div('inline',h('button',{type:'button',onclick:action(async()=>{await navigator.clipboard.writeText(inviteCode);inviteCode=null;render();say('Invitation code copied.');})},'Copy invitation code'),h('button',{type:'button',onclick:()=>{inviteCode=null;render();}},'Hide code'))):null,
  current.memberInfo.invites.length?div('stack',h('h3',{},'Pending invitations'),h('ul',{cls:'list'},current.memberInfo.invites.map(r=>h('li',{},`${r.label} · ${roleName(r.role)} `,missionBtn('Cancel invitation',async()=>{await api(`/members/invites/${r.id}`,'DELETE',{approved:true});inviteCode=null;await refresh();say('Invitation cancelled.');}))))):null,
  current.memberInfo.members.length?div('stack',h('h3',{},'People'),h('ul',{cls:'list'},current.memberInfo.members.map(r=>h('li',{},`${r.label} · ${roleName(r.role)} · ${r.state==='active'?'Active':'Removed'} `,r.state==='active'?missionBtn(`Remove ${r.label}`,async()=>{await api(`/members/people/${r.id}`,'DELETE',{approved:true});await refresh();say('Member access removed.');}):null)))):null,
  current.memberInfo.proposals.length?div('stack',h('h3',{},'Suggestions'),h('ul',{cls:'list'},current.memberInfo.proposals.map(r=>{const goal=r.objective.kind==='hold'?'Skip shopping this week':'Restock this week';return h('li',{},`${r.label}: ${goal} `,missionBtn('Dismiss suggestion',async()=>{await api(`/members/proposals/${r.id}`,'DELETE',{approved:true});await refresh();say('Suggestion dismissed.');}));}))):null);
}


// --- receipt-ui.js ---
'use strict';
let lineReview;
function receiptLineSuggestions(text){
 const lines=[];
 for(const raw of String(text).slice(0,16000).split('\n')){
  const row=raw.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim();
  if(!row||/^(?:total|subtotal|vat|date|discount|card|payment|amount due|לתשלום|הנחה|סה["״]?כ|שולם|אשראי|תאריך)\b/i.test(row)||/visa|mastercard|טלפון|כרטיס/i.test(row))continue;
  const parsed=/^(.{2,140}?)\s+₪?\s*(\d{1,6}[.,]\d{2})\s*₪?$/.exec(row);
  if(!parsed)continue;
  let desc=parsed[1],sku=/(?:^|\s)(\d{8,14})(?=\s|$)/.exec(desc)?.[1]||'';
  if(sku)desc=desc.replace(sku,'').trim();
  const count=/(?:^|\s)(\d{1,4}(?:[.,]\d{1,3})?)\s*(kg|g|ק["״]?ג|גרם|pcs?|יח[׳']?)\s*[x×@]\s*(\d{1,6}[.,]\d{2})$/i.exec(desc);
  let quantity='',mode='';
  if(count){
   const value=Number(count[1].replace(',','.')),unit=count[2].toLowerCase();mode=/^(?:kg|g|ק["״]?ג|גרם)$/.test(unit)?'weight':'count';
   const converted=/^(?:kg|ק["״]?ג)$/.test(unit)?value*1000:value;
   if(Number.isInteger(converted)&&converted>0&&converted<=1000000)quantity=converted;
  }
  lines.push({local_label:desc,line_cents:Math.round(Number(parsed[2].replace(',','.'))*100),quantity,mode,sku});
  if(lines.length>=18)break;
 }
 return lines;
}
function receiptEditRow(row){
 const use=h('input',{type:'checkbox',checked:row.use??!row.local_label});
 const item=select('item',[['','Choose a catalog product'],...options()]),mode=select('mode',[]),q=wholeInput('quantity',row.quantity??'',1),sku=input('sku',row.sku??'',{inputmode:'numeric',maxlength:'14'});
 const cents=input('net',row.line_cents==null?'':(row.line_cents/100).toFixed(2),{type:'number',step:'0.01',min:'0',max:'1000000'});
 item.value=row.item||'';
 const sync=(preferred)=>{const product=current.catalog.find(x=>x.id===item.value);mode.replaceChildren(...(product?.modes??[]).map(v=>h('option',{value:v},units(v))));if(product?.modes.includes(preferred))mode.value=preferred;};
 item.addEventListener('change',()=>sync(mode.value));sync(row.mode);
 const fields=div('stack',h('label',{cls:'check'},use,'Include this reviewed line'),row.local_label?para(`OCR suggestion, on this device only: ${row.local_label}`):null,div('row',label('Catalog product',item),label('Receipt unit',mode)),div('row',label('Quantity',q),label('Net line total (₪)',cents)),label('Exact printed SKU, optional',sku));
 const wrapper=div('subtle stack',fields);
 const lock=()=>{[item,mode,q,sku,cents].forEach(n=>n.disabled=!use.checked);q.required=use.checked;cents.required=use.checked;};use.addEventListener('change',lock);lock();
 wrapper.getReviewed=()=>use.checked?{item:item.value,mode:mode.value,quantity:Number(q.value),line_cents:Math.round(Number(cents.value)*100),sku:sku.value.trim()||null}:null;
 return wrapper;
}
const reconLabels={not_matched:'No matched receipt line',exact_sku_quantity:'Exact SKU and quantity',quantity_differs:'Same SKU, different quantity',product_or_match_differs:'Different or unverified SKU'};
function lineReviewView(){
 if(!current?.receipt_lines||!lineReview)return null;
 const d=lineReview,rows=div('stack',...(d.lines.length?d.lines:d.localSuggestions||[]).map(r=>receiptEditRow(r)));
 if(!rows.childElementCount)rows.append(receiptEditRow({use:true}));
 const rec=d.reconciliation;
 return div('stack',h('h3',{},'Receipt line review'),para(`Recorded actual receipt total: ${money(d.total_cents)}. Only the structured fields you confirm are saved; OCR text and photos stay on this device.`),
  rec?div('estimate',para(rec.incomplete_stop?`Actual receipt ${money(rec.actual_cents)}. This stop was revised after shopping started, so there is no fully comparable approved stop estimate.`:`Approved stop estimate ${money(rec.estimate_cents)} · Actual receipt ${money(rec.actual_cents)}`),h('ul',{cls:'list'},rec.planned.map(l=>h('li',{},`${resolveItem(l.item)}: ${reconLabels[l.status]}`,l.difference_cents==null?null:para(`Exact comparable line: quoted ${money(l.estimated_cents)}, paid ${money(l.actual_cents)}.`))),rec.additional.map(l=>h('li',{},`Additional receipt item: ${resolveItem(l.item)} · ${l.quantity} ${units(l.mode).toLowerCase()}`)))):null,
  form(async node=>{const fields=new FormData(node),lines=[...rows.children].map(r=>r.getReviewed()).filter(Boolean);const next=await api(`/receipts/${d.id}/line-review`,'PUT',{approved:fields.has('approved'),revision:d.revision,lines,adjustment_cents:Math.round(Number(fields.get('adjustment'))*100)});lineReview=next;await refresh();say('Reviewed receipt lines saved. Pantry stock was not changed.');},rows,
   div('inline',h('button',{type:'button',onclick:()=>{if(rows.childElementCount>=18){say('At most 18 reviewed lines can be saved.',true);return;}rows.append(receiptEditRow({use:true}));}},'Add reviewed line')),
   label('Other purchases, fees or discount adjustment (₪)',input('adjustment',d.adjustment_cents==null?'0.00':(d.adjustment_cents/100).toFixed(2),{type:'number',step:'0.01',required:true})),para('Use a negative amount for an unallocated discount. Confirmed line totals plus this adjustment must match the existing receipt total.'),check('I checked the catalog items, quantities and totals'),div('inline',submit('Save reviewed receipt lines'))));
}
async function loadLineReview(id,suggestions=[]){lineReview={...await api(`/receipts/${id}/line-review`),localSuggestions:suggestions};}


// --- trip-ui.js ---
'use strict';
const namesOf=stops=>stops.map(id=>current.stores[id]?.name||id).join(' → ');
function tripEditor(guide,branchesHost){
 const travel=guide?.trip||{max_stores:1,mode:null,limits:{},routes:[]};
 const maxStores=select('max_stores',[['1','One store'],['2','Up to two stores']]);maxStores.value=String(travel.max_stores);
 const mode=select('travel_mode',[['','Not specified'],['walk','Walk'],['bike','Bike'],['drive','Drive'],['transit','Public transit']]);mode.value=travel.mode||'';
 const num=(name,value,step,max)=>input(name,value??'',{type:'number',min:'0',step,max});
 const limitMinutes=num('lim_min',travel.limits.minutes,1,1440),limitKm=num('lim_km',travel.limits.meters==null?'':travel.limits.meters/1000,0.001,500),limitTotal=num('lim_total',travel.limits.total_cents==null?'':(travel.limits.total_cents/100).toFixed(2),0.01,1000000);
 const records=new Map((travel.routes||[]).map(r=>[r.stops.join('|'),{...r,selected:true}]));
 const shown=new Map(), rows=div('stack');
 function amount(field,mult=1){return field.value===''?null:Math.round(Number(field.value)*mult);}
 function checkedBranches(){return [...branchesHost.querySelectorAll('input:checked')].map(x=>x.value);}
 function saveVisible(){for(const [key,row] of shown)records.set(key,{stops:row.stops,selected:row.selected.checked,minutes:amount(row.minutes),meters:amount(row.distance,1000),travel_cents:amount(row.cost,100)});}
 function renderRoutes(){
  saveVisible(); shown.clear(); rows.replaceChildren();
  const selected=checkedBranches();if(selected.length>3){rows.append(para('Select no more than three eligible branches.'));return;}
  const variants=selected.map(s=>[s]);if(maxStores.value==='2')for(const a of selected)for(const b of selected)if(a!==b)variants.push([a,b]);
  for(const stops of variants){
   const key=stops.join('|'),old=records.get(key)||{};
   const selected=h('input',{type:'checkbox',checked:!!old.selected}),minutes=num('route_min',old.minutes,1,1440),distance=num('route_km',old.meters==null?'':old.meters/1000,0.001,500),cost=num('route_cost',old.travel_cents==null?'':(old.travel_cents/100).toFixed(2),0.01,1000000);
   const sync=()=>[minutes,distance,cost].forEach(n=>n.disabled=!selected.checked);selected.addEventListener('change',sync);sync();shown.set(key,{stops,selected,minutes,distance,cost});
   rows.append(h('fieldset',{cls:'choices'},h('legend',{},namesOf(stops)),h('label',{cls:'check'},selected,'Use this route order'),div('row',label('Minutes',minutes),label('Kilometres',distance),label('Travel cost (₪)',cost))));
  }
 }
 branchesHost.addEventListener('change',renderRoutes);maxStores.addEventListener('change',renderRoutes);renderRoutes();
 return {view:h('details',{open:travel.max_stores===2},h('summary',{},'Trip limits, route order and travel expenses'),div('stack',para('Enter the full trip from departure through the final shop. Leave unknown measurements blank. An unknown cost is not zero.'),div('row',label('Maximum visits',maxStores),label('Travel mode',mode)),div('row',label('Maximum minutes',limitMinutes),label('Maximum kilometres',limitKm),label('All-in trip cap (₪)',limitTotal)),rows)),read:()=>{saveVisible();return {max_stores:Number(maxStores.value),mode:mode.value||null,limits:{minutes:amount(limitMinutes),meters:amount(limitKm,1000),total_cents:amount(limitTotal,100)},routes:[...shown.keys()].map(k=>records.get(k)).filter(x=>x.selected).map(({selected,...r})=>r)};}};
}
function itineraryView(quote,approved=false){
 const stops=quote.stops||[quote.store];
 return div('stack',h('strong',{},stops.length>1?(approved?'Approved visit order':'Proposed visit order'):'Selected branch'),h('ol',{},stops.map(b=>h('li',{},current.stores[b].name,current.stores[b].address?para(`Configured address: ${current.stores[b].address}. Verify before travelling.`):null,quote.per_stop?para(`Remaining grocery estimate for this stop: ${money(quote.per_stop[b])}.`):null))),quote.travel?para(`Full-trip travel ${quote.travel.minutes==null?'time unknown':quote.travel.minutes+' min'}, ${quote.travel.meters==null?'distance unknown':(quote.travel.meters/1000)+' km'}, cost ${money(quote.travel.cents)}. ${quote.trip_total_cents==null?'All-in trip total not available.':'Estimated all-in trip total '+money(quote.trip_total_cents)+'.'}`):null);
}
function aisleForm(active){
 const q=active.outcome.quote,byKey=l=>`${l.branch||q.store}|${l.item}|${l.mode}`;
 const listed=new Map(q.lines.map(l=>[byKey(l),{...l,branch:l.branch||q.store}]));
 for(const note of active.aisle||[])if(!listed.has(byKey(note)))listed.set(byKey(note),note);
 const entries=[...listed.values()];
 const fields=entries.map((l,i)=>{
  const saved=active.aisle?.find(x=>byKey(x)===byKey(l));
  return div('stack subtle',h('strong',{},`${current.stores[l.branch].name} · ${resolveItem(l.item)}`),div('row',label(`Recorded purchased ${resolveItem(l.item)}`,input(`p${i}`,saved?.purchased??0,{type:'number',step:'1',min:'0',max:'1000000',required:true})),label('Total actually paid for this line (₪)',input(`paid${i}`,saved?.paid_cents==null?'':(saved.paid_cents/100).toFixed(2),{type:'number',step:'.01',min:'0',max:'1000000'}))),h('label',{cls:'check'},h('input',{type:'checkbox',name:`unavailable${i}`,checked:saved?.unavailable||false}),`Unavailable at ${current.stores[l.branch].name}`));
 });
 const proposal=active.pending_revision;
 return h('details',{open:!!proposal},h('summary',{},'Shop in Aisle and revise remaining items'),div('stack',para('Record only quantities actually bought or checked. An unavailable item will not be routed back to that branch. These notes do not change pantry stock.'),form(async node=>{const d=new FormData(node);const notes=entries.map((l,i)=>({item:l.item,mode:l.mode,branch:l.branch,purchased:Number(d.get(`p${i}`)),paid_cents:d.get(`paid${i}`)===''?null:Math.round(Number(d.get(`paid${i}`))*100),unavailable:d.has(`unavailable${i}`)}));const result=await api(`/missions/${active.id}/aisle`,'POST',{revision:active.revision,approved:d.has('approved'),notes});await missionRefresh(active.id);say(result.outcome.summary);},fields,check('Confirm the observed aisle notes'),div('inline',submit('Save aisle notes'))),active.aisle?.length?div('inline',missionBtn('Propose a remaining-trip revision',async()=>{const result=await api(`/missions/${active.id}/propose-revision`,'POST',{revision:active.revision});await missionRefresh(active.id);say(result.mission.outcome.summary);})):null,
  proposal?div('estimate',para(proposal.reason),proposal.quote?div('stack',para(`Recorded spending ${money(proposal.quote.already_paid_cents)} · Remaining estimate ${money(proposal.quote.estimated_cents)} · Remaining budget ${money(proposal.quote.remaining_budget_cents)}.`),itineraryView(proposal.quote),h('ul',{cls:'list'},proposal.quote.lines.map(l=>h('li',{},`${missionQuantity(l)} → ${current.stores[l.branch].name}`))),form(async node=>{const d=new FormData(node);const result=await api(`/missions/${active.id}/accept-revision`,'POST',{revision:active.revision,approved:d.has('approved')});await missionRefresh(active.id);say(result.review_again?'The remaining itinerary changed. Review it again.':result.mission.outcome.summary);},check('I approve only this revised remaining itinerary'),div('inline',submit('Approve revised itinerary')))):null):null));
}


// --- mission-ui.js ---
'use strict';
let focusedMission;
const stageTitle={awaiting_input:'Needs your input',needs_review:'Ready for review',over_budget:'Over budget',no_purchase:'No purchase planned',approved:'Approved estimate',completed:'Shopping notes saved',cancelled:'Closed'};
function resolveItem(id){return current.catalog.find(entry=>entry.id===id)?.name||id;}
function missionQuantity(l){return `${resolveItem(l.item)} · ${l.mode==='weight'?`${l.quantity/1000} kg`:`${l.quantity} ${l.quantity===1?'unit':'units'}`}`;}
function missionBtn(name,fn){return h('button',{type:'button',onclick:action(fn)},name);}
async function missionRefresh(id){focusedMission=id?await api('/missions/'+id):undefined;await refresh();}
function missionForm(active){
 const guide=active?.intent;
 const branchesHost=h('fieldset',{cls:'choices'},h('legend',{},'Branches to compare (pick up to three)'),Object.entries(current.stores).map(([id,r])=>h('label',{cls:'check'},h('input',{name:'branch',type:'checkbox',value:id,checked:guide?.branches.includes(id)||false}),r.name)));
 const trip=tripEditor(guide,branchesHost);
 const preset=guide?.kind==='hold'?'No shopping this week':guide?.kind==='restock'?`Plan groceries for this week${guide.cap!=null?' up to '+money(guide.cap):''}`:'Plan groceries for this week';
 return form(async node=>{const fields=new FormData(node),payload={objective:fields.get('goal'),branches:fields.getAll('branch'),carryovers:fields.getAll('carry'),trip:trip.read(),...(active?{revision:active.revision}:{})};
  const result=await api(active?`/missions/${active.id}/resume`:'/missions','POST',payload);await missionRefresh(result.id);
 },branchesHost,div('inline',submit(active?'Update plan':'Build my shopping plan')),disclosure('Plan options',label('Shopping objective',input('goal',preset,{required:true,maxlength:'220',placeholder:'Plan groceries for this week under ₪120'})),para('Plan a weekly restock, optionally set a lower budget, or choose no shopping.'),trip.view,
  current.carryovers.length?h('fieldset',{cls:'choices'},h('legend',{},'Select optional carry-forward'),current.carryovers.map(c=>h('label',{cls:'check'},h('input',{name:'carry',type:'checkbox',value:c.id,checked:guide?.carryovers.includes(c.id)||false}),missionQuantity({...c,quantity:c.remaining})))):null));
}
function reviewMission(active){
 const o=active.outcome,quote=o.quote;
 const mayResume=['awaiting_input','needs_review','over_budget','no_purchase'].includes(active.stage);
 const mayCancel=mayResume||active.stage==='approved';
 return div('stack',h('h3',{},stageTitle[active.stage]||active.stage),para(o.summary),
  o.items?.length?h('ul',{cls:'list',id:'mission-recount'},o.items.map(r=>h('li',{},`${resolveItem(r.item)} · ${units(r.mode)}`))):null,
  quote?div('estimate',h('strong',{},`Estimated ${money(quote.estimated_cents)} at ${namesOf(quote.stops||[quote.store])}`),para(`Shopping cap: ${money(quote.budget_cents)} · Published ${quote.snapshot}`),disclosure('See items and visit details',itineraryView(quote,['approved','completed'].includes(active.stage)),h('ul',{cls:'list'},quote.lines.map(l=>h('li',{},`${missionQuantity(l)} · ${money(l.cents)}`,l.offer?para(`Published offer: ${l.offer.label||'label not provided'}${l.offer.package_quantity&&l.offer.package_unit?` · ${l.offer.package_quantity} ${l.offer.package_unit} per pack`:l.mode==='count'?' · package size not independently verified':''}${l.offer.sku?', SKU '+l.offer.sku:''}`):null))))):null,
  active.stage==='needs_review'?form(async node=>{const d=new FormData(node);const result=await api(`/missions/${active.id}/approve`,'POST',{revision:active.revision,approved:d.has('approved')});await missionRefresh(active.id);say(result.revision_required?'The evidence changed. Review this new revision before approving.':result.mission.outcome.summary);},check('I approve this shopping estimate'),div('inline',submit('Approve mission estimate'))):null,
  o.compared?.length?h('details',{},h('summary',{},'Compared branches'),para('Estimates use the listed products and prices. Brands and package sizes may differ.'),h('ul',{cls:'list'},o.compared.map(x=>h('li',{},`${namesOf(x.branches||[x.branch])}: ${x.reason||money(x.estimate)}`)))):null,
  o.deferred?.length?div('subtle',para('Still pending, not in the approved estimate:'),h('ul',{cls:'list'},o.deferred.map(l=>h('li',{},missionQuantity(l))))):null,
  o.tools?.length?h('details',{},h('summary',{},'Decision steps'),h('ol',{},o.tools.map(t=>h('li',{},t)))):null,

  active.stage==='approved'?disclosure('During the shop: aisle notes',aisleForm(active)):null,
  active.stage==='approved'?disclosure('After the shop: record the outcome',closeForm(active)):null,
  active.settlement?div('subtle',para(active.settlement.receipts?.length?`Linked actual receipts: ${active.settlement.receipts.map(r=>`${current.stores[r.branch]?.name??'Branch'} ${money(r.total_cents)}`).join('; ')}. Quantities below are your shopping notes.`:'No receipt linked. These are shopping notes, not confirmed receipt spending.'),h('ul',{cls:'list'},active.settlement.lines.map(l=>h('li',{},`${resolveItem(l.item)}: recorded ${l.purchased} of ${l.planned} (${units(l.mode).toLowerCase()})`)))):null,
  active.events?.length?h('details',{},h('summary',{},'Saved mission history'),h('ol',{},active.events.map(x=>h('li',{},`Revision ${x.revision}: ${x.message}`)))):null,
  !active.events?div('inline',missionBtn('View saved mission history',()=>missionRefresh(active.id))):null,
  mayCancel?disclosure('Close without shopping',form(async node=>{const values=new FormData(node);const result=await api(`/missions/${active.id}/cancel`,'POST',{revision:active.revision,approved:values.has('approved')});await missionRefresh(active.id);say(result.outcome.summary);},check('Close this mission without recording a purchase'),div('inline',submit('Close mission')))):null);
}
function closeForm(active){
 const quote=active.original_quote||active.outcome.quote;
 const permitted=active.outcome.quote.stops||quote.stops||[quote.store];
 const receipts=current.receipts.filter(r=>!r.sample&&permitted.includes(r.store));
 return form(async node=>{const d=new FormData(node);const purchases=quote.lines.map((l,i)=>({item:l.item,mode:l.mode,purchased:Number(d.get(`bought${i}`)),carry_missing:d.has(`missed${i}`)}));const result=await api(`/missions/${active.id}/complete`,'POST',{revision:active.revision,approved:d.has('approved'),purchases,receipts:d.getAll('receipt').filter(Boolean)}); await missionRefresh(active.id);say(result.outcome.summary);
 },h('h3',{},'After shopping'),para('Record what you bought in the approved unit. A receipt total alone does not verify quantities or change pantry stock.'),quote.lines.map((l,i)=>div('subtle stack',h('strong',{},missionQuantity(l)),label(`Purchased: ${resolveItem(l.item)}`,input(`bought${i}`,active.aisle?.some(n=>n.item===l.item&&n.mode===l.mode&&n.purchased>0)?active.aisle.filter(n=>n.item===l.item&&n.mode===l.mode).reduce((a,n)=>a+n.purchased,0):'',{type:'number',min:'0',max:String(l.quantity),step:'1',required:true})),h('label',{cls:'check'},h('input',{type:'checkbox',name:`missed${i}`}),`Offer missed ${resolveItem(l.item)} next time`))),receipts.length?permitted.map(branch=>label(`Optional receipt for ${current.stores[branch].name}`,select('receipt',[['','None'],...receipts.filter(r=>r.store===branch).map(r=>[r.id,`${r.occurred} · ${money(r.total_cents)}`])]))):null,check('I verified these shopping notes'),div('inline',submit('Record shopping outcome')));
}
function missionsCard(){
 const active=current.missions.find(r=>!['completed','cancelled'].includes(r.stage));
 const shown=active&&focusedMission?.id===active.id&&focusedMission.revision===active.revision?focusedMission:active;
 const history=current.missions.filter(r=>r.id!==active?.id);
 const needsNewPlan=active&&active.stage!=='approved'&&active.outcome.basis?.pantry_rule!=='zero_counts';
 const c=card(active?'Your shopping plan':'Where could you shop?',active?(needsNewPlan?'Update your plan to use the new Pantry counts. Only saved zero counts are added automatically.':'Nothing is ordered.'):`Items you marked as zero go on the plan. The estimate starts with 1 unit or 1 kg per item. Pick the branches to compare. Your budget is ${money(current.settings.budget_cents)}. Nothing is ordered.`,shown&&!needsNewPlan?reviewMission(shown):null,
  !active||needsNewPlan||['awaiting_input','over_budget','no_purchase'].includes(active.stage)?missionForm(active):active.stage==='needs_review'?h('details',{},h('summary',{},'Change objective or eligible branches'),missionForm(active)):null,
  current.carryovers.length?disclosure('Pending carry-forward',h('ul',{cls:'list'},current.carryovers.map(c=>h('li',{},missionQuantity({...c,quantity:c.remaining}),' ',missionBtn('Dismiss suggestion',async()=>{await api(`/carryovers/${c.id}/dismiss`,'POST',{revision:c.revision,approved:true});await refresh();say('Suggestion dismissed.');}))))):null,
  history.length?h('details',{open:history.some(x=>x.id===focusedMission?.id)},h('summary',{},'Recent closed missions'),h('ul',{cls:'list'},history.map(r=>h('li',{},`${stageTitle[r.stage]} · ${new Date(r.updated_at*1000).toLocaleDateString('en-GB',{timeZone:'Asia/Jerusalem'})} `,missionBtn('Open saved mission',()=>missionRefresh(r.id)),focusedMission?.id===r.id&&focusedMission?.revision===r.revision?reviewMission(focusedMission):null)))):null);
 c.classList.add('span','mission-card');return c;
}


// --- app.js ---
'use strict';
const root=document.querySelector('#root'),notice=document.querySelector('#notice'),logout=document.querySelector('#logout');
let current, quoteLines=[], priceDraft, sampleResult, activeScan;
let realMode=null, ownerLogin='key';
const embedded=window.top!==window&&location.pathname==='/embedded';
let embeddedKey='';
if(embedded)document.documentElement.classList.add('embedded');
let guidedView, planView='mission', pendingEmbedView;
const embedParent=location.hostname==='localhost'&&location.protocol==='http:'?'http://127.0.0.1:18680':'https://matanslasky.github.io';
function tellParentView(view){
 if(embedded&&['pantry','plan'].includes(view))window.parent.postMessage({type:'sabi:active-view',view},embedParent);
}
function selectEmbeddedView(view){
 if(view==='plan')planView='mission';
 go(view);
}
if(embedded)window.addEventListener('message',event=>{
 if(event.source!==window.parent||event.origin!==embedParent||event.data?.type!=='sabi:select-view')return;
 const view=event.data.view;
 if(view!=='pantry'&&view!=='plan')return;
 if(!current){pendingEmbedView=view;return;}
 if(guidedView!==view||(view==='plan'&&planView!=='mission'))selectEmbeddedView(view);
});
function h(tag,attrs,...kids){const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(k.startsWith('on'))el.addEventListener(k.slice(2),v);else if(k==='cls')el.className=v;else if(k==='checked'||k==='value')el[k]=v;else if(v!==false&&v!=null)el.setAttribute(k,v===true?'':v);}for(const child of kids.flat(Infinity)){if(child!==false&&child!=null)el.append(child);}return el;}
const div=(cls,...c)=>h('div',{cls},c), para=(t,cls='muted')=>h('p',{cls},t);
const card=(title,note,...contents)=>h('section',{cls:'card'},h('h2',{},title),note?para(note):null,contents);
const money=c=>c==null?'Not available':`₪${(c/100).toFixed(2)}`;
const units=m=>m==='weight'?'Grams':'Packs / units';
const label=(title,el)=>{el.setAttribute('aria-label',title);return h('label',{},h('span',{},title),el);};
const check=(title)=>h('label',{cls:'check'},h('input',{type:'checkbox',name:'approved',required:true}),title);
const submit=title=>h('button',{type:'submit',cls:'primary'},title);
const select=(name,choices)=>h('select',{name},choices.map(([value,text])=>h('option',{value},text)));
const input=(name,value,attrs={})=>h('input',{name,value,...attrs});
function say(t='',err=false){notice.textContent=t;notice.hidden=!t;notice.dataset.error=err?'yes':'no';}
async function api(path,method='GET',body){
 const resp=await fetch('/api'+path,{method,cache:'no-store',credentials:embedded?'omit':'same-origin',headers:{'X-Sabi-Client':'1',...(embedded?{'X-Sabi-Embed':'1',...(embeddedKey?{Authorization:'Bearer '+embeddedKey}:{})}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const d=await resp.json().catch(()=>({error:resp.status===429?'The free daily request limit was reached. Try again after midnight UTC.':'The service is unavailable.'}));
 if(!resp.ok)throw Object.assign(Error(d.error||'Request not completed.'),{status:resp.status});
 if(embedded&&(path==='/login'||path==='/join')){if(!/^[A-Za-z0-9_-]{43}$/.test(d.session??''))throw Error('The workspace could not open a private session.');embeddedKey=d.session;delete d.session;}
 return d;
}
function action(fn){return async event=>{event.preventDefault();const node=event.currentTarget;if(node.dataset.busy)return;node.dataset.busy='yes';const btns=node.matches('button')?[node]:[...node.querySelectorAll('button')];btns.forEach(b=>b.disabled=true);say();try{await fn(node);}catch(e){if(e.status===401&&current){clearState();showLogin();}say(e.message,true);}finally{delete node.dataset.busy;btns.forEach(b=>b.disabled=false);}};}
const form=(fn,...children)=>h('form',{class:'stack',onsubmit:action(fn)},children);
function clearState(){pendingEmbedView=embedded&&['pantry','plan'].includes(guidedView)?guidedView:undefined;embeddedKey='';current=undefined;quoteLines=[];priceDraft=undefined;sampleResult=undefined;activeScan=undefined;focusedMission=undefined;lineReview=undefined;inviteCode=null;guidedView=undefined;planView='mission';}
function showLogin(){
 logout.hidden=true;syncMode(realMode);
 const normal=ownerLogin==='password';
 const signIn=form(async node=>{const data=new FormData(node);const payload=normal?{username:data.get('username'),password:data.get('password')}:{key:data.get('key')};
  try{await api('/login','POST',payload);await refresh();}finally{const field=node.querySelector('input[type=password]');if(field)field.value='';}
 },normal?label('Username',input('username','',{autocomplete:'username',autocapitalize:'none',spellcheck:'false',required:true,maxlength:'32'})):null,
 normal?label('Password',input('password','',{type:'password',autocomplete:'current-password',required:true,maxlength:'128'})):label(canJoin?'Access key':'Owner access key',input('key','',{type:'password',autocomplete:'current-password',required:true,minlength:'43',maxlength:'43'})),submit('Sign in'));
 const memberSignIn=normal&&canJoin?h('details',{cls:'disclosure'},h('summary',{},'Sign in with a member key'),form(async node=>{const d=new FormData(node);node.reset();await api('/login','POST',{key:d.get('key')});await refresh();},label('Member access key',input('key','',{type:'password',autocomplete:'current-password',required:true,minlength:'43',maxlength:'43'})),submit('Sign in as member'))):null;
 const login=card('Sign in',normal?'Enter your username and password to open your private workspace.':canJoin?'Enter your own access key. First time here? Use the household invitation below.':'Enter your owner key to open your private workspace.',signIn,memberSignIn,joinMember(),para(realMode===true?'Only authorized people can open this workspace.':realMode===false?'Use fictional pantry counts, budgets and receipts in sample mode.':'Only the owner can open this workspace.','login-note'));
 login.classList.add('login');root.replaceChildren(login);
}

const options=()=>current.catalog.filter(x=>x.modes.length).map(x=>[x.id,x.name]);
const budgetInput=(initial=null)=>input('budget',initial==null?'':(initial/100).toFixed(2),{type:'number',min:'0.01',max:'1000000',step:'0.01',inputmode:'decimal'});
const wholeInput=(name,value,min)=>input(name,value,{type:'number',step:'1',min,max:'1000000',required:true});
function itemControls(){const item=select('item',options()),mode=select('mode',[]);function update(){mode.replaceChildren(...current.catalog.find(x=>x.id===item.value).modes.map(x=>h('option',{value:x},units(x))));}item.addEventListener('change',update);update();return {item,mode};}
function disclosure(title,...content){return h('details',{cls:'disclosure'},h('summary',{},title),content);}
const primary=(title,onclick)=>h('button',{type:'button',cls:'primary',onclick},title);
const quiet=(title,onclick)=>h('button',{type:'button',cls:'quiet',onclick},title);
function budgetCard(){return card('What’s your shopping budget?',current.household_mode?'Set a planning limit for one shop. It won’t spend anything.':'Choose a made-up amount for one shop. It won’t spend anything.',form(async node=>{const d=new FormData(node);await api('/settings','PUT',{approved:d.has('approved'),revision:current.settings.revision,budget_cents:d.get('budget')===''?null:Math.round(Number(d.get('budget'))*100),...(current.schedule_active?{automation_opt_in:d.has('schedule')}:{})});guidedView=d.get('budget')===''?'budget':'plan';await refresh();say(d.get('budget')===''?'Budget cleared. Add a budget when you’re ready.':'Budget saved.');},label('Budget (₪)',budgetInput(current.settings.budget_cents)),current.schedule_active?disclosure('Optional daily stock check',h('label',{cls:'check'},h('input',{type:'checkbox',name:'schedule',checked:!!current.settings.automation_opt_in}),'Check for low stock daily. No external notifications.'),current.settings.automation_opt_in&&current.check?para(`Last check: ${current.check.low_count} items marked as zero.`):null):null,check('Confirm these settings'),div('inline',submit('Save budget and continue'))));}
// Group stable catalog IDs, not translated display labels.
const pantryGroups=[
 ['Vegetables',true,[5,6,7,8,9,10,11,12,13]],
 ['Dairy & eggs',true,[22,23,24,25,26,27]],
 ['Meat & poultry',true,[0,1,2,3,4]],
 ['Fruit & herbs',false,[14,15,16,17,18,19,20,21]],
 ['Grains & pulses',false,[30,31,32,35,36,37]],
 ['Oils, sauces & baking',false,[28,29,33,34,38,39,40]],
];
const pantryCategory=new Map(pantryGroups.flatMap(([name,,ids])=>ids.map(id=>[`i${id}`,name])));
const pantryModes=x=>x.modes.includes('weight')?['count','weight']:['count'];
const pantryUnits=(x,mode)=>mode==='weight'?'Kilos (kg)':x.modes.includes('count')?'Amount (packs / units)':'Amount (pieces)';
function pantryCard(){
 const catalog=current.catalog.filter(x=>x.modes.length),saved=new Map(current.pantry.map(r=>[r.item,r]));
 const isSaved=x=>saved.has(x.id);
 const grouped=new Map(pantryGroups.map(([name])=>[name,[]]));
 for(const item of catalog){const name=pantryCategory.get(item.id)??'Other';if(!grouped.has(name))grouped.set(name,[]);grouped.get(name).push(item);}
 for(const items of grouped.values())items.sort((a,b)=>Number(isSaved(b))-Number(isSaved(a)));
 const picked=new Map(),drafts=new Map(), openGroups=new Set(pantryGroups.filter(([,open])=>open).map(([name])=>name));
 const choices=div('pantry-groups'),editors=div('pantry-editors'),count=h('p',{cls:'pantry-count',role:'status'});
 const search=input('pantry-search','',{type:'search',placeholder:'Search all items',autocomplete:'off',oninput:()=>renderChoices()});
 const heading=h('h3',{tabindex:'-1',cls:'pantry-editor-heading'},'Enter counts');heading.hidden=true;
 const selected=div('pantry-selection',count,quiet('Edit counts ↓',()=>heading.focus()));selected.hidden=true;
 const approval=check('Confirm these counts');
 const controls=h('fieldset',{cls:'pantry-controls'},approval,div('inline',submit(current.pricing_active?'Save stock and continue':'Save stock')));
 controls.hidden=true;
 let filtering=false;
 function renderChoices(){
  if(!filtering)for(const group of choices.querySelectorAll('details')){
   if(group.open)openGroups.add(group.dataset.group);else openGroups.delete(group.dataset.group);
  }
  const q=search.value.trim().toLocaleLowerCase();filtering=!!q;
  const groups=[];
  for(const [name,items] of grouped){
   const matches=!q||name.toLocaleLowerCase().includes(q)?items:items.filter(x=>x.name.toLocaleLowerCase().includes(q));
   if(!matches.length)continue;
   groups.push(h('details',{cls:'pantry-group','data-group':name,open:filtering||openGroups.has(name)},
    h('summary',{},h('span',{},name),h('span',{cls:'pantry-group-total'},`${matches.length} items`)),
    div('pantry-choices',matches.map(x=>h('label',{cls:'pantry-choice'},
     h('input',{type:'checkbox',checked:picked.has(x.id),onchange:e=>selectItem(x,e.currentTarget.checked)}),h('span',{},x.name))))));
  }
  choices.replaceChildren(...(groups.length?groups:[para('No matching items.')]));
 }
 function makeEditor(x){
  const prefix=`pantry-${x.id}`,modes=pantryModes(x);
  const stock=saved.get(x.id);
  const mode=select(`${prefix}-mode`,modes.map(m=>[m,pantryUnits(x,m)]));mode.value=stock?.mode??'count';
  const values=new Map();let activeMode;
  const unitHint=para('','pantry-unit');
  function stepper(field,title){
   const id=`${prefix}-${field}`,el=input(id,'',{id,type:'number',min:0,required:true});
   const adjust=direction=>{
    const scale=activeMode==='weight'?1000:1,bump=activeMode==='weight'?100:1;
    const amount=el.valueAsNumber;
    el.value=Math.min(1000000,Math.max(0,(Number.isFinite(amount)?Math.round(amount*scale):0)+direction*bump))/scale;
    el.dispatchEvent(new Event('input',{bubbles:true}));
   };
   const stepButton=(text,verb,direction)=>h('button',{type:'button',cls:'pantry-step','aria-label':`${verb} ${title.toLowerCase()} for ${x.name}`,onclick:()=>adjust(direction)},text);
   const node=div('pantry-stepper-field',h('label',{for:id},title),div('pantry-stepper',stepButton('−','Decrease',-1),el,stepButton('+','Increase',1)));
   el.addEventListener('input',()=>{approval.querySelector('input').checked=false;});
   return {el,node};
  }
  const {el:quantity,node:quantityField}=stepper('quantity','On hand');
  function updateMode(){
   if(activeMode)values.set(activeMode,quantity.value);
   activeMode=mode.value;
   const scale=activeMode==='weight'?1000:1;
   quantity.value=values.get(activeMode)??(stock?.mode===activeMode?stock.quantity/scale:'');
   quantity.inputMode=scale===1?'numeric':'decimal';quantity.step=scale===1?'1':'0.001';quantity.max=String(1000000/scale);
   unitHint.textContent=pantryUnits(x,activeMode);
   approval.querySelector('input').checked=false;
  }
  mode.addEventListener('change',updateMode);updateMode();
  const element=h('fieldset',{cls:'pantry-editor'},h('legend',{},x.name),modes.length>1?label('Unit',mode):unitHint,quantityField);
  return {element,mode,quantity};
 }
 function selectItem(x,checked){
  if(checked){if(!drafts.has(x.id))drafts.set(x.id,makeEditor(x));const editor=drafts.get(x.id);picked.set(x.id,editor);editors.append(editor.element);}
  else{picked.get(x.id)?.element.remove();picked.delete(x.id);}
  count.textContent=picked.size?`${picked.size} selected`:'';
  selected.hidden=heading.hidden=controls.hidden=!picked.size;
  approval.querySelector('input').disabled=!picked.size;
  approval.querySelector('input').checked=false;
 }
 renderChoices();approval.querySelector('input').disabled=true;
 const sheet=h('fieldset',{cls:'pantry-sheet'},label('Find a pantry item',search),selected,h('fieldset',{cls:'pantry-picker'},h('legend',{},`Choose items (${catalog.length})`),choices),heading,editors,controls);
 const stockForm=form(async()=>{
  if(!picked.size)return;
  const lines=[...picked].map(([item,{mode,quantity}])=>{
   const scale=mode.value==='weight'?1000:1,stock=saved.get(item),sameUnit=stock?.mode===mode.value;
   return {item,mode:mode.value,quantity:Math.round(quantity.valueAsNumber*scale),revision:(sameUnit?stock?.revision:stock?.other_revision)??0,other_revision:(sameUnit?stock?.other_revision:stock?.revision)??0};
  });
  const approved=approval.querySelector('input').checked;
  sheet.disabled=true;
  try{
   await api('/pantry/batch','PUT',{lines,approved});
   if(current.pricing_active&&guidedView==='pantry')guidedView=current.settings.budget_cents?'plan':'budget';
   await refresh();say(`${lines.length} pantry ${lines.length===1?'item':'items'} saved.`);
  }finally{sheet.disabled=false;}
 },sheet);
 return card('What’s in your pantry?',`${current.household_mode?'Check items and enter what you have.':'Check items and enter made-up counts.'} ${current.pricing_active?'Save 0 for anything you’re out of, and it’ll go on your shopping plan.':'Enter 0 for anything you’re out of.'}`,stockForm,current.pantry.length?disclosure(`Saved pantry (${current.pantry.length})`,h('ul',{cls:'list'},current.pantry.map(r=>{const item=current.catalog.find(x=>x.id===r.item),scale=r.mode==='weight'?1000:1;return h('li',{},`${item?.name}: ${r.quantity/scale} ${r.mode==='weight'?'kg':item?.modes.includes('count')?'packs / units':'pieces'}`);}))):null);
}
async function loadOcr(){if(window.Tesseract)return;await new Promise((resolve,reject)=>{const script=h('script',{src:'/ocr/tesseract.min.js'});script.addEventListener('load',resolve,{once:true});script.addEventListener('error',()=>reject(Error('The on-device OCR assets are unavailable.')),{once:true});document.head.append(script);});}
function sampleImage(day){const canvas=h('canvas',{width:'1160',height:'460'}),c=canvas.getContext('2d');c.fillStyle='white';c.fillRect(0,0,1160,460);c.fillStyle='#131313';c.font='bold 40px monospace';['SABI AGENT - SYNTHETIC RECEIPT',`DATE ${day}`,'MILK 3%     6.41','CHICKEN    19.95','BAKERY      5.00','DISCOUNT   -2.00','TOTAL      29.36'].forEach((row,i)=>c.fillText(row,35,60+i*55));return canvas;}
async function photoCanvas(file){
 if(!['image/png','image/jpeg'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a PNG or JPEG up to 8 MB.');
 const bitmap=await createImageBitmap(file);
 try{const ratio=Math.min(1,2300/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height); return canvas;
 }finally{bitmap.close();}
}
function readReceiptDate(text,day){
 // Local receipts use day/month/year. Keep the field blank for invalid,
 // future or competing dates; the owner reviews any suggestion before saving.
 const dates=new Set();
 const keep=(y,m,d)=>{const iso=`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;
  const t=Date.parse(iso);if(Number.isFinite(t)&&iso<=day&&new Date(t).toISOString().slice(0,10)===iso)dates.add(iso);};
 for(const [,y,m,d] of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g))keep(y,m,d);
 for(const [,d,sep,m,y] of text.matchAll(/\b(\d{1,2})([/.])(\d{1,2})\2(20\d{2})\b/g))keep(y,m,d);
 return dates.size===1?[...dates][0]:'';
}
async function scanReceipt(file){
 if(activeScan)return;const original=current;const operation={};activeScan=operation;say('Loading OCR on this device. No image is uploaded.');let worker;
 try{const photo=file?await photoCanvas(file):sampleImage(original.day);if(activeScan!==operation)return;await loadOcr();if(activeScan!==operation)return;
  worker=await window.Tesseract.createWorker(['eng','heb'],1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr',langPath:'/ocr',workerBlobURL:false,cacheMethod:'none'});
  const result=await worker.recognize(photo);if(activeScan!==operation||!current)return;
  const text=result.data.text;
  const total=/^\s*(?:GRAND\s+TOTAL|TOTAL|AMOUNT DUE|לתשלום|סה["״]?כ)\s*[:₪ ]*(\d{1,6}[.,]\d{2})/im.exec(text)?.[1];
  const date=file?readReceiptDate(text,original.day):original.day;
  sampleResult={sample:!file,day:date,total:total?total.replace(',','.'):'' ,suggestions:file&&original.receipt_lines?receiptLineSuggestions(text):[]};if(guidedView==='receipt'){render(true);say('OCR finished on your device.');}
 }catch(e){if(activeScan===operation)throw e;}finally{try{if(worker)await worker.terminate();}finally{if(activeScan===operation)activeScan=undefined;}}
}
function receiptReview(){
 if(!sampleResult)return null;const isSample=sampleResult.sample,store=select('store',[['','Choose the actual branch'],...Object.entries(current.stores).map(([id,x])=>[id,x.name])]);store.required=true;store.classList.add('receipt-branch-select');
 return form(async node=>{const data=new FormData(node);const created=await api('/receipts','POST',{approved:data.has('approved'),...(isSample?{sample:'SABI-SAMPLE-001'}:{store:data.get('store')}),occurred:isSample?sampleResult.day:data.get('occurred'),total_cents:Math.round(Number(data.get('total'))*100)});const suggestions=sampleResult.suggestions||[];sampleResult=undefined;let reviewReady=true;if(!isSample&&current.receipt_lines){try{await loadLineReview(created.id,suggestions);}catch{reviewReady=false;}}await refresh();if(!reviewReady){say('Receipt total saved. Open receipt history to retry line review.',true);return;}say(isSample?'Reviewed sample saved. Pantry stock was not changed.':'Reviewed receipt total saved. Pantry stock was not changed.');},para(isSample?'The sample total is ₪29.36. Check it before saving.':'Only the reviewed date, branch and total are sent to your workspace. The photo and OCR text stay on this device.'),isSample?null:div('stack',label('Receipt branch',store),label('Receipt date',input('occurred',sampleResult.day,{type:'date',max:current.day,required:true}))),label('Reviewed receipt total (₪)',input('total',sampleResult.total,{type:'number',step:'0.01',min:'0.01',required:true})),check(isSample?'I checked the sample and approve saving the total':'I checked the date, branch and total and approve saving them'),div('inline',submit(isSample?'Save reviewed sample':'Save reviewed receipt')));
}
function receiptsCard(){
 const file=input('receipt',undefined,{type:'file',accept:'image/png,image/jpeg'});
 const scanPhoto=h('button',{type:'button',cls:'primary',onclick:action(()=>{const photo=file.files?.[0];if(!photo)throw Error('Choose a receipt photo first.');file.value='';return scanReceipt(photo);})},'Read selected photo');
 const history=current.receipts.length?disclosure(`Saved receipts (${current.receipts.length})`,h('ul',{cls:'list'},current.receipts.map(r=>h('li',{},`${r.occurred} · ${money(r.total_cents)} · ${r.sample?'Synthetic sample':current.stores[r.store]?.name??'Reviewed receipt'}`,current.receipt_lines&&!r.sample?div('inline',h('button',{type:'button',onclick:action(async()=>{await loadLineReview(r.id);render();})},'Review saved receipt lines')):null)))):null;
 if(sampleResult)return card('Check the receipt total',null,receiptReview(),quiet('Start over',()=>{sampleResult=undefined;render(true);}));
 if(lineReview)return card('Check the receipt items',null,lineReviewView(),quiet('Back to receipts',()=>{lineReview=undefined;render(true);}));
 if(!current.household_mode)return card('Try the receipt reader','Try a built-in sample. It’s read on this device, and you decide whether to save the total.',div('stack',div('inline',h('button',{type:'button',cls:'primary',onclick:action(()=>scanReceipt())},'Read sample receipt')),history));
 return card('Read a receipt photo','Your photo stays on this device. Only the date, branch and total you review and confirm are saved.',div('stack',label('Choose receipt photo (JPEG or PNG)',file),div('inline',scanPhoto,h('button',{type:'button',onclick:()=>{activeScan=undefined;sampleResult={sample:false,day:'',total:''};say();render(true);}},'Enter details manually')),history));
}
function planCard(){const {item,mode}=itemControls();const branch=select('store',Object.entries(current.stores).map(([id,x])=>[id,x.name]));if(priceDraft)branch.value=priceDraft.store;const draw=()=>render();return card('Shopping draft','Use one branch and explicit quantities. A draft is an estimate and does not place an order.',form(async node=>{const d=new FormData(node), q={item:item.value,mode:mode.value,quantity:Number(d.get('quantity'))};if(quoteLines.length>=12)throw Error('Use at most 12 items.');if(quoteLines.some(r=>r.item===q.item&&r.mode===q.mode))throw Error('That item and unit are already on the draft.');quoteLines.push(q);priceDraft=undefined;draw();},div('row',label('Draft item',item),label('Draft unit',mode),label('Draft quantity',wholeInput('quantity',1,1))),div('inline',submit('Add to draft'))),quoteLines.length?h('ul',{cls:'list'},quoteLines.map((r,i)=>h('li',{},`${current.catalog.find(x=>x.id===r.item)?.name}: ${r.quantity} ${units(r.mode).toLowerCase()} `,h('button',{type:'button',onclick:()=>{quoteLines.splice(i,1);priceDraft=undefined;draw();}},'Remove')))):para('Add at least one item.'),quoteLines.length?form(async()=>{if(!current.settings.budget_cents)throw Error('Save a shopping budget first.');priceDraft=await api('/plan','POST',{lines:quoteLines,store:branch.value,budget_cents:current.settings.budget_cents});draw();},label('Branch',branch),div('inline',submit('Price draft'))):null,priceDraft?div('estimate',para(priceDraft.within_budget?`Estimated ${money(priceDraft.estimated_cents)} within your ${money(priceDraft.budget_cents)} budget.`:`Draft is over budget or has unavailable prices. Estimated ${money(priceDraft.estimated_cents)}.`),para(`Published snapshot: ${priceDraft.snapshot}. Brands and package sizes may differ.`),h('ul',{cls:'list'},priceDraft.lines.map(l=>h('li',{},`${l.name} · ${l.offer?.label||'No price shown'} · ${money(l.cents)}`))),priceDraft.within_budget?form(async node=>{const f=new FormData(node);const doc={lines:quoteLines,store:priceDraft.store,version:priceDraft.version,budget_revision:priceDraft.budget_revision,budget_cents:priceDraft.budget_cents,expected_cents:priceDraft.estimated_cents,approved:f.has('approved')};await api('/plan','POST',doc);quoteLines=[];priceDraft=undefined;await refresh();say('Draft saved. No purchase was made.');},check('Confirm the reviewed estimate'),div('inline',submit('Save draft'))):null):null,current.plans.length?h('ul',{cls:'list'},current.plans.map(p=>h('li',{},`${current.stores[p.document.store].name} · Estimated ${money(p.estimate_cents)} · Budget ${money(p.budget_cents)}`))):null);}
function privacyCard(){return card('Data and privacy','The workspace is encrypted at rest by its host. Backups can retain deleted records for up to seven days.',h('details',{},h('summary',{},'Delete all household records'),form(async node=>{const d=new FormData(node);await api('/household','DELETE',{approved:d.has('approved'),confirmation:d.get('confirmation'),[ownerLogin==='password'?'password':'key']:d.get('reauth')});node.reset();clearState();showLogin();say('Household records removed. Backups expire separately.');},label('Type DELETE',input('confirmation','',{required:true,pattern:'DELETE'})),label(ownerLogin==='password'?'Password to confirm deletion':'Owner key to confirm deletion',input('reauth','',{type:'password',autocomplete:'current-password',required:true})),check('Delete the pantry, budget, receipts and drafts'),div('inline',submit('Delete household records')))));}
const steps=[['pantry','Pantry'],['budget','Budget'],['plan','Shopping plan']];
function suggestedStep(){return !current.pricing_active||!current.pantry.length?'pantry':!current.settings.budget_cents?'budget':'plan';}
function go(view){if(guidedView==='receipt'&&view!=='receipt'){activeScan=undefined;sampleResult=undefined;lineReview=undefined;}guidedView=view;say();render(true);}
function shoppingScreen(){
 if(planView==='draft')return planCard();
 if(!current.settings.budget_cents&&!current.missions.some(m=>!['completed','cancelled'].includes(m.stage)))return card('Set a budget first','A budget gives Sabi a limit for the estimate.',primary('Go to budget',()=>go('budget')));
 return missionsCard();
}
function syncMode(real){const mode=document.querySelector('#mode');mode.textContent=real===true?'Real data':real===false?'Sample mode':'';mode.hidden=real===null;document.querySelector('#rollout').textContent=real===true?'Private workspace':real===false?'Sample data only · No real receipts':'Private workspace';}
function render(focus=false){
 logout.hidden=false;
 syncMode(current.household_mode);
 if(current.role!=='owner'){
  const view=guidedView==='plan'?'plan':'pantry';
  const panel=view==='plan'?card('Shopping plan','Only the owner can view the household shopping plan. If you are a Contributor, open Pantry to suggest a shopping goal.'):memberWorkspace();
  root.replaceChildren(panel);tellParentView(view);
  if(focus){const title=panel.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}window.scrollTo(0,0);}
  return;
 }
 guidedView??=suggestedStep();
 if(!current.pricing_active){
  if(!['pantry','plan','receipt','settings','members'].includes(guidedView)||(guidedView==='members'&&!current.memberInfo))guidedView='pantry';
  const views=[['pantry','Pantry'],['receipt','Receipt reader']],nav=views.map(([id,title])=>h('li',{},h('button',{type:'button',cls:guidedView===id?'step current':'step','aria-current':guidedView===id?'page':null,onclick:()=>go(id)},title)));
  const settings=h('details',{cls:'tool-menu'},h('summary',{},'Other tools'),div('tool-options',current.memberInfo?quiet('Household access',()=>go('members')):null,quiet('Workspace settings',()=>go('settings'))));
  const panel=guidedView==='pantry'?pantryCard():guidedView==='plan'?card('Shopping plan','Shopping estimates are paused until fresh prices are available.'):guidedView==='receipt'?receiptsCard():guidedView==='members'?ownerMembers():privacyCard();
  root.replaceChildren(div('flow-head',div('flow-title',h('p',{cls:'eyebrow'},'SABI AGENT'),h('p',{cls:'flow-label'},'Your workspace')),settings),h('nav',{'aria-label':'Your workspace'},h('ul',{cls:'stepper unpriced-nav'},nav)),para('Shopping estimates are paused until fresh prices are available.','muted unpriced-note'),panel);
  tellParentView(guidedView);
  if(focus){const title=panel.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}window.scrollTo(0,0);}
  return;
 }
 const step=steps.findIndex(([key])=>key===guidedView),navLabel=step>=0?`Step ${step+1} of ${steps.length}`:guidedView==='receipt'?'Receipt reader':guidedView==='members'?'Household access':'Workspace settings';
 const stepper=step<0?null:h('ol',{cls:'stepper','aria-label':'Shopping setup progress'},steps.map(([key,title],i)=>h('li',{},h('button',{type:'button',cls:i===step?'step current':'step','aria-current':i===step?'step':null,onclick:()=>{planView='mission';go(key);}},h('span',{cls:'stepnum','aria-hidden':true},String(i+1)),title))));
 const more=h('details',{cls:'tool-menu'},h('summary',{},'Other tools'),div('tool-options',quiet('Receipt reader',()=>go('receipt')),quiet('Manual shopping draft',()=>{planView='draft';go('plan');}),current.memberInfo?quiet('Household access',()=>go('members')):null,quiet('Workspace settings',()=>go('settings'))));
 const panel=guidedView==='pantry'?pantryCard():guidedView==='budget'?budgetCard():guidedView==='plan'?shoppingScreen():guidedView==='receipt'?receiptsCard():guidedView==='members'&&current.memberInfo?ownerMembers():privacyCard();
 const controls=div('flow-bottom',step>0?quiet('Back',()=>{planView='mission';go(steps[step-1][0]);}):step<0?quiet('Back to shopping setup',()=>{planView='mission';go(suggestedStep());}):current.pantry.length?quiet('Continue without editing',()=>go(current.settings.budget_cents?'plan':'budget')):null,
   step===1&&current.settings.budget_cents?quiet('Keep my budget',()=>go('plan')):null,
   step===2&&planView==='draft'?quiet('Back to guided plan',()=>{planView='mission';go('plan');}):null);
 root.replaceChildren(div('flow-head',div('flow-title',h('p',{cls:'eyebrow'},step>=0?'PLAN A SHOP':'SABI AGENT'),h('p',{cls:'flow-label'},navLabel)),more),...(stepper?[stepper]:[]),panel,controls);
 tellParentView(guidedView);
 if(focus){const title=root.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}window.scrollTo(0,0);}
}
async function refresh(){const first=!current;const state=await api('/state');const [missionState,memberInfo]=await Promise.all([state.role==='owner'&&state.pricing_active?api('/missions'):{missions:[],carryovers:[]},state.membership_active&&state.role==='owner'?api('/members'):null]);current={...state,...missionState,memberInfo};realMode=state.household_mode;if(pendingEmbedView){const view=pendingEmbedView;pendingEmbedView=undefined;selectEmbeddedView(view);}else render(first||guidedView==='budget'||guidedView==='plan');}
logout.addEventListener('click',action(async()=>{await api('/logout','POST',{});clearState();showLogin();say('Signed out.');}));
api('/config').then(config=>{canJoin=config.member_invites;realMode=config.household_mode??null;ownerLogin=config.owner_login??'key';}).catch(()=>{}).then(()=>refresh()).catch(e=>{showLogin();if(e.status!==401)say(e.message,true);});

