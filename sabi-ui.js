/* Sabi Agent browser UI. Cloudflare runs sign-in and private data APIs. */
'use strict';

// API v1 stores English status messages in existing household records.
// Translate at display time so data and action contracts stay unchanged.
const serverHebrew=new Map(Object.entries({
 "A JSON body is required.": "יש לשלוח את פרטי הבקשה.",
 "Check each approved item and its purchased quantity.": "בדקו כל פריט שאושר ואת הכמות שנקנתה.",
 "Check the budget and revision.": "בדקו את פרטי התקציב ורעננו לפני שמירה.",
 "Check the items, units and quantities.": "בדקו את הפריטים, יחידות המידה והכמויות.",
 "Check the receipt date, branch and total.": "בדקו את תאריך הקבלה, הסניף והסכום.",
 "Check which saved counts are at zero": "בדיקה אילו פריטים נשמרו בכמות אפס",
 "Check your username and password.": "בדקו את שם המשתמש והסיסמה.",
 "Choose a recognized weekly restock or no-shopping objective and confirm this proposal.": "בחרו מטרת קנייה שבועית או ללא קניות ואשרו את ההצעה.",
 "Choose a supported travel mode.": "בחרו אופן הגעה מהרשימה.",
 "Choose an actual reviewed receipt to add lines.": "בחרו קבלה אמיתית שנבדקה כדי להוסיף שורות.",
 "Choose at least one pantry item.": "בחרו לפחות פריט אחד מהמזווה.",
 "Choose at most one existing reviewed receipt for each visited branch.": "בחרו לכל היותר קבלה אחת שנבדקה לכל סניף שביקרתם בו.",
 "Choose at most two stops and enter only measured routes.": "בחרו עד שני סניפים והזינו רק מסלולים שבדקתם.",
 "Choose one of the two household goals.": "בחרו אחת משתי המטרות לקנייה.",
 "Choose the mode for the travel evidence and limits.": "בחרו אופן הגעה כדי להגדיר את המסלול ואת המגבלות.",
 "Compare eligible single-store and bounded two-stop baskets": "השוואת סל מסניף אחד ומסלולים של עד שני סניפים",
 "Compare eligible single-store baskets": "השוואת סלים מסניף אחד",
 "Compute required replenishment without double-counting selected leftovers": "חישוב הכמות הנדרשת בלי לספור פעמיים פריטים שנותרו",
 "Confirm cancelling the active mission.": "אשרו את ביטול תוכנית הקנייה הפעילה.",
 "Confirm dismissing this suggestion.": "אשרו את הסרת ההצעה.",
 "Confirm the full visit order before proposing two stores": "אישור סדר הביקור המלא לפני הצעה לשני סניפים",
 "Confirm the member label, role and data access before making an invitation.": "אשרו את שם המוזמן וסוג ההרשאה לפני יצירת ההזמנה.",
 "Confirm this change first.": "אשרו את השינוי תחילה.",
 "Confirm this permission change.": "אשרו את שינוי ההרשאה.",
 "Create and review an eligible revision before approving it.": "צרו עדכון ובדקו אותו לפני האישור.",
 "Do not route back to a stop already left": "אין לחזור לסניף שכבר יצאתם ממנו",
 "Each item needs a distinct verified shopping unit and quantity.": "לכל פריט צריך לבחור יחידת מידה מאומתת וכמות, ללא כפילויות.",
 "Eight active members and pending invitations are allowed.": "אפשר עד שמונה אנשים והזמנות ממתינות יחד.",
 "Enter a valid whole measured travel amount.": "הזינו ערך מדוד ותקין עבור המסלול.",
 "Enter the actual amount you paid for each recorded purchase before rechecking the remaining budget.": "הזינו את הסכומים ששולמו בפועל לפני חישוב מחדש של יתרת התקציב.",
 "Even the required stock is over the cap. All required quantities and optional carry-forward were kept for review.": "גם פריטי החובה חורגים מהתקציב. כל הכמויות ופריטי ההשלמה נשארו לבדיקה.",
 "Explicitly approve the current reviewable estimate.": "אשרו את האומדן הנוכחי לאחר בדיקה.",
 "Explicitly approve the displayed revision.": "אשרו את העדכון המוצג לאחר בדיקה.",
 "Household invitations are not available.": "הזמנות לבית אינן זמינות כרגע.",
 "Household membership is not enabled.": "גישה משותפת לבית אינה מופעלת.",
 "Household or price evidence changed. Reload and resume the mission.": "נתוני הבית או המחירים השתנו. רעננו והמשיכו בתוכנית.",
 "Identify old or unknown counts": "זיהוי כמויות ישנות או לא ידועות",
 "Incomplete price coverage": "חסרים מחירים לחלק מהפריטים",
 "Inspect household settings and tracked stock": "בדיקת הגדרות הבית והמלאי שנשמר",
 "Keep the recorded paid amount when the quantity has not changed.": "השאירו את הסכום ששולם אם הכמות לא השתנתה.",
 "Mission not found.": "תוכנית הקנייה לא נמצאה.",
 "No active membership matched.": "לא נמצאה הרשאה פעילה מתאימה.",
 "No measured eligible route can cover the remaining items and keep the approved visit and travel limits.": "לא נמצא מסלול שנבדק ועומד במגבלות הביקור והנסיעה עבור כל הפריטים שנותרו.",
 "No measured offered trip fits the all-in travel and grocery cap. Nothing was approved.": "אף מסלול שנבדק לא עומד בתקציב הכולל לקנייה ולהגעה. דבר לא אושר.",
 "No pending invitation matched.": "לא נמצאה הזמנה ממתינה מתאימה.",
 "No pending proposal matched.": "לא נמצאה הצעה ממתינה מתאימה.",
 "No selected branch can price all required lines. Select another eligible branch or wait for fresh prices.": "אין מחיר לכל פריטי החובה באף אחד מהסניפים שנבחרו. בחרו סניף אחר או המתינו לעדכון מחירים.",
 "No trip can meet the supplied travel limits with the measured routes. Review travel evidence or select other eligible branches.": "אף מסלול שנבדק לא עומד במגבלות ההגעה. בדקו את המסלולים או בחרו סניפים אחרים.",
 "None of the eligible branches can price the carry-forward completely. Select a different branch or review the items.": "אין סניף מתאים עם מחיר לכל הפריטים שנשארו. בחרו סניף אחר או בדקו את הפריטים.",
 "Nothing remains. Record the shopping outcome instead.": "לא נותרו פריטים. אפשר לתעד את תוצאות הקנייה.",
 "Nothing you counted is at zero, and no carry-forward was selected. No shopping draft was created.": "אין כמות אפס בפריטים שספרתם ולא בחרתם פריטים שנשארו מהפעם הקודמת. לא נוצרה טיוטה.",
 "Only an approved shopping trip can be revised.": "אפשר לעדכן רק מסלול קנייה שכבר אושר.",
 "Only the owner can access or change those records.": "רק בעלי הבית יכולים לצפות בנתונים האלה או לשנות אותם.",
 "Only the owner can manage household access.": "רק בעלי הבית יכולים לנהל הרשאות גישה.",
 "Only the required stock fits. Optional carry-forward stays pending unless covered by the approved list.": "רק פריטי החובה נכנסים לתקציב. פריטי ההשלמה יישארו ממתינים אם לא נכללו ברשימה שאושרה.",
 "Open the Sabi Agent page to make this change.": "פתחו את סבי כדי לבצע את השינוי.",
 "Outdated or unavailable branch prices": "מחירי הסניף אינם זמינים או אינם עדכניים",
 "Pantry stock changed. Nothing was saved. Reload and review the latest counts.": "מלאי המזווה השתנה. שום דבר לא נשמר. רעננו ובדקו את הכמויות העדכניות.",
 "Pick a branch, budget and up to 12 typed items.": "בחרו סניף, תקציב ועד 12 פריטים עם יחידות מידה.",
 "Private storage has not been provisioned.": "האחסון הפרטי טרם הוגדר.",
 "Private storage is temporarily unavailable. Your data was not confirmed saved.": "האחסון הפרטי אינו זמין כרגע. לא התקבל אישור שהנתונים נשמרו.",
 "Proposal limit reached or your contributor access was revoked.": "מכסת ההצעות נוצלה או שהרשאת ההצעה שלכם בוטלה.",
 "Proposed route must preserve stores already visited": "המסלול המוצע חייב לכלול את הסניפים שכבר ביקרתם בהם באותו סדר",
 "Purchased quantities must use the approved unit and fit the approved line.": "הכמות שנקנתה צריכה להתאים לשורה וליחידת המידה שאושרו.",
 "Real receipt records are not enabled.": "שמירת קבלות אמיתיות אינה מופעלת.",
 "Receipt review changed. Reload before saving.": "נתוני הקבלה השתנו. רעננו לפני השמירה.",
 "Receipt review not found.": "בדיקת הקבלה לא נמצאה.",
 "Record an in-aisle purchase or unavailable item before requesting a revision.": "תעדו קנייה בסניף או פריט חסר לפני בקשת עדכון.",
 "Recorded purchases exceed the originally approved quantity.": "הכמות שתועדה גבוהה מהכמות שאושרה במקור.",
 "Recorded spending leaves no budget for the remaining shopping.": "לפי ההוצאות שתועדו, לא נשאר תקציב ליתר הקנייה.",
 "Recount the flagged pantry items before relying on them.": "ספרו שוב את הפריטים שסומנו במזווה לפני התכנון.",
 "Request too large.": "הבקשה גדולה מדי.",
 "Respect the no-shopping objective": "התחשבות בבקשה לא לקנות השבוע",
 "Resume or close the active mission, or reload if household details changed.": "המשיכו בתוכנית הפעילה או סגרו אותה. אם הפרטים השתנו, רעננו את העמוד.",
 "Retry with required stock only; keep optional leftovers pending": "בדיקה חוזרת עם פריטי חובה בלבד והשארת שאר הפריטים להמשך",
 "Review and explicitly approve up to 18 current receipt lines and the adjustment.": "בדקו ואשרו עד 18 שורות בקבלה ואת התאמת הסכום.",
 "Review only the remaining items. Recorded purchases and visits are unchanged.": "בדקו רק את הפריטים שנותרו. הקניות והביקורים שכבר תועדו לא השתנו.",
 "Review the active approved checklist before saving notes.": "בדקו את הרשימה המאושרת לפני שמירת התיעוד.",
 "Review the complete budgeted basket before approval.": "בדקו את הסל המלא ואת התקציב לפני האישור.",
 "Review the current approved plan and confirm the exact purchased quantities.": "בדקו את התוכנית המאושרת ואשרו את הכמויות המדויקות שקניתם.",
 "Revised remaining list approved. Recorded purchases and visits were kept.": "עדכון הרשימה הנותרת אושר. הקניות והביקורים שכבר תועדו נשמרו.",
 "Routes must name selected, distinct branches in the actual visit order.": "המסלולים צריכים לכלול רק סניפים נבחרים, ללא כפילויות, ובסדר הביקור בפועל.",
 "Sample receipts are not saved in the real-data workspace.": "קבלות לדוגמה לא נשמרות במרחב עם נתונים אמיתיים.",
 "Save a shopping budget before comparing prices.": "שמרו תקציב לקנייה לפני השוואת המחירים.",
 "Save a shopping budget before revising an approved list.": "שמרו תקציב לקנייה לפני עדכון רשימה מאושרת.",
 "Save what you have in Pantry, then update the plan. Only items you mark as zero are added automatically.": "שמרו את המלאי במזווה ועדכנו את התוכנית. רק פריטים שסימנתם בכמות אפס מתווספים אוטומטית.",
 "Scheduled checks are not configured.": "בדיקות מתוזמנות לא הוגדרו.",
 "Select at least one branch that actually works for you.": "בחרו לפחות סניף אחד שנוח לכם להגיע אליו.",
 "Select at most three eligible branches.": "בחרו עד שלושה סניפים מתאימים.",
 "Select no more than twelve valid carry-forward suggestions.": "בחרו עד 12 פריטים שנשארו מהקנייה הקודמת.",
 "Send a valid JSON object.": "פרטי הבקשה אינם תקינים.",
 "Send only reviewed date, branch and total.": "אפשר לשמור רק את התאריך, הסניף והסכום שנבדקו.",
 "Send reviewed JSON, not a file.": "שלחו את השדות שנבדקו, ללא קובץ.",
 "Settings changed. Reload and review before saving.": "ההגדרות השתנו. רעננו ובדקו לפני השמירה.",
 "Shopping estimates are paused until fresh prices are available.": "אומדני הקנייה יחזרו כשיהיו מחירים מעודכנים.",
 "Shopping notes saved. Missed quantities are suggested only when selected; stock was not changed.": "תיעוד הקנייה נשמר. פריטים שלא נקנו יוצעו שוב רק אם בחרתם בהם. המלאי לא השתנה.",
 "Shopping was explicitly paused. No new purchase was planned.": "התכנון הושהה לבקשתכם. לא תוכננה קנייה חדשה.",
 "Sign-in is temporarily unavailable.": "ההתחברות אינה זמינה כרגע.",
 "Sign in first.": "יש להתחבר תחילה.",
 "Structured receipt-line saving is not enabled for this workspace.": "שמירת פריטי קבלה אינה מופעלת במרחב הזה.",
 "That action is not available.": "הפעולה אינה זמינה.",
 "That branch has no validated recent price snapshot.": "אין לסניף מחירון עדכני שאומת.",
 "That receipt is already linked to another mission.": "הקבלה כבר משויכת לתוכנית אחרת.",
 "That sign-in was revoked. Ask the owner.": "הרשאת הגישה בוטלה. פנו לבעלי הבית.",
 "The SKU was not verified for that product, unit and branch. Leave it blank unless the printed code matches.": "הברקוד לא אומת למוצר, ליחידה ולסניף. השאירו את השדה ריק אם הקוד המודפס לא תואם.",
 "The access key did not match.": "מפתח הגישה אינו תואם.",
 "The cheapest complete basket is over the cap. Required quantities were kept, and no draft can be approved.": "גם הסל המלא הזול ביותר חורג מהתקציב. הכמויות נשמרו ולא ניתן לאשר טיוטה.",
 "The estimate changed. Review it again.": "האומדן השתנה. בדקו אותו שוב.",
 "The estimate or household changed. Review it again.": "האומדן או נתוני הבית השתנו. בדקו שוב.",
 "The estimate was approved. No purchase was made.": "האומדן אושר. לא בוצעה קנייה.",
 "The itinerary or evidence changed. Reload before approving.": "המסלול או הנתונים השתנו. רעננו לפני האישור.",
 "The mission changed. Reload it and review again.": "התוכנית השתנתה. רעננו ובדקו אותה שוב.",
 "The mission was closed without recording a purchase.": "התוכנית נסגרה ללא תיעוד קנייה.",
 "The password did not match.": "הסיסמה אינה תואמת.",
 "The price or budget changed. Review the draft again.": "המחיר או התקציב השתנו. בדקו שוב את הטיוטה.",
 "The remaining list does not fit the budget. The approved trip was left unchanged.": "יתרת הרשימה חורגת מהתקציב. המסלול שאושר נשאר ללא שינוי.",
 "The saved shopping budget changed. Reload and price the draft again.": "התקציב השמור השתנה. רעננו וחשבו שוב את הטיוטה.",
 "There is no verified selling unit for these items. They are out of stock in Pantry, but cannot be priced.": "אין לפריטים האלה יחידת מכירה מאומתת. במזווה הם חסרים, אבל לא ניתן לחשב להם מחיר.",
 "These items are on your list, but one estimate supports up to 12 items. Review your counts or split the shop into smaller drafts.": "הפריטים ברשימה, אבל אומדן אחד מוגבל ל-12 פריטים. בדקו את הכמויות או פצלו את הקנייה לטיוטות קטנות יותר.",
 "These notes would exceed the approved visit limit.": "לפי התיעוד הזה חרגתם ממספר הביקורים שאושר.",
 "This checklist changed. Reload and review the current notes.": "הרשימה השתנתה. רעננו ובדקו את התיעוד העדכני.",
 "This invitation has been used or the chosen key already exists.": "ההזמנה כבר נוצלה או שמפתח הגישה כבר קיים.",
 "This invitation is unavailable or expired.": "ההזמנה אינה זמינה או שפג תוקפה.",
 "This mission can no longer be replanned.": "אי אפשר לשנות עוד את תוכנית הקנייה הזאת.",
 "This mission changed. Reload it before closing.": "התוכנית השתנתה. רעננו לפני הסגירה.",
 "This plan or its shopping evidence changed. Reload before closing the mission.": "התוכנית או פרטי הקנייה השתנו. רעננו לפני הסגירה.",
 "This sample is already saved for today.": "הדוגמה הזאת כבר נשמרה היום.",
 "This suggestion changed or belongs to an active approved mission.": "ההצעה השתנתה או שהיא חלק מתוכנית פעילה ומאושרת.",
 "This workspace is not provisioned.": "המרחב הזה טרם הוגדר.",
 "Too many sign-in attempts. Try again in a minute.": "ניסיונות כניסה רבים מדי. נסו שוב בעוד דקה.",
 "Travel distance or time limit exceeded": "חריגה ממגבלת זמן או מרחק",
 "Type DELETE to confirm removing all household records.": "הקלידו מחיקה כדי לאשר את הסרת כל נתוני הבית.",
 "Unpriceable or over-budget drafts cannot be saved.": "לא ניתן לשמור טיוטות ללא מחירים מלאים או עם חריגה מהתקציב.",
 "Use a reviewed catalog item, typed quantity and printed net total for every saved line.": "בחרו לכל שורה מוצר שנבדק מהקטלוג, כמות וסכום נטו כפי שמודפס בקבלה.",
 "Use a valid invitation and a separate private access key.": "הזינו הזמנה תקפה ומפתח גישה אישי נפרד.",
 "Use approved item, branch, unit and observed shopping amounts.": "הזינו את הפריט, הסניף ויחידת המידה שאושרו ואת הכמות בפועל.",
 "Use one reviewed receipt per visited branch, dated on or after plan approval.": "בחרו קבלה שנבדקה לכל סניף שבו ביקרתם, מתאריך אישור התוכנית והלאה.",
 "Use the weekly restock or no-shopping objective. Unclear constraints were not ignored.": "בחרו השלמת מלאי שבועית או ללא קניות. תנאים לא ברורים לא הושמטו.",
 "A record with the same date, branch and total already exists.": "כבר קיימת קבלה עם אותו תאריך, סניף וסכום.",
 "In-aisle notes saved. Purchases and availability notes are not stock or receipt changes.": "התיעוד מהסניף נשמר. הוא לא שינה את המזווה או את הקבלות."
}));
function heMessage(text){
 if(typeof text!=='string'||!/[A-Za-z]/.test(text))return text;
 if(serverHebrew.has(text))return serverHebrew.get(text);
 const total=/^Reviewed lines and the adjustment must equal the confirmed total \((₪[\d.]+)\)\.$/.exec(text);
 return total?`סכום השורות וההתאמה צריכים להיות שווים לסכום המאושר (${total[1]}).`:'הפעולה לא הושלמה. רעננו ונסו שוב.';
}


// --- members-ui.js ---
'use strict';
let canJoin=false, inviteCode=null;
const roleName=role=>role==='reader'?"צפייה בלבד":"אפשרות להציע";
function memberKey(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function joinMember(){
 if(!canJoin)return null;
 const field=input('key','',{type:'password',autocomplete:'new-password',minlength:'43',maxlength:'43',required:true});
 return h('details',{cls:'disclosure'},h('summary',{},"הצטרפות בהזמנה לבית"),
  form(async node=>{const d=new FormData(node);await api('/join','POST',{code:d.get('invite'),key:d.get('key')});node.reset();await refresh();say("ההצטרפות לבית הושלמה.");},
   para("הזינו את הקוד החד-פעמי שקיבלתם. צרו מפתח אישי ושמרו אותו במנהל הסיסמאות. הוא ישמש אתכם בכניסה הבאה."),
   label("קוד הזמנה",input('invite','',{type:'password',autocomplete:'off',minlength:'43',maxlength:'43',required:true})),
   label("מפתח הגישה האישי שלכם",field),div('inline',h('button',{type:'button',onclick:action(async()=>{field.value=memberKey();await navigator.clipboard.writeText(field.value);say("המפתח האישי הועתק. שמרו אותו לפני ההצטרפות.");})},"יצירת מפתח אישי והעתקה")),
   check("שמרתי את מפתח הגישה האישי"),div('inline',submit("הצטרפות לבית"))));
}
function memberWorkspace(){
 const role=current.role;
 const rows=current.pantry.map(r=>h('li',{},`${r.name}: ${r.mode==='weight'?`${r.quantity/1000} ק״ג`:`${r.quantity} יח׳`}`));
 return div('stack',card("מזווה משותף",`${current.actor_label} · ${roleName(role)}. רק בעלי הבית יכולים לעדכן כמויות במזווה.`,rows.length?h('ul',{cls:'list'},rows):para("עדיין לא נשמרו כמויות במזווה.")),
  role==='contributor'?card("הצעת יעד לקניות","בעלי הבית יכולים לבדוק את ההצעה. היא לא משנה את המזווה ולא פותחת תוכנית קנייה.",form(async node=>{const d=new FormData(node);await api('/members/proposals','POST',{objective:d.get('goal'),approved:d.has('approved')});node.reset();say("ההצעה נשלחה לבדיקה.");},label("יעד לקניות",select('goal',[['Plan groceries for this week',"השלמת מלאי השבוע"],['No shopping this week',"ללא קניות השבוע"]])),check("שליחת ההצעה לבעלי הבית"),div('inline',submit("שליחת הצעה")))):null);
}
function ownerMembers(){
 if(!current.memberInfo)return null;
 const roles=select('role',[['reader',"צפייה בלבד"],['contributor',"אפשרות להציע"]]);
 const memberLabel=input('label','',{required:true,maxlength:'56',autocomplete:'off'});
 const approval=check("שיתוף המזווה עם האדם הזה");
 for(const field of [memberLabel,roles])field.addEventListener('input',()=>{approval.querySelector('input').checked=false;});
 return card("גישה לבית","רק אתם יכולים לעדכן כמויות ולראות את התקציב, הקבלות והיסטוריית הקניות. אתם בוחרים את מי להזמין.",
  form(async node=>{const d=new FormData(node);const result=await api('/members/invites','POST',{role:d.get('role'),label:d.get('label'),approved:d.has('approved')});inviteCode=result.code;await refresh();say("ההזמנה נוצרה. היא חד-פעמית ותקפה ל-24 שעות.");},label("שם או כינוי",memberLabel),label("סוג גישה",roles),para("הרשאת צפייה מאפשרת לראות את המזווה. הרשאת הצעה מאפשרת גם להציע יעד לקניות."),approval,div('inline',submit("יצירת הזמנה"))),
  inviteCode?div('subtle stack',para("העתיקו את הקוד ושלחו אותו בהודעה פרטית לאדם שהזמנתם, עם קישור לסבי. שום דבר לא נשלח אוטומטית."),div('inline',h('button',{type:'button',onclick:action(async()=>{await navigator.clipboard.writeText(inviteCode);inviteCode=null;render();say("קוד ההזמנה הועתק.");})},"העתקת קוד הזמנה"),h('button',{type:'button',onclick:()=>{inviteCode=null;render();}},"הסתרת הקוד"))):null,
  current.memberInfo.invites.length?div('stack',h('h3',{},"הזמנות ממתינות"),h('ul',{cls:'list'},current.memberInfo.invites.map(r=>h('li',{},`${r.label} · ${roleName(r.role)} `,missionBtn("ביטול הזמנה",async()=>{await api(`/members/invites/${r.id}`,'DELETE',{approved:true});inviteCode=null;await refresh();say("ההזמנה בוטלה.");}))))):null,
  current.memberInfo.members.length?div('stack',h('h3',{},"אנשים"),h('ul',{cls:'list'},current.memberInfo.members.map(r=>h('li',{},`${r.label} · ${roleName(r.role)} · ${r.state==='active'?"גישה פעילה":"הגישה בוטלה"} `,r.state==='active'?missionBtn(`ביטול גישה: ${r.label}`,async()=>{await api(`/members/people/${r.id}`,'DELETE',{approved:true});await refresh();say("גישת השותף בוטלה.");}):null)))):null,
  current.memberInfo.proposals.length?div('stack',h('h3',{},"הצעות"),h('ul',{cls:'list'},current.memberInfo.proposals.map(r=>{const goal=r.objective.kind==='hold'?"ללא קניות השבוע":"השלמת מלאי השבוע";return h('li',{},`${r.label}: ${goal} `,missionBtn("הסרת הצעה",async()=>{await api(`/members/proposals/${r.id}`,'DELETE',{approved:true});await refresh();say("ההצעה הוסרה.");}));}))):null);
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
 const item=select('item',[['',"בחירת מוצר מהקטלוג"],...options()]),mode=select('mode',[]),q=wholeInput('quantity',row.quantity??'',1),sku=input('sku',row.sku??'',{inputmode:'numeric',maxlength:'14'});
 const cents=input('net',row.line_cents==null?'':(row.line_cents/100).toFixed(2),{type:'number',step:'0.01',min:'0',max:'1000000'});
 item.value=row.item||'';
 const sync=(preferred)=>{const product=current.catalog.find(x=>x.id===item.value);mode.replaceChildren(...(product?.modes??[]).map(v=>h('option',{value:v},units(v))));if(product?.modes.includes(preferred))mode.value=preferred;};
 item.addEventListener('change',()=>sync(mode.value));sync(row.mode);
 const fields=div('stack',h('label',{cls:'check'},use,"שמירת השורה הזאת לאחר בדיקה"),row.local_label?para(`תוצאת זיהוי במכשיר בלבד: ${row.local_label}`):null,div('row',label("מוצר מהקטלוג",item),label("יחידה בקבלה",mode)),div('row',label("כמות",q),label("סכום השורה לאחר הנחות (₪)",cents)),label("ברקוד מדויק מהקבלה, לא חובה",sku));
 const wrapper=div('subtle stack',fields);
 const lock=()=>{[item,mode,q,sku,cents].forEach(n=>n.disabled=!use.checked);q.required=use.checked;cents.required=use.checked;};use.addEventListener('change',lock);lock();
 wrapper.getReviewed=()=>use.checked?{item:item.value,mode:mode.value,quantity:Number(q.value),line_cents:Math.round(Number(cents.value)*100),sku:sku.value.trim()||null}:null;
 return wrapper;
}
const reconLabels={not_matched:"לא נמצאה שורה תואמת בקבלה",exact_sku_quantity:"ברקוד וכמות תואמים",quantity_differs:"אותו ברקוד, כמות שונה",product_or_match_differs:"ברקוד שונה או לא מאומת"};
function lineReviewView(){
 if(!current?.receipt_lines||!lineReview)return null;
 const d=lineReview,rows=div('stack',...(d.lines.length?d.lines:d.localSuggestions||[]).map(r=>receiptEditRow(r)));
 if(!rows.childElementCount)rows.append(receiptEditRow({use:true}));
 const rec=d.reconciliation;
 return div('stack',h('h3',{},"בדיקת פריטי הקבלה"),para(`סכום הקבלה שנשמר: ${money(d.total_cents)}. רק השדות שאישרתם נשמרים. התמונה והטקסט מהסריקה נשארים במכשיר.`),
  rec?div('estimate',para(rec.incomplete_stop?`בקבלה בפועל: ${money(rec.actual_cents)}. הביקור הזה עודכן אחרי תחילת הקניות, ולכן אין אומדן מאושר מקביל להשוואה.`:`אומדן מאושר לביקור: ${money(rec.estimate_cents)} · בקבלה בפועל: ${money(rec.actual_cents)}`),h('ul',{cls:'list'},rec.planned.map(l=>h('li',{},`${resolveItem(l.item)}: ${reconLabels[l.status]}`,l.difference_cents==null?null:para(`שורה תואמת להשוואה. באומדן: ${money(l.estimated_cents)}, שולם: ${money(l.actual_cents)}.`))),rec.additional.map(l=>h('li',{},`פריט נוסף בקבלה: ${resolveItem(l.item)} · ${l.quantity} ${units(l.mode).toLowerCase()}`)))):null,
  form(async node=>{const fields=new FormData(node),lines=[...rows.children].map(r=>r.getReviewed()).filter(Boolean);const next=await api(`/receipts/${d.id}/line-review`,'PUT',{approved:fields.has('approved'),revision:d.revision,lines,adjustment_cents:Math.round(Number(fields.get('adjustment'))*100)});lineReview=next;await refresh();say("שורות הקבלה שנבדקו נשמרו. המלאי במזווה לא השתנה.");},rows,
   div('inline',h('button',{type:'button',onclick:()=>{if(rows.childElementCount>=18){say("אפשר לשמור עד 18 שורות שנבדקו.",true);return;}rows.append(receiptEditRow({use:true}));}},"הוספת שורה לבדיקה")),
   label("קניות נוספות, עמלות או התאמת הנחה (₪)",input('adjustment',d.adjustment_cents==null?'0.00':(d.adjustment_cents/100).toFixed(2),{type:'number',step:'0.01',required:true})),para("הזינו סכום שלילי להנחה שלא משויכת לפריט. השורות שאישרתם וההתאמה חייבות להסתכם בסכום הקבלה."),check("בדקתי את המוצרים, הכמויות והסכומים"),div('inline',submit("שמירת שורות הקבלה"))));
}
async function loadLineReview(id,suggestions=[]){lineReview={...await api(`/receipts/${id}/line-review`),localSuggestions:suggestions};}


// --- trip-ui.js ---
'use strict';
const namesOf=stops=>stops.map(id=>current.stores[id]?.name||id).join(' → ');
function tripEditor(guide,branchesHost){
 const travel=guide?.trip||{max_stores:1,mode:null,limits:{},routes:[]};
 const maxStores=select('max_stores',[['1',"חנות אחת"],['2',"עד שתי חנויות"]]);maxStores.value=String(travel.max_stores);
 const mode=select('travel_mode',[['',"לא צוין"],['walk',"הליכה"],['bike',"אופניים"],['drive',"נסיעה ברכב"],['transit',"תחבורה ציבורית"]]);mode.value=travel.mode||'';
 const num=(name,value,step,max)=>input(name,value??'',{type:'number',min:'0',step,max});
 const limitMinutes=num('lim_min',travel.limits.minutes,1,1440),limitKm=num('lim_km',travel.limits.meters==null?'':travel.limits.meters/1000,0.001,500),limitTotal=num('lim_total',travel.limits.total_cents==null?'':(travel.limits.total_cents/100).toFixed(2),0.01,1000000);
 const records=new Map((travel.routes||[]).map(r=>[r.stops.join('|'),{...r,selected:true}]));
 const shown=new Map(), rows=div('stack');
 function amount(field,mult=1){return field.value===''?null:Math.round(Number(field.value)*mult);}
 function checkedBranches(){return [...branchesHost.querySelectorAll('input:checked')].map(x=>x.value);}
 function saveVisible(){for(const [key,row] of shown)records.set(key,{stops:row.stops,selected:row.selected.checked,minutes:amount(row.minutes),meters:amount(row.distance,1000),travel_cents:amount(row.cost,100)});}
 function renderRoutes(){
  saveVisible(); shown.clear(); rows.replaceChildren();
  const selected=checkedBranches();if(selected.length>3){rows.append(para("בחרו עד שלושה סניפים להשוואה."));return;}
  const variants=selected.map(s=>[s]);if(maxStores.value==='2')for(const a of selected)for(const b of selected)if(a!==b)variants.push([a,b]);
  for(const stops of variants){
   const key=stops.join('|'),old=records.get(key)||{};
   const selected=h('input',{type:'checkbox',checked:!!old.selected}),minutes=num('route_min',old.minutes,1,1440),distance=num('route_km',old.meters==null?'':old.meters/1000,0.001,500),cost=num('route_cost',old.travel_cents==null?'':(old.travel_cents/100).toFixed(2),0.01,1000000);
   const sync=()=>[minutes,distance,cost].forEach(n=>n.disabled=!selected.checked);selected.addEventListener('change',sync);sync();shown.set(key,{stops,selected,minutes,distance,cost});
   rows.append(h('fieldset',{cls:'choices'},h('legend',{},namesOf(stops)),h('label',{cls:'check'},selected,"השוואה לפי סדר הביקור הזה"),div('row',label("דקות",minutes),label("קילומטרים",distance),label("עלות ההגעה (₪)",cost))));
  }
 }
 branchesHost.addEventListener('change',renderRoutes);maxStores.addEventListener('change',renderRoutes);renderRoutes();
 return {view:h('details',{open:travel.max_stores===2},h('summary',{},"מגבלות מסלול, סדר ביקור והוצאות נסיעה"),div('stack',para("הזינו את המסלול מהיציאה ועד לסניף האחרון. השאירו מידע חסר ריק. עלות לא ידועה אינה אפס."),div('row',label("מספר ביקורים מרבי",maxStores),label("אופן ההגעה",mode)),div('row',label("זמן מרבי בדקות",limitMinutes),label("מרחק מרבי בקילומטרים",limitKm),label("תקרת עלות לכל המסלול (₪)",limitTotal)),rows)),read:()=>{saveVisible();return {max_stores:Number(maxStores.value),mode:mode.value||null,limits:{minutes:amount(limitMinutes),meters:amount(limitKm,1000),total_cents:amount(limitTotal,100)},routes:[...shown.keys()].map(k=>records.get(k)).filter(x=>x.selected).map(({selected,...r})=>r)};}};
}
function itineraryView(quote,approved=false){
 const stops=quote.stops||[quote.store];
 return div('stack',h('strong',{},stops.length>1?(approved?"סדר ביקור מאושר":"סדר ביקור מוצע"):"הסניף שנבחר"),h('ol',{},stops.map(b=>h('li',{},current.stores[b].name,current.stores[b].address?para(`כתובת רשומה: ${current.stores[b].address}. כדאי לוודא לפני היציאה.`):null,quote.per_stop?para(`אומדן ליתר הקניות בסניף הזה: ${money(quote.per_stop[b])}.`):null))),quote.travel?para(`נסיעה בכל המסלול: ${quote.travel.minutes==null?"זמן לא ידוע":quote.travel.minutes+" דקות"}, ${quote.travel.meters==null?"מרחק לא ידוע":(quote.travel.meters/1000)+" ק״מ"}, עלות: ${money(quote.travel.cents)}. ${quote.trip_total_cents==null?"העלות הכוללת למסלול אינה ידועה.":"אומדן כולל למסלול: "+money(quote.trip_total_cents)+'.'}`):null);
}
function aisleForm(active){
 const q=active.outcome.quote,byKey=l=>`${l.branch||q.store}|${l.item}|${l.mode}`;
 const listed=new Map(q.lines.map(l=>[byKey(l),{...l,branch:l.branch||q.store}]));
 for(const note of active.aisle||[])if(!listed.has(byKey(note)))listed.set(byKey(note),note);
 const entries=[...listed.values()];
 const fields=entries.map((l,i)=>{
  const saved=active.aisle?.find(x=>byKey(x)===byKey(l));
  return div('stack subtle',h('strong',{},`${current.stores[l.branch].name} · ${resolveItem(l.item)}`),div('row',label(`כמות שנקנתה: ${resolveItem(l.item)}`,input(`p${i}`,saved?.purchased??0,{type:'number',step:'1',min:'0',max:'1000000',required:true})),label("סכום ששולם בפועל עבור הפריט (₪)",input(`paid${i}`,saved?.paid_cents==null?'':(saved.paid_cents/100).toFixed(2),{type:'number',step:'.01',min:'0',max:'1000000'}))),h('label',{cls:'check'},h('input',{type:'checkbox',name:`unavailable${i}`,checked:saved?.unavailable||false}),`לא נמצא בסניף: ${current.stores[l.branch].name}`));
 });
 const proposal=active.pending_revision;
 return h('details',{open:!!proposal},h('summary',{},"תיעוד במהלך הקנייה ועדכון יתרת הרשימה"),div('stack',para("תעדו רק כמויות שקניתם או בדקתם. פריט חסר לא ישויך שוב לאותו סניף. התיעוד לא משנה את מלאי המזווה."),form(async node=>{const d=new FormData(node);const notes=entries.map((l,i)=>({item:l.item,mode:l.mode,branch:l.branch,purchased:Number(d.get(`p${i}`)),paid_cents:d.get(`paid${i}`)===''?null:Math.round(Number(d.get(`paid${i}`))*100),unavailable:d.has(`unavailable${i}`)}));const result=await api(`/missions/${active.id}/aisle`,'POST',{revision:active.revision,approved:d.has('approved'),notes});await missionRefresh(active.id);say(result.outcome.summary);},fields,check("אישור הפרטים שנבדקו בסניף"),div('inline',submit("שמירת התיעוד מהסניף"))),active.aisle?.length?div('inline',missionBtn("הצעת עדכון ליתרת המסלול",async()=>{const result=await api(`/missions/${active.id}/propose-revision`,'POST',{revision:active.revision});await missionRefresh(active.id);say(result.mission.outcome.summary);})):null,
  proposal?div('estimate',para(heMessage(proposal.reason)),proposal.quote?div('stack',para(`הוצאות שנרשמו: ${money(proposal.quote.already_paid_cents)} · אומדן ליתרה: ${money(proposal.quote.estimated_cents)} · תקציב שנותר: ${money(proposal.quote.remaining_budget_cents)}.`),itineraryView(proposal.quote),h('ul',{cls:'list'},proposal.quote.lines.map(l=>h('li',{},`${missionQuantity(l)} → ${current.stores[l.branch].name}`))),form(async node=>{const d=new FormData(node);const result=await api(`/missions/${active.id}/accept-revision`,'POST',{revision:active.revision,approved:d.has('approved')});await missionRefresh(active.id);say(result.review_again?"יתרת המסלול השתנתה. בדקו אותה שוב.":result.mission.outcome.summary);},check("אישור העדכון ליתרת המסלול בלבד"),div('inline',submit("אישור המסלול המעודכן")))):null):null));
}


// --- mission-ui.js ---
'use strict';
let focusedMission;
const stageTitle={awaiting_input:"דרושים פרטים",needs_review:"מוכן לבדיקה",over_budget:"מעל התקציב",no_purchase:"לא מתוכננת קנייה",approved:"אומדן מאושר",completed:"תיעוד הקנייה נשמר",cancelled:"סגור"};
function resolveItem(id){return current.catalog.find(entry=>entry.id===id)?.name||id;}
function missionQuantity(l){return `${resolveItem(l.item)} · ${l.mode==='weight'?`${l.quantity/1000} ק״ג`:`${l.quantity} יח׳`}`;}
function missionBtn(name,fn){return h('button',{type:'button',onclick:action(fn)},name);}
async function missionRefresh(id){focusedMission=id?await api('/missions/'+id):undefined;await refresh();}
function missionForm(active){
 const guide=active?.intent;
 const branchesHost=h('fieldset',{cls:'choices'},h('legend',{},"סניפים להשוואה (עד שלושה)"),Object.entries(current.stores).map(([id,r])=>h('label',{cls:'check'},h('input',{name:'branch',type:'checkbox',value:id,checked:guide?.branches.includes(id)||false}),r.name)));
 const trip=tripEditor(guide,branchesHost);
 const preset=guide?.kind==='hold'?'לא צריך קניות השבוע':`תכנן קניות לשבוע${guide?.cap!=null?' עד '+money(guide.cap):''}`;
 return form(async node=>{const fields=new FormData(node),payload={objective:fields.get('goal'),branches:fields.getAll('branch'),carryovers:fields.getAll('carry'),trip:trip.read(),...(active?{revision:active.revision}:{})};
  const result=await api(active?`/missions/${active.id}/resume`:'/missions','POST',payload);await missionRefresh(result.id);
 },branchesHost,div('inline',submit(active?"עדכון התוכנית":"בניית תוכנית קנייה")),disclosure("אפשרויות תכנון",label("מטרת הקנייה",input('goal',preset,{required:true,maxlength:'220',placeholder:'תכנן קניות לשבוע עד 120 ₪'})),para("אפשר לתכנן השלמת מלאי לשבוע, להגדיר תקציב נמוך יותר או לציין שאין צורך בקניות."),trip.view,
  current.carryovers.length?h('fieldset',{cls:'choices'},h('legend',{},"בחירת פריטים שנשארו מהפעם הקודמת"),current.carryovers.map(c=>h('label',{cls:'check'},h('input',{name:'carry',type:'checkbox',value:c.id,checked:guide?.carryovers.includes(c.id)||false}),missionQuantity({...c,quantity:c.remaining})))):null));
}
function reviewMission(active){
 const o=active.outcome,quote=o.quote;
 const mayResume=['awaiting_input','needs_review','over_budget','no_purchase'].includes(active.stage);
 const mayCancel=mayResume||active.stage==='approved';
 return div('stack',h('h3',{},stageTitle[active.stage]||active.stage),para(heMessage(o.summary)),
  o.items?.length?h('ul',{cls:'list',id:'mission-recount'},o.items.map(r=>h('li',{},`${resolveItem(r.item)} · ${units(r.mode)}`))):null,
  quote?div('estimate',h('strong',{},`אומדן: ${money(quote.estimated_cents)} בסניף ${namesOf(quote.stops||[quote.store])}`),para(`תקרת הקנייה: ${money(quote.budget_cents)} · פורסם בתאריך ${quote.snapshot}`),disclosure("פריטים ופרטי הביקור",itineraryView(quote,['approved','completed'].includes(active.stage)),h('ul',{cls:'list'},quote.lines.map(l=>h('li',{},`${missionQuantity(l)} · ${money(l.cents)}`,l.offer?para(`המוצר לפי המחירון: ${l.offer.label||"לא פורסם שם המוצר"}${l.offer.package_quantity&&l.offer.package_unit?` · ${l.offer.package_quantity} ${unitsHebrew[l.offer.package_unit]??l.offer.package_unit} לאריזה`:l.mode==='count'?" · גודל האריזה לא אומת בנפרד":''}${l.offer.sku?", ברקוד "+l.offer.sku:''}`):null))))):null,
  active.stage==='needs_review'?form(async node=>{const d=new FormData(node);const result=await api(`/missions/${active.id}/approve`,'POST',{revision:active.revision,approved:d.has('approved')});await missionRefresh(active.id);say(result.revision_required?"הנתונים השתנו. בדקו את הגרסה החדשה לפני האישור.":result.mission.outcome.summary);},check("אישור אומדן הקנייה"),div('inline',submit("אישור האומדן"))):null,
  o.compared?.length?h('details',{},h('summary',{},"הסניפים שנבדקו"),para("האומדנים מבוססים על המוצרים והמחירים שפורסמו. המותגים וגודלי האריזות עשויים להיות שונים."),h('ul',{cls:'list'},o.compared.map(x=>h('li',{},`${namesOf(x.branches||[x.branch])}: ${x.reason?heMessage(x.reason):money(x.estimate)}`)))):null,
  o.deferred?.length?div('subtle',para("פריטים שעדיין ממתינים ולא נכללו באומדן המאושר:"),h('ul',{cls:'list'},o.deferred.map(l=>h('li',{},missionQuantity(l))))):null,
  o.tools?.length?h('details',{},h('summary',{},"איך נבחרה התוכנית"),h('ol',{},o.tools.map(t=>h('li',{},heMessage(t))))):null,

  active.stage==='approved'?disclosure("במהלך הקנייה: תיעוד בסניף",aisleForm(active)):null,
  active.stage==='approved'?disclosure("אחרי הקנייה: תיעוד התוצאות",closeForm(active)):null,
  active.settlement?div('subtle',para(active.settlement.receipts?.length?`קבלות ששויכו: ${active.settlement.receipts.map(r=>`${current.stores[r.branch]?.name??"סניף"} ${money(r.total_cents)}`).join('; ')}. הכמויות שלהלן מבוססות על התיעוד שלכם.`:"לא שויכה קבלה. זהו תיעוד קנייה בלבד, ללא אימות הוצאות בקבלה."),h('ul',{cls:'list'},active.settlement.lines.map(l=>h('li',{},`${resolveItem(l.item)}: נרשמו ${l.purchased} מתוך ${l.planned} (${units(l.mode).toLowerCase()})`)))):null,
  active.events?.length?h('details',{},h('summary',{},"היסטוריית התוכנית"),h('ol',{},active.events.map(x=>h('li',{},`גרסה ${x.revision}: ${heMessage(x.message)}`)))):null,
  !active.events?div('inline',missionBtn("הצגת היסטוריית התוכנית",()=>missionRefresh(active.id))):null,
  mayCancel?disclosure("סיום ללא קנייה",form(async node=>{const values=new FormData(node);const result=await api(`/missions/${active.id}/cancel`,'POST',{revision:active.revision,approved:values.has('approved')});await missionRefresh(active.id);say(result.outcome.summary);},check("סגירת התוכנית ללא תיעוד קנייה"),div('inline',submit("סגירת התוכנית")))):null);
}
function closeForm(active){
 const quote=active.original_quote||active.outcome.quote;
 const permitted=active.outcome.quote.stops||quote.stops||[quote.store];
 const receipts=current.receipts.filter(r=>!r.sample&&permitted.includes(r.store));
 return form(async node=>{const d=new FormData(node);const purchases=quote.lines.map((l,i)=>({item:l.item,mode:l.mode,purchased:Number(d.get(`bought${i}`)),carry_missing:d.has(`missed${i}`)}));const result=await api(`/missions/${active.id}/complete`,'POST',{revision:active.revision,approved:d.has('approved'),purchases,receipts:d.getAll('receipt').filter(Boolean)}); await missionRefresh(active.id);say(result.outcome.summary);
 },h('h3',{},"אחרי הקנייה"),para("הזינו מה קניתם ביחידת המידה שאישרתם. סכום קבלה לבדו לא מאמת כמויות ולא משנה את המזווה."),quote.lines.map((l,i)=>div('subtle stack',h('strong',{},missionQuantity(l)),label(`נקנה: ${resolveItem(l.item)}`,input(`bought${i}`,active.aisle?.some(n=>n.item===l.item&&n.mode===l.mode&&n.purchased>0)?active.aisle.filter(n=>n.item===l.item&&n.mode===l.mode).reduce((a,n)=>a+n.purchased,0):'',{type:'number',min:'0',max:String(l.quantity),step:'1',required:true})),h('label',{cls:'check'},h('input',{type:'checkbox',name:`missed${i}`}),`הצעת היתרה של ${resolveItem(l.item)} בפעם הבאה`))),receipts.length?permitted.map(branch=>label(`אפשר לצרף קבלה עבור ${current.stores[branch].name}`,select('receipt',[['',"ללא"],...receipts.filter(r=>r.store===branch).map(r=>[r.id,`${r.occurred} · ${money(r.total_cents)}`])]))):null,check("בדקתי את הפרטים שתועדו"),div('inline',submit("שמירת תוצאות הקנייה")));
}
function missionsCard(){
 const active=current.missions.find(r=>!['completed','cancelled'].includes(r.stage));
 const shown=active&&focusedMission?.id===active.id&&focusedMission.revision===active.revision?focusedMission:active;
 const history=current.missions.filter(r=>r.id!==active?.id);
 const needsNewPlan=active&&active.stage!=='approved'&&active.outcome.basis?.pantry_rule!=='zero_counts';
 const c=card(active?"תוכנית הקנייה שלכם":"איפה כדאי לקנות?",active?(needsNewPlan?"עדכנו את התוכנית לפי הכמויות החדשות במזווה. רק פריטים שנשמרו עם כמות אפס מתווספים אוטומטית.":"לא מתבצעת הזמנה."):`פריטים שסימנתם בכמות אפס ייכללו בתוכנית. האומדן מתחיל ביחידה אחת או בקילו אחד לכל פריט. בחרו סניפים להשוואה. התקציב הוא ${money(current.settings.budget_cents)}. לא מתבצעת הזמנה.`,shown&&!needsNewPlan?reviewMission(shown):null,
  !active||needsNewPlan||['awaiting_input','over_budget','no_purchase'].includes(active.stage)?missionForm(active):active.stage==='needs_review'?h('details',{},h('summary',{},"שינוי המטרה או הסניפים להשוואה"),missionForm(active)):null,
  current.carryovers.length?disclosure("פריטים שנשארו לקנייה הבאה",h('ul',{cls:'list'},current.carryovers.map(c=>h('li',{},missionQuantity({...c,quantity:c.remaining}),' ',missionBtn("הסרת הצעה",async()=>{await api(`/carryovers/${c.id}/dismiss`,'POST',{revision:c.revision,approved:true});await refresh();say("ההצעה הוסרה.");}))))):null,
  history.length?h('details',{open:history.some(x=>x.id===focusedMission?.id)},h('summary',{},"תוכניות שנסגרו לאחרונה"),h('ul',{cls:'list'},history.map(r=>h('li',{},`${stageTitle[r.stage]} · ${new Date(r.updated_at*1000).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'})} `,missionBtn("פתיחת תוכנית שמורה",()=>missionRefresh(r.id)),focusedMission?.id===r.id&&focusedMission?.revision===r.revision?reviewMission(focusedMission):null)))):null);
 c.classList.add('span','mission-card');return c;
}


// --- app.js ---
'use strict';
document.documentElement.lang='he';
document.documentElement.dir='rtl';
const root=document.querySelector('#root'),notice=document.querySelector('#notice'),logout=document.querySelector('#logout');
document.title='המרחב הפרטי של סבי';
const brand=document.querySelector('.shell-header strong');
if(brand)brand.textContent='סבי';
const publicLink=document.querySelector('footer a');
if(publicLink)publicLink.textContent='לאתר המחירים של סבי ↗';
if(!root.dataset.boot){root.replaceChildren();root.setAttribute('aria-busy','true');}
logout.textContent='התנתקות';
let current, quoteLines=[], priceDraft, sampleResult, activeScan;
let realMode=null,ownerLogin=null;
function configureAuth(config){
 if(!config)return;
 canJoin=config.member_invites??false;realMode=config.household_mode??null;ownerLogin=config.owner_login??null;
}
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
const money=c=>c==null?"לא זמין":`₪${(c/100).toFixed(2)}`;
const units=m=>m==='weight'?"גרמים":"אריזות או יחידות";
const label=(title,el)=>{el.setAttribute('aria-label',title);return h('label',{},h('span',{},title),el);};
const check=(title)=>h('label',{cls:'check'},h('input',{type:'checkbox',name:'approved',required:true}),title);
const submit=title=>h('button',{type:'submit',cls:'primary'},title);
const select=(name,choices)=>h('select',{name},choices.map(([value,text])=>h('option',{value},text)));
const input=(name,value,attrs={})=>h('input',{name,value,...(attrs.type==='password'||attrs.type==='number'||attrs.type==='email'?{dir:'ltr'}:{}),...attrs});
function say(t='',err=false){notice.textContent=/[\u0590-\u05ff]/.test(t)?t:heMessage(t);notice.hidden=!t;notice.dataset.error=err?'yes':'no';}
async function api(path,method='GET',body){
 const resp=await fetch('/api'+path,{method,cache:'no-store',credentials:embedded?'omit':'same-origin',headers:{'X-Sabi-Client':'1',...(embedded?{'X-Sabi-Embed':'1',...(embeddedKey?{Authorization:'Bearer '+embeddedKey}:{})}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const d=await resp.json().catch(()=>({error:resp.status===429?"מכסת הבקשות היומית נוצלה. נסו שוב אחרי חצות לפי שעון עולמי.":"השירות אינו זמין כרגע."}));
 if(!resp.ok)throw Object.assign(Error(d.error||"הבקשה לא הושלמה."),{status:resp.status});
 if(embedded&&(path==='/login'||path==='/join')){if(!/^[A-Za-z0-9_-]{43}$/.test(d.session??''))throw Error("לא ניתן לפתוח את המרחב הפרטי כרגע.");embeddedKey=d.session;delete d.session;}
 return d;
}
function action(fn){return async event=>{event.preventDefault();const node=event.currentTarget;if(node.dataset.busy)return;node.dataset.busy='yes';const btns=node.matches('button')?[node]:[...node.querySelectorAll('button')];btns.forEach(b=>b.disabled=true);say();try{await fn(node);}catch(e){if(e.status===401&&current){clearState();showLogin();}say(e.message,true);}finally{delete node.dataset.busy;btns.forEach(b=>b.disabled=false);}};}
const form=(fn,...children)=>h('form',{class:'stack',onsubmit:action(fn)},children);
function clearState(){pendingEmbedView=embedded&&['pantry','plan'].includes(guidedView)?guidedView:undefined;embeddedKey='';current=undefined;quoteLines=[];priceDraft=undefined;sampleResult=undefined;activeScan=undefined;focusedMission=undefined;lineReview=undefined;inviteCode=null;guidedView=undefined;planView='mission';}
function householdLogin(){
 const normal=ownerLogin==='password';
 const signIn=form(async node=>{const data=new FormData(node);const payload=normal?{username:data.get('username'),password:data.get('password')}:{key:data.get('key')};
  try{await api('/login','POST',payload);await refresh();}finally{const field=node.querySelector('input[type=password]');if(field)field.value='';}
 },normal?label("שם משתמש",input('username','',{autocomplete:'username',autocapitalize:'none',spellcheck:'false',required:true,maxlength:'32'})):null,
 normal?label("סיסמה",input('password','',{type:'password',autocomplete:'current-password',required:true,maxlength:'128'})):label(canJoin?"מפתח גישה":"מפתח גישה לבעלי הבית",input('key','',{type:'password',autocomplete:'current-password',required:true,minlength:'43',maxlength:'43'})),submit("התחברות"));
 const memberSignIn=normal&&canJoin?h('details',{cls:'disclosure'},h('summary',{},"כניסה עם מפתח גישה אישי"),form(async node=>{const d=new FormData(node);node.reset();await api('/login','POST',{key:d.get('key')});await refresh();},label("מפתח גישה אישי",input('key','',{type:'password',autocomplete:'current-password',required:true,minlength:'43',maxlength:'43'})),submit("כניסה עם מפתח"))):null;
 const login=card('כניסה למרחב הביתי',normal?"הזינו את שם המשתמש והסיסמה של המרחב הביתי.":canJoin?"הזינו את מפתח הגישה שלכם. בכניסה ראשונה השתמשו בהזמנה לבית בהמשך העמוד.":"הזינו את מפתח הגישה של המרחב הביתי.",signIn,memberSignIn,joinMember(),para(realMode===true?"המרחב פתוח רק למי שקיבלו גישה.":realMode===false?"במצב הדגמה השתמשו בכמויות, תקציבים וקבלות לדוגמה בלבד.":"רק בעלי הבית יכולים להיכנס למרחב הזה.",'login-note'));
 return login;
}
function showLogin(){
 root.removeAttribute('aria-busy');
 logout.hidden=true;syncMode(null);
 const login=ownerLogin?householdLogin():card('המרחב הפרטי אינו זמין כרגע','אפשר לנסות שוב אחרי רענון העמוד.');
 login.classList.add('login');root.replaceChildren(login);
}

// Keep ingredient and branch identifiers stable. Only localize display names.
const hebrewItem=(name,id)=>({i22:'ביצים, מארז 12',i28:'שמן זית כתית מעולה',i30:'קמח לבן / קמח לחם',i40:'אבקת קקאו / שמרים יבשים'}[id]??/\(([\u0590-\u05ff][^()]*)\)\s*$/.exec(name??'')?.[1]??name);
const hebrewBranches={
 s0:['רמי לוי בשכונה, בן יהודה 23','בן יהודה 23, תל אביב'],
 s1:['רמי לוי, איילון בני ברק','איילון, בני ברק'],
 s2:['אושר עד, קרמניצקי','קרמניצקי, תל אביב'],
 s3:['אם:פי:אם, בן יהודה 61','בן יהודה 61, תל אביב'],
 s4:['שופרסל שלי, בן יהודה 79','בן יהודה 79, תל אביב'],
 s5:['קרפור סיטי, כיכר דיזנגוף','כיכר דיזנגוף 9, תל אביב']
};
const unitsHebrew={kg:'ק״ג',g:'גרם',gram:'גרם',ml:'מ״ל',l:'ליטר',liter:'ליטר',unit:'יח׳',count:'יח׳',pack:'אריזה'};
function localizeState(state){
 if(state.catalog)state.catalog=state.catalog.map(item=>({...item,name:hebrewItem(item.name,item.id)}));
 if(state.role!=='owner')state.pantry=state.pantry.map(row=>({...row,name:hebrewItem(row.name)}));
 if(state.stores)state.stores=Object.fromEntries(Object.entries(state.stores).map(([id,row])=>[id,hebrewBranches[id]?{...row,name:hebrewBranches[id][0],address:hebrewBranches[id][1]}:row]));
 return state;
}

const options=()=>current.catalog.filter(x=>x.modes.length).map(x=>[x.id,x.name]);
const budgetInput=(initial=null)=>input('budget',initial==null?'':(initial/100).toFixed(2),{type:'number',min:'0.01',max:'1000000',step:'0.01',inputmode:'decimal'});
const wholeInput=(name,value,min)=>input(name,value,{type:'number',step:'1',min,max:'1000000',required:true});
function itemControls(){const item=select('item',options()),mode=select('mode',[]);function update(){mode.replaceChildren(...current.catalog.find(x=>x.id===item.value).modes.map(x=>h('option',{value:x},units(x))));}item.addEventListener('change',update);update();return {item,mode};}
function disclosure(title,...content){return h('details',{cls:'disclosure'},h('summary',{},title),content);}
const primary=(title,onclick)=>h('button',{type:'button',cls:'primary',onclick},title);
const quiet=(title,onclick)=>h('button',{type:'button',cls:'quiet',onclick},title);
function budgetCard(){return card("מה התקציב לקנייה?",current.household_mode?"קבעו סכום לתכנון קנייה אחת. לא יתבצע חיוב.":"בחרו סכום לדוגמה לקנייה אחת. לא יתבצע חיוב.",form(async node=>{const d=new FormData(node);await api('/settings','PUT',{approved:d.has('approved'),revision:current.settings.revision,budget_cents:d.get('budget')===''?null:Math.round(Number(d.get('budget'))*100),...(current.schedule_active?{automation_opt_in:d.has('schedule')}:{})});guidedView=d.get('budget')===''?'budget':'plan';await refresh();say(d.get('budget')===''?"התקציב הוסר. תוכלו להוסיף תקציב בהמשך.":"התקציב נשמר.");},label("תקציב (₪)",budgetInput(current.settings.budget_cents)),current.schedule_active?disclosure("בדיקת מלאי יומית, לא חובה",h('label',{cls:'check'},h('input',{type:'checkbox',name:'schedule',checked:!!current.settings.automation_opt_in}),"בדיקה יומית של פריטים חסרים. לא יישלחו התראות חיצוניות."),current.settings.automation_opt_in&&current.check?para(`בבדיקה האחרונה: ${current.check.low_count} פריטים סומנו בכמות אפס.`):null):null,check("אישור ההגדרות האלה"),div('inline',submit("שמירת התקציב והמשך"))));}
// Group stable catalog IDs, not translated display labels.
const pantryGroups=[
 ["ירקות",true,[5,6,7,8,9,10,11,12,13]],
 ["מוצרי חלב וביצים",true,[22,23,24,25,26,27]],
 ["בשר ועוף",true,[0,1,2,3,4]],
 ["פירות ועשבי תיבול",false,[14,15,16,17,18,19,20,21]],
 ["דגנים וקטניות",false,[30,31,32,35,36,37]],
 ["שמנים, רטבים ואפייה",false,[28,29,33,34,38,39,40]],
];
const pantryCategory=new Map(pantryGroups.flatMap(([name,,ids])=>ids.map(id=>[`i${id}`,name])));
const pantryModes=x=>x.modes.includes('weight')?['count','weight']:['count'];
const pantryUnits=(x,mode)=>mode==='weight'?"קילוגרמים (ק״ג)":x.modes.includes('count')?"כמות (אריזות או יחידות)":"כמות (יחידות)";
function pantryCard(){
 const catalog=current.catalog.filter(x=>x.modes.length),saved=new Map(current.pantry.map(r=>[r.item,r]));
 const isSaved=x=>saved.has(x.id);
 const grouped=new Map(pantryGroups.map(([name])=>[name,[]]));
 for(const item of catalog){const name=pantryCategory.get(item.id)??"אחר";if(!grouped.has(name))grouped.set(name,[]);grouped.get(name).push(item);}
 for(const items of grouped.values())items.sort((a,b)=>Number(isSaved(b))-Number(isSaved(a)));
 const picked=new Map(),drafts=new Map(), openGroups=new Set(pantryGroups.filter(([,open])=>open).map(([name])=>name));
 const choices=div('pantry-groups'),editors=div('pantry-editors'),count=h('p',{cls:'pantry-count',role:'status'});
 const search=input('pantry-search','',{type:'search',placeholder:"חיפוש בכל הפריטים",autocomplete:'off',oninput:()=>renderChoices()});
 const heading=h('h3',{tabindex:'-1',cls:'pantry-editor-heading'},"הזנת כמויות");heading.hidden=true;
 const selected=div('pantry-selection',count,quiet("עדכון כמויות ↓",()=>heading.focus()));selected.hidden=true;
 const approval=check("אישור הכמויות האלה");
 const controls=h('fieldset',{cls:'pantry-controls'},approval,div('inline',submit(current.pricing_active?"שמירת המלאי והמשך":"שמירת המלאי")));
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
    h('summary',{},h('span',{},name),h('span',{cls:'pantry-group-total'},`${matches.length} פריטים`)),
    div('pantry-choices',matches.map(x=>h('label',{cls:'pantry-choice'},
     h('input',{type:'checkbox',checked:picked.has(x.id),onchange:e=>selectItem(x,e.currentTarget.checked)}),h('span',{},x.name))))));
  }
  choices.replaceChildren(...(groups.length?groups:[para("לא נמצאו פריטים מתאימים.")]));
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
   const stepButton=(text,verb,direction)=>h('button',{type:'button',cls:'pantry-step','aria-label':`${verb} ${title.toLowerCase()} עבור ${x.name}`,onclick:()=>adjust(direction)},text);
   const node=div('pantry-stepper-field',h('label',{for:id},title),div('pantry-stepper',stepButton('−',"הפחתה",-1),el,stepButton('+',"הוספה",1)));
   el.addEventListener('input',()=>{approval.querySelector('input').checked=false;});
   return {el,node};
  }
  const {el:quantity,node:quantityField}=stepper('quantity',"כמות במזווה");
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
  const element=h('fieldset',{cls:'pantry-editor'},h('legend',{},x.name),modes.length>1?label("יחידת מידה",mode):unitHint,quantityField);
  return {element,mode,quantity};
 }
 function selectItem(x,checked){
  if(checked){if(!drafts.has(x.id))drafts.set(x.id,makeEditor(x));const editor=drafts.get(x.id);picked.set(x.id,editor);editors.append(editor.element);}
  else{picked.get(x.id)?.element.remove();picked.delete(x.id);}
  count.textContent=picked.size?`${picked.size} פריטים נבחרו`:'';
  selected.hidden=heading.hidden=controls.hidden=!picked.size;
  approval.querySelector('input').disabled=!picked.size;
  approval.querySelector('input').checked=false;
 }
 renderChoices();approval.querySelector('input').disabled=true;
 const sheet=h('fieldset',{cls:'pantry-sheet'},label("חיפוש פריט במזווה",search),selected,h('fieldset',{cls:'pantry-picker'},h('legend',{},`בחירת פריטים (${catalog.length})`),choices),heading,editors,controls);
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
   await refresh();say(lines.length===1?'פריט אחד נשמר במזווה.':`${lines.length} פריטים נשמרו במזווה.`);
  }finally{sheet.disabled=false;}
 },sheet);
 return card("מה יש במזווה?",`${current.household_mode?"סמנו פריטים והזינו את הכמויות שיש לכם.":"סמנו פריטים והזינו כמויות לדוגמה."} ${current.pricing_active?"הזינו 0 לפריט שנגמר כדי להוסיף אותו לתוכנית הקנייה.":"הזינו 0 לכל פריט שנגמר."}`,stockForm,current.pantry.length?disclosure(`מלאי שמור (${current.pantry.length})`,h('ul',{cls:'list'},current.pantry.map(r=>{const item=current.catalog.find(x=>x.id===r.item),scale=r.mode==='weight'?1000:1;return h('li',{},`${item?.name}: ${r.quantity/scale} ${r.mode==='weight'?"ק״ג":item?.modes.includes('count')?"אריזות או יחידות":"יחידות"}`);}))):null);
}
async function loadOcr(){if(window.Tesseract)return;await new Promise((resolve,reject)=>{const script=h('script',{src:'/ocr/tesseract.min.js'});script.addEventListener('load',resolve,{once:true});script.addEventListener('error',()=>reject(Error("רכיבי זיהוי הטקסט במכשיר אינם זמינים כרגע.")),{once:true});document.head.append(script);});}
function sampleImage(day){const canvas=h('canvas',{width:'1160',height:'460'}),c=canvas.getContext('2d');c.fillStyle='white';c.fillRect(0,0,1160,460);c.fillStyle='#131313';c.font='bold 40px monospace';['SABI AGENT - SYNTHETIC RECEIPT',`DATE ${day}`,'MILK 3%     6.41','CHICKEN    19.95','BAKERY      5.00','DISCOUNT   -2.00','TOTAL      29.36'].forEach((row,i)=>c.fillText(row,35,60+i*55));return canvas;}
async function photoCanvas(file){
 if(!['image/png','image/jpeg'].includes(file.type)||file.size>8*1024*1024)throw Error("בחרו תמונה בפורמט PNG או JPEG בגודל של עד 8 מ״ב.");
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
 if(activeScan)return;const original=current;const operation={};activeScan=operation;say("זיהוי הטקסט נטען במכשיר. התמונה לא נשלחת לשום מקום.");let worker;
 try{const photo=file?await photoCanvas(file):sampleImage(original.day);if(activeScan!==operation)return;await loadOcr();if(activeScan!==operation)return;
  worker=await window.Tesseract.createWorker(['eng','heb'],1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr',langPath:'/ocr',workerBlobURL:false,cacheMethod:'none'});
  const result=await worker.recognize(photo);if(activeScan!==operation||!current)return;
  const text=result.data.text;
  const total=/^\s*(?:GRAND\s+TOTAL|TOTAL|AMOUNT DUE|לתשלום|סה["״]?כ)\s*[:₪ ]*(\d{1,6}[.,]\d{2})/im.exec(text)?.[1];
  const date=file?readReceiptDate(text,original.day):original.day;
  sampleResult={sample:!file,day:date,total:total?total.replace(',','.'):'' ,suggestions:file&&original.receipt_lines?receiptLineSuggestions(text):[]};if(guidedView==='receipt'){render(true);say("זיהוי הטקסט הושלם במכשיר.");}
 }catch(e){if(activeScan===operation)throw e;}finally{try{if(worker)await worker.terminate();}finally{if(activeScan===operation)activeScan=undefined;}}
}
function receiptReview(){
 if(!sampleResult)return null;const isSample=sampleResult.sample,store=select('store',[['',"בחירת הסניף שבו נעשתה הקנייה"],...Object.entries(current.stores).map(([id,x])=>[id,x.name])]);store.required=true;store.classList.add('receipt-branch-select');
 return form(async node=>{const data=new FormData(node);const created=await api('/receipts','POST',{approved:data.has('approved'),...(isSample?{sample:'SABI-SAMPLE-001'}:{store:data.get('store')}),occurred:isSample?sampleResult.day:data.get('occurred'),total_cents:Math.round(Number(data.get('total'))*100)});const suggestions=sampleResult.suggestions||[];sampleResult=undefined;let reviewReady=true;if(!isSample&&current.receipt_lines){try{await loadLineReview(created.id,suggestions);}catch{reviewReady=false;}}await refresh();if(!reviewReady){say("סכום הקבלה נשמר. פתחו את היסטוריית הקבלות כדי לנסות שוב לבדוק את השורות.",true);return;}say(isSample?"הדוגמה שנבדקה נשמרה. המלאי במזווה לא השתנה.":"סכום הקבלה שנבדקה נשמר. המלאי במזווה לא השתנה.");},para(isSample?"סכום הקבלה לדוגמה הוא 29.36 ₪. בדקו לפני השמירה.":"רק התאריך, הסניף והסכום שבדקתם נשלחים למרחב. תמונת הקבלה והטקסט מהסריקה נשארים במכשיר."),isSample?null:div('stack',label("סניף בקבלה",store),label("תאריך הקבלה",input('occurred',sampleResult.day,{type:'date',max:current.day,required:true}))),label("סכום הקבלה לאחר בדיקה (₪)",input('total',sampleResult.total,{type:'number',step:'0.01',min:'0.01',required:true})),check(isSample?"בדקתי את הדוגמה ואני מאשר את שמירת הסכום":"בדקתי את התאריך, הסניף והסכום ואישרתי לשמור אותם"),div('inline',submit(isSample?"שמירת הדוגמה שנבדקה":"שמירת הקבלה שנבדקה")));
}
function receiptsCard(){
 const file=input('receipt',undefined,{type:'file',accept:'image/png,image/jpeg'});
 const scanPhoto=h('button',{type:'button',cls:'primary',onclick:action(()=>{const photo=file.files?.[0];if(!photo)throw Error("בחרו תחילה תמונה של קבלה.");file.value='';return scanReceipt(photo);})},"סריקת התמונה שנבחרה");
 const history=current.receipts.length?disclosure(`קבלות שמורות (${current.receipts.length})`,h('ul',{cls:'list'},current.receipts.map(r=>h('li',{},`${r.occurred} · ${money(r.total_cents)} · ${r.sample?"קבלה לדוגמה":current.stores[r.store]?.name??"קבלה שנבדקה"}`,current.receipt_lines&&!r.sample?div('inline',h('button',{type:'button',onclick:action(async()=>{await loadLineReview(r.id);render();})},"בדיקת שורות בקבלה שמורה")):null)))):null;
 if(sampleResult)return card("בדיקת סכום הקבלה",null,receiptReview(),quiet("התחלה מחדש",()=>{sampleResult=undefined;render(true);}));
 if(lineReview)return card("בדיקת פריטי הקבלה",null,lineReviewView(),quiet("חזרה לקבלות",()=>{lineReview=undefined;render(true);}));
 if(!current.household_mode)return card("ניסיון סריקת קבלה","נסו קבלה לדוגמה. הסריקה מתבצעת במכשיר ואתם מחליטים אם לשמור את הסכום.",div('stack',div('inline',h('button',{type:'button',cls:'primary',onclick:action(()=>scanReceipt())},"סריקת קבלה לדוגמה")),history));
 return card("סריקת תמונה של קבלה","התמונה נשארת במכשיר. רק התאריך, הסניף והסכום שבדקתם ואישרתם נשמרים.",div('stack',label("בחירת תמונת קבלה (JPEG או PNG)",file),div('inline',scanPhoto,h('button',{type:'button',onclick:()=>{activeScan=undefined;sampleResult={sample:false,day:'',total:''};say();render(true);}},"הזנת פרטים ידנית")),history));
}
function planCard(){const {item,mode}=itemControls();const branch=select('store',Object.entries(current.stores).map(([id,x])=>[id,x.name]));if(priceDraft)branch.value=priceDraft.store;const draw=()=>render();return card("טיוטת קנייה","בחרו סניף אחד והזינו כמויות מדויקות. הטיוטה מספקת אומדן ולא שולחת הזמנה.",form(async node=>{const d=new FormData(node), q={item:item.value,mode:mode.value,quantity:Number(d.get('quantity'))};if(quoteLines.length>=12)throw Error("אפשר להוסיף עד 12 פריטים.");if(quoteLines.some(r=>r.item===q.item&&r.mode===q.mode))throw Error("הפריט ויחידת המידה כבר בטיוטה.");quoteLines.push(q);priceDraft=undefined;draw();},div('row',label("פריט לטיוטה",item),label("יחידת מידה",mode),label("כמות לטיוטה",wholeInput('quantity',1,1))),div('inline',submit("הוספה לטיוטה"))),quoteLines.length?h('ul',{cls:'list'},quoteLines.map((r,i)=>h('li',{},`${current.catalog.find(x=>x.id===r.item)?.name}: ${r.quantity} ${units(r.mode).toLowerCase()} `,h('button',{type:'button',onclick:()=>{quoteLines.splice(i,1);priceDraft=undefined;draw();}},"הסרה")))):para("הוסיפו לפחות פריט אחד."),quoteLines.length?form(async()=>{if(!current.settings.budget_cents)throw Error("שמרו תחילה תקציב לקנייה.");priceDraft=await api('/plan','POST',{lines:quoteLines,store:branch.value,budget_cents:current.settings.budget_cents});draw();},label("סניף",branch),div('inline',submit("חישוב מחיר הטיוטה"))):null,priceDraft?div('estimate',para(priceDraft.within_budget?`אומדן: ${money(priceDraft.estimated_cents)} במסגרת תקציב של ${money(priceDraft.budget_cents)}.`:`הטיוטה חורגת מהתקציב או שחסרים בה מחירים. אומדן: ${money(priceDraft.estimated_cents)}.`),para(`תאריך המחירון: ${priceDraft.snapshot}. המותגים וגודלי האריזות עשויים להיות שונים.`),h('ul',{cls:'list'},priceDraft.lines.map(l=>h('li',{},`${resolveItem(l.item)} · ${l.offer?.label||"מחיר לא זמין"} · ${money(l.cents)}`))),priceDraft.within_budget?form(async node=>{const f=new FormData(node);const doc={lines:quoteLines,store:priceDraft.store,version:priceDraft.version,budget_revision:priceDraft.budget_revision,budget_cents:priceDraft.budget_cents,expected_cents:priceDraft.estimated_cents,approved:f.has('approved')};await api('/plan','POST',doc);quoteLines=[];priceDraft=undefined;await refresh();say("הטיוטה נשמרה. לא בוצעה קנייה.");},check("אישור האומדן לאחר בדיקה"),div('inline',submit("שמירת הטיוטה"))):null):null,current.plans.length?h('ul',{cls:'list'},current.plans.map(p=>h('li',{},`${current.stores[p.document.store].name} · אומדן: ${money(p.estimate_cents)} · תקציב: ${money(p.budget_cents)}`))):null);}
function privacyCard(){return card("מידע ופרטיות","המידע מוצפן באחסון אצל ספק האירוח. נתונים שנמחקו עשויים להישאר בגיבויים עד שבעה ימים.",h('details',{},h('summary',{},"מחיקת כל נתוני הבית"),form(async node=>{const d=new FormData(node);await api('/household','DELETE',{approved:d.has('approved'),confirmation:d.get('confirmation')==='מחיקה'?'DELETE':'',[ownerLogin==='password'?'password':'key']:d.get('reauth')});node.reset();clearState();showLogin();say("נתוני הבית נמחקו. תוקף הגיבויים מסתיים בנפרד.");},label("הקלידו מחיקה",input('confirmation','',{required:true,pattern:'מחיקה'})),label(ownerLogin==='password'?"סיסמה לאישור המחיקה":"מפתח הגישה של בעלי הבית לאישור המחיקה",input('reauth','',{type:'password',autocomplete:'current-password',required:true})),check("למחוק את המזווה, התקציב, הקבלות והטיוטות"),div('inline',submit("מחיקת נתוני הבית")))));}
const steps=[['pantry',"מזווה"],['budget',"תקציב"],['plan',"תוכנית קנייה"]];
function suggestedStep(){return !current.pricing_active||!current.pantry.length?'pantry':!current.settings.budget_cents?'budget':'plan';}
function go(view){if(guidedView==='receipt'&&view!=='receipt'){activeScan=undefined;sampleResult=undefined;lineReview=undefined;}guidedView=view;say();render(true);}
function shoppingScreen(){
 if(planView==='draft')return planCard();
 if(!current.settings.budget_cents&&!current.missions.some(m=>!['completed','cancelled'].includes(m.stage)))return card("קבעו תחילה תקציב","התקציב משמש את סבי כתקרה לאומדן הקנייה.",primary("מעבר לתקציב",()=>go('budget')));
 return missionsCard();
}
function syncMode(real){const mode=document.querySelector('#mode');mode.textContent=real===true?"נתונים אמיתיים":real===false?"מצב הדגמה":'';mode.hidden=real===null;document.querySelector('#rollout').textContent=real===true?"מרחב פרטי":real===false?"נתוני הדגמה בלבד · ללא קבלות אמיתיות":"מרחב פרטי";}
function render(focus=false){
 root.removeAttribute('aria-busy');
 logout.hidden=false;
 syncMode(current.household_mode);
 if(current.role!=='owner'){
  const view=guidedView==='plan'?'plan':'pantry';
  const panel=view==='plan'?card("תוכנית קנייה","רק בעלי הבית יכולים לראות את תוכנית הקנייה. אם קיבלתם הרשאת הצעה, פתחו את המזווה כדי להציע יעד."):memberWorkspace();
  root.replaceChildren(panel);tellParentView(view);
  if(focus){const title=panel.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}window.scrollTo(0,0);}
  return;
 }
 guidedView??=suggestedStep();
 if(!current.pricing_active){
  if(!['pantry','plan','receipt','settings','members'].includes(guidedView)||(guidedView==='members'&&!current.memberInfo))guidedView='pantry';
  const views=[['pantry',"מזווה"],['receipt',"סריקת קבלות"]],nav=views.map(([id,title])=>h('li',{},h('button',{type:'button',cls:guidedView===id?'step current':'step','aria-current':guidedView===id?'page':null,onclick:()=>go(id)},title)));
  const settings=h('details',{cls:'tool-menu'},h('summary',{},"כלים נוספים"),div('tool-options',current.memberInfo?quiet("גישה לבית",()=>go('members')):null,quiet("הגדרות המרחב",()=>go('settings'))));
  const panel=guidedView==='pantry'?pantryCard():guidedView==='plan'?card("תוכנית קנייה","אומדני הקנייה יחזרו כשיהיו מחירים מעודכנים."):guidedView==='receipt'?receiptsCard():guidedView==='members'?ownerMembers():privacyCard();
  root.replaceChildren(div('flow-head',div('flow-title',h('p',{cls:'eyebrow'},"סבי"),h('p',{cls:'flow-label'},"המרחב שלכם")),settings),h('nav',{'aria-label':"המרחב שלכם"},h('ul',{cls:'stepper unpriced-nav'},nav)),para("אומדני הקנייה יחזרו כשיהיו מחירים מעודכנים.",'muted unpriced-note'),panel);
  tellParentView(guidedView);
  if(focus){const title=panel.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}window.scrollTo(0,0);}
  return;
 }
 const step=steps.findIndex(([key])=>key===guidedView),navLabel=step>=0?`שלב ${step+1} מתוך ${steps.length}`:guidedView==='receipt'?"סריקת קבלות":guidedView==='members'?"גישה לבית":"הגדרות המרחב";
 const stepper=step<0?null:h('ol',{cls:'stepper','aria-label':"התקדמות בתכנון הקנייה"},steps.map(([key,title],i)=>h('li',{},h('button',{type:'button',cls:i===step?'step current':'step','aria-current':i===step?'step':null,onclick:()=>{planView='mission';go(key);}},h('span',{cls:'stepnum','aria-hidden':true},String(i+1)),title))));
 const more=h('details',{cls:'tool-menu'},h('summary',{},"כלים נוספים"),div('tool-options',quiet("סריקת קבלות",()=>go('receipt')),quiet("טיוטת קנייה ידנית",()=>{planView='draft';go('plan');}),current.memberInfo?quiet("גישה לבית",()=>go('members')):null,quiet("הגדרות המרחב",()=>go('settings'))));
 const panel=guidedView==='pantry'?pantryCard():guidedView==='budget'?budgetCard():guidedView==='plan'?shoppingScreen():guidedView==='receipt'?receiptsCard():guidedView==='members'&&current.memberInfo?ownerMembers():privacyCard();
 const controls=div('flow-bottom',step>0?quiet("חזרה",()=>{planView='mission';go(steps[step-1][0]);}):step<0?quiet("חזרה לתכנון הקנייה",()=>{planView='mission';go(suggestedStep());}):current.pantry.length?quiet("המשך בלי שינוי",()=>go(current.settings.budget_cents?'plan':'budget')):null,
   step===1&&current.settings.budget_cents?quiet("השארת התקציב הקיים",()=>go('plan')):null,
   step===2&&planView==='draft'?quiet("חזרה לתוכנית המודרכת",()=>{planView='mission';go('plan');}):null);
 root.replaceChildren(div('flow-head',div('flow-title',h('p',{cls:'eyebrow'},step>=0?"תכנון קנייה":"סבי"),h('p',{cls:'flow-label'},navLabel)),more),...(stepper?[stepper]:[]),panel,controls);
 tellParentView(guidedView);
 if(focus){const title=root.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}window.scrollTo(0,0);}
}
async function refresh(){const first=!current;const state=localizeState(await api('/state'));const [missionState,memberInfo]=await Promise.all([state.role==='owner'&&state.pricing_active?api('/missions'):{missions:[],carryovers:[]},state.membership_active&&state.role==='owner'?api('/members'):null]);current={...state,...missionState,memberInfo};realMode=state.household_mode;if(pendingEmbedView){const view=pendingEmbedView;pendingEmbedView=undefined;selectEmbeddedView(view);}else render(first||guidedView==='budget'||guidedView==='plan');}
logout.addEventListener('click',action(async()=>{await api('/logout','POST',{});clearState();showLogin();say('התנתקתם.');}));
const bootConfig=root.dataset.boot?JSON.parse(root.dataset.boot):null;
if(bootConfig){configureAuth(bootConfig);showLogin();}
else api('/config').then(config=>{configureAuth(config);if(!current)showLogin();}).catch(()=>{showLogin();say('המרחב הפרטי אינו זמין כרגע.',true);});
// Embedded sessions only exist in memory, so this request would always return
// 401 on a fresh iframe. Standalone can quietly restore an existing cookie.
if(!embedded)refresh().catch(()=>{});

