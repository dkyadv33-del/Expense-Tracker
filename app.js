const SHEET_API_URL = 'https://script.google.com/macros/s/AKfycbx4J8AeXNpYXG0ekehEeQ9DH-TfFl2zKC9BAwIQTwW3B35gA1M12iUPoi1lLXbca73I/exec';
const STORAGE_KEY = 'mymoney_live_v2';
const APP_VERSION = '2027-01-02j'; /* cache-bust: index.html me app.js?v= isi se match kare (20270102j) */
const ACTIVE_TAB_KEY = 'mymoney_active_tab_v1';

const API_KEY_STORAGE = 'mymoney_api_key_v1';
const API_URL_STORAGE = 'mymoney_api_url_v1';
// Redeploy ke baad naya /exec URL mile to bina code change ke yahan se badal sakte ho:
// localStorage.setItem('mymoney_api_url_v1', 'https://script.google.com/macros/s/.../exec')
function getSheetApiUrl() {
  return (localStorage.getItem(API_URL_STORAGE) || '').trim() || SHEET_API_URL;
}

function getApiKey(forcePrompt = false) {
  let key = localStorage.getItem(API_KEY_STORAGE) || '';
  if (!key || forcePrompt) {
    key = (window.prompt('Enter MyMoney Secret Key:') || '').trim();
    if (key) localStorage.setItem(API_KEY_STORAGE, key);
  }
  return key;
}


/* Local (IST device) date — UTC toISOString raat ko pichli date de deta tha */
function localDateStr(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
function parseAmount(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').replace(/[₹,\s]/g, '').replace(/^(?:rs\.?|inr)/i, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}
function normTxType(v) {
  const s = String(v || '').trim().toLowerCase();
  return (s === 'credit' || s === 'cr' || s.startsWith('cred')) ? 'credit' : 'debit';
}
/* Auto-linked credit = card bill/EMI payment ka dusra side (bank debit pehle se hai) */
function isAutoLinkedCredit(t) {
  return !!t && normTxType(t.type) === 'credit' && t.source === 'Auto' && /bill paid|emi paid/i.test(t.merchant || '');
}
/* Internal transfer debit: bank -> card bill/EMI/loan. Kharcha pehle card spend me gin chuka,
   isliye monthly/today expense debit me dobara nahi ginte (Bill+EMI Paid card me alag dikhta hai). */
function isFutureTx(t){const k=txDateKey(t&&t.date);return !!k&&k>localDateStr();}
function isAdjustmentTx(t){return /manual adjustment|balance update/i.test(String((t&&t.category)||'')+' '+String((t&&t.merchant)||''));}
/* Due-reminder / statement alert transaction NAHI hai — sirf info hai ki bill bharna hai.
   Aisi wording baar-baar aati hai; entry ban gayi to har baar outstanding badh jata tha.
   Asli spend/payment wording pehle jeet ti hai, taaki asli transaction block na ho. */
function isDueReminderText(s){
  const low=String(s||'').toLowerCase();
  if(!low) return false;
  /* Statement me "last payment received" likha hota hai — wo statement hi hai, payment nahi */
  if(/(statement|total amount due|minimum amount due)/.test(low)&&!/(spent on|charged to|debited|payment successful|payment made)/.test(low)) return true;
  if(/(spent on|charged to|debited|withdrawn|purchase of|payment\s+(?:of\s+)?(?:rs\.?|inr|₹)?\s*[0-9,]*\s*(?:has\s+been\s+)?received|received\s+(?:rs\.?|inr|₹)?\s*[0-9,]+\s*(?:towards|against|for)|payment credited|payment successful|payment made|bill paid|emi paid|refund|cashback|credited)/.test(low)) return false;
  /* Asli late-fee/interest charge entry hai; lekin "pay by ... to avoid late fee" reminder hai */
  if(/(late fee|overdue charge|overdue fee|interest charge|finance charge)/.test(low)&&!/(due|pay by|please pay|kindly pay|reminder|overdue)/.test(low.replace(/overdue (charge|fee)/g,''))) return false;
  return /(statement.*(generated|ready|available)|e-statement|statement balance|\bstatement\b|total amount due|minimum amount due|minimum due|amount due|total due|bill.*generated|bill is ready|bill due|payment due|due date|due on|due by|pay by|please pay|kindly pay|payment reminder|bill reminder|due reminder|reminder[^.]{0,60}(pay|due|bill|emi)|emi due|upcoming emi|emi reminder|loan due|overdue)/.test(low);
}
function isDueReminderTx(t){
  return !!t&&normTxType(t.type)==='debit'&&isDueReminderText(String(t.merchant||'')+' '+String(t.category||''));
}
/* EMI paid amount is month, ID se match (naam ke pehle shabd se nahi), future payment nahi */
function emiPaidThisMonth(targets){
  const mk=getCurrentMonthKey();
  return state.transactions.filter(t=>normTxType(t.type)==='debit'&&!isDueReminderTx(t)&&normalizeMonthKey(t.date)===mk&&!isFutureTx(t)&&targets.includes(String(t.payTarget||'')))
    .reduce((sum,t)=>sum+parseAmount(t.amount),0);
}
function isInternalPayDebit(t) {
  return !!t && normTxType(t.type) === 'debit' && /^(card_bill|card_emi|loan):/.test(String(t.payTarget || ''));
}

// Official Indian Credit Card MITC / Key Fact Sheet rates (editable in app where applicable)
const CARD_RATES = {
  axis_flipkart: { monthlyRate: 3.60, annualLabel: '52.86% p.a.', madPct: 2, minMad: 100, emiRateAnnual: 16, gstPct: 18 },
  axis_neo:      { monthlyRate: 3.60, annualLabel: '52.86% p.a.', madPct: 2, minMad: 100, emiRateAnnual: 16, gstPct: 18 },
  axis_amaze:    { monthlyRate: 3.60, annualLabel: '52.86% p.a.', madPct: 2, minMad: 100, emiRateAnnual: 16, gstPct: 18 },
  onecard:       { monthlyRate: 3.75, annualLabel: '45.00% p.a.', madPct: 5, minMad: 100, emiRateAnnual: 16, gstPct: 18 },
  kotak_ledge:   { monthlyRate: 3.75, annualLabel: '45.00% p.a.', madPct: 1, minMad: 100, emiRateAnnual: 16, gstPct: 18 },
  idfc_swyp:     { monthlyRate: 3.85, annualLabel: '46.20% p.a.', madPct: 5, minMad: 100, emiRateAnnual: 16, gstPct: 18 },
  rbl:           { monthlyRate: 3.99, annualLabel: '47.88% p.a.', madPct: 5, minMad: 100, emiRateAnnual: 16, gstPct: 18 },
  roar:          { monthlyRate: 3.30, annualLabel: '39.60% p.a.', madPct: 5, minMad: 500, emiRateAnnual: 12, gstPct: 18 }
};

/* Late payment fee slabs — bank MITC/KFS se (23 Dec 2026 check), GST 18% alag.
   Ye sirf ESTIMATE hai jab 3 din se zyada overdue ho (RBI grace), due amount me NAHI judta.
   Bounce/ECS/penalty assumed kabhi nahi jodte — asli charge statement me aaye tabhi. */
const LATE_FEE_SLABS = {
  axis:    [[500,0],[5000,500],[10000,750],[50000,1200],[Infinity,1300]],
  onecard: [[250,0],[1000,250],[5000,500],[25000,1000],[Infinity,1250]],
  kotak:   [[100,0],[500,100],[1000,500],[5000,600],[10000,750],[25000,900],[50000,1100],[Infinity,1300]],
  slice:   [[100,0],[500,100],[1000,500],[5000,600],[10000,750],[25000,900],[50000,1100],[Infinity,1300]]
};
function lateFeeEstimate(issuer, amount, daysOverdue) {
  const amt = Math.max(0, Number(amount) || 0);
  if (!amt || !(daysOverdue > 3)) return null; /* 3 din grace — fee nahi lagta */
  let fee = null, label = '';
  if (LATE_FEE_SLABS[issuer]) {
    fee = LATE_FEE_SLABS[issuer].find(([lim]) => amt <= lim)[1];
    label = issuer === 'axis' ? 'Axis slab' : issuer === 'onecard' ? 'OneCard slab' : issuer === 'kotak' ? 'Kotak slab' : 'Slice slab';
  } else if (issuer === 'idfc_swyp') { fee = amt < 100 ? 0 : Math.min(3000, Math.max(100, amt * 0.15)); label = 'IDFC SWYP 15% (min ₹100, max ₹3,000)'; }
  else if (issuer === 'rbl') { fee = Math.min(1300, Math.max(5, amt * 0.125)); label = 'RBL 12.5% (max ₹1,300)'; }
  else if (issuer === 'slice_borrow') { fee = Math.min(500, amt * 0.30); label = 'Slice Borrow penal (₹500 ya EMI ka 30%, jo kam)'; }
  if (fee == null) return null;
  fee = Math.round(fee);
  return { fee, gst: Math.round(fee * 0.18), total: Math.round(fee * 1.18), label };
}
function issuerOfCard(cardId) {
  const id = String(cardId || '');
  if (id.startsWith('axis')) return 'axis';
  if (id === 'onecard') return 'onecard';
  if (id.startsWith('kotak')) return 'kotak';
  if (id === 'idfc_swyp') return 'idfc_swyp';
  if (id === 'rbl') return 'rbl';
  return null; /* ROAR/custom — slab confirm nahi, estimate nahi dikhayenge */
}
function paidMark(key) {
  const m = state.paidMarks && state.paidMarks[key];
  return (m && m.month === getCurrentMonthKey()) ? m : null;
}

const DEFAULT_BANKS = [
  { id: 'idfc_bank', name: 'IDFC FIRST Bank', color: '#991b1b', balance: 0 },
  { id: 'kotak_bank', name: 'Kotak Mahindra Bank', color: '#dc2626', balance: 0 },
  { id: 'sbi_bank', name: 'SBI', color: '#1d4ed8', balance: 38 },
  { id: 'dbs_bank', name: 'DBS Bank', color: '#111827', balance: 0 }
];

const DEFAULT_CARDS = [
  { id: 'axis_flipkart', name: 'Axis Flipkart', color: '#9d174d', limit: 17000, outstanding: 0, dueDate: '12th', statementDay: 22, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
  { id: 'axis_neo', name: 'Axis Neo', color: '#be185d', limit: 17000, outstanding: 0, dueDate: '15th', statementDay: 25, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
  { id: 'axis_amaze', name: 'Axis Amaze', color: '#7e22ce', limit: 17000, outstanding: 0, dueDate: '18th', statementDay: 28, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
  { id: 'onecard', name: 'OneCard', color: '#0f172a', limit: 25000, outstanding: 0, dueDate: '20th', statementDay: 22, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
  { id: 'kotak_ledge', name: 'Kotak Ledge', color: '#b91c1c', limit: 37500, outstanding: 0, dueDate: '22nd', statementDay: 2, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
  { id: 'idfc_swyp', name: 'IDFC FIRST SWYP', color: '#7f1d1d', limit: 25000, outstanding: 0, dueDate: '25th', statementDay: 5, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
  { id: 'rbl', name: 'RBL', color: '#1e3a8a', limit: 25000, outstanding: 0, dueDate: '5th', statementDay: 15, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
  { id: 'roar', name: 'ROAR', color: '#ea580c', limit: 25000, outstanding: 0, dueDate: '10th', statementDay: 20, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 12 }
];

const ACCOUNT_NAME_TO_ID = {
  'IDFC FIRST Bank': 'idfc_bank',
  'Kotak Mahindra Bank': 'kotak_bank',
  'DBS Bank': 'dbs_bank',
  'SBI': 'sbi_bank',
  'Axis Flipkart': 'axis_flipkart',
  'Axis Neo': 'axis_neo',
  'Axis Amaze': 'axis_amaze',
  'OneCard': 'onecard',
  'Kotak Ledge': 'kotak_ledge',
  'IDFC FIRST SWYP': 'idfc_swyp',
  'RBL': 'rbl',
  'ROAR': 'roar',
  'Slice Loan': 'slice_loan',
  'Personal Loan': 'personal_loan'
};

const VALID_TABS = ['overview', 'accounts', 'loans', 'parser', 'history', 'carloan', 'closed', 'paisediye', 'trip'];
const AXIS_SHARED_IDS = ['axis_flipkart', 'axis_neo', 'axis_amaze'];

let state = {
  activeTab: 'overview',
  activeKpi: null,
  activeUpcomingEmiId: null,
  groupFilter: 'all',
  accountFilter: 'all',
  monthFilter: 'current',
  typeFilter: 'all',
  search: '',
  sliceLimit: 28500,
  banks: JSON.parse(JSON.stringify(DEFAULT_BANKS)),
  cards: JSON.parse(JSON.stringify(DEFAULT_CARDS)),
  loans: [],
  transactions: [],
  carLoan: null,
  paidMarks: {}, /* {key:{month,amount,name,stmt}} — Paid button se mark, is month paid */
  paiseDiye: [], /* jinko paise diye — sirf record, kisi bank balance se auto-debit nahi */
  histSearch: '',
  histType: 'all',
  histPeriod: null,
  carLoanMonth: '',
  carLoanSettledBy: '',
  lastParseIsStatement: false
};

/* ---------------- Calculation Helpers (GST, EMI, MAD, Dates) ---------------- */

function getCardRule(cardId) {
  return CARD_RATES[cardId] || { monthlyRate: 3.60, annualLabel: '43.20% p.a.', madPct: 5, minMad: 100, emiRateAnnual: 16, gstPct: 18 };
}

function calcEmiSchedule(principal, annualRatePct, months) {
  const P = Math.max(0, Number(principal) || 0);
  const n = Math.max(1, parseInt(months, 10) || 1);
  const r = Math.max(0, Number(annualRatePct) || 0) / 12 / 100;
  let baseEmi = P / n;
  if (r > 0) {
    const pow = Math.pow(1 + r, n);
    baseEmi = P * r * pow / (pow - 1);
  }
  const firstMonthInterest = P * r;
  const firstMonthGst = firstMonthInterest * 0.18; /* bank EMI interest par IGST 18% ek line me lagata hai */
  const igst = firstMonthGst;
  const cgst = firstMonthGst / 2;
  const sgst = firstMonthGst / 2;

  let bal = P;
  let totalInterest = 0;
  for (let i = 0; i < n; i++) {
    const interest = bal * r;
    const prinPart = baseEmi - interest;
    totalInterest += interest;
    bal = Math.max(0, bal - prinPart);
  }
  const totalGst = totalInterest * 0.18;
  return {
    baseEmi,
    firstMonthInterest,
    firstMonthGst,
    igst,
    cgst,
    sgst,
    firstMonthTotalHit: baseEmi + firstMonthGst,
    totalInterest,
    totalGst,
    totalPayable: P + totalInterest + totalGst
  };
}

function calcMadAndInterest(cardId, totalBillDue, emiIncluded = 0, paidAmount = null, daysUnpaid = 30) {
  const rule = getCardRule(cardId);
  const bill = Math.max(0, Number(totalBillDue) || 0);
  const emi = Math.min(bill, Math.max(0, Number(emiIncluded) || 0));
  const retailPart = Math.max(0, bill - emi);

  let madRetail = Math.max(retailPart > 0 ? rule.minMad : 0, (retailPart * rule.madPct) / 100);
  if (madRetail > retailPart) madRetail = retailPart;
  const mad = Math.min(bill, Math.round((madRetail + emi) * 100) / 100);

  const paid = paidAmount === null || paidAmount === '' || Number.isNaN(Number(paidAmount))
    ? mad
    : Math.max(0, Number(paidAmount));

  const unpaid = Math.max(0, bill - paid);
  const days = Math.max(0, parseInt(daysUnpaid, 10) || 0);
  const annualNominal = rule.monthlyRate * 12; // Standard bank daily-balance formula: Amount * (monthly% * 12) * days / 365
  const interest = unpaid > 0 ? (unpaid * (annualNominal / 100) * days) / 365 : 0;
  const gst = interest * 0.18;
  const cgst = gst / 2;
  const sgst = gst / 2;
  return {
    rule,
    mad,
    paid,
    unpaid,
    interest,
    gst,
    cgst,
    sgst,
    nextBillEstimate: unpaid + interest + gst
  };
}


/* ---- Card EMI plans: ek card par kai EMI. Đeepak sirf Monthly EMI, Total
   Outstanding, Total Principal, Total Period aur Left Period dalta hai.
   Interest rate app khud calculate karta hai (EMI formula ulta: principal +
   monthly EMI + bache months se rate), IGST usi interest par 18%.
   Aggregates plans se bante hain taaki purana hisaab/sync na toote. ---- */
/* EMI formula ulta chalao: P, EMI, n se monthly rate (bisection). Rate na nikle
   (EMI x months principal se kam) to null — galat rate kabhi mat dikhao. */
function solveEmiRateAnnual(principal, monthlyEmi, months){
  const P=Number(principal)||0, emi=Number(monthlyEmi)||0, n=parseInt(months,10)||0;
  if(P<=0||emi<=0||n<=0) return null;
  if(emi*n < P-0.01) return null; /* kul EMI principal se bhi kam: rate mumkin nahi */
  if(Math.abs(emi*n-P)<=0.01) return 0;
  const emiAt=r=>r<=0?P/n:P*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1);
  let lo=0, hi=0.01;
  while(emiAt(hi)<emi && hi<10) hi*=2;
  if(emiAt(hi)<emi) return null;
  for(let i=0;i<80;i++){ const mid=(lo+hi)/2; if(emiAt(mid)<emi) lo=mid; else hi=mid; }
  return Math.round(((lo+hi)/2)*12*100*10000)/10000; /* nominal % p.a. (monthly x 12) */
}
function planMonthly(p, card){
  const stored=Number(p&&p.monthlyEmi)||0;
  if(stored>0) return stored;
  const prin=Number(p&&p.principal)||0, n=parseInt(p&&p.remMonths,10)||0;
  if(prin<=0||n<=0) return 0;
  const rate=Number(p.rateAnnual)||Number(card&&card.emiRateAnnual)||16;
  return round2(calcEmiSchedule(prin,rate,n).baseEmi);
}
/* Total Outstanding auto: Monthly EMI x Left Period (bank ko kul kitna dena bacha).
   Đeepak ko dalna nahi padta; purani stored value ignore/migrate ho jati hai. */
function planTotalOutstanding(p,card){
  const n=parseInt(p&&p.remMonths,10)||0;
  return round2(planMonthly(p,card)*Math.max(0,n));
}
/* Rate: pehle EMI/principal/months se auto-solve; EMI na ho to purana stored/card
   rate sirf fallback (monthly auto nikalne ke liye). Solve fail = rateError. */
function planRateInfo(p,card){
  const prin=Number(p&&p.principal)||0, n=parseInt(p&&p.remMonths,10)||0;
  const monthly=planMonthly(p,card);
  if(prin>0&&monthly>0&&n>0){
    const solved=solveEmiRateAnnual(prin,monthly,n);
    if(solved===null) return {rate:Number(p&&p.rateAnnual)||Number(card&&card.emiRateAnnual)||16,rateError:true,monthly};
    return {rate:solved,rateError:false,monthly};
  }
  return {rate:Number(p&&p.rateAnnual)||Number(card&&card.emiRateAnnual)||16,rateError:false,monthly};
}
/* Har plan ka is cycle ka breakdown: principal hissa + interest + IGST.
   Interest auto-solved rate se, IGST = interest ka 18% (ek line). */
function planBreakdown(p,card){
  const prin=Number(p&&p.principal)||0, n=parseInt(p&&p.remMonths,10)||0;
  const info=planRateInfo(p,card), monthly=info.monthly;
  let interest;
  if(info.rateError){
    /* Principal EMI x Left se zyada = asal principal nahi (remaining balance lagta hai).
       Rate solve mumkin nahi, par IGST/Total Due purane rate se chale, 0 na ho. */
    interest=round2(prin*((info.rate||16)/12/100));
  }else{
    interest=round2(prin*((info.rate||0)/12/100));
  }
  const igst=round2(interest*0.18);
  const principalPart=round2(Math.max(0,monthly-interest));
  return {monthly,interest,igst,igstOverride:false,principalPart,
    totalHit:round2(monthly+igst),rate:info.rate,rateError:info.rateError};
}
/* Card ke saare plans ka is billing cycle ka EMI hissa (installment + IGST) */
function cardEmiCycle(card){
  const plans=normalizeEmiPlans(card).filter(p=>(Number(p.principal)||0)>0||planMonthly(p,card)>0);
  const parts=plans.map(p=>({plan:p,...planBreakdown(p,card)}));
  return {parts,
    monthly:round2(parts.reduce((s,x)=>s+x.monthly,0)),
    interest:round2(parts.reduce((s,x)=>s+x.interest,0)),
    igst:round2(parts.reduce((s,x)=>s+x.igst,0)),
    principalPart:round2(parts.reduce((s,x)=>s+x.principalPart,0)),
    totalHit:round2(parts.reduce((s,x)=>s+x.totalHit,0))};
}
/* Asal principal ka andaza: EMI aur bache months ko purane rate par discount karke.
   Sirf suggestion hai, value khud nahi badalti. */
function suggestedPrincipal(p,card){
  const n=parseInt(p&&p.remMonths,10)||0, monthly=planMonthly(p,card);
  const rate=Number(p&&p.rateAnnual)||Number(card&&card.emiRateAnnual)||16;
  if(monthly<=0||n<=0) return 0;
  const r=rate/12/100;
  return round2(r>0?monthly*(1-Math.pow(1+r,-n))/r:monthly*n);
}
function planRemainingPayable(p,card){
  const prin=Number(p&&p.principal)||0, n=parseInt(p&&p.remMonths,10)||0;
  if(prin<=0) return 0;
  if(n<=0) return round2(prin);
  const info=planRateInfo(p,card);
  const mo=info.monthly;
  if(info.rateError) return round2(Math.max(prin,mo*n));
  const sch=calcEmiSchedule(prin,info.rate||0,n);
  /* Bacha payable = EMI x months + aane wale interest par IGST */
  return round2(Math.max(prin, mo*n) + sch.totalGst);
}
function normalizeEmiPlans(card){
  if(!card) return [];
  let plans=Array.isArray(card.emiPlans)?card.emiPlans.filter(p=>p&&typeof p==='object'):[];
  plans=plans.map((p,i)=>({id:String(p.id||('plan'+(i+1))),name:String(p.name||('EMI '+(i+1))),
    principal:Math.max(0,parseAmount(p.principal)),monthlyEmi:Math.max(0,parseAmount(p.monthlyEmi)),igstMonthly:Math.max(0,parseAmount(p.igstMonthly)),
    totalOutstanding:Math.max(0,parseAmount(p.totalOutstanding)),
    totalMonths:Math.max(0,parseInt(p.totalMonths,10)||0),remMonths:Math.max(0,parseInt(p.remMonths,10)||0),
    rateAnnual:Number(p.rateAnnual)||Number(card.emiRateAnnual)||16}));
  plans.forEach(p=>{ const info=planRateInfo(p,card); if(info.rate!==null&&!info.rateError) p.rateAnnual=info.rate; p.totalOutstanding=planTotalOutstanding(p,card); });
  if(!plans.length && ((Number(card.emiOutstanding)||0)>0||(Number(card.emiMonthly)||0)>0)){
    plans=[{id:'plan1',name:'EMI 1',principal:Math.max(0,Number(card.emiOutstanding)||0),
      monthlyEmi:Math.max(0,Number(card.emiMonthly)||0),totalOutstanding:0,totalMonths:Number(card.emiTotalMonths)||0,
      remMonths:Number(card.emiRemMonths)||0,rateAnnual:Number(card.emiRateAnnual)||16}];
    const info=planRateInfo(plans[0],card); if(info.rate!==null) plans[0].rateAnnual=info.rate; plans[0].totalOutstanding=planTotalOutstanding(plans[0],card);
  }
  card.emiPlans=plans;
  syncCardEmiAggregates(card);
  return plans;
}
function syncCardEmiAggregates(card){
  const plans=Array.isArray(card.emiPlans)?card.emiPlans:[];
  if(!plans.length) return; /* plan nahi to purane aggregate chhedo mat */
  card.emiOutstanding=round2(plans.reduce((s,p)=>s+(Number(p.principal)||0),0));
  card.emiMonthly=round2(plans.reduce((s,p)=>s+planMonthly(p,card),0));
  card.emiRemMonths=Math.max(0,...plans.map(p=>parseInt(p.remMonths,10)||0));
  card.emiTotalMonths=Math.max(0,...plans.map(p=>parseInt(p.totalMonths,10)||0));
}
function cardEmiRemainingPayable(card){
  return round2(normalizeEmiPlans(card).reduce((s,p)=>s+planRemainingPayable(p,card),0));
}
/* EMI payment plans me ghatao (specific plan ho to wahi, warna FIFO).
   direction -1 = reverse (delete/edit). Principal monthly EMI se zyada nahi ghatta
   ek payment me jab tak amount bada na ho (foreclosure me pura ghat sakta hai). */
function applyEmiPaymentToPlans(card,amt,direction,planId){
  const plans=normalizeEmiPlans(card);
  if(!plans.length){ card.emiOutstanding=Math.max(0,round2((Number(card.emiOutstanding)||0)-amt*direction)); return; }
  let left=amt;
  const order=planId?plans.filter(p=>p.id===planId):plans;
  const targets=order.length?order:plans;
  for(const p of targets){
    if(left<=0.004) break;
    const bd=planBreakdown(p,card);
    if(direction>0){
      const fullEmi=bd.monthly>0&&left>=bd.monthly*0.9;
      const cut=Math.min(left>bd.monthly*1.5?left:bd.principalPart,Number(p.principal)||0);
      p.principal=round2(p.principal-cut); left=round2(left-Math.min(left,bd.monthly||left));
      if(fullEmi&&p.remMonths>0) p.remMonths=Math.max(0,p.remMonths-1);
    }else{
      p.principal=round2((Number(p.principal)||0)+Math.min(left,bd.principalPart||left)); left=0;
      p.remMonths=(parseInt(p.remMonths,10)||0)+1;
    }
  }
  plans.forEach(p=>{ p.totalOutstanding=planTotalOutstanding(p,card); });
  syncCardEmiAggregates(card);
}

function getDaysUntilDueDay(dueDateStr) {
  if (!dueDateStr) return null;
  const match = String(dueDateStr).match(/\d{1,2}/);
  if (!match) return null;
  const dueDay = parseInt(match[0], 10);
  if (dueDay < 1 || dueDay > 31) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  let candidate = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, daysInThisMonth));

  if (candidate < today) {
    const daysInNextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
    candidate = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(dueDay, daysInNextMonth));
  }
  const diffDays = Math.round((candidate - today) / (1000 * 60 * 60 * 24));
  return {
    dueDay,
    diffDays,
    label: candidate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  };
}


/* Credit card billing cycle (India): statement date par cycle close hota hai,
   uske baad ka kharcha NEXT cycle me jata hai. Due date statement ke ~18-25 din baad,
   interest-free period 20-50 din (pichla bill pura bhara ho tabhi). */
function dayNum(v){const m=String(v||'').match(/\d{1,2}/);const n=m?parseInt(m[0],10):0;return n>=1&&n<=31?n:0;}
function dateOnDay(y,m,day){return new Date(y,m,Math.min(day,new Date(y,m+1,0).getDate()));}
function fmtD(d){return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'});}
function getBillingCycle(card, now=new Date()){
  const dueDay=dayNum(card.dueDay||card.dueDate)||1;
  let stmtDay=dayNum(card.statementDay);
  if(!stmtDay){stmtDay=dueDay-20; if(stmtDay<1)stmtDay+=30;}
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  let lastStmt=dateOnDay(today.getFullYear(),today.getMonth(),stmtDay);
  if(lastStmt>today) lastStmt=dateOnDay(today.getFullYear(),today.getMonth()-1,stmtDay);
  const nextStmt=dateOnDay(lastStmt.getFullYear(),lastStmt.getMonth()+1,stmtDay);
  const prevStmt=dateOnDay(lastStmt.getFullYear(),lastStmt.getMonth()-1,stmtDay);
  let due=dateOnDay(lastStmt.getFullYear(),lastStmt.getMonth(),dueDay);
  if(due<=lastStmt) due=dateOnDay(lastStmt.getFullYear(),lastStmt.getMonth()+1,dueDay);
  /* DMY (22-12-2026) dates bhi chalein — txDateKey dono format samajhta hai */
  const txDate=t=>{const k=txDateKey(t.date);if(!k)return null;const d=new Date(k+'T00:00:00');return isNaN(d)?null:d;};
  const inRange=(t,a,b)=>{const d=txDate(t);return d&&d>=a&&d<b;}; /* statement tarikh ka kharcha next bill me (OneCard 22 ko use -> 22 Jan bill) */
  const spends=state.transactions.filter(t=>t.accountId===card.id&&normTxType(t.type)==='debit'&&!t.payTarget&&!isDueReminderTx(t));
  const billedSpend=spends.filter(t=>inRange(t,prevStmt,lastStmt)).reduce((x,t)=>x+parseAmount(t.amount),0);
  const currentSpend=spends.filter(t=>{const d=txDate(t);return d&&d>=lastStmt&&d<nextStmt&&d<=today;}).reduce((x,t)=>x+parseAmount(t.amount),0);
  /* Payment window: (lastStmt, due] — future-dated payment nahi ginta.
     Due nikal gaya ho to late payment next statement tak is bill me ginta hai. */
  const payUpper=due<today?(today<nextStmt?today:nextStmt):due;
  const inPayWindow=t=>{const d=txDate(t);return d&&d>lastStmt&&d<=payUpper&&d<=today;};
  const payDebits=state.transactions.filter(t=>inPayWindow(t)&&normTxType(t.type)==='debit'&&!isDueReminderTx(t)&&t.payTarget==='card_bill:'+card.id);
  const cardCredits=state.transactions.filter(t=>inPayWindow(t)&&t.accountId===card.id&&normTxType(t.type)==='credit');
  /* Double-count fix: ek hi payment ke dono side (bank debit payTarget + auto credit)
     sirf EK baar gino. Amount+date match wala credit duplicate hai; alag credit
     (cash/refund payment) alag se ginta hai. */
  const unmatched=[...payDebits];
  let paidAfterStmt=payDebits.reduce((x,t)=>x+parseAmount(t.amount),0);
  cardCredits.forEach(c=>{
    const cd=txDate(c);
    const idx=unmatched.findIndex(p=>Math.abs(parseAmount(p.amount)-parseAmount(c.amount))<1&&Math.abs(txDate(p)-cd)<=3*86400000);
    if(idx>=0){unmatched.splice(idx,1);return;}
    paidAfterStmt+=parseAmount(c.amount);
  });
  const outstanding=Math.max(0,parseAmount(card.outstanding));
  const hasTx=billedSpend>0||currentSpend>0;
  const txBilledDue=Math.max(0,billedSpend-paidAfterStmt);
  /* Outstanding me current cycle spend bhi hota hai; bacha hua hissa billed/carryover hai.
     Sirf current-cycle tx ho tab bhi purana billed due zero nahi hoga. */
  const impliedBilledDue=Math.max(0,outstanding-currentSpend);
  let billedDue=hasTx?Math.max(txBilledDue,impliedBilledDue):outstanding;
  const billMark=state.paidMarks&&state.paidMarks['bill:'+card.id];
  const billMarkedPaid=!!(billMark&&billMark.stmt===localDateStr(lastStmt));
  if(billMarkedPaid) billedDue=0; /* Paid button se mark — is statement ka bill paid */
  return {stmtDay,dueDay,lastStmt,nextStmt,due,billedSpend,currentSpend,paidAfterStmt,billedDue,billMarkedPaid,hasTx,outstanding,
    dueInDays:Math.round((due-today)/86400000),
    cycleLabel:`${fmtD(lastStmt)} – ${fmtD(new Date(nextStmt.getTime()-86400000))} • bill ${fmtD(nextStmt)}`,
    billedLabel:`${fmtD(prevStmt)} – ${fmtD(new Date(lastStmt.getTime()-86400000))}`};
}
function billingHtml(c){
  const b=getBillingCycle(c);
  /* Total Due billing date ke hisaab se: Current Outstanding (statement bill)
     + is cycle ki EMI installment(s) + EMI interest par IGST. */
  const emiCycle=cardEmiCycle(c);
  const totalDue=round2(b.billedDue+emiCycle.totalHit);
  const dueTxt=totalDue<=0?'Paid \u2713 \u2014 koi bill due nahi':b.dueInDays<0?`${Math.abs(b.dueInDays)} din overdue`:b.dueInDays===0?'AAJ due hai':`${b.dueInDays} din me due`;
  const emiPrin=Number(c.emiOutstanding)||0;
  const totalOut=round2(b.outstanding+emiPrin);
  /* Minimum Due: EMI installment+IGST pura + retail billed ka MAD% (bank rule) */
  const minDue=totalDue>0?round2(Math.min(totalDue, emiCycle.totalHit + (b.billedDue>0?calcMadAndInterest(c.id,b.billedDue,0).mad:0))):0;
  const payBtn=(kind,label,amt,cls)=>amt>0.004?`<button type="button" data-pay-card="${escapeHtml(c.id)}" data-pay-kind="${kind}" data-pay-amt="${round2(amt)}" data-pay-name="${escapeHtml(c.name)}" class="text-[10px] font-bold text-white ${cls} px-2 py-1.5 rounded-lg flex-1">${label}<br>${formatINR(amt)}</button>`:'';
  const emiRows=emiCycle.parts.map(x=>`<div class="flex justify-between text-slate-600"><span>${escapeHtml(x.plan.name||'EMI')} installment (principal ${formatINR(x.principalPart)} + interest ${formatINR(x.interest)}${x.rateError?' ⚠ rate check karo: EMI x months principal se kam':` @ ${Number(x.rate).toFixed(2)}% p.a. auto`})</span><strong class="text-slate-800">${formatINR(x.monthly)}</strong></div>
    <div class="flex justify-between text-slate-600"><span>${escapeHtml(x.plan.name||'EMI')} IGST 18% (interest par)</span><strong class="text-slate-800">${formatINR(x.igst)}</strong></div>`).join('');
  return `<div class="bg-indigo-50/70 border border-indigo-100 rounded-xl px-2.5 py-2 text-[11px] space-y-1">
    <div class="flex justify-between"><span class="text-indigo-900 font-semibold">\u{1F9FE} Current Outstanding / Billed (${b.billedLabel})</span><strong class="text-rose-700">${formatINR(b.billedDue)}</strong></div>
    ${emiRows}
    <div class="flex justify-between border-t border-indigo-200 pt-1"><span class="text-indigo-900 font-bold">Total Due (bill + EMI + IGST)</span><strong class="text-rose-700">${formatINR(totalDue)}</strong></div>
    <div class="flex justify-between"><span class="text-slate-600">Due ${fmtD(b.due)} \u2022 ${dueTxt}</span><span class="text-slate-500">Stmt ${b.stmtDay} tarikh</span></div>
    <div class="flex justify-between"><span class="text-slate-600">Next cycle (${b.cycleLabel})</span><strong class="text-indigo-700">${formatINR(b.currentSpend)}</strong></div>
    <div class="flex justify-between"><span class="text-slate-600">Total Outstanding (bill + EMI principal)</span><strong class="text-slate-800">${formatINR(totalOut)}</strong></div>
    ${b.billedDue>0&&b.dueInDays<-3&&lateFeeEstimate(issuerOfCard(c.id),b.billedDue,-b.dueInDays)?`<p class="text-[10px] text-rose-700">Late fee ~${formatINR(lateFeeEstimate(issuerOfCard(c.id),b.billedDue,-b.dueInDays).total)} lag sakta hai (${lateFeeEstimate(issuerOfCard(c.id),b.billedDue,-b.dueInDays).label} + GST) \u2014 due me nahi juda hai.</p>`:''}
    <p class="text-[10px] text-slate-400">Statement tarikh ka kharcha next bill me aayega. Paid chuno \u2014 entry banegi, bank chun kar save karna hai.</p>
    ${b.billMarkedPaid?`<button type="button" data-unmark-paid="bill:${escapeHtml(c.id)}" class="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg">Paid \u2713 (undo)</button>`
      :`<div class="flex gap-1.5">${payBtn('total','Total Outstanding',totalOut,'bg-indigo-600 hover:bg-indigo-700')}${payBtn('current','Current Due (Total Due)',totalDue,'bg-emerald-600 hover:bg-emerald-700')}${payBtn('minimum','Minimum Due',minDue,'bg-amber-600 hover:bg-amber-700')}</div>`}</div>`;
}

function getOverdueInfo(dueDateStr, matchNames, targets, dueAmount) {
  const m = String(dueDateStr || '').match(/\d{1,2}/); if (!m) return null;
  const dueDay = parseInt(m[0], 10); const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()));
  if (due >= today) return null;
  const mk = getCurrentMonthKey();
  if (targets && targets.length) {
    const paid = emiPaidThisMonth(targets);
    if (dueAmount > 0 && paid >= dueAmount - 0.5) return null;
    if (paid > 0 && !(dueAmount > 0)) return null;
  } else {
    const paidThisMonth = state.transactions.some(t => normTxType(t.type) === 'debit' && !isDueReminderTx(t) && normalizeMonthKey(t.date) === mk && !isFutureTx(t) &&
      (/emi|loan/i.test(`${t.merchant} ${t.category}`) || String(t.payTarget || '').startsWith('loan:') || String(t.payTarget || '').startsWith('card_emi:')) &&
      (!matchNames || matchNames.some(n => `${t.merchant}`.toLowerCase().includes(String(n).toLowerCase()))));
    if (paidThisMonth) return null;
  }
  const days = Math.round((today - due) / 86400000);
  /* Sab paid month me assumed charges nahi: actual bounce/ECS sirf history me dikhega, current due me nahi */
  return { days, bounce: 0, ecs: 0, total: 0 };
}
function getUpcomingEmis() {
  const items = [];

  // Combine ALL Slice Borrows into a single combined EMI row
  const sliceLoans = state.loans.filter(l => l.provider === 'Slice' && !isClosedLoan(l) && ((Number(l.emi) || 0) > 0 || (Number(l.outstanding) || 0) > 0));
  if (sliceLoans.length > 0) {
    const combinedEmi = sliceLoans.reduce((s, l) => s + (Number(l.emi) || 0), 0);
    const soonest = sliceLoans
      .map(l => ({ dueDate: l.dueDate || 'Not set', dueInfo: getDaysUntilDueDay(l.dueDate) }))
      .sort((a, b) => (a.dueInfo ? a.dueInfo.diffDays : 999) - (b.dueInfo ? b.dueInfo.diffDays : 999))[0];
    items.push({
      id: 'slice_combined',
      name: sliceLoans.length > 1 ? `Slice Borrow (${sliceLoans.length} combined)` : (sliceLoans[0].name || 'Slice Borrow'),
      provider: 'Slice (Combined)',
      amount: combinedEmi,
      gstEstimate: 0,
      totalHit: combinedEmi,
      dueDate: soonest ? soonest.dueDate : 'Not set',
      dueInfo: soonest ? soonest.dueInfo : null,
      remainingPrincipal: sliceLoans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0),
      totalMonths: Math.max(...sliceLoans.map(l => Number(l.totalMonths) || 0)),
      remMonths: Math.max(...sliceLoans.map(l => Number(l.remMonths) || 0)),
      monthlyInterestEst: 0,
      rateAnnual: 0,
      subItems: sliceLoans,
      targets: sliceLoans.map(l => `loan:${l.id}`),
      issuer: 'slice_borrow',
      source: 'slice'
    });
  }

  // Separate rows for non-Slice Loans (Personal Loan, Card EMI, Other App)
  state.loans.filter(l => l.provider !== 'Slice' && !isClosedLoan(l)).forEach(l => {
    const emiAmt = Number(l.emi) || 0;
    if (emiAmt <= 0 && (Number(l.outstanding) || 0) <= 0) return;
    const dueInfo = getDaysUntilDueDay(l.dueDate);
    items.push({
      id: l.id,
      name: l.name,
      provider: l.provider || 'Loan',
      amount: emiAmt,
      gstEstimate: 0,
      totalHit: emiAmt,
      dueDate: l.dueDate || 'Not set',
      dueInfo,
      remainingPrincipal: Number(l.outstanding) || 0,
      totalMonths: Number(l.totalMonths) || 0,
      remMonths: Number(l.remMonths) || 0,
      monthlyInterestEst: 0,
      rateAnnual: 0,
      targets: [`loan:${l.id}`],
      issuer: null,
      source: 'loan'
    });
  });

  // Credit Card EMIs — har plan alag row (ek card par 2+ EMI)
  state.cards.forEach(c => {
    const plans=normalizeEmiPlans(c).filter(p=>(Number(p.principal)||0)>0||planMonthly(p,c)>0);
    plans.forEach(p=>{
      const bd=planBreakdown(p,c); const rate=bd.rate||0;
      const mo=bd.monthly;
      const monthlyInterestEst=bd.interest;
      const gstEst=bd.igst;
      items.push({
        id:`${c.id}:${p.id}`, cardId:c.id, planId:p.id,
        name:`${c.name} ${p.name||'EMI'}`,
        provider:'Card EMI', amount:mo, gstEstimate:gstEst, totalHit:mo+gstEst,
        dueDate:c.dueDate||'Not set', dueInfo:getDaysUntilDueDay(c.dueDate),
        remainingPrincipal:Number(p.principal)||0,
        remainingPayable:planRemainingPayable(p,c),
        totalMonths:Number(p.totalMonths)||0, remMonths:Number(p.remMonths)||0,
        monthlyInterestEst, principalPart:bd.principalPart, igstOverride:false, rateAnnual:rate, rateError:bd.rateError,
        targets:[`card_emi:${c.id}:${p.id}`], issuer:issuerOfCard(c.id), source:'card'
      });
    });
  });

  items.forEach(e => {
    /* Is month paid (ID match) to upcoming/alert/left me bacha hua hi dikhega — paid EMI due nahi */
    e.paidThisMonth = emiPaidThisMonth(e.targets || []);
    const mk = paidMark('emi:' + e.id);
    e.markedPaid = !!mk;
    if (mk) e.paidThisMonth += parseAmount(mk.amount); /* Paid button mark — bina bounce/charge ke paid */
    e.remainingThisMonth = Math.max(0, round2(e.totalHit - e.paidThisMonth));
    const od = e.remainingThisMonth > 0.5 ? getOverdueInfo(e.dueDate, [e.name], e.targets, e.totalHit) : null;
    if (od) { e.overdue = od; }
  });
  return items.sort((a, b) => {
    /* Overdue sabse pehle (zyada din overdue upar), phir due date order */
    const oa = a.overdue ? a.overdue.days : -1;
    const ob = b.overdue ? b.overdue.days : -1;
    if (oa !== ob) return ob - oa;
    const da = a.dueInfo ? a.dueInfo.diffDays : 999;
    const db = b.dueInfo ? b.dueInfo.diffDays : 999;
    return da - db;
  });
}

/* ---------------- Storage & Utility Helpers ---------------- */

function normalizeStateData(p) {
  if (!p || typeof p !== 'object') return null;
  const numFields = (o, fields) => { fields.forEach(f => { if (o[f] != null) o[f] = parseAmount(o[f]); }); return o; };
  const clean = (arr, fields) => Array.isArray(arr) ? arr.filter(x => x && typeof x === 'object').map(x => numFields({ ...x }, fields)) : undefined;
  return {
    banks: clean(p.banks, ['balance']),
    cards: (clean(p.cards, ['limit','outstanding','emiOutstanding','emiMonthly','emiTotalMonths','emiRemMonths'])||[]).map(c=>{if(Array.isArray(c.emiPlans))c.emiPlans=c.emiPlans.filter(x=>x&&typeof x==='object').map(x=>({...x,principal:parseAmount(x.principal),monthlyEmi:parseAmount(x.monthlyEmi),igstMonthly:parseAmount(x.igstMonthly),totalOutstanding:parseAmount(x.totalOutstanding)}));return c;}),
    loans: clean(p.loans, ['outstanding','emi','totalMonths','remMonths','totalPaid']),
    transactions: Array.isArray(p.transactions) ? p.transactions.filter(t => t && typeof t === 'object').map(t => ({ ...t, type: normTxType(t.type), amount: Math.abs(parseAmount(t.amount)) })) : undefined,
    paidMarks: (p.paidMarks && typeof p.paidMarks === 'object' && !Array.isArray(p.paidMarks)) ? p.paidMarks : undefined,
    paiseDiye: Array.isArray(p.paiseDiye) ? p.paiseDiye.filter(x => x && typeof x === 'object').map(x => ({
      id: String(x.id || ('pd_' + Math.random().toString(36).slice(2, 10))),
      date: txDateKey(x.date) || localDateStr(),
      name: String(x.name || '').trim(),
      purpose: String(x.purpose || '').trim(),
      amount: Math.abs(parseAmount(x.amount)),
      method: ['upi', 'card'].includes(String(x.method || '').toLowerCase()) ? String(x.method).toLowerCase() : 'cash',
      accountId: String(x.accountId || ''),
      txId: x.txId ? String(x.txId) : null,
      repayments: Array.isArray(x.repayments) ? x.repayments.filter(v => v && typeof v === 'object').map(v => ({
        id: String(v.id || ('pdr_' + Math.random().toString(36).slice(2, 10))),
        date: txDateKey(v.date) || localDateStr(),
        amount: Math.abs(parseAmount(v.amount)),
        method: ['upi', 'card'].includes(String(v.method || '').toLowerCase()) ? String(v.method).toLowerCase() : 'cash',
        accountId: String(v.accountId || ''),
        txId: v.txId ? String(v.txId) : null,
        name: String(v.name || x.name || ''),
        createdAt: Number(v.createdAt) || 0
      })).filter(v => v.amount > 0) : [],
      createdAt: Number(x.createdAt) || 0
    })).filter(x => x.name && x.amount > 0) : undefined,
    sliceLimit: p.sliceLimit, carLoan: (p.carLoan && typeof p.carLoan === 'object') ? p.carLoan : (p.carLoan === null ? null : undefined)
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      let p;
      try { p = normalizeStateData(JSON.parse(raw)); } catch (e) {
        try { localStorage.setItem(STORAGE_KEY + '_corrupt_backup', raw); } catch (e2) {}
        return;
      }
      if (!p) return;
      if (Array.isArray(p.banks)) state.banks = p.banks; /* khaali list bhi valid hai — defaults wapas nahi aayenge */
      if (Array.isArray(p.cards)) { /* saare card remove kiye to khaali hi rahega */
        state.cards = p.cards.map(c => {
          const card={...c,
            emiRateAnnual: c.emiRateAnnual != null && c.emiRateAnnual !== '' ? Number(c.emiRateAnnual) : getCardRule(c.id).emiRateAnnual,
            statementDay: Number(c.statementDay) || (DEFAULT_CARDS.find(d=>d.id===c.id)||{}).statementDay || 0};
          if(card.id==='onecard' && card.statementDay===30) card.statementDay=22; /* 22 ko use -> bill 22 Jan */
          normalizeEmiPlans(card);
          return card;
        });
      }
      if (Array.isArray(p.loans)) state.loans = p.loans;
      if (Array.isArray(p.transactions)) state.transactions = p.transactions;
      if (Number(p.sliceLimit) > 0) state.sliceLimit = Number(p.sliceLimit);
      if (p.carLoan !== undefined) state.carLoan = p.carLoan;
      if (p.paidMarks) state.paidMarks = p.paidMarks;
      if (Array.isArray(p.paiseDiye)) state.paiseDiye = p.paiseDiye;
      if (p.carLoanSettledBy) state.carLoanSettledBy = p.carLoanSettledBy;
      if (fixKnownCardSpendMisclassification()) saveState();
    }
  } catch (e) {}
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      sliceLimit: state.sliceLimit,
      banks: state.banks,
      cards: state.cards,
      loans: state.loans,
      transactions: state.transactions,
      carLoan: state.carLoan,
      paidMarks: state.paidMarks,
      paiseDiye: state.paiseDiye,
      carLoanSettledBy: state.carLoanSettledBy
    }));
  } catch (e) { try { showToast('Local save fail — storage full ho sakta hai. Export kar lo.'); } catch (e2) {} }
}

function getSavedTab() {
  const hash = (window.location.hash || '').replace('#', '').trim();
  if (VALID_TABS.includes(hash)) return hash;
  try {
    const saved = localStorage.getItem(ACTIVE_TAB_KEY);
    if (VALID_TABS.includes(saved)) return saved;
  } catch (e) {}
  return 'overview';
}

function formatINR(num) {
  return '₹' + Math.round(Number(num) || 0).toLocaleString('en-IN');
}

function formatINRDec(num) {
  return '₹' + (Number(num) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function hideToast() {
  const t = document.getElementById('toast');
  if (!t) return;
  t.classList.add('hidden'); t.classList.remove('flex');
  clearTimeout(window._toastTimer);
}
/* Popup/toast: success par khud band, error par wajah + band karne ka button.
   flex+hidden dono class ek saath rehne se toast atka rehta tha — ab toggle sahi hai. */
function showToast(msg, opts = {}) {
  const t = document.getElementById('toast');
  if (!t) return;
  const isErr = !!opts.error || /fail|galat|nahi|required|wrong|error/i.test(String(msg));
  document.getElementById('toastMsg').textContent = msg;
  const closeBtn = document.getElementById('toastClose');
  if (closeBtn) closeBtn.classList.toggle('hidden', !isErr);
  t.classList.remove('hidden'); t.classList.add('flex');
  clearTimeout(window._toastTimer);
  /* Error thodi der zyada dikhe taaki wajah padh sake, phir khud band */
  window._toastTimer = setTimeout(hideToast, isErr ? 6000 : 2600);
}

document.addEventListener('click', e => {
  if (e.target.closest && e.target.closest('#toastClose')) hideToast();
});
/* Mouse pointer follow glow (Đeepak): halka gradient pointer ke peeche smooth
   chale. transform se, rAF sirf jab pointer hile, pointer-events none —
   click me rukawat bilkul nahi. Touch par bhi halka chalega, reduced-motion
   par band. Page hidden ho to loop ruk jata hai. */
(function initPointerGlow(){
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const glow = document.getElementById('pointerGlow');
  if (!glow) return;
  let tx = -400, ty = -400, x = tx, y = ty, raf = 0, lastMove = 0;
  function loop(t){
    raf = 0;
    if (document.hidden) return;
    x += (tx - x) * 0.12; y += (ty - y) * 0.12;
    glow.style.transform = `translate3d(${x - 180}px, ${y - 180}px, 0)`;
    /* Pointer ruk jaye aur glow pahunch jaye to loop band — freeze nahi */
    if (Math.abs(tx - x) > 0.5 || Math.abs(ty - y) > 0.5 || t - lastMove < 120) {
      raf = requestAnimationFrame(loop);
    }
  }
  document.addEventListener('pointermove', e => {
    tx = e.clientX; ty = e.clientY; lastMove = performance.now();
    glow.style.opacity = '1';
    if (!raf && !document.hidden) raf = requestAnimationFrame(loop);
  }, { passive: true });
  document.addEventListener('pointerleave', () => { glow.style.opacity = '0'; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
  });
})();
function getAllAccountsList() {
  const list = [];
  state.banks.forEach(b => list.push({ id: b.id, name: b.name, group: 'bank', color: b.color }));
  state.cards.forEach(c => list.push({ id: c.id, name: c.name, group: 'card', color: c.color }));
  list.push({ id: 'slice_loan', name: 'Slice Borrow', group: 'loan', color: '#6d28d9' });
  const hasOtherLoans = state.loans.some(l => l.provider !== 'Slice');
  if (hasOtherLoans || state.accountFilter === 'personal_loan') {
    list.push({ id: 'personal_loan', name: 'Personal / Other Loans', group: 'loan', color: '#0f766e' });
  }
  return list;
}

function getAccountInfo(id) {
  const found = getAllAccountsList().find(a => a.id === id);
  if (found) return found;
  const tx = state.transactions.find(t => t.accountId === id && t.accountName);
  return { id: id || 'other', name: (tx && tx.accountName) || id || 'Other', group: 'bank', color: '#64748b' };
}

function sharedGroupOf(c){
  if(!c) return '';
  const g=String(c.sharedGroup||'').trim();
  if(g) return g;
  return AXIS_SHARED_IDS.includes(c.id)?'Axis':'';
}
function isAxisShared(c){ return !!sharedGroupOf(c); } /* naam purana, ab har shared group */
function sharedGroupCards(c){ const g=sharedGroupOf(c); return g?state.cards.filter(x=>sharedGroupOf(x).toLowerCase()===g.toLowerCase()):[c]; }
function getSharedLimit(c){ const cards=sharedGroupCards(c); return cards.length?Math.max(...cards.map(x=>Number(x.limit)||0)):0; }
function getSharedUsed(c,excludeId=null,overrideUsed=0){
  return sharedGroupCards(c).reduce((sum,x)=>{
    if(x.id===excludeId) return sum+overrideUsed;
    return sum+(Number(x.outstanding)||0)+(Number(x.emiOutstanding)||0);
  },0);
}
function getAxisSharedLimit(){ const c=state.cards.find(x=>sharedGroupOf(x)==='Axis'); return c?getSharedLimit(c):0; }
function getAxisSharedUsed(excludeId=null,overrideUsed=0){ const c=state.cards.find(x=>sharedGroupOf(x)==='Axis'); return c?getSharedUsed(c,excludeId,overrideUsed):0; }
function getCardAvailable(c) {
  if (isAxisShared(c)) return Math.max(0, getSharedLimit(c) - getSharedUsed(c));
  return Math.max(0, (Number(c.limit) || 0) - (Number(c.outstanding) || 0) - (Number(c.emiOutstanding) || 0));
}
function getTotalCardAvailable() {
  const seen=new Set(); let total=0;
  state.cards.forEach(c=>{
    const g=sharedGroupOf(c).toLowerCase();
    if(g){ if(seen.has(g)) return; seen.add(g); }
    total+=getCardAvailable(c);
  });
  return total;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
/* Bank balance asal me minus nahi jata. Data me negative aaye (galat debit
   classification jaisi wajah se) to display ₹0 floor par rakho, par raw value
   chhupao mat — UI me warning note ke saath dikhta hai. */
function displayBankBalance(b) { return Math.max(0, Number(b && b.balance) || 0); }
function bankBalanceNote(b) {
  const raw = Number(b && b.balance) || 0;
  return raw < 0 ? `<p class="text-[10px] font-semibold text-amber-700">Data me ${formatINR(raw)} dikh raha hai — koi debit galat bank me laga hoga, check karo. Balance minus nahi dikhaya gaya.</p>` : '';
}
/* 23 Dec 2026 ka ₹151 fuel IDFC credit card (ending 1253) se tha, automation ne
   IDFC bank debit bana diya tha. Yahan SIRF entry ko card par shift karo —
   balance/outstanding ko haath mat lagao.
   Wajah (27 Dec bug): pehle yahan bank.balance += 151 aur card.outstanding += 151
   bhi hota tha. Corrected balance pushStateToSheet() se Sheet me chala jata tha,
   par Sheet ki transaction row ab bhi idfc_bank par thi — isliye har agle sync par
   ye fix phir +151 jod deta tha aur IDFC balance bar-bar badhta rehta tha.
   Balance ka source of truth Sheet hai; classification theek karna hi kaafi hai
   aur ye kitni bhi baar chale, balance kabhi nahi badlega (idempotent). */
function fixKnownCardSpendMisclassification() {
  const t = state.transactions.find(x =>
    x.accountId === 'idfc_bank' && normTxType(x.type) === 'debit' &&
    Math.abs(parseAmount(x.amount) - 151) < 0.01 &&
    String(x.date || '').startsWith('2026-12-23') &&
    /haryana agro/i.test(String(x.merchant || '')));
  if (!t) return false;
  if (!state.cards.some(c => c.id === 'idfc_swyp')) return false;
  t.accountId = 'idfc_swyp';
  t.category = 'Travel & Fuel';
  return true;
}

function populatePayTargetDropdown() {
  const sel = document.getElementById('mPayTarget');
  if (!sel) return;
  const current = sel.value;
  const cardBills = state.cards.map(c =>
    `<option value="card_bill:${c.id}">${escapeHtml(c.name)} — Bill Due (${formatINR(c.outstanding)})</option>`
  ).join('');
  const cardEmis = state.cards.flatMap(c => normalizeEmiPlans(c)
    .filter(p => (Number(p.principal) || 0) > 0 || planMonthly(p,c) > 0)
    .map(p => `<option value="card_emi:${c.id}:${p.id}">${escapeHtml(c.name)} ${escapeHtml(p.name||'EMI')} (${formatINR(p.principal)} principal rem)</option>`))
    .join('');
  const loanOpts = state.loans.map(l =>
    `<option value="loan:${l.id}">${escapeHtml(l.provider)} • ${escapeHtml(l.name)} (${formatINR(l.outstanding)} rem)</option>`
  ).join('');
  sel.innerHTML = [
    '<option value="">None (Normal Expense / Income)</option>',
    cardBills ? `<optgroup label="Credit Card Bills">${cardBills}</optgroup>` : '',
    cardEmis ? `<optgroup label="Credit Card EMIs">${cardEmis}</optgroup>` : '',
    loanOpts ? `<optgroup label="Slice & Loans / EMIs">${loanOpts}</optgroup>` : ''
  ].join('');
  if (current) sel.value = current;
  const psel = document.getElementById('pPayTarget');
  if (psel) psel.innerHTML = sel.innerHTML;
}

// Updates Bank balance, Card outstanding (auto-recalcs available limit), or Loan/Slice balance
// direction = 1 (apply transaction), direction = -1 (reverse on delete)
function applyTxToBalances(tx, direction = 1) {
  if (!tx) return false;
  /* Due-reminder entry balance/outstanding kabhi nahi chhedegi — edit/delete par bhi nahi */
  if (isDueReminderTx(tx)) return false;
  const amt = Number(tx.amount) || 0;
  if (amt <= 0) return false;
  const isCredit = tx.type === 'credit';
  let changed = false;

  // 1) Linked target (Bank debit -> Card Bill / Card EMI / Loan paid)
  // Sirf DEBIT par: credit entry par payTarget bank ko galat debit kar deta tha.
  if (!isCredit && tx.payTarget && String(tx.payTarget).includes(':')) {
    const [kind, id, planId] = String(tx.payTarget).split(':');
    const srcBank = state.banks.find(b => b.id === tx.accountId);
    if (srcBank) {
      srcBank.balance = round2(srcBank.balance - amt * direction);
      changed = true;
    }
    if (kind === 'card_bill') {
      const card = state.cards.find(c => c.id === id);
      if (card) {
        if(direction>0){
          const cut=Math.min(amt,Math.max(0,Number(card.outstanding)||0));
          card.outstanding=round2((Number(card.outstanding)||0)-cut);
          const extra=round2(amt-cut);
          if(extra>0.004) applyEmiPaymentToPlans(card,extra,1,null);
        }else{
          card.outstanding=round2((Number(card.outstanding)||0)+amt);
        }
        changed = true;
      }
    } else if (kind === 'card_emi') {
      const card = state.cards.find(c => c.id === id);
      if (card) { applyEmiPaymentToPlans(card,amt,direction,planId||null); changed = true; }
    } else if (kind === 'loan') {
      const loan = state.loans.find(l => l.id === id);
      if (loan) {
        loan.outstanding = Math.max(0, round2((Number(loan.outstanding) || 0) - amt * direction));
        if ((Number(loan.totalMonths) || 0) > 0 || (Number(loan.remMonths) || 0) > 0) {
          loan.remMonths = Math.max(0, (Number(loan.remMonths) || 0) - direction);
        }
        changed = true;
      }
    }
    return changed;
  }

  // 2) Normal Bank Debit / Credit
  const bank = state.banks.find(b => b.id === tx.accountId);
  if (bank) {
    bank.balance = round2(bank.balance + (isCredit ? amt : -amt) * direction);
    return true;
  }

  // 3) Normal Credit Card Spend (Debit) / Bill Payment or Refund (Credit)
  const card = state.cards.find(c => c.id === tx.accountId);
  if (card) {
    card.outstanding = Math.max(0, round2(card.outstanding + (isCredit ? -amt : amt) * direction));
    return true;
  }

  // 4) Direct Slice / Loan account entry
  if (tx.accountId === 'slice_loan' || tx.accountId === 'personal_loan') {
    const isSlice = tx.accountId === 'slice_loan';
    const matching = state.loans.filter(l => isSlice ? String(l.provider).toLowerCase().includes('slice') : !String(l.provider).toLowerCase().includes('slice'));
    if (matching.length === 1) {
      matching[0].outstanding = Math.max(0, round2((Number(matching[0].outstanding) || 0) + (isCredit ? -amt : amt) * direction));
      if (isCredit && (Number(matching[0].remMonths) || 0) > 0) {
        matching[0].remMonths = Math.max(0, (Number(matching[0].remMonths) || 0) - direction);
      }
      return true;
    }
  }
  return changed;
}

function getPayTargetLabel(payTarget) {
  if (!payTarget || !String(payTarget).includes(':')) return '';
  const [kind, id] = String(payTarget).split(':');
  if (kind === 'card_bill' || kind === 'card_emi') {
    const c = state.cards.find(x => x.id === id);
    return c ? `${c.name} ${kind === 'card_emi' ? 'EMI' : 'Bill'}` : '';
  }
  if (kind === 'loan') {
    const l = state.loans.find(x => x.id === id);
    return l ? `${l.provider} ${l.name}` : '';
  }
  return '';
}

function togglePayTargetVisibility() {
  const wrap = document.getElementById('mPayTargetWrap');
  const typeEl = document.getElementById('mType');
  const accEl = document.getElementById('mAccount');
  if (!wrap || !typeEl || !accEl) return;
  const isBankDebit = typeEl.value === 'debit' && state.banks.some(b => b.id === accEl.value);
  wrap.classList.toggle('hidden', !isBankDebit);
  if (!isBankDebit) {
    const sel = document.getElementById('mPayTarget');
    if (sel) sel.value = '';
  }
}

function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function populateDropdowns() {
  const html = [
    '<optgroup label="Banks">' + state.banks.map(b => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)}</option>`).join('') + '</optgroup>',
    '<optgroup label="Credit Cards">' + state.cards.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('') + '</optgroup>',
    '<optgroup label="Loans"><option value="slice_loan">Slice Borrow</option><option value="personal_loan">Personal / Other Loan</option></optgroup>'
  ].join('');
  const pAcc = document.getElementById('pAccount');
  const mAcc = document.getElementById('mAccount');
  if (pAcc) pAcc.innerHTML = html;
  if (mAcc) mAcc.innerHTML = html;

  const calcCard = document.getElementById('calcCard');
  if (calcCard) {
    calcCard.innerHTML = state.cards.length ? state.cards.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('') : '<option value="">Koi card nahi hai</option>';
  }
  populatePayTargetDropdown();
}

function txDateKey(dateStr) {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  const valid = (y, m, d) => { const dt = new Date(y, m - 1, d); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d; };
  const iso = str.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (iso) return valid(+iso[1], +iso[2], +iso[3]) ? `${iso[1]}-${String(iso[2]).padStart(2, '0')}-${String(iso[3]).padStart(2, '0')}` : '';
  const dmy = str.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  if (dmy) return valid(+dmy[3], +dmy[2], +dmy[1]) ? `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}` : '';
  const dt = new Date(str);
  return Number.isNaN(dt.getTime()) ? '' : localDateStr(dt);
}
function normalizeMonthKey(dateStr) {
  const k = txDateKey(dateStr);
  return k ? k.slice(0, 7) : '';
}

function isEmiPaidTx(t){return normTxType(t.type)==='debit'&&!isDueReminderTx(t)&&!isFutureTx(t)&&(isInternalPayDebit(t)||/emi\s*(paid|payment)|loan.*(paid|payment)|bill\s*(paid|payment)|ecs|nach/i.test(t.merchant||''));}
function getEmiLeftThisMonth(){
  const now=new Date();
  const left=getUpcomingEmis().filter(e=>{
    if(!(e.remainingThisMonth>0.5)) return false;
    if(e.overdue) return true;
    if(!e.dueInfo) return false;
    const cand=new Date(now.getFullYear(),now.getMonth(),now.getDate()+e.dueInfo.diffDays);
    return cand.getMonth()===now.getMonth()&&cand.getFullYear()===now.getFullYear();
  }).map(e=>({name:e.name,provider:e.provider,amount:e.remainingThisMonth,dueLabel:e.overdue?`${e.overdue.days} din OVERDUE`:(e.dueInfo?`Due ${e.dueInfo.label}`:'Due date nahi'),overdue:!!e.overdue}));
  try{const cl=computeCarLoan(state.carLoan);if(cl.hasData&&!cl.closed&&cl.nextDate&&cl.nextDate.getMonth()===now.getMonth()&&cl.nextDate.getFullYear()===now.getFullYear()&&cl.currentDue>0)left.push({name:'Car Loan EMI',provider:'Car Loan',amount:cl.currentDue,dueLabel:cl.overdueDays>0?`${cl.overdueDays} din OVERDUE`:`Due ${fmtD(cl.nextDate)}`,overdue:cl.overdueDays>0});}catch(e){}
  return left;
}
function openHistoryFiltered(period, type) {
  state.histPeriod = period;
  state.histType = type || 'all';
  state.histSearch = '';
  const hs = document.getElementById('histSearch'); if (hs) hs.value = '';
  const sel = document.getElementById('histType'); if (sel) sel.value = state.histType;
  switchTab('history');
}
function getMonthDisplayLabel(mk) {
  if (!mk || mk === 'all') return 'All Months';
  const [y, mo] = mk.split('-');
  return new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
}

function populateMonthFilter() {
  const monthSet = new Set();
  const now = new Date();
  for (let i = 0; i < 4; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  state.transactions.forEach(t => {
    const mk = normalizeMonthKey(t.date);
    if (mk) monthSet.add(mk);
  });
  const months = [...monthSet].sort().reverse();
  const sel = document.getElementById('monthFilter');
  const prev = state.monthFilter;
  sel.innerHTML = '<option value="all">All Months</option>' + months.map(m => `<option value="${m}">${getMonthDisplayLabel(m)}</option>`).join('');
  sel.value = prev === 'current' ? getCurrentMonthKey() : ((prev === 'all' || months.includes(prev)) ? prev : getCurrentMonthKey());
  state.monthFilter = sel.value;
}

function getFilteredTransactions() {
  return state.transactions.filter(t => {
    const info = getAccountInfo(t.accountId);
    if (state.groupFilter !== 'all' && info.group !== state.groupFilter) return false;
    if (state.accountFilter !== 'all' && t.accountId !== state.accountFilter) return false;
    if (state.monthFilter !== 'all' && normalizeMonthKey(t.date) !== state.monthFilter) return false;
    if (state.typeFilter !== 'all' && t.type !== state.typeFilter) return false;
    if (state.search) {
      const hay = `${t.merchant} ${t.category} ${info.name} ${t.source}`.toLowerCase();
      if (!hay.includes(state.search.toLowerCase())) return false;
    }
    return true;
  }).sort((a, b) => txDateKey(b.date).localeCompare(txDateKey(a.date)));
}

/* ---------------- Rendering ---------------- */

function renderUpcomingEmisCard() {
  const box = document.getElementById('upcomingEmiCard');
  if (!box) return;
  const emis = getUpcomingEmis();
  const totalBase = emis.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const totalGst = emis.reduce((s, e) => s + (Number(e.gstEstimate) || 0), 0);
  const totalWithGst = emis.reduce((s, e) => s + (Number(e.remainingThisMonth) || 0), 0);
  const dueTodayCount = emis.filter(e => e.dueInfo && e.dueInfo.diffDays === 0 && e.remainingThisMonth > 0.5).length;
  const overdueCount = emis.filter(e => e.overdue).length;

  box.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-xl ${(dueTodayCount > 0 || overdueCount > 0) ? 'bg-rose-100 text-rose-600' : 'bg-violet-50 text-violet-600'} flex items-center justify-center shrink-0">
          <i data-lucide="calendar-clock" class="w-4 h-4"></i>
        </span>
        <div>
          <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
            Upcoming EMIs
            ${overdueCount > 0 ? `<span class="text-[10px] font-bold bg-rose-700 text-white px-2 py-0.5 rounded-full">${overdueCount} OVERDUE</span>` : ''}
            ${dueTodayCount > 0 ? `<span class="text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded-full">${dueTodayCount} Due Today</span>` : ''}
          </h2>
          <p class="text-[11px] text-slate-500">${emis.length} active • Card EMI incl. IGST 18% (interest par)</p>
        </div>
      </div>
      <div class="text-right">
        <p class="text-lg font-extrabold text-slate-900">${formatINR(totalWithGst)}</p>
        <p class="text-[10px] text-slate-500">Is month baki • Base ${formatINR(totalBase)}${totalGst > 0 ? ` + IGST ~${totalGst < 10 ? formatINRDec(totalGst) : formatINR(totalGst)}` : ''}</p>
      </div>
    </div>
    ${emis.length === 0 ? `<p class="text-xs text-slate-400 bg-slate-50/70 rounded-xl px-3.5 py-3">Abhi koi active Card EMI, Slice Borrow ya Personal Loan EMI nahi hai.</p>` : `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        ${emis.map(e => {
          const paidFull = !(e.remainingThisMonth > 0.5);
          const isToday = !paidFull && e.dueInfo && e.dueInfo.diffDays === 0;
          const isSoon = !paidFull && e.dueInfo && e.dueInfo.diffDays > 0 && e.dueInfo.diffDays <= 3;
          const rowClass = (isToday || e.overdue)
            ? 'emi-due-today'
            : isSoon
              ? 'bg-amber-50/90 border border-amber-200'
              : 'bg-slate-50/90 border border-slate-200/70';
          const statusLabel = !e.dueInfo
            ? `Due: ${escapeHtml(e.dueDate)}`
            : isToday
              ? `DUE TODAY (${e.dueInfo.label})`
              : `In ${e.dueInfo.diffDays}d (${e.dueInfo.label})`;
          const isSelected = state.activeUpcomingEmiId === e.id;
          return `
            <div class="w-full rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 ${rowClass} ${isSelected ? 'ring-2 ring-indigo-500' : ''}">
            <button type="button" data-emi-detail="${escapeHtml(e.id)}" class="text-left flex-1 min-w-0 flex items-center justify-between gap-2 cursor-pointer">
              <div class="min-w-0">
                <p class="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
                  ${isToday ? '<span class="emi-due-dot shrink-0"></span>' : ''}
                  <span class="truncate">${escapeHtml(e.name)}</span>
                </p>
                <p class="text-[10px] font-medium ${isToday ? 'text-rose-700 font-bold' : isSoon ? 'text-amber-700' : 'text-slate-500'} mt-0.5">
                  ${escapeHtml(e.provider)} • ${paidFull ? '<span class="text-emerald-700 font-bold">Is month PAID ✓</span>' : e.overdue ? `<span class="text-rose-700 font-bold">OVERDUE ${e.overdue.days}d</span>` : statusLabel + ' • Tap breakdown'}
                </p>
              </div>
              <div class="text-right shrink-0">
                <p class="text-sm font-bold ${isToday ? 'text-rose-700' : paidFull ? 'text-emerald-700' : 'text-slate-900'}">${formatINR(paidFull ? e.totalHit : e.remainingThisMonth)}</p>
                ${paidFull ? '<p class="text-[10px] text-emerald-700">Paid ✓</p>' : e.paidThisMonth > 0 ? `<p class="text-[10px] text-amber-700">${formatINR(e.paidThisMonth)} paid, baki</p>` : e.gstEstimate > 0 ? `<p class="text-[10px] text-violet-700">incl. IGST ~${e.gstEstimate < 10 ? formatINRDec(e.gstEstimate) : formatINR(e.gstEstimate)}</p>` : ''}
                ${e.overdue && lateFeeEstimate(e.issuer, e.remainingThisMonth, e.overdue.days) ? `<p class="text-[10px] text-rose-600">Late fee ~${formatINR(lateFeeEstimate(e.issuer, e.remainingThisMonth, e.overdue.days).total)} lag sakta hai (${lateFeeEstimate(e.issuer, e.remainingThisMonth, e.overdue.days).label} + GST), due me nahi juda</p>` : ''}
              </div>
            </button>
            ${paidFull
              ? (e.markedPaid ? `<button type="button" data-unmark-paid="emi:${escapeHtml(e.id)}" class="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1.5 rounded-lg shrink-0">Paid ✓<br>undo</button>` : '')
              : `<button type="button" data-emi-pay-flow="${escapeHtml(e.source === 'card' ? 'card_emi:' + e.id : e.source === 'loan' ? 'loan:' + e.id : '')}" data-mark-paid-emi="${escapeHtml(e.id)}" data-mark-amt="${round2(e.remainingThisMonth)}" data-mark-name="${escapeHtml(e.name)}" class="text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 rounded-lg shrink-0">Paid ✓</button>`}
            </div>`;
        }).join('')}
      </div>
      ${renderUpcomingEmiDetail(emis)}
    `}
  `;
}


function renderUpcomingEmiDetail(emis) {
  if (!state.activeUpcomingEmiId) return '';
  const e = emis.find(x => x.id === state.activeUpcomingEmiId);
  if (!e) { state.activeUpcomingEmiId = null; return ''; }

  const paidMonths = e.totalMonths > 0 ? Math.max(0, e.totalMonths - e.remMonths) : 0;
  const pctDone = e.totalMonths > 0 ? Math.min(100, Math.round((paidMonths / e.totalMonths) * 100)) : 0;
  const isToday = e.dueInfo && e.dueInfo.diffDays === 0;
  /* Combined Slice: har borrow ki EMI x uske apne bache months ka jod.
     Pehle combined EMI (sabki) x sabse lambe months (12) hota tha — isliye 90k jaisa galat bada number aata tha. */
  const estTotalRemaining = (e.source === 'slice' && Array.isArray(e.subItems) && e.subItems.length)
    ? e.subItems.reduce((sum, x) => sum + ((Number(x.remMonths) || 0) > 0 ? (Number(x.emi) || 0) * (Number(x.remMonths) || 0) : (Number(x.outstanding) || 0)), 0)
    : (e.remMonths > 0 ? (e.totalHit * e.remMonths) : e.remainingPrincipal);

  const subItemsHtml = (e.source === 'slice' && Array.isArray(e.subItems) && e.subItems.length)
    ? `<div class="space-y-1.5 pt-2 border-t border-slate-200/70">
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Included Slice Borrows (${e.subItems.length})</p>
        ${e.subItems.map(s => `
          <div class="flex items-center justify-between text-[11px] bg-white rounded-lg px-2.5 py-1.5 border border-slate-200/60">
            <span class="font-semibold text-slate-800 truncate">${escapeHtml(s.name)} <span class="text-slate-400">• Due ${escapeHtml(s.dueDate || '-')} • ${s.remMonths || 0}/${s.totalMonths || 0} mo left</span></span>
            <span class="font-bold text-violet-700 shrink-0 ml-2">${formatINR(s.emi)}/mo • Rem ${formatINR(s.outstanding)}</span>
          </div>`).join('')}
      </div>`
    : '';

  const payTargetVal = e.source === 'card' ? `card_emi:${e.id}` : (e.source === 'loan' ? `loan:${e.id}` : '');
  const markBtn = e.remainingThisMonth > 0.5 ? `<button type="button" data-mark-paid-emi="${escapeHtml(e.id)}" data-mark-amt="${round2(e.remainingThisMonth)}" data-mark-name="${escapeHtml(e.name)}" class="text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 rounded-lg">Paid ✓ mark karo</button>` : (e.markedPaid ? `<button type="button" data-unmark-paid="emi:${escapeHtml(e.id)}" class="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">Paid ✓ (undo)</button>` : '');
  const payBtn = (payTargetVal && e.remainingThisMonth > 0.5)
    ? `<button type="button" data-pay-emi-target="${escapeHtml(payTargetVal)}" data-pay-emi-amt="${round2(e.remainingThisMonth != null ? e.remainingThisMonth : (e.totalHit || e.amount))}" data-pay-emi-name="${escapeHtml(e.name)}" class="text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 rounded-lg">Pay EMI</button>`
    : '';
  const editBtn = markBtn + payBtn + (e.source === 'card'
    ? ` <button type="button" data-quick-edit-card="${escapeHtml(e.cardId||e.id)}" class="text-[11px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg">Edit Card EMI</button>`
    : (e.source === 'loan'
      ? ` <button type="button" data-emi-edit-loan="${escapeHtml(e.id)}" class="text-[11px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg">Edit Loan</button>`
      : ` <button type="button" data-emi-goto-loans="1" class="text-[11px] font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 px-2.5 py-1 rounded-lg">Manage Slice</button>`));

  return `
    <div id="emiBreakdownDetail" class="anim-fade-up rounded-xl bg-slate-50 border ${isToday ? 'border-rose-300' : 'border-indigo-200/80'} p-3.5 sm:p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            ${isToday ? '<span class="emi-due-dot"></span>' : ''}
            ${escapeHtml(e.name)} — EMI Breakdown
          </p>
          <p class="text-[10px] text-slate-500 mt-0.5">Due: <strong class="${isToday ? 'text-rose-700' : 'text-slate-700'}">${escapeHtml(e.dueDate)}${e.dueInfo ? (isToday ? ' (TODAY)' : ` (in ${e.dueInfo.diffDays} days)`) : ''}</strong>${e.rateAnnual > 0 ? ` • Rate: ${Number(e.rateAnnual).toFixed(2)}% p.a.` : ''}</p>
        </div>
        <div class="flex items-center gap-2">
          ${editBtn}
          <button type="button" id="closeEmiDetailBtn" aria-label="Close EMI breakdown" class="text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-2 py-1 rounded-lg">✕</button>
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div class="bg-white rounded-xl p-2.5 border border-slate-200/70">
          <p class="text-[10px] text-slate-500">Base EMI / mo</p>
          <p class="text-sm font-extrabold text-slate-900 mt-0.5">${formatINR(e.amount)}</p>
        </div>
        <div class="bg-white rounded-xl p-2.5 border border-slate-200/70">
          <p class="text-[10px] text-slate-500">Remaining Principal</p>
          <p class="text-sm font-extrabold text-rose-700 mt-0.5">${formatINR(e.remainingPrincipal)}</p>
        </div>
        <div class="bg-white rounded-xl p-2.5 border border-slate-200/70">
          <p class="text-[10px] text-slate-500">Months Left</p>
          <p class="text-sm font-extrabold text-indigo-700 mt-0.5">${e.remMonths || 0}${e.totalMonths ? ` / ${e.totalMonths}` : ''} mo${e.source === 'slice' && e.subItems && e.subItems.length > 1 ? ' (sabse lamba)' : ''}</p>
        </div>
        <div class="bg-white rounded-xl p-2.5 border border-slate-200/70">
          <p class="text-[10px] text-slate-500">Est. Remaining Payable</p>
          <p class="text-sm font-extrabold text-slate-900 mt-0.5">${formatINR(estTotalRemaining)}</p>
        </div>
      </div>

      <p class="text-[10px] text-slate-400">Est. Remaining Payable = ${e.source === 'slice' ? 'har borrow ki EMI × uske bache months, sabka jod' : 'EMI × bache months'} (principal ${formatINR(e.remainingPrincipal)} + aane wala interest).</p>
      ${e.rateError ? `<p class="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">Interest rate calculate nahi ho raha — Monthly EMI × bache months, principal se kam hai. Edit Card me EMI/principal/months check karo, tabhi IGST sahi aayega.</p>` : ''}
      ${e.gstEstimate > 0 ? `<p class="text-[11px] text-violet-900 bg-violet-50 border border-violet-200/80 rounded-lg px-3 py-1.5">Monthly: principal <strong>${formatINRDec(e.principalPart||0)}</strong> + interest <strong>${formatINRDec(e.monthlyInterestEst)}</strong> = Base EMI <strong>${formatINRDec(e.amount)}</strong> • IGST 18%: <strong>${formatINRDec(e.gstEstimate)}</strong>${e.igstOverride?' (bank statement wala)':''} • Total hit <strong>${formatINRDec(e.totalHit)}</strong></p>` : ''}

      ${e.totalMonths > 0 ? `
        <div>
          <div class="flex justify-between text-[10px] text-slate-500 mb-1">
            <span>Progress: <strong>${paidMonths}</strong> of <strong>${e.totalMonths}</strong> EMIs paid</span>
            <span class="font-semibold">${pctDone}%</span>
          </div>
          <div class="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div class="h-full bg-indigo-600 rounded-full transition-all duration-500" style="width:${pctDone}%"></div>
          </div>
        </div>` : ''}

      ${subItemsHtml}
    </div>`;
}

function renderKpiBreakdown(allCredits, allDebits, totalBankBal, totalCardOut, totalLoansOut, totalCardAvail, periodLabel) {
  const panel = document.getElementById('kpiBreakdownPanel');
  if (!panel) return;
  if (!state.activeKpi) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    return;
  }
  panel.classList.remove('hidden');

  let title = '';
  let body = '';

  if (state.activeKpi === 'bank') {
    title = `Bank Balance Breakdown (${formatINR(totalBankBal)})`;
    body = `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      ${state.banks.map(b => {
        const share = totalBankBal > 0 ? Math.round((displayBankBalance(b) / totalBankBal) * 100) : 0;
        return `<div data-focus-acc="${b.id}" role="button" tabindex="0" aria-label="${escapeHtml(b.name)} status dekho" class="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-1.5 cursor-pointer active:bg-slate-100">
          <div class="flex items-center justify-between gap-2">
            <span class="flex items-center gap-1.5 text-xs font-bold text-slate-800 truncate"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${b.color}"></span>${escapeHtml(b.name)}</span>
            <button type="button" data-quick-edit-bank="${b.id}" class="text-[10px] font-semibold text-indigo-600 hover:underline shrink-0">Edit</button>
          </div>
          <p class="text-lg font-extrabold text-slate-900">${formatINR(displayBankBalance(b))}</p>
          <div class="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${share}%;background:${b.color}"></div></div>
          <p class="text-[10px] text-slate-500">${share}% of total balance • Tap karke status dekho</p>
          ${bankBalanceNote(b)}
        </div>`;
      }).join('')}
    </div>`;
  } else if (state.activeKpi === 'credit' || state.activeKpi === 'debit') {
    const isCr = state.activeKpi === 'credit';
    const items = isCr ? allCredits : allDebits;
    const grouped = {};
    items.forEach(t => {
      const k = t.accountId || 'other';
      grouped[k] = (grouped[k] || 0) + (Number(t.amount) || 0);
    });
    const groupEntries = Object.entries(grouped).sort((a, b) => b[1] - a[1]);
    title = `${isCr ? 'Credits' : 'Debits'} Breakdown — ${periodLabel}`;
    body = `
      <div class="space-y-3">
        ${groupEntries.length === 0 ? `<p class="text-xs text-slate-400">Is period (${escapeHtml(periodLabel)}) mein koi ${isCr ? 'credit' : 'debit'} entry nahi hai.</p>` : `
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            ${groupEntries.map(([accId, sum]) => {
              const info = getAccountInfo(accId);
              return `<div class="rounded-xl p-3 border ${isCr ? 'bg-emerald-50/70 border-emerald-200/70' : 'bg-rose-50/70 border-rose-200/70'}">
                <p class="text-[11px] font-semibold text-slate-700 truncate">${escapeHtml(info.name)}</p>
                <p class="text-base font-extrabold ${isCr ? 'text-emerald-700' : 'text-rose-700'} mt-0.5">${isCr ? '+' : '-'}${formatINR(sum)}</p>
              </div>`;
            }).join('')}
          </div>
          <div class="divide-y divide-slate-100 max-h-60 overflow-y-auto border border-slate-100 rounded-xl px-3">
            ${items.sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(t => {
              const info = getAccountInfo(t.accountId);
              return `<div class="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                  <p class="font-semibold text-slate-900 truncate">${escapeHtml(t.merchant)}</p>
                  <p class="text-[10px] text-slate-500">${escapeHtml(info.name)} • ${escapeHtml(t.date)}</p>
                </div>
                <span class="font-bold ${isCr ? 'text-emerald-600' : 'text-rose-600'} shrink-0">${isCr ? '+' : '-'}${formatINR(t.amount)}</span>
              </div>`;
            }).join('')}
          </div>
        `}
      </div>`;
  } else {
    const sliceLoans = state.loans.filter(l => l.provider === 'Slice');
    const sliceTotalOut = sliceLoans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0);
    const sliceTotalEmi = sliceLoans.reduce((s, l) => s + (Number(l.emi) || 0), 0);
    const otherLoans = state.loans.filter(l => l.provider !== 'Slice');
    title = `Cards + Loans Due Breakdown (${formatINR(totalCardOut + totalLoansOut)})`;
    body = `
      <div class="space-y-3">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          ${state.cards.map(c => {
            const out = (Number(c.outstanding) || 0) + (Number(c.emiOutstanding) || 0);
            const avail = getCardAvailable(c);
            return `<div class="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
              <div class="flex items-center justify-between gap-1">
                <p class="text-[11px] font-bold text-slate-800 truncate">${escapeHtml(c.name)}</p>
                <button type="button" data-quick-edit-card="${c.id}" class="text-[10px] text-indigo-600 font-semibold hover:underline">Edit</button>
              </div>
              <p class="text-sm font-extrabold text-rose-700 mt-0.5">${formatINR(out)}</p>
              <p class="text-[10px] text-emerald-700">Avail: ${formatINR(avail)}</p>
            </div>`;
          }).join('')}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="bg-violet-50 border border-violet-200/80 rounded-xl p-3 flex items-center justify-between">
            <div>
              <p class="text-[11px] font-bold text-violet-900">Slice Borrow (Combined • ${sliceLoans.length})</p>
              <p class="text-[10px] text-violet-700">Monthly EMI: ${formatINR(sliceTotalEmi)}</p>
            </div>
            <p class="text-base font-extrabold text-violet-900">${formatINR(sliceTotalOut)}</p>
          </div>
          <div class="bg-teal-50 border border-teal-200/80 rounded-xl p-3 flex items-center justify-between">
            <div>
              <p class="text-[11px] font-bold text-teal-900">Personal / Other Loans (${otherLoans.length})</p>
              <p class="text-[10px] text-teal-700">Monthly EMI: ${formatINR(otherLoans.reduce((s, l) => s + (Number(l.emi) || 0), 0))}</p>
            </div>
            <p class="text-base font-extrabold text-teal-900">${formatINR(otherLoans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0))}</p>
          </div>
        </div>
        <p class="text-[11px] text-slate-500">Total Card Available Limit: <strong class="text-emerald-700">${formatINR(totalCardAvail)}</strong></p>
      </div>`;
  }

  panel.innerHTML = `<div class="anim-fade-up bg-white rounded-2xl p-4 sm:p-5 card-shadow space-y-3 border-indigo-200">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-xs sm:text-sm font-bold text-slate-900">${title}</h3>
      <button type="button" id="closeKpiBreakdownBtn" class="text-[11px] font-semibold text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg">✕ Close</button>
    </div>
    ${body}
  </div>`;
}


/* ---------- Extra features: due alerts, monthly chart, top spending ---------- */
function renderDueAlerts() {
  const box = document.getElementById('dueAlertsBanner');
  if (!box) return;
  const alerts = [];
  state.cards.forEach(c => {
    const b = getBillingCycle(c);
    if (b.billedDue > 0 && b.dueInDays <= 5) {
      alerts.push({ tab: 'accounts', overdue: b.dueInDays < 0, days: b.dueInDays,
        text: `${c.name} bill ${formatINR(b.billedDue)} — ${b.dueInDays < 0 ? Math.abs(b.dueInDays) + ' din OVERDUE' : b.dueInDays === 0 ? 'AAJ due hai' : b.dueInDays + ' din me due'} (${fmtD(b.due)})` });
    }
  });
  getUpcomingEmis().forEach(e => {
    if (!(e.remainingThisMonth > 0.5)) return;
    if (e.overdue) alerts.push({ tab: 'loans', overdue: true, days: -e.overdue.days, text: `${e.name} EMI ${formatINR(e.remainingThisMonth)} — ${e.overdue.days} din OVERDUE` });
    else if (e.dueInfo && e.dueInfo.diffDays <= 3) alerts.push({ tab: 'loans', overdue: false, days: e.dueInfo.diffDays, text: `${e.name} EMI ${formatINR(e.remainingThisMonth)} — ${e.dueInfo.diffDays === 0 ? 'AAJ due hai' : e.dueInfo.diffDays + ' din me due'} (${e.dueInfo.label})` });
  });
  alerts.sort((a, b) => a.days - b.days);
  if (!alerts.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden');
  box.innerHTML = `<div class="rounded-2xl border ${alerts.some(a => a.overdue) ? 'bg-rose-50 border-rose-300' : 'bg-amber-50 border-amber-300'} px-4 py-3 space-y-1.5" role="alert">
    <p class="text-xs font-extrabold ${alerts.some(a => a.overdue) ? 'text-rose-800' : 'text-amber-900'} flex items-center gap-1.5"><i data-lucide="alarm-clock" class="w-4 h-4"></i> Due Alerts (${alerts.length})</p>
    ${alerts.slice(0, 5).map(a => `<button type="button" data-alert-tab="${a.tab}" class="block w-full text-left text-xs font-semibold ${a.overdue ? 'text-rose-800' : 'text-amber-900'} hover:underline truncate">• ${escapeHtml(a.text)}</button>`).join('')}
    ${alerts.length > 5 ? `<p class="text-[11px] text-slate-600">+${alerts.length - 5} aur due hain</p>` : ''}
  </div>`;
}
function renderMonthlyChart() {
  const box = document.getElementById('monthlyChartCard');
  if (!box) return;
  /* Top spending: is mahine account + category (bill/EMI transfer excluded) */
  const curMk = getCurrentMonthKey();
  const spend = state.transactions.filter(t => normalizeMonthKey(t.date) === curMk && !isFutureTx(t) && !isAdjustmentTx(t) && !isDueReminderTx(t) && normTxType(t.type) === 'debit' && !isInternalPayDebit(t));
  const byAcc = {}, byCat = {};
  spend.forEach(t => {
    byAcc[t.accountId] = (byAcc[t.accountId] || 0) + parseAmount(t.amount);
    const cat = t.category || 'Other';
    byCat[cat] = (byCat[cat] || 0) + parseAmount(t.amount);
  });
  const topAcc = Object.entries(byAcc).sort((a, b) => b[1] - a[1])[0];
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  box.innerHTML = `
    <div class="grid grid-cols-2 gap-3">
      <div class="glass-inner rounded-2xl p-3">
        <p class="text-[11px] font-semibold text-slate-600">Top Spending Account (${getMonthDisplayLabel(curMk)})</p>
        <p class="text-sm font-extrabold text-slate-900 truncate mt-0.5">${topAcc ? escapeHtml(getAccountInfo(topAcc[0]).name) : '—'}</p>
        <p class="text-xs font-bold text-rose-600">${topAcc ? formatINR(topAcc[1]) : 'Koi kharcha nahi'}</p>
      </div>
      <div class="glass-inner rounded-2xl p-3">
        <p class="text-[11px] font-semibold text-slate-600">Top Spending Category</p>
        <p class="text-sm font-extrabold text-slate-900 truncate mt-0.5">${topCat ? escapeHtml(topCat[0]) : '—'}</p>
        <p class="text-xs font-bold text-rose-600">${topCat ? formatINR(topCat[1]) : 'Koi kharcha nahi'}</p>
      </div>
    </div>`;
}

function renderOverview() {
  populateMonthFilter();
  renderDueAlerts();
  renderMonthlyChart();
  const txs = getFilteredTransactions();
  const curMonth = state.monthFilter !== 'all' ? state.monthFilter : getCurrentMonthKey();

  const totalBankBal = state.banks.reduce((s, b) => s + displayBankBalance(b), 0);
  const totalCardOut = state.cards.reduce((s, c) => s + (Number(c.outstanding) || 0) + (Number(c.emiOutstanding) || 0), 0);
  const totalCardAvail = getTotalCardAvailable();
  const totalLoansOut = state.loans.filter(l => !isClosedLoan(l)).reduce((s, l) => s + (Number(l.outstanding) || 0), 0);
  let carUnpaid = 0; try { const _cl = computeCarLoan(state.carLoan); if (_cl.hasData && !_cl.closed) carUnpaid = _cl.unpaid || 0; } catch (e) {}

  const allPeriodTxs = state.transactions.filter(t => !isFutureTx(t) && !isAdjustmentTx(t) && !isDueReminderTx(t) && (state.monthFilter === 'all' || normalizeMonthKey(t.date) === state.monthFilter));
  const allCredits = allPeriodTxs.filter(t => normTxType(t.type) === 'credit' && !isAutoLinkedCredit(t));
  /* Bill/EMI/loan payment debit internal transfer hai — kharcha card spend me gin chuka.
     Expense debit se bahar, neeche Bill+EMI Paid me alag dikhta hai. */
  const allDebits = allPeriodTxs.filter(t => normTxType(t.type) === 'debit' && !isInternalPayDebit(t));
  const allSumCredit = allCredits.reduce((s, t) => s + parseAmount(t.amount), 0);
  const allSumDebit = allDebits.reduce((s, t) => s + parseAmount(t.amount), 0);
  const periodLabel = state.monthFilter === 'all' ? 'All time' : getMonthDisplayLabel(state.monthFilter);

  document.getElementById('kpiBankBalance').textContent = formatINR(totalBankBal);
  document.getElementById('kpiBankMeta').textContent = `${state.banks.length} banks • Tap breakdown`;
  document.getElementById('kpiCredits').textContent = formatINR(allSumCredit);
  document.getElementById('kpiCreditCount').textContent = `${allCredits.length} credit • ${periodLabel} • Tap: sirf ye`;
  document.getElementById('kpiDebits').textContent = formatINR(allSumDebit);
  document.getElementById('kpiDebitCount').textContent = `${allDebits.length} debit • ${periodLabel} • bill/EMI transfer excluded • Tap: sirf ye`;
  document.getElementById('kpiDues').textContent = formatINR(totalCardOut + totalLoansOut + carUnpaid);
  document.getElementById('kpiAvailLimit').textContent = `Card Avail: ${formatINR(totalCardAvail)} • Loan ${formatINR(totalLoansOut)}${carUnpaid ? ' • Car ' + formatINR(carUnpaid) : ''}`;
  const todayStr = localDateStr();
  const todayTxs = state.transactions.filter(t => txDateKey(t.date) === todayStr && !isAutoLinkedCredit(t) && !isAdjustmentTx(t) && !isDueReminderTx(t));
  const tCr = todayTxs.filter(t => normTxType(t.type) === 'credit'), tDb = todayTxs.filter(t => normTxType(t.type) === 'debit' && !isInternalPayDebit(t));
  document.getElementById('kpiTodayCredit').textContent = formatINR(tCr.reduce((s, t) => s + parseAmount(t.amount), 0));
  document.getElementById('kpiTodayCreditMeta').textContent = `${tCr.length} entry • Aaj • Tap: sirf aaj`;
  document.getElementById('kpiTodayDebit').textContent = formatINR(tDb.reduce((s, t) => s + parseAmount(t.amount), 0));
  document.getElementById('kpiTodayDebitMeta').textContent = `${tDb.length} entry • Aaj • Tap: sirf aaj`;
  const loanEmiPaid = state.transactions.filter(t => normalizeMonthKey(t.date) === getCurrentMonthKey() && isEmiPaidTx(t));
  document.getElementById('kpiLoanEmiPaid').textContent = formatINR(loanEmiPaid.reduce((s, t) => s + parseAmount(t.amount), 0));
  document.getElementById('kpiLoanEmiPaidMeta').textContent = `${loanEmiPaid.length} payment • Is month • Tap details`;
  const emiLeft = getEmiLeftThisMonth();
  const leftEl=document.getElementById('kpiLoanEmiLeft'), leftMeta=document.getElementById('kpiLoanEmiLeftMeta');
  if(leftEl) leftEl.textContent = formatINR(emiLeft.reduce((s,e)=>s+Number(e.amount||0),0));
  if(leftMeta) leftMeta.textContent = emiLeft.length ? `${emiLeft.length} EMI baki • Tap details` : 'Sab paid ✓';

  // Highlight active KPI card & render breakdown drawer
  document.querySelectorAll('.kpi-card').forEach(btn => {
    btn.classList.toggle('kpi-card-active', btn.dataset.kpi === state.activeKpi);
  });
  renderKpiBreakdown(allCredits, allDebits, totalBankBal, totalCardOut, totalLoansOut, totalCardAvail, periodLabel);

  const [cy, cm] = curMonth.split('-');
  document.getElementById('currentMonthLabel').textContent = new Date(Number(cy), Number(cm) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  const availBadge = document.getElementById('totalCardsAvailBadge');
  if (availBadge) availBadge.textContent = `Total Avail: ${formatINR(totalCardAvail)}`;

  document.querySelectorAll('.group-pill').forEach(btn => {
    const active = btn.dataset.group === state.groupFilter;
    btn.className = `group-pill px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all whitespace-nowrap ${
      active ? 'bg-slate-900 text-white border-slate-900 shadow-sm' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
    }`;
  });

  const allAccs = getAllAccountsList();
  const visible = state.groupFilter === 'all' ? allAccs : allAccs.filter(a => a.group === state.groupFilter);
  document.getElementById('accountTabsRow').innerHTML = [
    `<button data-acc-tab="all" class="acc-tab-pill px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${state.accountFilter === 'all' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}">All</button>`
  ].concat(visible.map(a => {
    const active = state.accountFilter === a.id;
    return `<button data-acc-tab="${a.id}" class="acc-tab-pill px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap flex items-center gap-1.5 ${active ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'}"><span class="w-2 h-2 rounded-full" style="background:${active ? '#fff' : a.color}"></span>${escapeHtml(a.name)}</button>`;
  })).join('');

  const isSingle = state.accountFilter !== 'all';
  const selectedInfo = isSingle ? getAccountInfo(state.accountFilter) : null;
  document.getElementById('selectedAccountBadge').textContent = isSingle ? `Focused: ${selectedInfo.name}` : 'Showing: All';
  document.getElementById('clearAccountFilterBtn').classList.toggle('hidden', !isSingle);

  const banksSec = document.getElementById('overviewBanksSection');
  const cardsSec = document.getElementById('overviewCardsSection');
  const upcomingSec = document.getElementById('upcomingEmiCard');
  const spotlightEl = document.getElementById('accountSpotlight');
  const txSec = document.getElementById('overviewTxSection');
  const txTitle = document.getElementById('txSectionTitle');

  if (isSingle) {
    banksSec.classList.add('hidden');
    cardsSec.classList.add('hidden');
    upcomingSec.classList.add('hidden');
    spotlightEl.classList.remove('hidden');
    renderAccountSpotlight(state.accountFilter, txs, curMonth);
    txTitle.textContent = `${selectedInfo.name} — Transactions`;
    txSec.classList.remove('anim-fade-up-delay');
    void txSec.offsetWidth;
    txSec.classList.add('anim-fade-up-delay');
  } else {
    spotlightEl.classList.add('hidden');
    spotlightEl.innerHTML = '';
    upcomingSec.classList.remove('hidden');
    renderUpcomingEmisCard();
    banksSec.classList.toggle('hidden', state.groupFilter === 'card' || state.groupFilter === 'loan');
    cardsSec.classList.toggle('hidden', state.groupFilter === 'bank' || state.groupFilter === 'loan');
    txTitle.textContent = state.groupFilter === 'all' ? 'Transactions' : `${state.groupFilter === 'bank' ? 'Bank' : state.groupFilter === 'card' ? 'Credit Card' : 'Slice & Loan'} Transactions`;

    document.getElementById('overviewBanksRow').innerHTML = state.banks.map(b => {
      const monthSpend = state.transactions
        .filter(t => t.accountId === b.id && t.type === 'debit' && normalizeMonthKey(t.date) === curMonth)
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      return `
        <button type="button" data-focus-acc="${b.id}" class="acc-card-btn text-left w-full bg-white rounded-2xl p-3.5 card-shadow">
          <div class="flex items-center gap-2 mb-1.5">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${b.color}"></span>
            <p class="text-xs font-bold text-slate-800 truncate">${escapeHtml(b.name)}</p>
          </div>
          <p class="text-lg font-bold text-slate-900">${formatINR(displayBankBalance(b))}</p>
          <p class="text-[11px] text-rose-600 font-medium mt-0.5">Used: ${formatINR(monthSpend)}</p>
          ${bankBalanceNote(b)}
        </button>`;
    }).join('');
    renderOverviewCards();
  }

  document.getElementById('txCountLabel').textContent = `${txs.length} transaction${txs.length === 1 ? '' : 's'}`;
  const list = document.getElementById('txList');
  if (txs.length === 0) {
    list.innerHTML = `<div class="py-10 text-center text-sm text-slate-400">${isSingle ? `${escapeHtml(selectedInfo.name)} ke liye is filter mein koi transactions nahi hain.` : 'No transactions for this filter.'}</div>`;
  } else {
    list.innerHTML = txs.map(t => {
      const info = getAccountInfo(t.accountId);
      const isCr = t.type === 'credit';
      return `
        <div data-tx-detail="${t.id}" role="button" tabindex="0" aria-label="Transaction details dekho" class="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 active:bg-slate-100 px-1 rounded-xl transition-colors cursor-pointer">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isCr ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}">
              <i data-lucide="${isCr ? 'arrow-down-left' : 'arrow-up-right'}" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <p class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(t.merchant)}</p>
              <p class="text-[11px] text-slate-500 truncate">${escapeHtml(info.name)} • ${escapeHtml(t.category)} • ${escapeHtml(t.source || 'Manual')}</p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <div class="text-right">
              <p class="text-sm font-bold ${isCr ? 'text-emerald-600' : 'text-slate-900'}">${isCr ? '+' : '-'}${formatINR(t.amount)}</p>
              <p class="text-[11px] text-slate-400">${escapeHtml(t.date)}</p>
            </div>
            <button type="button" aria-label="Delete transaction" data-del-tx="${t.id}" class="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>`;
    }).join('');
  }
  window.lucide?.createIcons();
}

function openAccountLiquid(accId, tappedEl) {
  state.accountFilter = accId;
  state.activeKpi = null;
  renderOverview();
  const spot = document.getElementById('accountSpotlight');
  if (spot) {
    if (tappedEl && tappedEl.getBoundingClientRect) {
      const r = tappedEl.getBoundingClientRect();
      const ox = Math.min(95, Math.max(5, ((r.left + r.width / 2) / Math.max(1, window.innerWidth)) * 100));
      spot.style.setProperty('--liquid-ox', ox + '%');
    }
    spot.classList.remove('liquid-exit', 'liquid-enter');
    void spot.offsetWidth; /* animation restart */
    spot.classList.add('liquid-enter');
    spot.addEventListener('animationend', () => spot.classList.remove('liquid-enter'), { once: true });
    requestAnimationFrame(() => spot.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
}
function closeAccountLiquid() {
  const spot = document.getElementById('accountSpotlight');
  const finish = () => { state.accountFilter = 'all'; renderOverview(); };
  if (!spot || spot.classList.contains('hidden') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
  spot.classList.remove('liquid-enter');
  spot.classList.add('liquid-exit');
  setTimeout(finish, 320);
}
function renderAccountSpotlight(accId, filteredTxs, curMonth) {
  const wrap = document.getElementById('accountSpotlight');
  if (!wrap) return;
  const bank = state.banks.find(b => b.id === accId);
  const card = state.cards.find(c => c.id === accId);
  const sumCr = filteredTxs.filter(t => t.type === 'credit').reduce((s, t) => s + Number(t.amount || 0), 0);
  const sumDr = filteredTxs.filter(t => t.type === 'debit').reduce((s, t) => s + Number(t.amount || 0), 0);
  const net = sumCr - sumDr;
  const monthLabel = (() => {
    const [cy, cm] = curMonth.split('-');
    return new Date(Number(cy), Number(cm) - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
  })();

  let leftCardHtml = '';
  let rightSummaryHtml = '';

  if (bank) {
    const monthSpend = state.transactions.filter(t => t.accountId === bank.id && t.type === 'debit' && !isDueReminderTx(t) && (t.date || '').startsWith(curMonth)).reduce((s, t) => s + Number(t.amount || 0), 0);
    const monthCr = state.transactions.filter(t => t.accountId === bank.id && t.type === 'credit' && (t.date || '').startsWith(curMonth)).reduce((s, t) => s + Number(t.amount || 0), 0);
    leftCardHtml = `
      <div class="anim-slide-left bg-white rounded-2xl p-5 card-shadow space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-3 h-10 rounded-full shrink-0" style="background:${bank.color}"></span>
            <div class="min-w-0">
              <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">Bank Account</span>
              <h3 class="text-lg font-bold text-slate-900 truncate mt-1">${escapeHtml(bank.name)}</h3>
            </div>
          </div>
          <button type="button" data-quick-edit-bank="${bank.id}" class="text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 rounded-xl shrink-0">Edit</button>
        </div>
        <div>
          <p class="text-xs text-slate-500">Current Balance</p>
          <p class="text-3xl font-extrabold text-slate-900 mt-0.5">${formatINR(displayBankBalance(bank))}</p>
          ${bankBalanceNote(bank)}
        </div>
        <div class="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
          <div class="bg-emerald-50 rounded-xl p-2.5"><p class="text-[10px] font-medium text-emerald-700">${monthLabel} In</p><p class="text-sm font-bold text-emerald-800">+${formatINR(monthCr)}</p></div>
          <div class="bg-rose-50 rounded-xl p-2.5"><p class="text-[10px] font-medium text-rose-700">${monthLabel} Used</p><p class="text-sm font-bold text-rose-800">-${formatINR(monthSpend)}</p></div>
        </div>
      </div>`;
    rightSummaryHtml = `
      <div class="anim-fade-up bg-white rounded-2xl p-5 card-shadow flex flex-col justify-between gap-4">
        <div>
          <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">${escapeHtml(bank.name)} — Filtered Summary</h4>
          <p class="text-xs text-slate-500 mt-0.5">Neeche is bank ke saare matching transactions dikh rahe hain.</p>
        </div>
        <div class="grid grid-cols-3 gap-2.5">
          <div class="bg-slate-50 rounded-xl p-3"><p class="text-[10px] font-medium text-slate-500">Total Credits</p><p class="text-base font-bold text-emerald-600 mt-0.5">${formatINR(sumCr)}</p></div>
          <div class="bg-slate-50 rounded-xl p-3"><p class="text-[10px] font-medium text-slate-500">Total Debits</p><p class="text-base font-bold text-rose-600 mt-0.5">${formatINR(sumDr)}</p></div>
          <div class="bg-slate-50 rounded-xl p-3"><p class="text-[10px] font-medium text-slate-500">Net Flow</p><p class="text-base font-bold ${net >= 0 ? 'text-emerald-700' : 'text-rose-700'} mt-0.5">${net >= 0 ? '+' : '-'}${formatINR(Math.abs(net))}</p></div>
        </div>
        <div class="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
          <span>Entries found: <strong class="text-slate-900">${filteredTxs.length}</strong></span>
          <button type="button" data-acc-reset="all" class="text-indigo-600 hover:underline font-semibold">← Back to All Overview</button>
        </div>
      </div>`;
  } else if (card) {
    const shared = isAxisShared(card);
    const rule = getCardRule(card.id);
    const effLimit = shared ? getSharedLimit(card) : (Number(card.limit) || 0);
    const out = Number(card.outstanding) || 0;
    const emiOut = Number(card.emiOutstanding) || 0;
    const totalUsed = shared ? getSharedUsed(card) : (out + emiOut);
    const avail = getCardAvailable(card);
    const pct = effLimit > 0 ? Math.min(100, Math.round((totalUsed / effLimit) * 100)) : 0;
    const barColor = pct > 50 ? 'bg-rose-500' : pct > 30 ? 'bg-amber-500' : 'bg-emerald-500';
    const madEst = calcMadAndInterest(card.id, out, 0, null, 30);

    leftCardHtml = `
      <div class="anim-slide-left bg-white rounded-2xl p-5 card-shadow space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-3 h-10 rounded-full shrink-0" style="background:${card.color}"></span>
            <div class="min-w-0">
              <span class="text-[10px] font-bold uppercase tracking-wider ${shared ? 'text-fuchsia-700 bg-fuchsia-50' : 'text-indigo-700 bg-indigo-50'} px-2 py-0.5 rounded-md">${shared ? 'Shared Limit: '+escapeHtml(sharedGroupOf(card)) : 'Credit Card'}</span>
              <h3 class="text-lg font-bold text-slate-900 truncate mt-1">${escapeHtml(card.name)}</h3>
            </div>
          </div>
          <button type="button" data-quick-edit-card="${card.id}" class="text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 rounded-xl shrink-0">Edit</button>
        </div>
        <div>
          <p class="text-xs text-slate-500">${shared ? 'Shared Available Limit' : 'Available Limit'} (Limit: ${formatINR(effLimit)})</p>
          <p class="text-3xl font-extrabold text-emerald-700 mt-0.5">${formatINR(avail)}</p>
        </div>
        <div>
          <div class="flex justify-between text-[11px] text-slate-500 mb-1"><span>Total Used: <strong class="text-slate-800">${formatINR(totalUsed)}</strong></span><span class="font-semibold">${pct}%</span></div>
          <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor} rounded-full transition-all duration-500" style="width:${pct}%"></div></div>
        </div>
      </div>`;

    rightSummaryHtml = `
      <div class="anim-fade-up bg-white rounded-2xl p-5 card-shadow flex flex-col justify-between gap-4">
        <div>
          <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">${escapeHtml(card.name)} — Details, GST &amp; MAD Risk</h4>
          <p class="text-xs text-slate-500 mt-0.5">Due: <strong class="text-slate-800">${escapeHtml(card.dueDate || 'Not set')}</strong> • Finance Charge: <strong>${rule.monthlyRate}%/mo</strong> (${rule.annualLabel})</p>
        </div>
        <div class="grid grid-cols-3 gap-2.5">
          <div class="bg-rose-50 rounded-xl p-3"><p class="text-[10px] font-medium text-rose-700">Outstanding</p><p class="text-base font-bold text-rose-800 mt-0.5">${formatINR(out)}</p></div>
          <div class="bg-violet-50 rounded-xl p-3"><p class="text-[10px] font-medium text-violet-700">EMI Balance</p><p class="text-base font-bold text-violet-800 mt-0.5">${formatINR(emiOut)}</p></div>
          <div class="bg-amber-50 rounded-xl p-3"><p class="text-[10px] font-medium text-amber-700">Est. Min Due (${rule.madPct}%)</p><p class="text-base font-bold text-amber-800 mt-0.5">${formatINR(madEst.mad)}</p></div>
        </div>
        ${out > 0 ? `<p class="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">Sirf MAD bharne par 30 din mein ~<strong>${formatINRDec(madEst.interest)}</strong> interest + <strong>${formatINRDec(madEst.gst)}</strong> IGST (18%) lagega.</p>` : ''}
        <div class="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
          <span>Card Spend: <strong class="text-rose-600">${formatINR(sumDr)}</strong> • Entries: <strong class="text-slate-900">${filteredTxs.length}</strong></span>
          <button type="button" data-acc-reset="all" class="text-indigo-600 hover:underline font-semibold">← Back to All</button>
        </div>
      </div>`;
  } else if (accId === 'personal_loan') {
    const otherLoans = state.loans.filter(l => l.provider !== 'Slice');
    const otherOut = otherLoans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0);
    const otherEmi = otherLoans.reduce((s, l) => s + (Number(l.emi) || 0), 0);
    leftCardHtml = `
      <div class="anim-slide-left bg-gradient-to-br from-teal-600 to-emerald-700 text-white rounded-2xl p-5 shadow-md space-y-4">
        <div>
          <span class="text-[10px] font-bold uppercase tracking-wider text-teal-100">Non-Slice Loans</span>
          <h3 class="text-lg font-bold mt-0.5">Personal &amp; Other Loans</h3>
        </div>
        <div>
          <p class="text-xs text-teal-100">Total Remaining Balance</p>
          <p class="text-3xl font-extrabold mt-0.5">${formatINR(otherOut)}</p>
        </div>
        <p class="text-xs text-teal-100">Total Monthly EMI: <strong>${formatINR(otherEmi)}</strong></p>
      </div>`;
    rightSummaryHtml = `
      <div class="anim-fade-up bg-white rounded-2xl p-5 card-shadow flex flex-col justify-between gap-3">
        <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Active Personal / Other Loans (${otherLoans.length})</h4>
        <div class="space-y-2 max-h-40 overflow-y-auto">
          ${otherLoans.length ? otherLoans.map(l => `
            <div class="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2">
              <span class="font-semibold text-slate-800">${escapeHtml(l.name)} <span class="text-slate-400">(${escapeHtml(l.provider)})</span></span>
              <span class="font-bold text-teal-700">${formatINR(l.outstanding)} • EMI ${formatINR(l.emi)}</span>
            </div>`).join('') : '<p class="text-xs text-slate-400">Koi personal/other loan nahi hai.</p>'}
        </div>
        <div class="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
          <span>Entries found: <strong class="text-slate-900">${filteredTxs.length}</strong></span>
          <button type="button" data-acc-reset="all" class="text-indigo-600 hover:underline font-semibold">← Back to All</button>
        </div>
      </div>`;
  } else {
    // Strictly ONLY Slice Borrow loans
    const sliceLoans = state.loans.filter(l => l.provider === 'Slice');
    const sliceUsed = sliceLoans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0);
    const sliceEmi = sliceLoans.reduce((s, l) => s + (Number(l.emi) || 0), 0);
    const sliceAvail = Math.max(0, (Number(state.sliceLimit) || 28500) - sliceUsed);
    const pct = state.sliceLimit > 0 ? Math.min(100, Math.round((sliceUsed / state.sliceLimit) * 100)) : 0;

    leftCardHtml = `
      <div class="anim-slide-left bg-gradient-to-br from-violet-600 to-indigo-700 text-white rounded-2xl p-5 shadow-md space-y-4">
        <div>
          <span class="text-[10px] font-bold uppercase tracking-wider text-violet-200">Slice Borrow App (Only Slice)</span>
          <h3 class="text-lg font-bold mt-0.5">Slice Borrow</h3>
        </div>
        <div>
          <p class="text-xs text-violet-100">Available Limit (Total: ${formatINR(state.sliceLimit)})</p>
          <p class="text-3xl font-extrabold mt-0.5">${formatINR(sliceAvail)}</p>
        </div>
        <div>
          <div class="flex justify-between text-[11px] text-violet-100 mb-1"><span>Used: <strong>${formatINR(sliceUsed)}</strong></span><span>Slice EMI: <strong>${formatINR(sliceEmi)}</strong></span></div>
          <div class="w-full h-2 bg-white/20 rounded-full overflow-hidden"><div class="h-full bg-white rounded-full transition-all duration-500" style="width:${pct}%"></div></div>
        </div>
      </div>`;

    rightSummaryHtml = `
      <div class="anim-fade-up bg-white rounded-2xl p-5 card-shadow flex flex-col justify-between gap-3">
        <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Active Slice Borrows (${sliceLoans.length})</h4>
        <div class="space-y-2 max-h-40 overflow-y-auto">
          ${sliceLoans.length ? sliceLoans.map(l => `
            <div class="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2">
              <span class="font-semibold text-slate-800">${escapeHtml(l.name)}</span>
              <span class="font-bold text-violet-700">${formatINR(l.outstanding)} • EMI ${formatINR(l.emi)}</span>
            </div>`).join('') : '<p class="text-xs text-slate-400">Abhi koi active Slice borrow nahi hai. Personal loans ab alag tab mein dikhte hain.</p>'}
        </div>
        <div class="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
          <span>Entries found: <strong class="text-slate-900">${filteredTxs.length}</strong></span>
          <button type="button" data-acc-reset="all" class="text-indigo-600 hover:underline font-semibold">← Back to All</button>
        </div>
      </div>`;
  }

  wrap.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
    <div class="lg:col-span-5">${leftCardHtml}</div>
    <div class="lg:col-span-7">${rightSummaryHtml}</div>
  </div>`;
}

function renderOverviewCards() {
  const container = document.getElementById('overviewCardsRow');
  if (!container) return;
  if (!state.cards.length) { container.innerHTML = '<p class="col-span-full text-xs text-slate-600 bg-white/70 rounded-2xl px-4 py-5 text-center card-shadow">Koi credit card nahi hai. Banks &amp; Cards tab se Add Card karo.</p>'; return; }
  container.innerHTML = state.cards.map(c => {
    const shared = isAxisShared(c);
    const out = Number(c.outstanding) || 0;
    const emiOut = Number(c.emiOutstanding) || 0;
    const totalUsed = shared ? getSharedUsed(card) : (out + emiOut);
    const effLimit = shared ? getSharedLimit(c) : (Number(c.limit) || 0);
    const avail = getCardAvailable(c);
    const pct = effLimit > 0 ? Math.min(100, Math.round((totalUsed / effLimit) * 100)) : 0;
    const barColor = pct > 50 ? 'bg-rose-500' : pct > 30 ? 'bg-amber-500' : 'bg-emerald-500';
    return `
      <button type="button" data-focus-acc="${c.id}" class="acc-card-btn text-left w-full bg-white rounded-2xl p-3.5 card-shadow space-y-1.5">
        <div class="flex items-center justify-between gap-1.5">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${c.color}"></span>
            <p class="text-xs font-bold text-slate-800 truncate">${escapeHtml(c.name)}</p>
          </div>
          <span class="text-[10px] font-semibold ${shared ? 'text-fuchsia-700 bg-fuchsia-50 px-1.5 py-0.5 rounded' : 'text-slate-400'} shrink-0">${shared ? 'Shared ' + pct + '%' : pct + '%'}</span>
        </div>
        <div>
          <p class="text-[10px] text-slate-500">${shared ? 'Shared Available Limit' : 'Available Limit'}</p>
          <p class="text-lg font-bold text-emerald-700">${formatINR(avail)}</p>
        </div>
        <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor} rounded-full" style="width:${pct}%"></div></div>
        <div class="flex items-center justify-between text-[11px] pt-0.5">
          <span class="text-rose-600 font-medium">Out: ${formatINR(out)}</span>
          ${emiOut > 0 ? `<span class="text-violet-700 font-semibold">EMI: ${formatINR(emiOut)}</span>` : `<span class="text-slate-400">Due: ${escapeHtml(c.dueDate || '-')}</span>`}
        </div>
        <div class="flex items-center justify-between text-[10px]"><span class="text-rose-600">Billed: ${formatINR(getBillingCycle(c).billedDue)}</span><span class="text-indigo-600">Next: ${formatINR(getBillingCycle(c).currentSpend)}</span>
        </div>
      </button>`;
  }).join('');
}

function renderAccounts() {
  const curMonth = getCurrentMonthKey();
  document.getElementById('banksGrid').innerHTML = state.banks.map(b => {
    const monthSpend = state.transactions.filter(t => t.accountId === b.id && t.type === 'debit' && !isDueReminderTx(t) && normalizeMonthKey(t.date) === curMonth).reduce((s, t) => s + Number(t.amount || 0), 0);
    const monthCr = state.transactions.filter(t => t.accountId === b.id && t.type === 'credit' && normalizeMonthKey(t.date) === curMonth).reduce((s, t) => s + Number(t.amount || 0), 0);
    return `
      <div data-focus-acc="${b.id}" role="button" tabindex="0" aria-label="${escapeHtml(b.name)} status dekho" class="bg-white rounded-2xl p-4 card-shadow space-y-3 cursor-pointer active:bg-slate-50">
        <div class="flex items-start justify-between">
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-2.5 h-8 rounded-full shrink-0" style="background:${b.color}"></div>
            <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(b.name)}</p>
          </div>
          <button data-edit-bank="${b.id}" class="text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded-lg">Edit</button>
        </div>
        <div>
          <p class="text-[11px] text-slate-500">Current Balance</p>
          <p class="text-xl font-bold text-slate-900">${formatINR(displayBankBalance(b))}</p>
          ${bankBalanceNote(b)}
        </div>
        <div class="flex justify-between text-[11px] pt-2 border-t border-slate-100">
          <span class="text-emerald-600 font-semibold">In: +${formatINR(monthCr)}</span>
          <span class="text-rose-600 font-semibold">Used: -${formatINR(monthSpend)}</span>
        </div>
      </div>`;
  }).join('');

  document.getElementById('cardsGrid').innerHTML = state.cards.length ? state.cards.map(c => {
    const shared = isAxisShared(c);
    const rule = getCardRule(c.id);
    const effLimit = shared ? getSharedLimit(c) : (Number(c.limit) || 0);
    const totalUsed = shared ? getSharedUsed(c) : ((Number(c.outstanding) || 0) + (Number(c.emiOutstanding) || 0));
    const avail = getCardAvailable(c);
    const pct = effLimit > 0 ? Math.min(100, Math.round((totalUsed / effLimit) * 100)) : 0;
    const barColor = pct > 50 ? 'bg-rose-500' : pct > 30 ? 'bg-amber-500' : 'bg-emerald-500';
    const hasEmi = Number(c.emiOutstanding) > 0;
    const rate = Number(c.emiRateAnnual) || rule.emiRateAnnual;
    const emiInterestEst = hasEmi ? (Number(c.emiOutstanding) * (rate / 12 / 100)) : 0;
    const emiGstEst = emiInterestEst * 0.18;

    return `
      <div class="bg-white rounded-2xl p-4 card-shadow flex flex-col gap-2.5">
        <div class="flex items-start justify-between">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${c.color}"></span>
              <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(c.name)}</p>
            </div>
            <p class="text-[11px] text-slate-500 mt-0.5">Due: ${escapeHtml(c.dueDate || 'Not set')} • ${rule.monthlyRate}%/mo</p>
            ${shared?`<p class="text-[11px] font-semibold text-fuchsia-700 mt-0.5">Shared Limit: ${escapeHtml(sharedGroupOf(c))} • Combined Limit ${formatINR(effLimit)} • Dono ka used ${formatINR(totalUsed)}</p>`:''}
          </div>
          <span class="flex gap-1 shrink-0"><button data-edit-card="${c.id}" class="text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded-lg">Edit</button>
          <button data-remove-card="${c.id}" class="text-[11px] font-semibold text-rose-600 hover:bg-rose-50 px-2 py-1 rounded-lg">Remove</button></span>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-1">
          <div class="bg-emerald-50 rounded-xl px-2.5 py-1.5">
            <p class="text-[10px] text-emerald-700 font-medium">${shared ? 'Shared Avail' : 'Available'}</p>
            <p class="text-sm font-bold text-emerald-800">${formatINR(avail)}</p>
          </div>
          <div class="bg-rose-50 rounded-xl px-2.5 py-1.5">
            <p class="text-[10px] text-rose-700 font-medium">Outstanding</p>
            <p class="text-sm font-bold text-rose-800">${formatINR(c.outstanding)}</p>
          </div>
        </div>
        ${hasEmi ? `
          <div class="bg-violet-50 border border-violet-100 rounded-xl px-2.5 py-2 text-[11px] text-violet-900 space-y-0.5">
            ${normalizeEmiPlans(c).map(p=>{const bd=planBreakdown(p,c);return `<div class="flex justify-between"><span>${escapeHtml(p.name||'EMI')}: principal ${formatINR(p.principal)} • ${p.remMonths||0} mo left • EMI ${formatINR(bd.monthly)} + IGST ${formatINR(bd.igst)}</span><strong>${formatINR(bd.totalHit)}/mo</strong></div>`;}).join('')}
            <div class="flex justify-between"><span>EMI Principal Total:</span><strong>${formatINR(c.emiOutstanding)}</strong></div>
            <div class="flex justify-between"><span>Remaining Balance (interest+GST):</span><strong>${formatINR(cardEmiRemainingPayable(c))}</strong></div>
            <div class="flex justify-between"><span>Monthly EMI Total:</span><strong>${formatINR(c.emiMonthly)}</strong></div>
          </div>` : ''}
        ${billingHtml(c)}
        <div>
          <div class="flex justify-between text-[10px] text-slate-500 mb-1"><span>Total Used: ${formatINR(totalUsed)}</span><span>${pct}%</span></div>
          <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor} rounded-full" style="width:${pct}%"></div></div>
        </div>
      </div>`;
  }).join('') : '<div class="col-span-full bg-white/80 rounded-2xl p-6 text-center text-sm text-slate-600 border border-dashed border-slate-300">Koi credit card nahi hai. Upar <strong>+ Add Card</strong> se add karo.</div>';
}

function renderLoanCard(l) {
  const isToday = (() => {
    const info = getDaysUntilDueDay(l.dueDate);
    return info && info.diffDays === 0;
  })();
  return `
    <div class="bg-white rounded-2xl p-4 card-shadow space-y-2.5 ${isToday ? 'emi-due-today' : ''}">
      <div class="flex items-start justify-between">
        <div>
          <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-lg ${l.provider === 'Slice' ? 'bg-violet-50 text-violet-700' : 'bg-teal-50 text-teal-700'}">${escapeHtml(l.provider)}</span>
          <h3 class="text-sm font-bold text-slate-900 mt-1 flex items-center gap-1.5">
            ${isToday ? '<span class="emi-due-dot"></span>' : ''}
            ${escapeHtml(l.name)}
          </h3>
        </div>
        <div class="flex gap-1">
          <button data-edit-loan="${l.id}" class="text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded-lg">Edit</button>
          <button type="button" aria-label="Delete loan" data-del-loan="${l.id}" class="p-1 text-slate-500 hover:text-rose-600 rounded-lg"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] text-slate-500">Remaining</p><p class="text-base font-bold text-slate-900">${formatINR(l.outstanding)}</p></div>
        <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] text-slate-500">Monthly EMI</p><p class="text-base font-bold text-violet-700">${formatINR(l.emi)}</p></div>
      </div>
      <p class="text-[11px] ${isToday ? 'text-rose-700 font-bold' : 'text-slate-500'}">Months left: <strong>${l.remMonths || 0} / ${l.totalMonths || 0}</strong> • Due: <strong>${escapeHtml(l.dueDate || 'Not set')}${isToday ? ' (TODAY!)' : ''}</strong></p>
    </div>`;
}


/* ---- Closed Loans: complete loan/EMI auto yahan shift, data delete nahi ---- */
function isClosedLoan(l) {
  if (!l) return false;
  if (l.closedAt || String(l.status || '').toLowerCase() === 'closed') return true;
  const out = Number(l.outstanding) || 0;
  const rem = Number(l.remMonths) || 0;
  const tot = Number(l.totalMonths) || 0;
  return out <= 0 && rem <= 0 && tot > 0;
}
function isClosedCardEmi(c) {
  return c && (Number(c.emiOutstanding) || 0) <= 0 && (Number(c.emiRemMonths) || 0) <= 0 && (Number(c.emiTotalMonths) || 0) > 0;
}
function loanTotalPaid(l) {
  if (Number(l.totalPaid) > 0) return Number(l.totalPaid);
  const tx = state.transactions.filter(t => !isDueReminderTx(t) && (String(t.payTarget || '') === `loan:${l.id}` || (t.type === 'debit' && String(t.merchant || '').toLowerCase().includes(String(l.name || '').toLowerCase().split(' ')[0]) && /emi|loan/i.test(`${t.merchant} ${t.category}`))));
  const sum = tx.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  if (sum > 0) return sum;
  return (Number(l.emi) || 0) * (Number(l.totalMonths) || 0);
}
function loanClosedDate(l) {
  if (l.closedAt) return l.closedAt;
  const tx = state.transactions.filter(t => String(t.payTarget || '') === `loan:${l.id}`).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  return tx.length ? tx[0].date : '';
}
function getClosedItems() {
  const items = [];
  state.loans.filter(isClosedLoan).forEach(l => items.push({ name: l.name, provider: l.provider || 'Loan', totalPaid: loanTotalPaid(l), closedDate: loanClosedDate(l), months: Number(l.totalMonths) || 0, emi: Number(l.emi) || 0 }));
  state.cards.filter(isClosedCardEmi).forEach(c => items.push({ name: `${c.name} EMI`, provider: 'Card EMI', totalPaid: (Number(c.emiMonthly) || 0) * (Number(c.emiTotalMonths) || 0), closedDate: c.emiClosedAt || '', months: Number(c.emiTotalMonths) || 0, emi: Number(c.emiMonthly) || 0 }));
  try { const cl = computeCarLoan(state.carLoan); if (cl && cl.closed) items.push({ name: 'Car Loan', provider: 'Car Loan', totalPaid: cl.totalPaid || 0, closedDate: cl.closedDate || '', months: cl.totalEmi || 60, emi: cl.emiAmount || 12527 }); } catch (e) {}
  return items;
}
function renderClosedLoans() {
  const grid = document.getElementById('closedLoansGrid'); if (!grid) return;
  const items = getClosedItems();
  const sumEl = document.getElementById('closedSummary');
  if (sumEl) sumEl.textContent = items.length ? `${items.length} loan/EMI closed • Kul paid ${formatINR(items.reduce((s, i) => s + i.totalPaid, 0))}` : '';
  grid.innerHTML = items.length ? items.map(i => `
    <div class="bg-white rounded-2xl p-4 card-shadow space-y-2">
      <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700">${escapeHtml(i.provider)} • CLOSED ✓</span>
      <h3 class="text-sm font-bold text-slate-900">${escapeHtml(i.name)}</h3>
      <div class="grid grid-cols-2 gap-2">
        <div class="bg-emerald-50 rounded-xl p-2"><p class="text-[10px] text-slate-500">Total Paid</p><p class="text-base font-bold text-emerald-700">${formatINR(i.totalPaid)}</p></div>
        <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] text-slate-500">EMI / Months</p><p class="text-sm font-bold text-slate-900">${formatINR(i.emi)} × ${i.months}</p></div>
      </div>
      <p class="text-[11px] text-slate-500">Complete: <strong>${i.closedDate ? escapeHtml(String(i.closedDate)) : 'Date record nahi'}</strong> • Balance ₹0</p>
    </div>`).join('')
    : '<div class="col-span-full bg-white/80 rounded-2xl p-6 text-center text-sm text-slate-500 border border-dashed border-slate-300">Abhi koi loan/EMI closed nahi hai. Jaise hi koi poora paid hoga (balance ₹0, months khatm), wo apne aap yahan aa jayega.</div>';
  window.lucide?.createIcons();
}

function renderLoans() {
  const sliceLoans = state.loans.filter(l => l.provider === 'Slice' && !isClosedLoan(l));
  const otherLoans = state.loans.filter(l => l.provider !== 'Slice' && !isClosedLoan(l));

  const sliceUsed = sliceLoans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0);
  const sliceEmi = sliceLoans.reduce((s, l) => s + (Number(l.emi) || 0), 0);
  const sliceAvail = Math.max(0, (Number(state.sliceLimit) || 28500) - sliceUsed);
  const pct = state.sliceLimit > 0 ? Math.min(100, Math.round((sliceUsed / state.sliceLimit) * 100)) : 0;

  document.getElementById('sliceTotalDisplay').textContent = formatINR(state.sliceLimit);
  document.getElementById('sliceAvailDisplay').textContent = formatINR(sliceAvail);
  document.getElementById('sliceUsedDisplay').textContent = formatINR(sliceUsed);
  document.getElementById('sliceEmiDisplay').textContent = formatINR(sliceEmi);
  document.getElementById('sliceProgressBar').style.width = `${pct}%`;

  document.getElementById('sliceCountLabel').textContent = `${sliceLoans.length} active`;
  document.getElementById('sliceLoansGrid').innerHTML = sliceLoans.length === 0
    ? `<div class="col-span-full bg-white/80 rounded-2xl p-6 text-center text-sm text-slate-400 border border-dashed border-slate-200">Abhi koi Slice borrow nahi hai.</div>`
    : sliceLoans.map(renderLoanCard).join('');

  document.getElementById('otherLoanCountLabel').textContent = `${otherLoans.length} active`;
  document.getElementById('otherLoansGrid').innerHTML = otherLoans.length === 0
    ? `<div class="col-span-full bg-white/80 rounded-2xl p-6 text-center text-sm text-slate-400 border border-dashed border-slate-200">Koi Personal Loan ya Other Loan add nahi hai. Upar <strong>+ Add Borrow / Loan / EMI</strong> se add karo.</div>`
    : otherLoans.map(renderLoanCard).join('');

  window.lucide?.createIcons();
}

/* ---------------- Sync & API ---------------- */

async function pushStateToSheet(opts = {}) {
  try {
    showToast('Saving to Google Sheet...');
    await fetch(getSheetApiUrl(), {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        key: localStorage.getItem(API_KEY_STORAGE) || '',
        action: 'saveState',
        onlyBanks: !!opts.onlyBanks,
        onlyLoans: !!opts.onlyLoans,
        sliceLimit: state.sliceLimit,
        paidMarks: state.paidMarks,
        banks: state.banks,
        cards: opts.onlyBanks ? undefined : state.cards,
        loans: opts.onlyBanks ? undefined : state.loans
      })
    });
    showToast('Sheet ko bhej diya — Sync karke confirm kar lo.');
  } catch (e) {
    showToast('Saved locally — Sheet push failed.');
  }
}

async function pushTxToSheet(tx) {
  try {
    await fetch(getSheetApiUrl(), {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        key: getApiKey(),
        action: 'addTx',
        id: tx.id, accountId: tx.accountId, payTarget: tx.payTarget || '',
        date: tx.date,
        type: tx.type === 'credit' ? 'Credit' : 'Debit',
        amount: tx.amount,
        accountName: getAccountInfo(tx.accountId).name,
        merchant: tx.merchant,
        category: tx.category,
        source: tx.source || 'Manual',
        rawText: tx.rawText || 'Added from Dashboard'
      })
    });
  } catch (e) {}
}

async function deleteTxFromSheet(tx) {
  if (!tx) return;
  try {
    await fetch(getSheetApiUrl(), {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        key: getApiKey(),
        action: 'deleteTx',
        id: tx.id, accountId: tx.accountId, payTarget: tx.payTarget || '',
        date: tx.date,
        type: tx.type === 'credit' ? 'Credit' : 'Debit',
        amount: tx.amount,
        accountName: getAccountInfo(tx.accountId).name
      })
    });
  } catch (e) {}
}


async function deleteLoanFromSheet(loanId) {
  if (!loanId) return;
  try {
    await fetch(getSheetApiUrl(), {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        key: getApiKey(),
        action: 'deleteLoan',
        loanId: loanId
      })
    });
  } catch (e) {}
}

let _syncSeq = 0;
async function syncFromGoogleSheet(showMsg = false) {
  const mySeq = ++_syncSeq;
  const btn = document.getElementById('syncSheetBtn');
  const icon = btn ? btn.querySelector('svg, i') : null;
  if (icon) icon.classList.add('animate-spin');
  try {
    const apiKey = showMsg ? getApiKey() : (localStorage.getItem(API_KEY_STORAGE) || '');
    if (!apiKey) {
      if (showMsg) showToast('Secret key required to sync.');
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    let res;
    try { res = await fetch(getSheetApiUrl() + '?key=' + encodeURIComponent(apiKey) + '&t=' + Date.now(), { signal: ctrl.signal }); }
    finally { clearTimeout(timer); }
    if (mySeq !== _syncSeq) return; /* purana sync naye ko overwrite nahi karega */
    const raw = await res.text();
    let data;
    try { data = JSON.parse(raw); } catch (e) {
      if (showMsg) showToast(res.status === 403
        ? 'Sync failed — Apps Script deployment access band hai. Deploy > Anyone karo.'
        : 'Sync failed — server ne JSON nahi bheja (HTTP ' + res.status + ').');
      return;
    }
    /* Server error JSON aaye to success bilkul nahi dikhana */
    if (!data || typeof data !== 'object' || data.error) {
      const errMsg = data && data.error ? String(data.error) : 'Empty response';
      if (/unauthor/i.test(errMsg)) {
        localStorage.removeItem(API_KEY_STORAGE);
        if (showMsg) showToast('Wrong Secret Key — please try again.');
      } else if (showMsg) {
        showToast('Sync failed — ' + errMsg.slice(0, 90));
      }
      return;
    }
    if (!res.ok) {
      if (showMsg) showToast('Sync failed — HTTP ' + res.status);
      return;
    }
    /* Pehle banks/cards/loans (numeric normalize), phir transactions map — custom card orphan nahi hoga */
    const normData = normalizeStateData(data);
    if (normData.banks) state.banks = normData.banks;
    if (normData.cards) {
      const localPlans={}; state.cards.forEach(c=>{if(Array.isArray(c.emiPlans)&&c.emiPlans.length)localPlans[c.id]=c.emiPlans;});
      state.cards = normData.cards.map(c => {
        const card={...c,
          emiRateAnnual: c.emiRateAnnual != null && c.emiRateAnnual !== '' ? Number(c.emiRateAnnual) : getCardRule(c.id).emiRateAnnual,
          statementDay: Number(c.statementDay) || (DEFAULT_CARDS.find(d=>d.id===c.id)||{}).statementDay || 0};
        if(card.id==='onecard' && card.statementDay===30) card.statementDay=22;
        if((!Array.isArray(card.emiPlans)||!card.emiPlans.length)&&localPlans[card.id]) card.emiPlans=localPlans[card.id];
        normalizeEmiPlans(card);
        return card;
      });
    }
    if (normData.loans) state.loans = normData.loans;
    if (Number(data.sliceLimit) > 0) state.sliceLimit = Number(data.sliceLimit);
    if (data.carLoan !== undefined) state.carLoan = data.carLoan;
    if (Array.isArray(data.transactions) && data.transactions.length) {
      const seen = new Set();
      const cleaned = [];
      data.transactions.forEach(t => {
        if (!t || typeof t !== 'object') return;
        const mLow = String(t.merchant || '').toLowerCase();
        if (mLow.includes('view the below e-mailer') || mLow.includes('choosing dbs')) return;
        const accountName = String(t.accountName || t.account || '').trim();
        const knownId = ACCOUNT_NAME_TO_ID[accountName]
          || (state.cards.find(c => c.name.toLowerCase() === accountName.toLowerCase()) || {}).id
          || (state.banks.find(b => b.name.toLowerCase() === accountName.toLowerCase()) || {}).id
          || (t.accountId && (state.cards.some(c => c.id === t.accountId) || state.banks.some(b => b.id === t.accountId) || ['slice_loan', 'personal_loan'].includes(t.accountId)) ? t.accountId : '');
        /* Unknown account ko IDFC bank me mat dalo — naam ke saath alag rakho */
        const accountId = knownId || (accountName
          ? 'unknown_' + accountName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
          : 'unknown_account');
        const norm = {
          id: t.id || ('sheet_' + cleaned.length + '_' + txDateKey(t.date)),
          date: t.date,
          type: normTxType(t.type),
          amount: parseAmount(t.amount),
          accountId,
          accountName: knownId ? undefined : (accountName || 'Unknown Account'),
          merchant: String(t.merchant || accountName || 'Transaction').replace(/\s+on\s+\d{1,2}\s*[A-Za-z]{3}.*$/i, '').trim(),
          category: t.category || 'Other',
          source: t.source || 'Sheet',
          payTarget: t.payTarget || undefined
        };
        /* Dedup sirf stable id par — same amount/merchant ke asli duplicate kharche nahi udenge */
        if (t.id) { if (seen.has(t.id)) return; seen.add(t.id); }
        cleaned.push(norm);
      });
      if (cleaned.length) { state.transactions = cleaned; fixKnownCardSpendMisclassification(); }
      else if (showMsg) showToast('Sheet se transactions khaali aaye — purana data rakha hai.');
    } else if (Array.isArray(data.transactions) && !data.transactions.length && state.transactions.length) {
      if (showMsg) showToast('Sheet transactions khaali — local data delete nahi kiya.');
    }

    /* paiseDiye Sheet sync se kabhi overwrite nahi hota — ye phone-local record hai,
       Sheet payload me hai hi nahi, isliye sync ke baad bhi jaisa tha waisa rehta hai. */
    saveState();
    populateDropdowns();
    renderOverview();
    renderAccounts();
    renderLoans();
    renderHistory();
    renderCarLoan();
    renderPaiseDiye();
    if (showMsg) showToast(`Synced ${state.transactions.length} entries & card limits!`);
  } catch (err) {
    if (showMsg) showToast('Sync failed — check Apps Script deployment');
  } finally {
    if (icon) icon.classList.remove('animate-spin');
  }
}

/* ---------------- SMS Parser ---------------- */

function parseSmsText(text) {
  const low = text.toLowerCase();
  /* OTP / declined / failed transaction nahi hai */
  const blockedReason = /\botp\b|one[ -]?time password|do not share/.test(low) ? 'Ye OTP message hai, transaction nahi — save nahi hoga.'
    : /(declined|failed|unsuccessful|rejected|insufficient)/.test(low) ? 'Ye declined/failed message lagta hai — transaction save mat karo.'
    : /(will be debited|scheduled for|auto.?debit.*on)/.test(low) ? 'Ye future/scheduled debit reminder hai — abhi transaction nahi hai.' : '';
  const isPaymentReceived = /(payment\s+(?:of\s+)?(?:rs\.?|inr|₹)?\s*[0-9,]*\s*(?:has\s+been\s+)?received|received\s+(?:rs\.?|inr|₹)?\s*[0-9,]+\s*(?:towards|against|for)\s+(?:your\s+)?(?:credit\s+)?card|payment\s+credited\s+to\s+(?:your\s+)?(?:credit\s+)?card)/.test(low);
  /* Statement / due-reminder pehle: "last payment received" wala statement payment nahi banega,
     aur due bharne ka reminder kharcha ban kar outstanding nahi badhayega.
     Asli spend/payment wording isDueReminderText ke andar pehle jeet ti hai. */
  const isStatement = isDueReminderText(low);
  const isDebitStrong = /(debited\s+by|debited\s+from|is\s+debited|spent\s+on|a\/c.*debited|paid\s+to|paid\s+rs|paid\s+inr|trf\s+to|withdrawn|purchase\s+of|bill payment successful|payment made|payment successful)/.test(low);
  const isCreditStrong = isPaymentReceived || /(credited\s+to\s+your|credited\s+by|has\s+been\s+credited|received\s+(?:rs|inr|₹)|refund\s+of|cashback\s+of|salary\s+credited|deposited\s+to)/.test(low);
  const isCredit = isDebitStrong && !isCreditStrong ? false : (isCreditStrong || (/(credited|received|refund|cashback|salary|deposited)/.test(low) && !/(debited|spent|paid|trf to)/.test(low)));

  /* Amount: pehle TOTAL amount due (Minimum Due kabhi nahi), phir verb ke paas wala,
     phir generic Rs — balance/limit wala amount skip. */
  const amtRe = '([0-9][0-9,]*(?:\\.[0-9]{1,2})?)';
  const totalDueMatch = text.match(new RegExp('(?:total\\s+amount\\s+due|total\\s+due|statement\\s+balance|total\\s+outstanding)\\D{0,25}?(?:rs\\.?|inr|₹)?\\s*' + amtRe, 'i'));
  let amountDueMatch = null;
  if (!totalDueMatch) {
    const re = new RegExp('amount\\s+due\\D{0,25}?(?:rs\\.?|inr|₹)?\\s*' + amtRe, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      const before = text.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
      if (!/(minimum|min\.?)\s*$/.test(before)) { amountDueMatch = m; break; }
    }
  }
  const verbMatch = text.match(new RegExp('(?:debited\\s+by|credited\\s+by|credited\\s+with|spent\\s+of|paid\\s+of|received\\s+of|payment\\s+of|refund\\s+of|transferred\\s+of)\\s*(?:rs\\.?|inr|₹)?\\s*' + amtRe, 'i'))
    || text.match(new RegExp('(?:debited|credited|spent|paid|received|withdrawn)\\D{0,15}?(?:rs\\.?|inr|₹)\\s*' + amtRe, 'i'));
  let genericMatch = null;
  {
    const re = new RegExp('(?:rs\\.?|inr|₹)\\s*' + amtRe, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      const before = text.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
      if (/(avl\.?\s*bal|available\s+balance|balance|limit|minimum|min\.?\s+due)\D*$/.test(before)) continue;
      genericMatch = m; break;
    }
  }
  const amtMatch = isStatement ? (totalDueMatch || amountDueMatch || verbMatch || genericMatch) : (verbMatch || genericMatch);
  let amount = amtMatch ? parseAmount(amtMatch[1]) : '';
  const lakhMatch = text.match(/([0-9]+(?:\.[0-9]+)?)\s*(lakh|lac|crore)\b/i);
  if (lakhMatch && (!amount || amount < 100)) amount = parseFloat(lakhMatch[1]) * (/crore/i.test(lakhMatch[2]) ? 10000000 : 100000);

  const rules = [
    { id: 'axis_flipkart', keys: ['axis flipkart', 'flipkart credit card', 'flipkart axis'] },
    { id: 'axis_neo', keys: ['axis neo', 'neo credit card'] },
    { id: 'axis_amaze', keys: ['axis amaze', 'amaze credit card'] },
    { id: 'onecard', keys: ['onecard', 'one card'] },
    { id: 'kotak_ledge', keys: ['kotak ledge', 'kotak league', 'kotak mahindra bank credit card', 'kotak bank credit card', 'kotak credit card', 'kotak card'] },
    { id: 'idfc_swyp', keys: ['swyp', 'idfc first swyp', 'idfc first bank credit card', 'idfc bank credit card', 'idfc first credit card', 'idfc credit card', 'idfc card'] },
    { id: 'rbl', keys: ['rbl bank credit card', 'rbl credit card', 'rbl card', 'rbl bank', 'rbl'] },
    { id: 'roar', keys: ['roarbank credit card', 'roar credit card', 'roarbank', 'roar card', 'roar'] },
    { id: 'slice_loan', keys: ['slice'] },
    { id: 'idfc_bank', keys: ['idfc first', 'idfc bank', 'idfc'] },
    { id: 'kotak_bank', keys: ['kotak mahindra', 'kotak bank', 'kotak'] },
    { id: 'dbs_bank', keys: ['dbs bank', 'digibank', 'dbs'] },
    { id: 'sbi_bank', keys: ['state bank', 'sbi', 'upi user'] }
  ];
  let accountId = '';
  for (const r of rules) { if (r.keys.some(k => low.includes(k))) { accountId = r.id; break; } }
  const cardRule = rules.find(r => state.cards.some(c => c.id === r.id) && r.keys.some(k => low.includes(k)));
  /* Source bank: card ka naam hata ke dekho, warna "Kotak se IDFC SWYP payment" me IDFC bank galat pakdega */
  let lowNoCard = low;
  if (cardRule) cardRule.keys.forEach(k => { lowNoCard = lowNoCard.split(k).join(' '); });
  const srcMatch = lowNoCard.match(/debited from[^.]{0,40}/);
  const bankSearchText = srcMatch ? srcMatch[0] : lowNoCard;
  const bankRule = rules.find(r => state.banks.some(b => b.id === r.id) && r.keys.some(k => bankSearchText.includes(k)))
    || (srcMatch ? null : rules.find(r => state.banks.some(b => b.id === r.id) && r.keys.some(k => lowNoCard.includes(k))));
  /* Card bill payment link SIRF bank-debit message par, aur bank pehchana ho tabhi.
     "Payment received" card par credit hai — bank guess karke debit nahi karna. */
  let payTarget = '';
  const mentionsCardPayment = /(credit card payment|card payment|payment.*towards|towards.*credit card|bill payment|paid.*credit card|paid.*towards|debited.*credit card|payment successful|payment made)/.test(low);
  let needsReview = '';
  if (cardRule && mentionsCardPayment && !isStatement && !isPaymentReceived && isDebitStrong) {
    payTarget = `card_bill:${cardRule.id}`;
    if (bankRule) accountId = bankRule.id;
    else { accountId = ''; needsReview = 'Card payment hai par source bank pehchana nahi gaya — bank select karke save karo, card se debit nahi hoga.'; }
  } else if (cardRule && isPaymentReceived && !isStatement) {
    accountId = cardRule.id;
  }
  /* Card spend guard: "spent on your X Bank Credit Card ending XX1253" hamesha
     card spend hai, bank debit kabhi nahi. Bank ke naam se uska card dhundho;
     ek se zyada card ho (Axis) ya card na mile to manual select — bank me mat dalo. */
  const isCardSpendText = /(spent on|charged to|purchase)[^.]{0,60}credit card|credit card ending|card ending\s*(?:xx|x+|\*)?\s*\d{3,4}/.test(low);
  if (isCardSpendText && !payTarget && !isStatement && !isPaymentReceived) {
    if (cardRule) accountId = cardRule.id;
    else {
      const bankCardMap = { idfc: 'idfc_swyp', kotak: 'kotak_ledge', rbl: 'rbl', roar: 'roar', onecard: 'onecard', 'one card': 'onecard' };
      const hit = Object.keys(bankCardMap).find(k => low.includes(k));
      if (hit && state.cards.some(c => c.id === bankCardMap[hit])) accountId = bankCardMap[hit];
      else { accountId = ''; needsReview = 'Ye credit card spend hai par kaunsa card pehchana nahi gaya — card select karke save karo, bank debit nahi banega.'; }
    }
  }
  /* Removed card/bank parse ho to orphan save nahi — manual select */
  if (accountId && !state.banks.some(b => b.id === accountId) && !state.cards.some(c => c.id === accountId) && accountId !== 'slice_loan') {
    needsReview = needsReview || 'Ye account app me nahi hai (removed?) — sahi account select karo.';
    accountId = '';
  }
  if (!accountId && !needsReview) needsReview = 'Account pehchana nahi gaya — sahi bank/card select karke save karo.';

  let category = 'Other';
  if (/swiggy|zomato|blinkit|zepto|starbucks|cafe|restaurant/.test(low)) category = 'Food & Dining';
  else if (/amazon|myntra|ajio|shopping/.test(low) || (/flipkart/.test(low) && !/axis flipkart|flipkart credit card|flipkart axis/.test(low))) category = 'Shopping';
  else if (/uber|ola|petrol|fuel|metro|irctc/.test(low)) category = 'Travel & Fuel';
  else if (/emi|loan|slice/.test(low)) category = 'EMI & Loan';
  else if (/jio|airtel|electricity|bill|recharge|fiber/.test(low)) category = 'Bills & Recharge';
  else if (/salary/.test(low)) category = 'Salary / Income';
  else if (/refund|cashback/.test(low)) category = 'Cashback / Refund';
  else if (/upi|trf|neft|imps/.test(low)) category = 'Transfer / UPI';

  const merchMatch = text.match(/(?:trf\s+to|at|to|from|towards|for)\s+([A-Za-z0-9 &._-]{2,26}?)(?=\s+on|\s+refno|\.|,|$)/i);
  let merchant = merchMatch ? merchMatch[1].trim() : getAccountInfo(accountId).name;
  if (isStatement) merchant = `${getAccountInfo(cardRule ? cardRule.id : accountId).name} Due Reminder`;
  else if (payTarget) merchant = `${getAccountInfo(cardRule.id).name} Bill Payment`;
  else if (isPaymentReceived && cardRule) merchant = `${getAccountInfo(cardRule.id).name} Payment Received`;
  let date = localDateStr();
  const dmy = text.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/) || text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/) && (() => { const m = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/); return m ? [m[0], m[3], m[2], m[1]] : null; })();
  const dMonY = text.match(/(\d{1,2})[-\s](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-\s,]+(\d{4})/i);
  if (dmy) {
    const d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    if (d.getDate() === Number(dmy[1]) && d.getMonth() === Number(dmy[2]) - 1) date = localDateStr(d);
  } else if (dMonY) {
    const months = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
    const d = new Date(Number(dMonY[3]), months[dMonY[2].slice(0,3).toLowerCase()], Number(dMonY[1]));
    if (d.getDate() === Number(dMonY[1])) date = localDateStr(d);
  }
  return { type: isStatement ? 'debit' : (isCredit ? 'credit' : 'debit'), amount, accountId, category: isStatement ? 'Bills & Recharge' : category, merchant, date, payTarget, isStatement, isDueReminder: isStatement, isPaymentReceived, blockedReason, needsReview };
}

/* ---------------- Payment History & Car Loan ---------------- */
function txRowHtml(t) {
  const info = getAccountInfo(t.accountId); const isCr = t.type === 'credit';
  return `<div data-tx-detail="${t.id}" role="button" tabindex="0" aria-label="Transaction details dekho" class="hist-tx-row py-3 px-1 rounded-xl hover:bg-slate-50/70 active:bg-slate-100 cursor-pointer">
    <div class="min-w-0"><p class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(t.merchant)}</p>
    <p class="text-[10px] text-slate-500 truncate">${escapeHtml(info.name)} • ${escapeHtml(t.date)} • ${escapeHtml(t.category || '')}</p></div>
    <span class="hist-tx-amount font-bold text-sm ${isCr ? 'text-emerald-600' : 'text-rose-600'}">${isCr ? '+' : '-'}${formatINR(t.amount)} <span class="text-slate-400">›</span></span></div>`;
}
function getHistoryList() {
  const all = [...state.transactions].sort((a, b) => txDateKey(b.date).localeCompare(txDateKey(a.date)));
  const q = state.histSearch.toLowerCase();
  const hp = state.histPeriod;
  const inPeriod = t => !hp || (hp.kind === 'today' ? txDateKey(t.date) === hp.date : (hp.month === 'all' || normalizeMonthKey(t.date) === hp.month));
  if(hp && hp.kind==='emiPaid') return all.filter(t=>inPeriod(t)&&isEmiPaidTx(t)&&(!q||`${t.merchant} ${t.category} ${getAccountInfo(t.accountId).name}`.toLowerCase().includes(q)));
  return all.filter(t => inPeriod(t) && (state.histType === 'all' || normTxType(t.type) === state.histType) &&
    !isAutoLinkedCredit(t) &&
    !(hp && isInternalPayDebit(t)) &&
    (!q || `${t.merchant} ${t.category} ${getAccountInfo(t.accountId).name}`.toLowerCase().includes(q)));
}

let txDetailId = null;
function openTxDetail(id) {
  const t = state.transactions.find(x => String(x.id) === String(id)); if (!t) return;
  txDetailId = t.id;
  const info = getAccountInfo(t.accountId);
  const isCr = normTxType(t.type) === 'credit';
  const linked = getPayTargetLabel(t.payTarget);
  const rows = [
    ['Amount', `${isCr ? '+' : '-'}${formatINR(t.amount)}`],
    ['Type', isCr ? 'Credit (paisa aaya)' : 'Debit (paisa gaya)'],
    ['Date', t.date || '—'],
    ['Bank / Card', info.name],
    ['Merchant / Note', t.merchant || '—'],
    ['Category', t.category || '—'],
    ['Source', t.source || 'Manual'],
  ];
  if (linked) rows.push(['Linked Bill / EMI', linked]);
  if (t.note) rows.push(['Note', t.note]);
  if (t.rawText) rows.push(['Original SMS / Text', t.rawText]);
  document.getElementById('txDetailBody').innerHTML =
    `<div class="text-center py-2"><p class="text-3xl font-extrabold ${isCr ? 'text-emerald-600' : 'text-rose-600'}">${isCr ? '+' : '-'}${formatINR(t.amount)}</p>
     <p class="text-sm font-semibold text-slate-800 mt-1">${escapeHtml(t.merchant || '')}</p></div>` +
    rows.map(([k, v]) => `<div class="flex justify-between gap-4 py-2 border-b border-slate-100 last:border-0"><span class="text-xs font-semibold text-slate-500 shrink-0">${escapeHtml(k)}</span><span class="text-xs font-semibold text-slate-900 text-right break-words">${escapeHtml(String(v))}</span></div>`).join('');
  document.getElementById('txEditForm').classList.add('hidden');
  const m = document.getElementById('txDetailModal');
  m.classList.remove('hidden'); m.classList.add('flex');
  window.lucide?.createIcons();
}
function closeTxDetail() {
  const m = document.getElementById('txDetailModal');
  m.classList.add('hidden'); m.classList.remove('flex'); txDetailId = null;
}
function deleteTxById(id) {
  const target = state.transactions.find(t => String(t.id) === String(id));
  if (!target) return false;
  if (!window.confirm(`Ye entry delete kar du? ${target.merchant || ''} ${formatINR(target.amount)} — balance bhi wapas ho jayega.`)) return false;
  const balChanged = applyTxToBalances(target, -1);
  const pair = state.transactions.filter(t => t.id !== target.id && txDateKey(t.date) === txDateKey(target.date) && Math.abs(parseAmount(t.amount) - parseAmount(target.amount)) < 0.01 &&
    ((isInternalPayDebit(target) && isAutoLinkedCredit(t)) || (isAutoLinkedCredit(target) && isInternalPayDebit(t))));
  pair.forEach(t => { if (isInternalPayDebit(t)) applyTxToBalances(t, -1); deleteTxFromSheet(t); });
  const removeIds = new Set([target.id, ...pair.map(t => t.id)]);
  state.transactions = state.transactions.filter(t => !removeIds.has(t.id));
  saveState(); renderOverview(); renderAccounts(); renderLoans(); renderHistory();
  deleteTxFromSheet(target);
  if (balChanged) pushStateToSheet();
  showToast(balChanged ? 'Deleted & balance/limit restored!' : 'Deleted — Sheet ko bhej diya.');
  return true;
}
function renderHistory() {
  const el = document.getElementById('histList'); if (!el) return;
  const all = [...state.transactions];
  const cr = all.filter(t => !isFutureTx(t) && !isAdjustmentTx(t) && !isDueReminderTx(t) && normTxType(t.type) === 'credit' && !isAutoLinkedCredit(t));
  const db = all.filter(t => !isFutureTx(t) && !isAdjustmentTx(t) && !isDueReminderTx(t) && normTxType(t.type) === 'debit' && !isInternalPayDebit(t));
  document.getElementById('histTotalCredit').textContent = formatINR(cr.reduce((s, t) => s + parseAmount(t.amount), 0));
  document.getElementById('histTotalDebit').textContent = formatINR(db.reduce((s, t) => s + parseAmount(t.amount), 0));
  const hp = state.histPeriod;
  if(hp && hp.kind==='emiLeft'){
    const left=getEmiLeftThisMonth();
    const chip2=document.getElementById('histFilterChip');
    if(chip2){chip2.classList.remove('hidden');chip2.querySelector('[data-chip-label]').textContent=`${hp.label} • EMI Left (Unpaid) • ${formatINR(left.reduce((s,e)=>s+Number(e.amount||0),0))}`;}
    document.getElementById('histCount').textContent=`${left.length} EMI unpaid • ${hp.label}`;
    el.innerHTML=left.length?left.map(e=>`<div class="py-3 flex items-center justify-between gap-3 px-1"><div class="min-w-0"><p class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(e.name)}</p><p class="text-[10px] ${e.overdue?'text-rose-600 font-bold':'text-slate-500'}">${escapeHtml(e.provider||'')} • ${escapeHtml(e.dueLabel)}</p></div><span class="font-bold text-sm text-rose-600 shrink-0">${formatINR(e.amount)}</span></div>`).join(''):'<p class="py-8 text-center text-sm text-emerald-600 font-semibold">Is month ki sab EMI paid hai ✓</p>';
    return;
  }
  const list = getHistoryList();
  const chip = document.getElementById('histFilterChip');
  if (chip) {
    chip.classList.toggle('hidden', !hp);
    if (hp) chip.querySelector('[data-chip-label]').textContent = hp.kind==='emiPaid' ? `${hp.label} • EMI Paid • ${formatINR(list.reduce((sum, t) => sum + parseAmount(t.amount), 0))}` : `${hp.label} • ${state.histType === 'all' ? 'Credit + Debit' : state.histType === 'credit' ? 'Sirf Credit' : 'Sirf Debit'} • ${formatINR(list.reduce((sum, t) => sum + parseAmount(t.amount), 0))}`;
  }
  document.getElementById('histCount').textContent = hp ? `${list.length} transactions • ${hp.label}` : `${list.length} transactions (saari ek saath)`;
  const showN = state.histShowAll ? list.length : Math.min(100, list.length);
  el.innerHTML = list.length ? list.slice(0, showN).map(txRowHtml).join('') + (list.length > showN ? `<button type="button" id="histMoreBtn" class="w-full py-3 text-xs font-bold text-indigo-600">Aur dikhao (${list.length - showN} baki)</button>` : '') : '<p class="py-8 text-center text-sm text-slate-500">Is filter me koi transaction nahi hai.</p>';
  const moreBtn = document.getElementById('histMoreBtn');
  if (moreBtn) moreBtn.addEventListener('click', () => { state.histShowAll = true; renderHistory(); });
}
function parseDMY(s) {
  const str = String(s || '').trim();
  const m = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) {
    const day = Number(m[1]), mon = Number(m[2]), yr = Number(m[3]);
    if (mon < 1 || mon > 12 || day < 1 || day > 31 || yr < 2000 || yr > 2100) return null;
    const d = new Date(yr, mon - 1, day);
    /* 31-02-2026 jaisi galat date JS chupke se March bana deta hai — reject karo */
    if (d.getDate() !== day || d.getMonth() !== mon - 1 || d.getFullYear() !== yr) return null;
    return d;
  }
  const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (d.getDate() !== Number(iso[3]) || d.getMonth() !== Number(iso[2]) - 1) return null;
    return d;
  }
  const d = new Date(str); return Number.isNaN(d.getTime()) ? null : d;
}
function carEmiDue(e, emiAmount) {
  const total = parseAmount(e && (e.totalAmount ?? e.emiAmount)) || emiAmount || 0;
  /* Penalty/bounce/ECS kabhi negative nahi (pehle bharne par 0) */
  return Math.max(0, total - Math.max(0, parseAmount(e && e.penalty)) - Math.max(0, parseAmount(e && e.bounce)) - Math.max(0, parseAmount(e && e.ecs)));
}
function normPayerName(n){
  const t=String(n||'').toLowerCase();
  if(t.includes('papa'))return 'Papa';
  if(t.includes('pardeep')||t.includes('pradeep'))return 'Pardeep';
  if(t.includes('deepak'))return 'Deepak';
  return String(n||'').trim();
}
/* Ek EMI row ke do hisse hote hain (Đeepak ka hisab):
   1) Pehle paid hua amount (Pay Amount) -> Pay By wale ke naam.
   2) Baad me diya gaya difference/settlement amount (sheet col M) ->
      Left Pay (col L) wale ke naam; L blank ho to Pay By wale ke naam.
   Example Nov 2026: Papa ne 12,500 diya, 27 pending Deepak ne diya
   -> Papa 12,500 + Deepak 27 = 12,527.
   Sirf paid rows (payAmount>0 ya Pay Date) gin-te hain, warna future
   EMI ka poora difference jud jayega. */
function carRowPayments(e, emiAmount){
  const pay = parseAmount(e && e.payAmount);
  const isPaid = pay > 0 || !!String((e && e.payDate) || '').trim();
  if (!isPaid) return [];
  const out = [];
  const payBy = normPayerName(e.payBy);
  if (pay > 0) out.push({ name: payBy || 'PayBy nahi likha', amount: pay, kind: 'pay' });
  /* Sheet col M ka difference signed hota hai: zyada bharne par negative
     (jaise 13,000 bharne par -473, 25,000 par -12,473) — ye settlement
     naam ke total se minus hoga, ignore karne se total ₹15,311 zyada
     ho jata tha. Difference sync me maujud ho (negative/zero bhi) to
     wahi lo; fallback sirf tab jab field hi na aaya ho. */
  const hasDiff = e.difference !== undefined && e.difference !== null && String(e.difference).trim() !== '';
  let diff = hasDiff ? parseAmount(e.difference) : 0;
  if (!hasDiff) {
    const due = carEmiDue(e, emiAmount || parseAmount(e.emiAmount) || 12527);
    diff = Math.max(0, due - pay);
  }
  /* Difference EMI amount se zyada ho to wo asli settlement nahi, data gadbad hai */
  const cap = parseAmount(e.emiAmount) || emiAmount || 12527;
  if (diff !== 0 && diff <= cap && diff >= -cap) {
    const leftRaw = String(e.leftPay || '').trim();
    const leftName = (leftRaw && /[a-zA-Z]/.test(leftRaw) ? normPayerName(leftRaw) : '')
      || normPayerName(e.settledBy || e.finalSettledBy || e.settlementBy || e.leftPayBy)
      || payBy || 'PayBy nahi likha';
    out.push({ name: leftName, amount: diff, kind: 'settlement' });
  }
  return out;
}
function carPayerTotals(cl,emis){
  const totals={};
  const emiAmount = parseAmount(cl && cl.emiAmount) || 12527;
  (emis||[]).forEach(e=>carRowPayments(e, emiAmount).forEach(x=>{totals[x.name]=(totals[x.name]||0)+x.amount;}));
  if (Object.keys(totals).length) return totals;
  /* Sync rows na ho tabhi backend summary lo (backend sirf PayBy jodta hai,
     difference chhoot jata hai — isliye rows ho to upar wala hisab hi sahi hai) */
  const bp=(cl&&cl.payers)||{};
  const out={};Object.entries(bp).filter(([,v])=>parseAmount(v)>0).forEach(([k,v])=>{const n=normPayerName(k);if(n)out[n]=(out[n]||0)+parseAmount(v);});
  return out;
}
/* Pure Car Loan hisab — sync data (emis) ho to usi se, warna summary values (labelled). */
function computeCarLoan(cl, now = new Date()) {
  const hasData = !!(cl && typeof cl === 'object' && (Array.isArray(cl.emis) && cl.emis.length || cl.paidCount != null || cl.totalPaid != null || cl.payers));
  cl = cl || {};
  const emis = (Array.isArray(cl.emis) ? cl.emis.filter(e => e && typeof e === 'object') : [])
    .slice().sort((a, b) => String(parseDMY(a.emiDate) ? localDateStr(parseDMY(a.emiDate)) : '9999').localeCompare(String(parseDMY(b.emiDate) ? localDateStr(parseDMY(b.emiDate)) : '9999')));
  const hasSync = emis.length > 0;
  const totalEmi = Number(cl.totalEmi) || emis.length || 60;
  const emiAmount = parseAmount(cl.emiAmount) || 12527;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  /* Sheet ka hisab: jis row me payAmount>0 ya Pay Date hai, wo EMI paid gini jati hai
     (33 paid / 27 left). Kuch rows me amount EMI se kam hai kyunki difference
     baad me settle hota hai — unhe unpaid ginne se 19/41 jaisa galat hisab banta tha. */
  const isPaidRow = e => parseAmount(e.payAmount) > 0 || !!String(e.payDate || '').trim();
  const paidEmis = emis.filter(isPaidRow);
  const paidCount = hasSync ? Math.min(totalEmi, paidEmis.length) : (cl.paidCount != null ? Number(cl.paidCount) || 0 : 0);
  const leftCount = Math.max(0, totalEmi - paidCount);
  /* Total Paid = Pay Amount + difference/settlement dono (sheet S3 wala hisab:
     4,06,604 + 21,639 = 4,28,243), taaki payer cards ka jod isse match kare. */
  const totalPaid = hasSync ? emis.filter(e => { const d = parseDMY(e.payDate); return !d || d <= today; })
      .reduce((s, e) => s + carRowPayments(e, emiAmount).reduce((a, x) => a + x.amount, 0), 0)
    : (cl.totalPaid != null ? parseAmount(cl.totalPaid) : paidEmis.reduce((s, e) => s + parseAmount(e.payAmount), 0));
  /* Unpaid: saari bachi EMI (partial ka bacha hissa + future). Sheet me kam rows ho
     to bachi hui EMI count x EMI amount jud jata hai. */
  /* Unpaid = bachi hui EMI x EMI amount. Paid rows ka chhota difference
     (settlement) isme dobara nahi judta. */
  const unpaid = leftCount * emiAmount;
  const next = hasSync ? emis.find(e => !isPaidRow(e)) : null;
  const closed = hasData && leftCount === 0 && unpaid <= 0.5;
  let nextDate = null, overdueDays = 0, overdueCharge = 0, currentDue = 0, partialPaid = 0;
  if (!closed) {
    if (next) {
      nextDate = parseDMY(next.emiDate);
      partialPaid = parseAmount(next.payAmount);
      currentDue = emiAmount;
    } else if (!hasSync) {
      /* Summary mode: mahine ki 2 tarikh wali agli EMI (purana behaviour, labelled summary) */
      nextDate = new Date(today.getFullYear(), today.getMonth(), 2);
      if (nextDate < today && paidCount > 0 && cl.nextDuePassed) nextDate = new Date(today.getFullYear(), today.getMonth() + 1, 2);
      currentDue = emiAmount;
    }
    if (nextDate && nextDate < today) {
      overdueDays = Math.round((today - nextDate) / 86400000);
      overdueCharge = 0; /* historical bounce/ECS current due me dobara nahi judega */
    }
  }
  /* Difference = sirf arrears: due date nikal chuki EMI ka bacha hua. Future EMI nahi. */
  const difference = hasSync
    ? emis.reduce((s, e) => {
        const d = parseDMY(e.emiDate);
        if (!d || d >= today) return s;
        if (isPaidRow(e)) return s;
        return s + emiAmount;
      }, 0)
    : (cl.difference != null ? parseAmount(cl.difference) : null);
  /* currentDue sirf agli EMI hai, purana arrears isme nahi judta */
  return { emis, hasSync, hasData, totalEmi, emiAmount, paidEmis, paidCount, leftCount, totalPaid, unpaid,
    next, nextDate, closed, overdueDays, overdueCharge, currentDue, partialPaid, difference, today };
}
function carLoanMonthKeyOf(e) {
  const d = parseDMY(e && e.payDate) || parseDMY(e && e.emiDate);
  return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : '';
}
/* Month select: us mahine kitna diya, kisne diya, settlement kisne liya.
   Filter payDate month se, payDate na ho to emiDate month se. */
function computeCarLoanMonth(cl, monthKey) {
  const emis = (cl && Array.isArray(cl.emis)) ? cl.emis : [];
  const emiAmount = parseAmount(cl && cl.emiAmount) || 12527;
  const rows = emis.filter(e => carLoanMonthKeyOf(e) === monthKey);
  /* Kisne Kitna me dono naam: PayBy wala amount + difference dene wala.
     Nov 2026: Papa 12,500 + Deepak 27, total 12,527. */
  const byPayer = {};
  let totalPaidMonth = 0;
  rows.forEach(e => carRowPayments(e, emiAmount).forEach(x => {
    byPayer[x.name] = (byPayer[x.name] || 0) + x.amount;
    totalPaidMonth += x.amount;
  }));
  const rowSettled = rows.map(e => e.settledBy || e.finalSettledBy || e.settlementBy || e.leftPayBy || '').find(Boolean) || '';
  const lastPaidBy = [...rows].reverse().map(e => normPayerName(e.payBy)).find(Boolean) || '';
  const settledBy = rowSettled || (cl && (cl.settledBy || cl.finalSettledBy || cl.settlementBy)) || lastPaidBy;
  const leftPay = cl && cl.leftPay != null ? parseAmount(cl.leftPay) : null;
  return { rows, totalPaidMonth, byPayer, settledBy, leftPay, emiAmount };
}
function renderCarLoan() {
  const wrap = document.getElementById('carLoanWrap'); if (!wrap) return;
  const cl = state.carLoan || {};
  const c = computeCarLoan(cl);
  if (!c.hasData) {
    wrap.innerHTML = '<div class="bg-white rounded-3xl p-6 card-shadow text-center space-y-2"><h2 class="text-base font-extrabold text-slate-900">Car Loan</h2><p class="text-xs text-slate-600">Sheet se Car Loan data sync hone ke baad yahan current EMI, total paid/unpaid, payer cards aur month-wise history dikhegi. Abhi koi number invent nahi kiya gaya hai.</p></div>';
    return;
  }
  const { emis, hasSync, totalEmi, emiAmount, paidEmis, paidCount, leftCount, totalPaid, unpaid,
    nextDate, closed, overdueDays, overdueCharge, currentDue, partialPaid, difference } = c;
  const nextLabel = closed ? 'Loan closed — sab EMI paid'
    : nextDate ? nextDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Due date sync me nahi mili';
  const payers = carPayerTotals(cl, emis);
  const payerNames = ['Pardeep', 'Papa', 'Deepak'];
  const last6 = [...paidEmis].filter(e => { const d = parseDMY(e.payDate); return !d || d <= c.today; })
    .sort((a, b) => String(parseDMY(b.payDate) ? localDateStr(parseDMY(b.payDate)) : '').localeCompare(String(parseDMY(a.payDate) ? localDateStr(parseDMY(a.payDate)) : ''))).slice(0, 6);
  const sourceNote = hasSync ? 'Sheet sync data se hisab' : 'Summary values — Sheet sync baki hai';

  /* Month picker options: emis ke payDate/emiDate months, latest pehle */
  const monthKeys = [...new Set(emis.map(carLoanMonthKeyOf).filter(Boolean))].sort().reverse();
  if (!state.carLoanMonth || (monthKeys.length && !monthKeys.includes(state.carLoanMonth))) {
    const curMk = getCurrentMonthKey();
    const paidMonths = monthKeys.filter(mk => mk <= curMk);
    state.carLoanMonth = monthKeys.includes(curMk) ? curMk : (paidMonths[0] || monthKeys[monthKeys.length - 1] || curMk);
  }
  const selMonth = state.carLoanMonth;
  const monthLabel = getMonthDisplayLabel(selMonth);
  const m = computeCarLoanMonth(cl, selMonth);
  const monthOptions = (monthKeys.length ? monthKeys : [selMonth])
    .map(mk => `<option value="${mk}" ${mk === selMonth ? 'selected' : ''}>${getMonthDisplayLabel(mk)}</option>`).join('');
  const payerRows = Object.entries(m.byPayer).filter(([, amt]) => amt > 0).sort((a, b) => b[1] - a[1]);
  const monthHtml = `
    <div class="bg-white rounded-2xl p-4 sm:p-5 card-shadow space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-sm font-bold text-slate-900">Month-wise Payment</h3>
          <p class="text-[11px] text-slate-600">Month chuno — kitna diya, kisne diya, settlement kisne liya</p>
        </div>
        <label class="flex items-center gap-2 text-xs font-semibold text-slate-700">Month
          <select id="carLoanMonthSelect" aria-label="Car loan month" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-800" ${hasSync ? '' : 'disabled'}>
            ${monthOptions}
          </select>
        </label>
      </div>
      ${!hasSync ? `<p class="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">Sheet se Car Loan sync pending hai — month-wise rows sync ke baad dikhengi. Abhi koi row invent nahi ki gayi hai.</p>` : `
      <div class="grid grid-cols-2 gap-3">
        <div class="glass-inner rounded-2xl p-3.5 text-center">
          <p class="text-[11px] font-semibold text-slate-600">${monthLabel} me total diya</p>
          <p class="text-xl font-extrabold text-emerald-700 mt-0.5">${formatINR(m.totalPaidMonth)}</p>
          <p class="text-[10px] text-slate-500">${m.rows.length} EMI row${m.rows.length === 1 ? '' : 's'}</p>
        </div>
        <div class="glass-inner rounded-2xl p-3.5 text-center">
          <p class="text-[11px] font-semibold text-slate-600">Final settlement kisne liya</p>
          <select id="carSettledBySelect" aria-label="Settled by" class="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-2 py-1.5 text-sm font-extrabold text-indigo-700 text-center">
            ${['Papa','Pardeep','Deepak'].map(n=>`<option value="${n}" ${n===(state.carLoanSettledBy||m.settledBy)?'selected':''}>${n}</option>`).join('')}
          </select>
          <p class="text-[10px] text-slate-500">${m.leftPay != null ? 'Left pay: ' + formatINR(m.leftPay) : 'Left pay sync me nahi mila'}</p>
        </div>
      </div>
      ${payerRows.length ? `<div class="space-y-1.5">
        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Kisne kitna diya — ${monthLabel}</p>
        ${payerRows.map(([name, amt]) => `<div class="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2">
          <span class="font-semibold text-slate-800">${escapeHtml(name)}</span>
          <span class="font-bold text-emerald-700">${formatINR(amt)}</span></div>`).join('')}
      </div>` : ''}
      ${m.rows.length ? `<div class="divide-y divide-slate-100">
        ${m.rows.map(e => {
          const due = carEmiDue(e, emiAmount), pay = parseAmount(e.payAmount);
          const settlePart = carRowPayments(e, emiAmount).find(x => x.kind === 'settlement');
          const rowSettled = settlePart ? settlePart.name : '';
          const rowLeft = settlePart ? settlePart.amount : null;
          return `<div class="py-2.5 flex justify-between gap-2 text-xs">
            <div class="min-w-0"><p class="font-bold text-slate-900">${escapeHtml(e.installment || '')} EMI${pay > 0 && pay < due - 0.5 ? ' <span class="text-amber-700">(Partial)</span>' : ''}</p>
            <p class="text-[10px] text-slate-600">EMI ${escapeHtml(e.emiDate || '-')} • Pay ${escapeHtml(e.payDate || '-')} • By <strong>${escapeHtml(e.payBy || '-')}</strong>${rowSettled ? ` • Settlement: <strong>${escapeHtml(rowSettled)}</strong>` : ''}${rowLeft != null ? ` • Difference ${formatINR(rowLeft)}` : ''}</p></div>
            <div class="text-right shrink-0"><p class="font-bold text-emerald-700">${formatINR(pay)}</p>
            <p class="text-[10px] text-slate-500">Total ${formatINR(due)}${due - pay > 0.5 ? ` • Baki ${formatINR(due - pay)}` : ''}</p></div></div>`;
        }).join('')}
      </div>` : `<p class="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2.5">${monthLabel} me koi payment row nahi mili.</p>`}
      `}
    </div>`;

  wrap.innerHTML = `
    <div class="bg-gradient-to-br from-indigo-600 to-violet-700 text-white rounded-3xl p-5 sm:p-6 shadow-lg space-y-4">
      <div class="flex flex-wrap justify-between gap-3">
        <div><p class="text-[11px] uppercase tracking-wide text-indigo-100">Car Loan ${cl.vehicle ? '• ' + escapeHtml(cl.vehicle) : ''}</p>
        <h2 class="text-2xl font-extrabold mt-1">${closed ? '🎉 Loan Closed' : formatINR(currentDue)}</h2>
        <p class="text-xs text-indigo-50">${closed ? 'Sab EMI paid ho gayi — koi next EMI nahi hai.' : `Current EMI${partialPaid > 0 ? ` (partial ${formatINR(partialPaid)} paid, baki)` : ''} • Due ${nextLabel}${overdueDays ? ` • <strong class="text-rose-100">OVERDUE ${overdueDays}d, </strong>` : ''}`}</p>
        <p class="text-[10px] text-indigo-200 mt-0.5">${sourceNote}</p></div>
        <div class="text-right"><p class="text-[11px] text-indigo-100">EMI Paid / Left</p><p class="text-xl font-extrabold">${paidCount} / ${leftCount}</p><p class="text-[11px] text-indigo-50">Total ${totalEmi} EMI</p></div>
      </div>
      <div class="w-full h-2 bg-white/25 rounded-full overflow-hidden"><div class="h-full bg-white rounded-full transition-all" style="width:${totalEmi ? Math.min(100, Math.round(paidCount / totalEmi * 100)) : 0}%"></div></div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        ${[['EMI Amount', formatINR(emiAmount)], ['Difference (Arrears)', difference == null ? 'Sync ke baad' : formatINR(difference)], ['Settled By', state.carLoanSettledBy || m.settledBy || '—'], ['Left Pay', cl.leftPay != null ? formatINR(cl.leftPay) : 'Sync ke baad']].map(([k, v]) => `<div class="bg-white/15 rounded-2xl p-2.5"><p class="text-[10px] text-indigo-50">${k}</p><p class="text-sm font-bold truncate">${escapeHtml(String(v))}</p></div>`).join('')}
      </div>
    </div>
    <div class="grid grid-cols-2 gap-3">
      <div class="bg-emerald-600 text-white rounded-3xl p-4 sm:p-5 shadow-md text-center">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-emerald-50">Total Paid</p>
        <p class="text-2xl sm:text-3xl font-extrabold mt-1">${formatINR(totalPaid)}</p>
        <p class="text-[10px] text-emerald-50 mt-0.5">${paidCount} EMI paid • ${hasSync ? 'sync data se' : 'summary se'}</p>
      </div>
      <div class="bg-rose-600 text-white rounded-3xl p-4 sm:p-5 shadow-md text-center">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-rose-50">Unpaid / Baki</p>
        <p class="text-2xl sm:text-3xl font-extrabold mt-1">${formatINR(unpaid)}</p>
        <p class="text-[10px] text-rose-50 mt-0.5">${leftCount} EMI baki • ${hasSync ? 'sync data se' : 'summary estimate'}</p>
      </div>
    </div>
    ${hasSync && !closed ? `<div class="bg-white rounded-2xl p-4 sm:p-5 card-shadow space-y-3">
      <h3 class="text-sm font-bold text-slate-900">EMI Entry Karo</h3>
      <p class="text-[11px] text-slate-600">Agli EMI: <strong>${escapeHtml((c.next && c.next.installment) || '')}</strong> • EMI Date ${escapeHtml((c.next && c.next.emiDate) || '-')} • Entry Google Sheet ke Car Loan tab me feed hogi</p>
      <div class="grid grid-cols-2 gap-2">
        <label class="text-[11px] font-semibold text-slate-700">Pay Date<input id="clPayDate" type="date" class="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold"></label>
        <label class="text-[11px] font-semibold text-slate-700">Amount (₹)<input id="clAmount" type="number" min="1" value="${emiAmount}" class="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold"></label>
        <label class="text-[11px] font-semibold text-slate-700">Pay By<select id="clPayBy" class="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold">${['Papa','Pardeep','Deepak'].map(n=>`<option>${n}</option>`).join('')}</select></label>
        <label class="text-[11px] font-semibold text-slate-700">Settlement (farak ho to)<select id="clSettle" class="mt-1 w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold"><option value="">— koi nahi —</option>${['Papa','Pardeep','Deepak'].map(n=>`<option>${n}</option>`).join('')}</select></label>
      </div>
      <button id="clEntryBtn" class="w-full bg-blue-600 text-white font-bold text-sm rounded-xl py-2.5">Sheet Me Entry Bhejo</button>
      <p class="text-[10px] text-slate-500">Ek EMI ki entry ek hi baar jayegi — pehle se bhari EMI par warning aayegi.</p>
    </div>` : ''}
    ${monthHtml}
    <div class="grid grid-cols-3 gap-3" style="grid-template-columns:repeat(${Math.max(1, Math.min(3, payerNames.length))},minmax(0,1fr))">
      ${payerNames.map(n => `<div class="bg-white rounded-2xl p-4 card-shadow text-center"><p class="text-[11px] font-semibold text-slate-600">${n}</p><p class="text-lg font-extrabold text-slate-900 mt-1">${formatINR(payers[n] || 0)}</p><p class="text-[10px] text-slate-500">total diya${hasSync ? '' : ' (summary)'}</p></div>`).join('')}
    </div>
    <div class="bg-white rounded-2xl p-4 sm:p-5 card-shadow">
      <h3 class="text-sm font-bold text-slate-900 mb-1">Payment History — Last 6 EMI</h3>
      <p class="text-[11px] text-slate-600 mb-2">Pay Date • Pay By • Pay Amount</p>
      ${last6.length ? `<div class="divide-y divide-slate-100">${last6.map(e => { const due = carEmiDue(e, emiAmount), pay = parseAmount(e.payAmount); return `<div class="py-2.5 flex justify-between gap-2 text-xs">
        <div><p class="font-bold text-slate-900">${escapeHtml(e.installment || '')} EMI${pay < due - 0.5 ? ' <span class="text-amber-700">(Partial)</span>' : ''}</p><p class="text-[10px] text-slate-600">EMI ${escapeHtml(e.emiDate || '')} • Pay ${escapeHtml(e.payDate || '-')} • By ${escapeHtml(e.payBy || '-')}</p></div>
        <div class="text-right"><p class="font-bold text-emerald-700">${formatINR(pay)}</p><p class="text-[10px] text-slate-500">Total ${formatINR(due)}</p></div></div>`; }).join('')}</div>`
      : '<p class="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">Sheet se Car Loan data sync hone ke baad last 6 EMI yahan dikhengi. Apps Script update + redeploy baki hai — tab tak upar wala summary sheet ke hisab se hai, koi data delete nahi hua.</p>'}
    </div>`;
  const monthSel = document.getElementById('carLoanMonthSelect');
  if (monthSel) monthSel.addEventListener('change', e => { state.carLoanMonth = e.target.value; renderCarLoan(); });
  const settledSel = document.getElementById('carSettledBySelect');
  if (settledSel) settledSel.addEventListener('change', e => { state.carLoanSettledBy = e.target.value; saveState(); renderCarLoan(); });
  const clBtn = document.getElementById('clEntryBtn');
  if (clBtn) clBtn.addEventListener('click', async () => {
    const next = c.next;
    if (!next) { showToast('Agli EMI nahi mili — pehle Sync karo.'); return; }
    if (parseAmount(next.payAmount) > 0 || String(next.payDate || '').trim()) { showToast('Ye EMI pehle se bhari hai — duplicate entry nahi jayegi.'); return; }
    const payDate = document.getElementById('clPayDate').value;
    const amount = parseAmount(document.getElementById('clAmount').value);
    const payBy = document.getElementById('clPayBy').value;
    const settleBy = document.getElementById('clSettle').value;
    if (!payDate || !(amount > 0)) { showToast('Pay Date aur Amount bharo.'); return; }
    if (Math.abs(amount - emiAmount) > 0.5 && !settleBy) { showToast('Amount EMI se alag hai — Settlement naam chuno.'); return; }
    clBtn.disabled = true; clBtn.textContent = 'Sheet me bhej raha hai...';
    try {
      await fetch(getSheetApiUrl(), { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ key: getApiKey(), action: 'carLoanEntry', installment: next.installment || '', emiDate: next.emiDate || '', payDate, amount, payBy, settleBy }) });
      showToast('Entry Sheet ko bhej di — Sync karke confirm kar lo.');
      setTimeout(() => syncFromGoogleSheet(true), 2500);
    } catch (e) { showToast('Entry nahi gayi — net check karo.'); }
    clBtn.disabled = false; clBtn.textContent = 'Sheet Me Entry Bhejo';
  });
  window.lucide?.createIcons();
}


/* ---------------- Paise Diye (jinko paise diye) ----------------
   Cash = sirf record, koi balance nahi kat-ta.
   UPI  = chune hue bank se debit. Card = chune hue card ka outstanding badhta hai
          (card spend hai, bank debit kabhi nahi).
   UPI/Card entry app ke existing manual-entry route se ek asli debit transaction
   banati hai (applyTxToBalances + pushTxToSheet + pushStateToSheet), isliye kata
   hua balance Sheet me bhi chala jata hai aur sync par waisa hi wapas aata hai.
   Sync/load par Paise Diye kabhi dobara apply NAHI hota — deduction exactly ek
   baar lagta hai. Paise Diye record khud phone-local hai (localStorage), Sheet
   sync use overwrite nahi karta; linked transaction id se juda rehta hai. */
function pdDisplayDate(iso) {
  const k = txDateKey(iso);
  if (!k) return escapeHtml(iso || '');
  const [y, m, d] = k.split('-');
  return `${d}-${m}-${y}`;
}
function pdMethodLabel(x) {
  if (x.method === 'upi') return 'UPI';
  if (x.method === 'card') return 'Card';
  return 'Cash';
}
/* Entry/repayment se linked transaction. Diya = debit (bank kata / card due badha),
   Wapas mila = credit (bank me wapas aaya / card due kam hua). Cash par null. */
function pdRecordTx(rec, merchant, type) {
  if (!rec || rec.method === 'cash' || !rec.accountId) return null;
  return {
    id: rec.txId || ('tx_pd_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)),
    type,
    amount: Math.abs(parseAmount(rec.amount)),
    accountId: rec.accountId,
    date: rec.date,
    merchant,
    category: 'Paise Diye',
    source: 'Manual',
    rawText: `${merchant} (${pdMethodLabel(rec)})`
  };
}
function pdFindRecordTx(rec, merchant, type) {
  if (!rec || rec.method === 'cash') return null;
  if (rec.txId) {
    const byId = state.transactions.find(t => String(t.id) === String(rec.txId));
    if (byId) return byId;
  }
  /* Sheet se id badal kar aaye to naam/amount/date/account se pehchano */
  return state.transactions.find(t => t.category === 'Paise Diye' &&
    t.accountId === rec.accountId && normTxType(t.type) === type &&
    Math.abs(parseAmount(t.amount) - parseAmount(rec.amount)) < 0.01 &&
    txDateKey(t.date) === txDateKey(rec.date) &&
    String(t.merchant || '') === merchant) || null;
}
function pdAttachRecord(rec, merchant, type) {
  const tx = pdRecordTx(rec, merchant, type);
  if (!tx) { rec.txId = null; return null; }
  rec.txId = tx.id;
  applyTxToBalances(tx, 1);
  state.transactions.unshift(tx);
  return tx;
}
/* Balance effect wapas karo — sirf tab jab linked transaction abhi maujood ho,
   warna double restore ho jayega (History se delete par wahan restore ho chuka). */
function pdDetachRecord(rec, merchant, type) {
  const tx = pdFindRecordTx(rec, merchant, type);
  if (!tx) return null;
  applyTxToBalances(tx, -1);
  state.transactions = state.transactions.filter(t => String(t.id) !== String(tx.id));
  return tx;
}
function pdAttachTx(entry) { return pdAttachRecord(entry, `Paise Diye — ${entry.name}`, 'debit'); }
function pdDetachTx(entry) { return pdDetachRecord(entry, `Paise Diye — ${entry.name}`, 'debit'); }
function pdAttachRepayment(entry, repay) { return pdAttachRecord(repay, `Paise Wapas — ${repay.name || entry.name}`, 'credit'); }
function pdDetachRepayment(entry, repay) { return pdDetachRecord(repay, `Paise Wapas — ${repay.name || entry.name}`, 'credit'); }
function pdPaidTotal(entry) { return (entry.repayments || []).reduce((s, v) => s + (Number(v.amount) || 0), 0); }
function pdBaki(entry) { return Math.max(0, round2((Number(entry.amount) || 0) - pdPaidTotal(entry))); }

function pdPopulateAccountSelectors() {
  const bankSel = document.getElementById('pdBank');
  const cardSel = document.getElementById('pdCard');
  if (!bankSel || !cardSel) return;
  const paidBankSel = document.getElementById('pdPaidBank');
  const paidCardSel = document.getElementById('pdPaidCard');
  if (paidBankSel) paidBankSel.innerHTML = state.banks.map(b => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)} — ${formatINR(displayBankBalance(b))}</option>`).join('');
  if (paidCardSel) paidCardSel.innerHTML = state.cards.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} — due ${formatINR(c.outstanding)}</option>`).join('');
  const lastOf = method => [...(state.paiseDiye || [])].reverse().find(x => x.method === method && x.accountId);
  const keepBank = bankSel.value || (lastOf('upi') || {}).accountId || '';
  const keepCard = cardSel.value || (lastOf('card') || {}).accountId || '';
  bankSel.innerHTML = state.banks.map(b => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)} — ${formatINR(displayBankBalance(b))}</option>`).join('');
  cardSel.innerHTML = state.cards.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} — due ${formatINR(c.outstanding)}</option>`).join('');
  if (keepBank && state.banks.some(b => b.id === keepBank)) bankSel.value = keepBank;
  if (keepCard && state.cards.some(c => c.id === keepCard)) cardSel.value = keepCard;
}
function pdSyncMethodUI() {
  const method = (document.querySelector('input[name="pdMethod"]:checked') || {}).value || 'cash';
  document.getElementById('pdBankWrap')?.classList.toggle('hidden', method !== 'upi');
  document.getElementById('pdCardWrap')?.classList.toggle('hidden', method !== 'card');
}
function resetPaiseDiyeForm() {
  const dateEl = document.getElementById('pdDate');
  if (dateEl) dateEl.value = localDateStr(); /* date hamesha automatic aaj ki */
  ['pdName', 'pdPurpose', 'pdAmount'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const cash = document.querySelector('input[name="pdMethod"][value="cash"]');
  if (cash) cash.checked = true;
  pdPopulateAccountSelectors();
  pdSyncMethodUI();
}
/* Naam ke auto tab: trimmed + case-insensitive group, display naam sabse nayi entry wala */
let _pdSelectedPerson = ''; /* '' = Sab */
function pdPersonKey(name) { return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
function pdPersonGroups(list) {
  const map = new Map();
  list.forEach(x => {
    const key = pdPersonKey(x.name);
    if (!key) return;
    if (!map.has(key)) map.set(key, { key, name: String(x.name).trim(), diya: 0, wapas: 0, baki: 0, count: 0 });
    const g = map.get(key);
    g.diya = round2(g.diya + (Number(x.amount) || 0));
    g.wapas = round2(g.wapas + pdPaidTotal(x));
    g.baki = round2(g.baki + pdBaki(x));
    g.count++;
  });
  /* Jis se zyada lena hai pehle; poora paid (baki 0) sabse baad me, phir bhi tappable */
  return [...map.values()].sort((a, b) => (b.baki - a.baki) || a.name.localeCompare(b.name));
}
function pdEntryCardHtml(x) {
  const acct = x.method === 'cash' ? '' : getAccountInfo(x.accountId).name;
  const badgeCls = x.method === 'upi' ? 'bg-indigo-50 text-indigo-700' : x.method === 'card' ? 'bg-violet-50 text-violet-700' : 'bg-emerald-50 text-emerald-700';
  const paid = pdPaidTotal(x);
  const baki = pdBaki(x);
  const status = baki <= 0
    ? '<span class="ml-1 align-middle text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Paid \u2713</span>'
    : paid > 0
      ? `<span class="ml-1 align-middle text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700">Partial \u2022 Baki ${formatINR(baki)}</span>`
      : `<span class="ml-1 align-middle text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700">Baki ${formatINR(baki)}</span>`;
  /* Wapas mila to entry ke neeche alag green card banta hai — "Wapas de diya" */
  const repayCards = [...(x.repayments || [])]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))
    .map(v => `
      <div class="mt-2 ml-4 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 shadow-sm">
        <div class="flex items-center justify-between gap-2">
          <p class="text-sm font-extrabold text-emerald-800 truncate">Wapas de diya: ${formatINR(v.amount)}</p>
          <button type="button" aria-label="Wapas de diya card delete karo" data-pd-repay-del="${escapeHtml(x.id)}|${escapeHtml(v.id)}" class="p-1 text-emerald-400 hover:text-rose-600 rounded-lg shrink-0"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
        </div>
        <p class="text-[11px] font-medium text-emerald-700 truncate">${escapeHtml(x.name)} \u2022 ${pdDisplayDate(v.date)} \u2022 ${pdMethodLabel(v)}${v.method === 'cash' ? '' : ' \u2022 ' + escapeHtml(getAccountInfo(v.accountId).name)}</p>
      </div>`).join('');
  return `
  <div class="py-3 px-1">
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(x.name)}
          <span class="ml-1 align-middle text-[10px] font-bold px-1.5 py-0.5 rounded-full ${badgeCls}">${pdMethodLabel(x)}${acct ? ' \u2022 ' + escapeHtml(acct) : ''}</span>${status}
        </p>
        <p class="text-[11px] text-slate-500 truncate">${pdDisplayDate(x.date)}${x.purpose ? ' \u2022 ' + escapeHtml(x.purpose) : ''}${paid > 0 ? ` \u2022 Wapas mila ${formatINR(paid)}` : ''}</p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <span class="font-bold text-sm text-rose-600 mr-1">-${formatINR(x.amount)}</span>
        <button type="button" aria-label="Entry delete karo" data-pd-del="${escapeHtml(x.id)}" class="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
      </div>
    </div>
    ${baki > 0
      ? `<div class="mt-2 rounded-xl bg-amber-50 border border-amber-100 px-3 py-2">
           <p class="text-base font-extrabold text-amber-800">Baki: ${formatINR(baki)}</p>
           <p class="text-[11px] font-medium text-amber-700">Diya ${formatINR(x.amount)} \u2022 Wapas mila ${formatINR(paid)}</p>
         </div>`
      : `<div class="mt-2 rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2">
           <p class="text-sm font-extrabold text-emerald-700">Sab wapas de diya \u2713</p>
           <p class="text-[11px] font-medium text-emerald-600">Diya ${formatINR(x.amount)} \u2022 Wapas mila ${formatINR(paid)}</p>
         </div>`}
    ${repayCards}
  </div>`;
}
function renderPaiseDiye() {
  const totalEl = document.getElementById('pdTotal');
  if (!totalEl) return;
  const list = [...(state.paiseDiye || [])].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)) || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  const total = list.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const paidTotal = list.reduce((s, x) => s + pdPaidTotal(x), 0);
  const bakiTotal = list.reduce((s, x) => s + pdBaki(x), 0);
  const sumOf = m => list.filter(x => x.method === m).reduce((s, x) => s + (Number(x.amount) || 0), 0);
  totalEl.textContent = formatINR(total);
  const paidEl = document.getElementById('pdPaidTotal');
  const bakiEl = document.getElementById('pdBakiTotal');
  if (paidEl) paidEl.textContent = formatINR(paidTotal);
  if (bakiEl) bakiEl.textContent = formatINR(bakiTotal);
  document.getElementById('pdCount').textContent = list.length
    ? `${list.length} ${list.length === 1 ? 'entry' : 'entries'} \u2022 Cash ${formatINR(sumOf('cash'))} \u2022 UPI ${formatINR(sumOf('upi'))} \u2022 Card ${formatINR(sumOf('card'))}`
    : 'Abhi koi entry nahi hai';
  const wrap = document.getElementById('pdList');
  const summaryEl = document.getElementById('pdPersonSummary');
  const groups = pdPersonGroups(list);
  if (_pdSelectedPerson && !groups.some(g => g.key === _pdSelectedPerson)) _pdSelectedPerson = '';
  const sel = groups.find(g => g.key === _pdSelectedPerson);
  if (!list.length) {
    if (summaryEl) { summaryEl.classList.add('hidden'); summaryEl.innerHTML = ''; }
    wrap.innerHTML = '<p class="py-8 text-center text-sm text-slate-500">Abhi kisi ko paise diye ki koi entry nahi hai.<br>Upar form bhar ke pehli entry add karo.</p>';
    return;
  }
  if (!sel) {
    /* Main view: har naam ka card — naam par click karo, uski poori list khulegi.
       Paid kisi entry/amount par NAHI hai, sirf naam ke saath uske page par hai. */
    if (summaryEl) { summaryEl.classList.add('hidden'); summaryEl.innerHTML = ''; }
    wrap.innerHTML = groups.map(g => `
    <button type="button" data-pd-person="${escapeHtml(g.key)}" class="w-full text-left py-3 px-1 flex items-center justify-between gap-3 active:scale-[0.99] transition-all">
      <span class="min-w-0">
        <span class="block text-base font-extrabold text-slate-900 truncate">${escapeHtml(g.name)}</span>
        <span class="block text-[11px] font-medium text-slate-500">${g.count} ${g.count === 1 ? 'entry' : 'entries'} \u2022 Total Diya ${formatINR(g.diya)}${g.wapas > 0 ? ` \u2022 Wapas mila ${formatINR(g.wapas)}` : ''}</span>
      </span>
      <span class="flex items-center gap-2 shrink-0">
        ${g.baki > 0
          ? `<span class="text-right"><span class="block text-[10px] font-bold text-amber-700">Baki</span><span class="block text-base font-extrabold text-amber-800">${formatINR(g.baki)}</span></span>`
          : '<span class="text-sm font-extrabold text-emerald-700">Paid \u2713</span>'}
        <i data-lucide="chevron-right" class="w-5 h-5 text-slate-400"></i>
      </span>
    </button>`).join('');
    window.lucide?.createIcons();
    return;
  }
  /* Person view: upar naam ke saath hi ek Paid button, neeche uski poori list */
  if (summaryEl) {
    summaryEl.classList.remove('hidden');
    summaryEl.innerHTML = `
    <div class="rounded-2xl bg-indigo-50 border border-indigo-100 px-4 py-3 mb-1">
      <button type="button" data-pd-person="" class="text-xs font-bold text-indigo-700 active:scale-95 transition-all">\u2190 Sab</button>
      <div class="flex items-center justify-between gap-3 mt-1">
        <p class="text-lg font-extrabold text-slate-900 truncate">${escapeHtml(sel.name)}</p>
        ${sel.baki > 0 ? `<button type="button" data-pd-person-paid="${escapeHtml(sel.key)}" class="shrink-0 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-sm font-extrabold rounded-xl transition-all">Paid</button>` : '<span class="shrink-0 text-sm font-extrabold text-emerald-700">Paid \u2713</span>'}
      </div>
      <div class="grid grid-cols-3 gap-2 mt-2 text-center">
        <div class="rounded-xl bg-white px-2 py-2"><p class="text-[10px] font-semibold text-slate-500">Total Diya</p><p class="text-sm font-extrabold text-slate-900">${formatINR(sel.diya)}</p></div>
        <div class="rounded-xl bg-white px-2 py-2"><p class="text-[10px] font-semibold text-slate-500">Wapas Mila</p><p class="text-sm font-extrabold text-emerald-700">${formatINR(sel.wapas)}</p></div>
        <div class="rounded-xl bg-amber-50 ring-1 ring-amber-200 px-2 py-2"><p class="text-[10px] font-bold text-amber-700">Baki</p><p class="text-base font-extrabold text-amber-800">${formatINR(sel.baki)}</p></div>
      </div>
      ${sel.baki <= 0 ? '<p class="text-xs font-bold text-emerald-700 mt-2">Sab wapas de diya \u2713</p>' : ''}
    </div>`;
  }
  wrap.innerHTML = list.filter(x => pdPersonKey(x.name) === sel.key).map(pdEntryCardHtml).join('');
  window.lucide?.createIcons();
}
let _pdPaidPersonKey = null;
let _pdPaidBaki = 0;
function pdUpdatePaidBakiPreview() {
  const nowEl = document.getElementById('pdPaidBakiNow');
  const afterEl = document.getElementById('pdPaidBakiAfter');
  if (!nowEl || !afterEl) return;
  const amt = Math.abs(parseAmount(document.getElementById('pdPaidAmount')?.value));
  nowEl.textContent = `Baki: ${formatINR(_pdPaidBaki)}`;
  afterEl.textContent = `Iske baad baki rahega: ${formatINR(Math.max(0, round2(_pdPaidBaki - amt)))}`;
}
function pdSyncPaidMethodUI() {
  const method = (document.querySelector('input[name="pdPaidMethod"]:checked') || {}).value || 'cash';
  document.getElementById('pdPaidBankWrap')?.classList.toggle('hidden', method !== 'upi');
  document.getElementById('pdPaidCardWrap')?.classList.toggle('hidden', method !== 'card');
}
function pdPersonEntriesOldestFirst(key) {
  return (state.paiseDiye || []).filter(x => pdPersonKey(x.name) === key)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
}
function openPdPaidModal(key) {
  const entries = pdPersonEntriesOldestFirst(key);
  if (!entries.length) return;
  const name = String(entries[entries.length - 1].name).trim();
  const diya = entries.reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
  _pdPaidPersonKey = key;
  _pdPaidBaki = round2(entries.reduce((sum, x) => sum + pdBaki(x), 0));
  pdPopulateAccountSelectors();
  document.getElementById('pdPaidTitle').textContent = `${name} \u2014 Kitna wapas kara?`;
  document.getElementById('pdPaidSub').textContent = `Total diya tha ${formatINR(diya)} \u2022 Baki ${formatINR(_pdPaidBaki)}`;
  document.getElementById('pdPaidDate').value = localDateStr(); /* kab wapas kara — automatic aaj */
  document.getElementById('pdPaidAmount').value = _pdPaidBaki; /* kitna wapas kara — poora baki prefill */
  pdUpdatePaidBakiPreview();
  const last = entries[entries.length - 1];
  const radio = document.querySelector(`input[name="pdPaidMethod"][value="${last.method}"]`);
  if (radio) radio.checked = true;
  if (last.method === 'upi') document.getElementById('pdPaidBank').value = last.accountId;
  if (last.method === 'card') document.getElementById('pdPaidCard').value = last.accountId;
  pdSyncPaidMethodUI();
  const m = document.getElementById('pdPaidModal');
  m.classList.remove('hidden'); m.classList.add('flex');
}
function closePdPaidModal() {
  const m = document.getElementById('pdPaidModal');
  m.classList.add('hidden'); m.classList.remove('flex');
  _pdPaidPersonKey = null;
}
function initPaiseDiye() {
  const form = document.getElementById('pdForm');
  if (!form) return;
  resetPaiseDiyeForm();
  document.querySelectorAll('input[name="pdMethod"]').forEach(r => r.addEventListener('change', pdSyncMethodUI));
  document.querySelectorAll('input[name="pdPaidMethod"]').forEach(r => r.addEventListener('change', pdSyncPaidMethodUI));
  document.getElementById('pdPaidCloseBtn').addEventListener('click', closePdPaidModal);
  document.getElementById('pdPaidAmount').addEventListener('input', pdUpdatePaidBakiPreview);
  document.getElementById('pdPersonSummary')?.addEventListener('click', e => {
    const paidBtn = e.target.closest('[data-pd-person-paid]');
    if (paidBtn) { openPdPaidModal(paidBtn.dataset.pdPersonPaid); return; }
    const backBtn = e.target.closest('[data-pd-person]');
    if (backBtn) { _pdSelectedPerson = ''; renderPaiseDiye(); }
  });
  document.getElementById('pdPaidForm').addEventListener('submit', e => {
    e.preventDefault();
    const entries = pdPersonEntriesOldestFirst(_pdPaidPersonKey || '');
    if (!entries.length) { closePdPaidModal(); return; }
    const name = String(entries[entries.length - 1].name).trim();
    const totalBaki = round2(entries.reduce((sum, x) => sum + pdBaki(x), 0));
    const amount = Math.abs(parseAmount(document.getElementById('pdPaidAmount').value));
    const date = txDateKey(document.getElementById('pdPaidDate').value) || localDateStr();
    const method = (document.querySelector('input[name="pdPaidMethod"]:checked') || {}).value || 'cash';
    const accountId = method === 'upi' ? document.getElementById('pdPaidBank').value
      : method === 'card' ? document.getElementById('pdPaidCard').value : '';
    if (!(amount > 0)) { showToast('Kitna wapas kara, amount likho.'); return; }
    if (amount > totalBaki + 0.01) { showToast(`Baki sirf ${formatINR(totalBaki)} hai — usse zyada Paid nahi hoga.`); return; }
    if (method === 'upi' && !state.banks.some(b => b.id === accountId)) { showToast('Kaun se bank me wapas aaya, wo bank select karo.'); return; }
    if (method === 'card' && !state.cards.some(c => c.id === accountId)) { showToast('Kaun se card me wapas aaya, wo card select karo.'); return; }
    /* Naam ke total baki se minus: sabse purani entry pehle (FIFO), har hisse ka
       "Wapas de diya" card usi entry ke neeche banta hai, balance credit exact rehta hai */
    let left = round2(amount);
    const txs = [];
    for (const entry of entries) {
      if (left <= 0.004) break;
      const piece = round2(Math.min(pdBaki(entry), left));
      if (piece <= 0) continue;
      const repay = { id: 'pdr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), date, amount: piece, method, accountId, txId: null, name: entry.name, createdAt: Date.now() };
      entry.repayments = entry.repayments || [];
      entry.repayments.push(repay);
      const tx = pdAttachRepayment(entry, repay); /* UPI: bank+, Card: due kam, Cash: kuch nahi */
      if (tx) txs.push(tx);
      left = round2(left - piece);
    }
    saveState();
    txs.forEach(tx => pushTxToSheet(tx));
    if (txs.length) pushStateToSheet();
    renderOverview(); renderAccounts();
    closePdPaidModal();
    renderPaiseDiye();
    const newBaki = round2(totalBaki - amount);
    showToast(newBaki <= 0
      ? `${name} ne sab wapas de diya \u2713 Neeche card ban gaya.`
      : `${name} ne ${formatINR(amount)} wapas de diya — Baki ${formatINR(newBaki)}.`);
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('pdName').value.trim();
    const purpose = document.getElementById('pdPurpose').value.trim();
    const amount = Math.abs(parseAmount(document.getElementById('pdAmount').value));
    const date = txDateKey(document.getElementById('pdDate').value) || localDateStr();
    const method = (document.querySelector('input[name="pdMethod"]:checked') || {}).value || 'cash';
    const accountId = method === 'upi' ? document.getElementById('pdBank').value
      : method === 'card' ? document.getElementById('pdCard').value : '';
    if (!name) { showToast('Jisko diya, uska naam likho.'); return; }
    if (!(amount > 0)) { showToast('Kitna diya, amount likho.'); return; }
    if (method === 'upi' && !state.banks.some(b => b.id === accountId)) { showToast('Kaun se bank se kata, wo bank select karo.'); return; }
    if (method === 'card' && !state.cards.some(c => c.id === accountId)) { showToast('Kaun se card se diya, wo card select karo.'); return; }
    const entry = { id: 'pd_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), date, name, purpose, amount, method, accountId, txId: null, repayments: [], createdAt: Date.now() };
    state.paiseDiye.push(entry);
    const newTx = pdAttachTx(entry); /* UPI: bank debit, Card: outstanding+, Cash: kuch nahi */
    saveState();
    if (newTx) pushTxToSheet(newTx);
    if (newTx) pushStateToSheet(); /* kata hua balance Sheet me bhi jaye, sync par double na kate */
    renderOverview(); renderAccounts();
    resetPaiseDiyeForm(); /* date phir automatic aaj ki */
    renderPaiseDiye();
    showToast(method === 'cash'
      ? `${name} ko ${formatINR(amount)} Cash add ho gaya — balance nahi kata.`
      : `${name} ko ${formatINR(amount)} ${pdMethodLabel(entry)} se kata — ${getAccountInfo(accountId).name} update ho gaya.`);
  });
  document.getElementById('pdList').addEventListener('click', e => {
    const delBtn = e.target.closest('[data-pd-del]');
    const repayDelBtn = e.target.closest('[data-pd-repay-del]');
    const personBtn = e.target.closest('[data-pd-person]');
    if (personBtn) {
      _pdSelectedPerson = personBtn.dataset.pdPerson || '';
      renderPaiseDiye();
      return;
    }
    if (repayDelBtn) {
      const [entryId, repayId] = String(repayDelBtn.dataset.pdRepayDel).split('|');
      const x = state.paiseDiye.find(v => String(v.id) === entryId);
      const repay = x && (x.repayments || []).find(v => String(v.id) === repayId);
      if (!x || !repay) return;
      if (!window.confirm(`Ye Paid record delete kar du? ${x.name} — ${formatINR(repay.amount)} (${pdDisplayDate(repay.date)}). Baki phir badh jayega.`)) return;
      const removedTx = pdDetachRepayment(x, repay);
      x.repayments = x.repayments.filter(v => String(v.id) !== repayId);
      saveState();
      if (removedTx) { deleteTxFromSheet(removedTx); pushStateToSheet(); }
      renderOverview(); renderAccounts();
      renderPaiseDiye();
      showToast('Paid record delete ho gaya.');
      return;
    }
    if (delBtn) {
      const x = state.paiseDiye.find(v => String(v.id) === String(delBtn.dataset.pdDel));
      if (!x) return;
      const acctNote = x.method === 'cash' ? 'Cash entry hai, balance par asar nahi hoga.'
        : `${getAccountInfo(x.accountId).name} me ${formatINR(x.amount)} wapas ho jayega.`;
      if (!window.confirm(`Ye entry delete kar du? ${x.name} — ${formatINR(x.amount)} (${pdMethodLabel(x)}). ${acctNote}`)) return;
      const removedTxs = [];
      (x.repayments || []).forEach(repay => { const t = pdDetachRepayment(x, repay); if (t) removedTxs.push(t); });
      const removedTx = pdDetachTx(x); /* bank balance / card outstanding wapas */
      if (removedTx) removedTxs.push(removedTx);
      state.paiseDiye = state.paiseDiye.filter(v => String(v.id) !== String(x.id));
      saveState();
      if (removedTxs.length) { removedTxs.forEach(t => deleteTxFromSheet(t)); pushStateToSheet(); }
      renderOverview(); renderAccounts();
      renderPaiseDiye();
      showToast('Entry delete ho gayi.');
    }
  });
}

/* ============================================================
   TRIP / PARTY HISAAB — v20270102a
   Data SIRF phone-local hai (alag localStorage key), Google Sheet
   sync / saveState isse kabhi overwrite nahi karta. Sheet me hisaab
   daalne ke liye link + CSV download + copy export hai — koi jhootha
   auto-sync daava nahi.
   ============================================================ */
const TP_STORAGE_KEY = 'mymoney_trip_party_v1';
const TP_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1HEQlJ4A-4qMJQfDkzVI3LmcRLseT7gDFNJccqWw7p2c/edit';
let tpGroups = [];
let tpOpenGroupId = null;
let tpCreateType = 'trip';

/* TP-MATH-START — pure hisaab, Node test isi block ko uthata hai.
   Barabar hissa: total / members. Balance = kharch kiya − hissa.
   Positive = wapas milega, negative = aur dena hai. Sab balance
   ka jod hamesha zero. Settlement greedy: sabse zyada dene wala
   sabse zyada lene wale ko deta hai, kam se kam transfers me. */
function tpRound2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function tpCompute(group) {
  const members = (group && Array.isArray(group.members)) ? group.members : [];
  const entries = (group && Array.isArray(group.entries)) ? group.entries : [];
  const paid = {};
  members.forEach(m => { paid[m.id] = 0; });
  let total = 0;
  entries.forEach(e => {
    const amt = Math.max(0, Number(e.amount) || 0);
    total += amt;
    if (Object.prototype.hasOwnProperty.call(paid, e.payerId)) paid[e.payerId] += amt;
  });
  total = tpRound2(total);
  const share = members.length ? tpRound2(total / members.length) : 0;
  const rows = members.map(m => {
    const p = tpRound2(paid[m.id] || 0);
    return { id: m.id, name: m.name, paid: p, share, balance: tpRound2(p - share) };
  });
  /* Rounding ka bacha paisa pehle member par adjust — jod exact zero */
  if (rows.length) {
    const drift = tpRound2(rows.reduce((s, r) => s + r.balance, 0));
    if (drift !== 0) rows[0].balance = tpRound2(rows[0].balance - drift);
  }
  const debtors = rows.filter(r => r.balance < -0.004)
    .map(r => ({ id: r.id, name: r.name, left: tpRound2(-r.balance) }))
    .sort((a, b) => b.left - a.left);
  const creditors = rows.filter(r => r.balance > 0.004)
    .map(r => ({ id: r.id, name: r.name, left: tpRound2(r.balance) }))
    .sort((a, b) => b.left - a.left);
  const settlements = [];
  let di = 0, ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const amt = tpRound2(Math.min(debtors[di].left, creditors[ci].left));
    if (amt > 0.004) settlements.push({
      fromId: debtors[di].id, fromName: debtors[di].name,
      toId: creditors[ci].id, toName: creditors[ci].name, amount: amt
    });
    debtors[di].left = tpRound2(debtors[di].left - amt);
    creditors[ci].left = tpRound2(creditors[ci].left - amt);
    if (debtors[di].left <= 0.004) di++;
    if (creditors[ci].left <= 0.004) ci++;
  }
  return { total, share, rows, settlements };
}
/* TP-MATH-END */

function tpLoad() {
  try {
    const raw = localStorage.getItem(TP_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    tpGroups = Array.isArray(arr) ? arr.filter(g => g && g.id && Array.isArray(g.members)) : [];
  } catch (e) { tpGroups = []; }
}
function tpSave() {
  try { localStorage.setItem(TP_STORAGE_KEY, JSON.stringify(tpGroups)); }
  catch (e) { showToast('Trip data save nahi hua — storage full ho sakta hai.'); }
}
function tpId() { return 'tp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function tpGroup() { return tpGroups.find(g => g.id === tpOpenGroupId) || null; }
function tpTypeLabel(g) { return g.type === 'party' ? '🎉 Party' : '🧳 Trip'; }
function tpInitial(name) { return escapeHtml(String(name || '?').trim().charAt(0).toUpperCase() || '?'); }
function tpMoney(n) {
  const v = tpRound2(n);
  return Number.isInteger(v) ? formatINR(v) : formatINRDec(v);
}

function renderTripParty() {
  const listWrap = document.getElementById('tpListWrap');
  const detailWrap = document.getElementById('tpDetailWrap');
  if (!listWrap || !detailWrap) return;
  const open = tpGroup();
  if (open) {
    listWrap.classList.add('hidden');
    detailWrap.classList.remove('hidden');
    detailWrap.innerHTML = tpDetailHtml(open);
  } else {
    tpOpenGroupId = null;
    detailWrap.classList.add('hidden');
    detailWrap.innerHTML = '';
    listWrap.classList.remove('hidden');
    listWrap.innerHTML = tpListHtml();
  }
  window.lucide?.createIcons();
  initRevealScan();
}

function tpListHtml() {
  if (!tpGroups.length) {
    return `<div class="bg-white rounded-3xl p-6 card-shadow text-center tp-rise">
      <p class="text-4xl" aria-hidden="true">🧳🎉</p>
      <h3 class="t-title text-slate-900 mt-2">Abhi koi Trip / Party nahi hai</h3>
      <p class="t-body text-slate-500 mt-1">Upar <strong>Nayi Trip / Party</strong> dabao — naam aur members daalo, phir jo kharch kare wo entry add karte jao. Hissa aur kaun kisko kitna de, yahin saaf dikhega.</p>
    </div>`;
  }
  const cards = tpGroups.map((g, i) => {
    const c = tpCompute(g);
    return `<button type="button" data-tp-open="${escapeHtml(g.id)}" class="tp-member-card w-full text-left tp-rise" style="animation-delay:${Math.min(i * 60, 300)}ms">
      <div class="flex items-center gap-3">
        <span class="tp-avatar" aria-hidden="true">${g.type === 'party' ? '🎉' : '🧳'}</span>
        <span class="flex-1 min-w-0">
          <span class="block font-extrabold text-slate-900 truncate">${escapeHtml(g.name)}</span>
          <span class="block t-caption text-slate-500">${tpTypeLabel(g)} · ${g.members.length} members · ${g.entries.length} kharch entry</span>
        </span>
        <span class="text-right shrink-0">
          <span class="block font-extrabold text-blue-700">${tpMoney(c.total)}</span>
          <span class="block t-caption text-slate-500">hissa ${tpMoney(c.share)}/banda</span>
        </span>
      </div>
    </button>`;
  }).join('');
  return `<div class="space-y-3">
    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Meri Trips / Parties (${tpGroups.length})</h3>
    ${cards}
  </div>`;
}

function tpDetailHtml(g) {
  const c = tpCompute(g);
  const maxPaid = Math.max(1, ...c.rows.map(r => r.paid));
  const memberCards = c.rows.map((r, i) => {
    const status = r.balance > 0.004
      ? `<span class="inline-block text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">Wapas milega ${tpMoney(r.balance)}</span>`
      : r.balance < -0.004
        ? `<span class="inline-block text-[11px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 rounded-full px-2.5 py-1">Aur dena hai ${tpMoney(-r.balance)}</span>`
        : `<span class="inline-block text-[11px] font-extrabold text-blue-700 bg-blue-50 border border-blue-200 rounded-full px-2.5 py-1">Hisaab barabar ✓</span>`;
    return `<div class="tp-member-card tp-rise" style="animation-delay:${Math.min(i * 60, 300)}ms">
      <div class="flex items-center gap-3">
        <span class="tp-avatar" aria-hidden="true">${tpInitial(r.name)}</span>
        <div class="flex-1 min-w-0">
          <p class="font-extrabold text-slate-900 truncate">${escapeHtml(r.name)}</p>
          <p class="t-caption text-slate-500">Kharch kiya <strong class="text-slate-800">${tpMoney(r.paid)}</strong> · Hissa <strong class="text-slate-800">${tpMoney(r.share)}</strong></p>
        </div>
        ${status}
      </div>
      <div class="tp-bar mt-3" aria-hidden="true"><div style="width:${Math.round((r.paid / maxPaid) * 100)}%"></div></div>
    </div>`;
  }).join('');

  const settleHtml = c.settlements.length
    ? c.settlements.map(s => `<div class="tp-settle">
        <span class="font-bold text-slate-800 truncate">${escapeHtml(s.fromName)}</span>
        <i data-lucide="arrow-right" class="w-4 h-4 text-blue-600 shrink-0"></i>
        <span class="font-bold text-slate-800 truncate">${escapeHtml(s.toName)}</span>
        <span class="ml-auto font-extrabold text-blue-700 shrink-0">${tpMoney(s.amount)} de</span>
      </div>`).join('')
    : `<p class="t-body text-emerald-700 font-semibold">🎉 Sabka hisaab barabar hai — kisi ko kuch dena nahi.</p>`;

  const entries = [...g.entries].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
  const entryRows = entries.length ? entries.map(e => {
    const payer = g.members.find(m => m.id === e.payerId);
    return `<div class="flex items-center gap-3 py-3">
      <span class="tp-avatar" style="width:38px;height:38px;border-radius:13px;font-size:14px" aria-hidden="true">${tpInitial(payer ? payer.name : '?')}</span>
      <div class="flex-1 min-w-0">
        <p class="font-bold text-slate-900 truncate">${escapeHtml(e.what)}</p>
        <p class="t-caption text-slate-500">${escapeHtml(payer ? payer.name : '—')} ne kharch kiya · ${escapeHtml(e.date || '')}</p>
      </div>
      <span class="font-extrabold text-slate-900 shrink-0">${tpMoney(e.amount)}</span>
      <button type="button" data-tp-del-entry="${escapeHtml(e.id)}" aria-label="Ye kharch entry delete karo" class="shrink-0 w-9 h-9 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
    </div>`;
  }).join('') : `<p class="t-body text-slate-500 py-2">Abhi koi kharch entry nahi hai. Pehla kharch add karo — hisaab khud ban jayega.</p>`;

  return `
  <button type="button" id="tpBackBtn" class="inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-xl px-3 py-2"><i data-lucide="arrow-left" class="w-4 h-4"></i> Saari Trips / Parties</button>

  <div class="hero-wrap tp-pop">
    <div class="hero-content">
      <span class="hero-chip">${tpTypeLabel(g)} · ${g.members.length} members</span>
      <h3 class="text-white font-extrabold mt-2" style="font-size:24px;line-height:32px">${escapeHtml(g.name)}</h3>
      <div class="grid grid-cols-3 gap-2 mt-4">
        <div class="rounded-2xl bg-white/15 border border-white/25 px-3 py-2.5 backdrop-blur">
          <p class="text-[11px] font-semibold text-blue-100">Kul Kharch</p>
          <p class="text-lg font-extrabold text-white">${tpMoney(c.total)}</p>
        </div>
        <div class="rounded-2xl bg-white/15 border border-white/25 px-3 py-2.5 backdrop-blur">
          <p class="text-[11px] font-semibold text-blue-100">Barabar Hissa</p>
          <p class="text-lg font-extrabold text-white">${tpMoney(c.share)}</p>
        </div>
        <div class="rounded-2xl bg-white/15 border border-white/25 px-3 py-2.5 backdrop-blur">
          <p class="text-[11px] font-semibold text-blue-100">Kharch Entry</p>
          <p class="text-lg font-extrabold text-white">${g.entries.length}</p>
        </div>
      </div>
      <button type="button" id="tpAddKharchBtn" class="hero-btn hero-btn-solid mt-4 w-full justify-center"><i data-lucide="plus" class="w-4 h-4"></i> Kharch Add Karo</button>
    </div>
  </div>

  <div class="space-y-3">
    <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Har Member Ka Hisaab</h4>
    ${memberCards}
  </div>

  <div class="bg-white rounded-3xl p-4 sm:p-5 card-shadow space-y-2.5">
    <h4 class="t-body-lg font-extrabold text-slate-900">Kaun Kisko Kitna De</h4>
    ${settleHtml}
  </div>

  <div class="bg-white rounded-3xl p-4 sm:p-5 card-shadow">
    <h4 class="t-body-lg font-extrabold text-slate-900">Kharch Entries</h4>
    <p class="t-caption text-slate-500">Galat entry ho to dustbin se delete kar do — hisaab turant dobara ban jayega.</p>
    <div class="divide-y divide-slate-100 mt-1">${entryRows}</div>
  </div>

  <div class="bg-white rounded-3xl p-4 sm:p-5 card-shadow space-y-3">
    <div>
      <h4 class="t-body-lg font-extrabold text-slate-900">Google Sheet Me Hisaab Daalo</h4>
      <p class="t-caption text-slate-500 mt-0.5">Sheet: <strong>TRIP / PARTY — Expense Dashboard</strong> (Groups / Members / Kharch Entries / Hisaab Summary). Ye auto-sync nahi hai — CSV download ya copy karke Sheet me paste karna hoga, taaki galti se kuch overwrite na ho.</p>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <a href="${TP_SHEET_URL}" target="_blank" rel="noopener" class="inline-flex items-center justify-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-sm rounded-2xl px-3 py-3"><i data-lucide="table-2" class="w-4 h-4"></i> Sheet kholo</a>
      <button type="button" id="tpCsvBtn" class="inline-flex items-center justify-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-sm rounded-2xl px-3 py-3"><i data-lucide="download" class="w-4 h-4"></i> CSV download</button>
      <button type="button" id="tpCopyBtn" class="inline-flex items-center justify-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-sm rounded-2xl px-3 py-3"><i data-lucide="copy" class="w-4 h-4"></i> Hisaab copy karo</button>
    </div>
    <button type="button" id="tpDeleteGroupBtn" class="w-full text-sm font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-2xl px-3 py-3">Ye ${g.type === 'party' ? 'Party' : 'Trip'} delete karo</button>
  </div>`;
}

function tpCsvCell(v) {
  return `"${String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
}
function tpBuildCsv(g) {
  const c = tpCompute(g);
  const rows = [
    ['TRIP / PARTY — Expense Dashboard export'],
    ['Group', g.name], ['Type', g.type === 'party' ? 'Party' : 'Trip'],
    ['Banaya gaya', g.createdAt || ''], ['Kul Kharch (₹)', c.total], ['Barabar Hissa (₹)', c.share], [],
    ['Members / Hisaab Summary'],
    ['Member', 'Kharch Kiya (₹)', 'Barabar Hissa (₹)', 'Wapas Milega (₹)', 'Aur Dena Hai (₹)'],
    ...c.rows.map(r => [r.name, r.paid, r.share, r.balance > 0 ? r.balance : 0, r.balance < 0 ? -r.balance : 0]),
    [],
    ['Kaun Kisko Kitna De'],
    ['Dene Wala', 'Lene Wala', 'Amount (₹)'],
    ...c.settlements.map(s => [s.fromName, s.toName, s.amount]),
    [],
    ['Kharch Entries'],
    ['Date', 'Kahan / Kis Par', 'Kisne Kharch Kiya', 'Amount (₹)'],
    ...[...g.entries].sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .map(e => [e.date || '', e.what, (g.members.find(m => m.id === e.payerId) || {}).name || '', tpRound2(e.amount)])
  ];
  return rows.map(r => r.map(tpCsvCell).join(',')).join('\n');
}
function tpBuildCopyText(g) {
  const c = tpCompute(g);
  const lines = [
    `${g.name} (${g.type === 'party' ? 'Party' : 'Trip'}) — Kul kharch ${tpMoney(c.total)}, barabar hissa ${tpMoney(c.share)}`,
    '',
    'Member\tKharch Kiya\tHissa\tWapas Milega\tAur Dena Hai',
    ...c.rows.map(r => [r.name, r.paid, r.share, r.balance > 0 ? r.balance : 0, r.balance < 0 ? -r.balance : 0].join('\t')),
    '',
    'Kaun kisko kitna de:',
    ...(c.settlements.length
      ? c.settlements.map(s => `${s.fromName} → ${s.toName}: ${tpMoney(s.amount)}`)
      : ['Sabka hisaab barabar ✓'])
  ];
  return lines.join('\n');
}

function tpOpenModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  m.classList.remove('hidden'); m.classList.add('flex');
  document.body.style.overflow = 'hidden';
  window.lucide?.createIcons();
}
function tpCloseModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  m.classList.add('hidden'); m.classList.remove('flex');
  document.body.style.overflow = '';
}
function tpSuccess(btn) {
  if (!btn) return;
  btn.classList.add('btn-success');
  setTimeout(() => btn.classList.remove('btn-success'), 600);
}

function tpRenderMemberNameInputs() {
  const countEl = document.getElementById('tpMemberCount');
  const wrap = document.getElementById('tpMemberNames');
  if (!countEl || !wrap) return;
  let n = parseInt(countEl.value, 10);
  if (!Number.isFinite(n)) n = 2;
  n = Math.min(30, Math.max(2, n));
  const old = [...wrap.querySelectorAll('input')].map(i => i.value);
  wrap.innerHTML = Array.from({ length: n }, (_, i) => `
    <div class="flex items-center gap-2 tp-rise" style="animation-delay:${i * 40}ms">
      <span class="tp-avatar" style="width:36px;height:36px;border-radius:12px;font-size:13px" aria-hidden="true">${i + 1}</span>
      <input type="text" required maxlength="40" data-tp-member-name placeholder="${i === 0 ? 'Tumhara naam' : 'Member ' + (i + 1) + ' ka naam'}"
        value="${escapeHtml(old[i] || '')}" aria-label="Member ${i + 1} ka naam"
        class="flex-1 min-w-0 px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
    </div>`).join('');
}
function tpSetCreateType(type) {
  tpCreateType = type === 'party' ? 'party' : 'trip';
  document.getElementById('tpTypeTrip')?.setAttribute('aria-pressed', String(tpCreateType === 'trip'));
  document.getElementById('tpTypeParty')?.setAttribute('aria-pressed', String(tpCreateType === 'party'));
}

function initTripParty() {
  tpLoad();
  const newBtn = document.getElementById('tpNewBtn');
  if (newBtn) newBtn.addEventListener('click', () => {
    tpSetCreateType('trip');
    document.getElementById('tpGroupName').value = '';
    document.getElementById('tpMemberCount').value = '3';
    tpRenderMemberNameInputs();
    tpOpenModal('tpCreateModal');
    setTimeout(() => document.getElementById('tpGroupName')?.focus(), 60);
  });
  document.getElementById('tpCreateCloseBtn')?.addEventListener('click', () => tpCloseModal('tpCreateModal'));
  document.getElementById('tpKharchCloseBtn')?.addEventListener('click', () => tpCloseModal('tpKharchModal'));
  document.getElementById('tpTypeTrip')?.addEventListener('click', () => tpSetCreateType('trip'));
  document.getElementById('tpTypeParty')?.addEventListener('click', () => tpSetCreateType('party'));
  const countEl = document.getElementById('tpMemberCount');
  countEl?.addEventListener('input', tpRenderMemberNameInputs);
  countEl?.addEventListener('change', () => {
    countEl.value = String(Math.min(30, Math.max(2, parseInt(countEl.value, 10) || 2)));
    tpRenderMemberNameInputs();
  });
  document.getElementById('tpCountMinus')?.addEventListener('click', () => {
    countEl.value = String(Math.max(2, (parseInt(countEl.value, 10) || 2) - 1));
    tpRenderMemberNameInputs();
  });
  document.getElementById('tpCountPlus')?.addEventListener('click', () => {
    countEl.value = String(Math.min(30, (parseInt(countEl.value, 10) || 2) + 1));
    tpRenderMemberNameInputs();
  });

  document.getElementById('tpCreateForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('tpGroupName').value.trim();
    const names = [...document.querySelectorAll('[data-tp-member-name]')].map(i => i.value.trim()).filter(Boolean);
    if (!name) { showToast('Pehle Trip / Party ka naam likho.'); return; }
    if (names.length < 2) { showToast('Kam se kam 2 members ke naam likho.'); return; }
    const group = {
      id: tpId(), type: tpCreateType, name,
      createdAt: localDateStr(),
      members: names.map(n => ({ id: tpId(), name: n })),
      entries: []
    };
    tpGroups.unshift(group);
    tpOpenGroupId = group.id;
    tpSave();
    tpCloseModal('tpCreateModal');
    renderTripParty();
    showToast(`${group.type === 'party' ? '🎉 Party' : '🧳 Trip'} ban gayi — ab kharch add karo!`);
  });

  document.getElementById('tab-trip')?.addEventListener('click', e => {
    const openBtn = e.target.closest('[data-tp-open]');
    if (openBtn) { tpOpenGroupId = openBtn.dataset.tpOpen; renderTripParty(); window.scrollTo({ top: 0 }); return; }
    if (e.target.closest('#tpBackBtn')) { tpOpenGroupId = null; renderTripParty(); return; }
    const g = tpGroup();
    if (!g) return;
    if (e.target.closest('#tpAddKharchBtn')) {
      document.getElementById('tpKharchSub').textContent = `${g.name} — kisne, kahan, kitna kharch kiya`;
      document.getElementById('tpKharchPayer').innerHTML =
        g.members.map(m => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join('');
      document.getElementById('tpKharchAmount').value = '';
      document.getElementById('tpKharchWhat').value = '';
      document.getElementById('tpKharchDate').value = localDateStr();
      tpOpenModal('tpKharchModal');
      setTimeout(() => document.getElementById('tpKharchAmount')?.focus(), 60);
      return;
    }
    const delBtn = e.target.closest('[data-tp-del-entry]');
    if (delBtn) {
      const entry = g.entries.find(x => x.id === delBtn.dataset.tpDelEntry);
      if (entry && window.confirm(`"${entry.what}" ${tpMoney(entry.amount)} wali entry delete karu? Hisaab dobara ban jayega.`)) {
        g.entries = g.entries.filter(x => x.id !== entry.id);
        tpSave(); renderTripParty();
        showToast('Kharch entry delete ho gayi — hisaab update.');
      }
      return;
    }
    if (e.target.closest('#tpCsvBtn')) {
      const safe = g.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'trip_party';
      downloadFile(tpBuildCsv(g), `trip_party_${safe}.csv`, 'text/csv');
      tpSuccess(e.target.closest('#tpCsvBtn'));
      showToast('CSV download ho gaya — Sheet me import/paste kar sakte ho.');
      return;
    }
    const copyBtn = e.target.closest('#tpCopyBtn');
    if (copyBtn) {
      const text = tpBuildCopyText(g);
      const done = () => { tpSuccess(copyBtn); showToast('Hisaab copy ho gaya — Sheet me paste kar do.'); };
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => showToast('Copy nahi hua — CSV download use karo.'));
      } else {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (err) { showToast('Copy nahi hua — CSV download use karo.'); }
        ta.remove();
      }
      return;
    }
    if (e.target.closest('#tpDeleteGroupBtn')) {
      if (window.confirm(`"${g.name}" poori ${g.type === 'party' ? 'Party' : 'Trip'} aur uska hisaab delete karu? Ye wapas nahi aayega.`)) {
        tpGroups = tpGroups.filter(x => x.id !== g.id);
        tpOpenGroupId = null;
        tpSave(); renderTripParty();
        showToast('Delete ho gaya.');
      }
    }
  });

  document.getElementById('tpKharchForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const g = tpGroup();
    if (!g) return;
    const amount = tpRound2(parseFloat(document.getElementById('tpKharchAmount').value));
    const what = document.getElementById('tpKharchWhat').value.trim();
    const payerId = document.getElementById('tpKharchPayer').value;
    const date = document.getElementById('tpKharchDate').value || localDateStr();
    if (!(amount > 0)) { showToast('Kharch amount sahi likho (₹0 se zyada).'); return; }
    if (!what) { showToast('Kahan / kis par kharch hua, wo likho.'); return; }
    if (!g.members.some(m => m.id === payerId)) { showToast('Kisne kharch kiya, member choose karo.'); return; }
    g.entries.push({ id: tpId(), amount, what, payerId, date });
    tpSave();
    tpCloseModal('tpKharchModal');
    renderTripParty();
    const payer = g.members.find(m => m.id === payerId);
    showToast(`✓ ${payer ? payer.name : ''} ka ${tpMoney(amount)} kharch jud gaya — hisaab update!`);
  });
}

/* ============================================================
   DESIGN: scroll fade-in + Three.js hero (fallback canvas)
   ============================================================ */
let revealObserver = null;
function initRevealScan() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.add('reveal-in');
          revealObserver.unobserve(en.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -4% 0px' });
  }
  document.querySelectorAll('.tab-panel:not(.hidden) .card-shadow, .tab-panel:not(.hidden) .tp-member-card')
    .forEach(el => {
      if (el.classList.contains('reveal') || el.classList.contains('reveal-in')) return;
      el.classList.add('reveal');
      revealObserver.observe(el);
    });
}

function initHero() {
  document.querySelectorAll('[data-hero-tab]').forEach(btn =>
    btn.addEventListener('click', () => switchTab(btn.dataset.heroTab)));
  const canvas = document.getElementById('heroCanvas');
  if (!canvas) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const wrap = canvas.parentElement;
  let running = true, raf = 0;
  const visible = () => running && !document.hidden &&
    !document.getElementById('tab-overview').classList.contains('hidden');
  document.addEventListener('visibilitychange', () => { if (visible() && !raf) loop(); });

  /* --- Three.js: halke tairte coins + glass cards --- */
  function threeScene() {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(1); /* halka: GPU par bojh kam */
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 2, 0.1, 100);
    camera.position.z = 14;
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9);
    sun.position.set(5, 8, 6); scene.add(sun);
    const items = [];
    const coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.12, 32);
    const coinMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.75, roughness: 0.3 });
    const coinMat2 = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, metalness: 0.6, roughness: 0.35 });
    const cardGeo = new THREE.BoxGeometry(1.9, 1.2, 0.06);
    const cardMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, transparent: true, opacity: 0.32, roughness: 0.15, metalness: 0.1
    });
    for (let i = 0; i < 14; i++) {
      const isCard = i % 4 === 0;
      const mesh = new THREE.Mesh(isCard ? cardGeo : coinGeo,
        isCard ? cardMat : (i % 3 === 0 ? coinMat2 : coinMat));
      mesh.position.set((Math.random() - 0.5) * 17, (Math.random() - 0.5) * 6.5, (Math.random() - 0.5) * 4 - 1);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      mesh.userData = { baseY: mesh.position.y, speed: 0.4 + Math.random() * 0.7, phase: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.012 };
      scene.add(mesh); items.push(mesh);
    }
    function resize() {
      const w = wrap.clientWidth || 320, h = wrap.clientHeight || 200;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    resize(); window.addEventListener('resize', resize);
    return function frame(t) {
      items.forEach(m => {
        m.position.y = m.userData.baseY + Math.sin(t * 0.001 * m.userData.speed + m.userData.phase) * 0.45;
        m.rotation.y += m.userData.spin + 0.004;
        m.rotation.x += m.userData.spin * 0.6;
      });
      renderer.render(scene, camera);
    };
  }

  /* --- Fallback: 2D canvas coins (Three.js/WebGL na mile to) --- */
  function canvasScene() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const coins = Array.from({ length: 16 }, () => ({
      x: Math.random(), y: Math.random(), r: 8 + Math.random() * 18,
      s: 0.3 + Math.random() * 0.7, p: Math.random() * 6.28, blue: Math.random() < 0.35
    }));
    function resize() {
      const dpr = 1;
      canvas.width = (wrap.clientWidth || 320) * dpr;
      canvas.height = (wrap.clientHeight || 200) * dpr;
    }
    resize(); window.addEventListener('resize', resize);
    return function frame(t) {
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      coins.forEach(c => {
        const y = c.y * h + Math.sin(t * 0.001 * c.s + c.p) * 14;
        ctx.beginPath();
        ctx.ellipse(c.x * w, y, c.r, c.r * (0.55 + 0.45 * Math.abs(Math.sin(t * 0.0012 * c.s + c.p))), 0, 0, 6.29);
        ctx.fillStyle = c.blue ? 'rgba(125,211,252,.55)' : 'rgba(251,191,36,.6)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.stroke();
      });
    };
  }

  let frame = null;
  try { frame = (typeof THREE !== 'undefined') ? threeScene() : canvasScene(); }
  catch (e) { try { frame = canvasScene(); } catch (e2) { frame = null; } }
  if (!frame) return;
  /* Animation wapas (Đeepak) par halka: ~30fps throttle, sirf Overview tab
     dikh raha ho aur page visible ho tabhi chale; hidden/other tab par ruk
     jaye. Heavy blur wapas nahi laya gaya. */
  let lastT = 0;
  function loop(t) {
    raf = 0;
    if (!visible()) return;
    if (!lastT || t - lastT >= 33) { lastT = t; try { frame(t); } catch (e) { return; } }
    raf = requestAnimationFrame(loop);
  }
  window._heroResume = () => { if (visible() && !raf) raf = requestAnimationFrame(loop); };
  if (visible()) raf = requestAnimationFrame(loop);
}

/* ---------------- Tab Persistence & Modals ---------------- */

function switchTab(tabId) {
  const safeTab = VALID_TABS.includes(tabId) ? tabId : 'overview';
  state.activeTab = safeTab;
  try { localStorage.setItem(ACTIVE_TAB_KEY, safeTab); } catch (e) {}
  if (window.location.hash !== `#${safeTab}`) {
    history.replaceState(null, '', `#${safeTab}`);
  }

  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(`tab-${safeTab}`).classList.remove('hidden');
  document.querySelectorAll('.nav-btn').forEach(btn => {
    const a = btn.dataset.tab === safeTab;
    btn.className = `nav-btn px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5 ${a ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`;
  });
  document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
    const a = btn.dataset.tab === safeTab;
    btn.className = `mobile-nav-btn flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold min-w-0 px-0.5 ${a ? 'text-blue-700' : 'text-slate-600'}`;
    btn.setAttribute('aria-current', a ? 'page' : 'false');
  });
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (safeTab === 'overview') { renderOverview(); if (window._heroResume) window._heroResume(); }
  if (safeTab === 'accounts') renderAccounts();
  if (safeTab === 'loans') renderLoans();
  if (safeTab === 'history') renderHistory();
  if (safeTab === 'carloan') renderCarLoan();
  if (safeTab === 'closed') renderClosedLoans();
  if (safeTab === 'paisediye') { resetPaiseDiyeForm(); renderPaiseDiye(); }
  if (safeTab === 'trip') renderTripParty();
  initRevealScan();
  window.lucide?.createIcons();
}


function emiPlanRowHtml(p,i,cardRate){
  const f=(cls,label,val,ph,step)=>`<div><label class="block text-[11px] font-semibold text-violet-800 mb-1">${label}</label><input data-plan-field="${cls}" type="number" inputmode="decimal" step="${step||'0.01'}" min="0" value="${val||''}" placeholder="${ph}" class="w-full px-2.5 py-1.5 text-sm bg-white border border-violet-200 rounded-lg" /></div>`;
  return `<div class="bg-white/70 border border-violet-200 rounded-xl p-2.5 space-y-2" data-plan-row data-stored-rate="${Number(p.rateAnnual)||0}" data-plan-id="${escapeHtml(p.id||('plan'+(i+1)))}">
    <div class="flex items-center gap-2">
      <input data-plan-field="name" type="text" value="${escapeHtml(p.name||('EMI '+(i+1)))}" class="flex-1 min-w-0 px-2.5 py-1.5 text-sm font-semibold bg-white border border-violet-200 rounded-lg" />
      <button type="button" data-remove-plan class="text-[11px] font-bold text-rose-600 bg-rose-50 px-2 py-1.5 rounded-lg shrink-0">Remove</button>
    </div>
    <div class="grid grid-cols-2 gap-2.5">
      ${f('monthlyEmi','Monthly EMI (₹)',p.monthlyEmi,'e.g. 1897')}
      <div><label class="block text-[11px] font-semibold text-violet-800 mb-1">Total Outstanding (₹) — auto</label><input data-plan-field="totalOutstanding" type="text" readonly value="${p.totalOutstanding||''}" placeholder="EMI x Left Period" class="w-full px-2.5 py-1.5 text-sm bg-violet-50 border border-violet-200 rounded-lg text-violet-900 font-semibold" /></div>
      ${f('principal','Total Principal (₹)',p.principal,'baki principal')}
      ${f('totalMonths','Total Period (Months)',p.totalMonths,'e.g. 12','1')}
      ${f('remMonths','Left Period (Months)',p.remMonths,'e.g. 5','1')}
      <div><label class="block text-[11px] font-semibold text-violet-800 mb-1">Interest (% p.a.) — auto</label><input data-plan-field="rateAnnual" type="text" readonly value="${p.rateAnnual||''}" placeholder="app calculate karega" class="w-full px-2.5 py-1.5 text-sm bg-violet-50 border border-violet-200 rounded-lg text-violet-900 font-semibold" /></div>
    </div>
    <p data-plan-calc class="text-[11px] font-medium text-violet-900 bg-violet-50 rounded-lg px-2.5 py-1.5"></p>
  </div>`;
}
function collectEmiPlans(){
  const wrap=document.getElementById('eaEmiPlans'); if(!wrap) return [];
  return [...wrap.querySelectorAll('[data-plan-row]')].map((row,i)=>{
    const g=f=>row.querySelector(`[data-plan-field="${f}"]`);
    return {id:row.dataset.planId||('plan'+(i+1)),name:(g('name').value||'').trim()||('EMI '+(i+1)),
      principal:Math.max(0,parseFloat(g('principal').value)||0),
      monthlyEmi:Math.max(0,parseFloat(g('monthlyEmi').value)||0),
      totalOutstanding:round2(Math.max(0,parseFloat(g('monthlyEmi').value)||0)*Math.max(0,parseInt(g('remMonths').value,10)||0)),
      igstMonthly:0,
      remMonths:Math.max(0,parseInt(g('remMonths').value,10)||0),
      totalMonths:Math.max(0,parseInt(g('totalMonths').value,10)||0),
      rateAnnual:parseFloat(g('rateAnnual').value)||parseFloat(row.dataset.storedRate)||0};
  });
}
function renderEmiPlanRows(plans,cardRate){
  const wrap=document.getElementById('eaEmiPlans'); if(!wrap) return;
  const list=(plans&&plans.length)?plans:[{id:'plan1',name:'EMI 1',principal:0,monthlyEmi:0,remMonths:0,totalMonths:0,rateAnnual:cardRate}];
  wrap.innerHTML=list.map((p,i)=>emiPlanRowHtml(p,i,cardRate)).join('');
  updateAvailPreview();
}

function updateAvailPreview() {
  const id = document.getElementById('eaId').value;
  const lim = parseFloat(document.getElementById('eaLimit').value) || 0;
  const out = parseFloat(document.getElementById('eaOutstanding').value) || 0;
  const plans = collectEmiPlans().filter(p=>p.principal>0||p.monthlyEmi>0);
  const emi = plans.reduce((s,p)=>s+p.principal,0);
  const emiRate = parseFloat(document.getElementById('eaEmiRate').value) || getCardRule(id).emiRateAnnual;
  const fakeCard={emiRateAnnual:emiRate};
  document.querySelectorAll('#eaEmiPlans [data-plan-row]').forEach((row,i)=>{
    const all=collectEmiPlans(); const p=all[i]; const el=row.querySelector('[data-plan-calc]');
    if(!el||!p) return;
    const rateInput=row.querySelector('[data-plan-field="rateAnnual"]');
    const totInput=row.querySelector('[data-plan-field="totalOutstanding"]');
    if(totInput) totInput.value=p.totalOutstanding>0?formatINRDec(p.totalOutstanding):'';
    if(p.principal>0&&p.remMonths>0&&p.monthlyEmi>0){
      const bd=planBreakdown(p,fakeCard), rem=planRemainingPayable(p,fakeCard);
      if(rateInput) rateInput.value=bd.rateError?'⚠ principal check karo':(Number(bd.rate).toFixed(2)+'% p.a.');
      el.textContent=bd.rateError
        ?`⚠ Ye Principal asal principal nahi lagta: Principal ${formatINRDec(p.principal)}, EMI x Left Period ${formatINRDec(bd.monthly*p.remMonths)} se zyada hai, jabki EMI me principal + interest hota hai isliye asal principal hamesha isse kam hoga. Ye remaining balance (principal+interest mila) lagta hai. Statement wala asal principal dalo — andaza lagbhag ${formatINRDec(suggestedPrincipal(p,fakeCard))} hai. Tab tak IGST purane rate ${Number(bd.rate||16).toFixed(2)}% se chal raha hai.`
        :`Interest rate auto: ${Number(bd.rate).toFixed(2)}% p.a. • Monthly: principal ${formatINRDec(bd.principalPart)} + interest ${formatINRDec(bd.interest)} = EMI ${formatINRDec(bd.monthly)} + IGST ${formatINRDec(bd.igst)} = Total ${formatINRDec(bd.totalHit)} • Total Outstanding auto: ${formatINRDec(planTotalOutstanding(p,fakeCard))} (EMI x Left Period) • Remaining Balance: ${formatINRDec(rem)}`;
    }else{ if(rateInput) rateInput.value=''; el.textContent='Monthly EMI, Total Principal, Total Period aur Left Period dalo — Total Outstanding, interest rate aur IGST app khud calculate karega.'; }
  });

  const rateEl=document.getElementById('eaEmiRate');
  if(rateEl){ const first=plans[0]; const info=first?planRateInfo(first,fakeCard):null;
    rateEl.value=info?(info.rateError?'⚠ principal check karo':Number(info.rate).toFixed(2)+'% p.a. (auto)'):'plan se calculate hoga'; }
  const grp=(document.getElementById('eaSharedGroup')?.value||'').trim() || (AXIS_SHARED_IDS.includes(id)?'Axis':'');
  if (grp) {
    const members=state.cards.filter(x=>x.id!==id && sharedGroupOf(x).toLowerCase()===grp.toLowerCase());
    const sharedUsed=members.reduce((s,x)=>s+(Number(x.outstanding)||0)+(Number(x.emiOutstanding)||0),0)+out+emi;
    document.getElementById('eaAvailPreview').textContent = `Shared Available (${grp}): ${formatINR(Math.max(0, lim - sharedUsed))} (Dono card total used: ${formatINR(sharedUsed)} / Limit ${formatINR(lim)})`;
  } else {
    document.getElementById('eaAvailPreview').textContent = `Available Limit: ${formatINR(Math.max(0, lim - out - emi))}`;
  }

  const gstEl = document.getElementById('eaGstPreview');
  if (gstEl) {
    if (emi > 0) {
      const cyc=cardEmiCycle({emiRateAnnual:emiRate,emiPlans:plans});
      const remTotal=plans.reduce((s,p)=>s+planRemainingPayable(p,fakeCard),0);
      gstEl.textContent = `${plans.length} EMI plan • Principal total: ${formatINRDec(emi)} • Monthly EMI total: ${formatINRDec(cyc.monthly)} + IGST ${formatINRDec(cyc.igst)} = ${formatINRDec(cyc.totalHit)} • Remaining Balance total: ${formatINRDec(remTotal)}`;
    } else {
      gstEl.textContent = 'Interest rate Monthly EMI + Total Principal + Left Period se app khud calculate karta hai. IGST 18% sirf interest component par lagti hai (ek line me).';
    }
  }

  const madEl = document.getElementById('eaMadPreview');
  if (madEl) {
    const est = calcMadAndInterest(id, out, 0, null, 30);
    madEl.textContent = `Min Due (${est.rule.madPct}%): ${formatINR(est.mad)} • Agar sirf MAD pay kiya toh 30d interest: ~${formatINRDec(est.interest)} + GST ${formatINRDec(est.gst)} (${est.rule.monthlyRate}%/mo)`;
  }
}

function updateCalculatorUI() {
  const mode = document.getElementById('calcMode').value;
  const cardId = document.getElementById('calcCard').value;
  document.getElementById('calcMadSection').classList.toggle('hidden', mode !== 'mad');
  document.getElementById('calcEmiSection').classList.toggle('hidden', mode !== 'emi');

  if (mode === 'mad') {
    const bill = parseFloat(document.getElementById('calcBillDue').value) || 0;
    const paidRaw = document.getElementById('calcPaid').value;
    const days = parseInt(document.getElementById('calcDays').value, 10) || 30;
    const billEmi = parseFloat(document.getElementById('calcBillEmi').value) || 0;
    const res = calcMadAndInterest(cardId, bill, billEmi, paidRaw === '' ? null : paidRaw, days);

    document.getElementById('calcMadResult').innerHTML = `
      <div class="flex justify-between"><span>Card Finance Rate:</span><strong>${res.rule.monthlyRate}%/mo (${res.rule.annualLabel})</strong></div>
      <div class="flex justify-between"><span>Minimum Amount Due (${res.rule.madPct}% + 100% EMI):</span><strong>${formatINRDec(res.mad)}</strong></div>
      <div class="flex justify-between"><span>Paid / Carried Forward:</span><strong>${formatINRDec(res.paid)} / ${formatINRDec(res.unpaid)}</strong></div>
      <div class="flex justify-between text-rose-700"><span>Interest (${days} days):</span><strong>${formatINRDec(res.interest)}</strong></div>
      <div class="flex justify-between text-rose-700"><span>IGST (18% interest par):</span><strong>${formatINRDec(res.gst)}</strong></div>
      <div class="flex justify-between border-t border-amber-300/70 pt-1.5 text-sm font-bold text-slate-900"><span>Next Bill Est. (Unpaid + Int + GST):</span><span>${formatINRDec(res.nextBillEstimate)}</span></div>
    `;
  } else {
    const amt = parseFloat(document.getElementById('calcEmiAmt').value) || 0;
    const rate = parseFloat(document.getElementById('calcEmiRate').value) || 0;
    const months = parseInt(document.getElementById('calcEmiMonths').value, 10) || 6;
    const res = calcEmiSchedule(amt, rate, months);

    document.getElementById('calcEmiResult').innerHTML = `
      <div class="flex justify-between"><span>Base Monthly EMI (Principal + Interest):</span><strong>${formatINRDec(res.baseEmi)}</strong></div>
      <div class="flex justify-between"><span>1st Month Interest:</span><strong>${formatINRDec(res.firstMonthInterest)}</strong></div>
      <div class="flex justify-between text-violet-800"><span>1st Month IGST (18% interest par):</span><strong>${formatINRDec(res.igst)}</strong></div>
      <div class="flex justify-between font-bold text-violet-900"><span>1st Month Total Card Bill Hit:</span><span>${formatINRDec(res.firstMonthTotalHit)}</span></div>
      <div class="flex justify-between border-t border-violet-300/70 pt-1.5"><span>Total Interest (${months} mo):</span><strong>${formatINRDec(res.totalInterest)}</strong></div>
      <div class="flex justify-between"><span>Total IGST (18% on Interest):</span><strong>${formatINRDec(res.totalGst)}</strong></div>
      <div class="flex justify-between text-sm font-bold text-slate-900"><span>Total Real Cost:</span><span>${formatINRDec(res.totalPayable)}</span></div>
    `;
  }
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ---------------- Boot & Event Listeners ---------------- */

/* EMI Paid/breakdown click delegation script load par hi register karo.
   Pehle ye bade DOMContentLoaded handler ke beech me tha — init/render me
   kahin error aaye to handler kabhi bind hi nahi hota tha aur Overview par
   Paid/breakdown dono mare hue lagte the (2 Jan bug). */
function openEmiPayFlow(target, amt, name) {
  populatePayTargetDropdown();
  document.getElementById('mType').value = 'debit';
  document.getElementById('mAmount').value = amt || '';
  document.getElementById('mMerchant').value = `EMI Paid — ${name || ''}`.trim();
  document.getElementById('mCategory').value = 'EMI & Loan';
  document.getElementById('mDate').value = localDateStr();
  if (state.banks.length) document.getElementById('mAccount').value = state.banks[0].id;
  document.getElementById('mPayTarget').value = target || '';
  togglePayTargetVisibility();
  const modal = document.getElementById('addModal');
  modal.classList.remove('hidden'); modal.classList.add('flex');
  showToast('EMI payment ki entry taiyaar hai — bank chun kar Save karo.');
}
document.addEventListener('click', e => {
  if (!e.target.closest) return;
  if (e.target.closest('#closeEmiDetailBtn')) {
    state.activeUpcomingEmiId = null;
    renderUpcomingEmisCard();
    window.lucide?.createIcons();
    return;
  }
  const payBtn = e.target.closest('[data-pay-emi-target],[data-emi-pay-flow]');
  if (payBtn) {
    const target = payBtn.dataset.payEmiTarget || payBtn.dataset.emiPayFlow || '';
    const amt = payBtn.dataset.payEmiAmt || payBtn.dataset.markAmt || '';
    const name = payBtn.dataset.payEmiName || payBtn.dataset.markName || '';
    if (target) { openEmiPayFlow(target, amt, name); return; }
    /* Slice combined: ek payTarget nahi banta, sirf mark karo */
    state.paidMarks['emi:' + payBtn.dataset.markPaidEmi] = { month: getCurrentMonthKey(), amount: parseAmount(amt), name };
    saveState(); renderOverview(); renderLoans(); renderAccounts(); pushStateToSheet();
    showToast('Paid mark ho gaya ✓');
    return;
  }
  const markBtn = e.target.closest('[data-mark-paid-emi]');
  if (markBtn) {
    state.paidMarks['emi:' + markBtn.dataset.markPaidEmi] = { month: getCurrentMonthKey(), amount: parseAmount(markBtn.dataset.markAmt), name: markBtn.dataset.markName || '' };
    saveState(); renderOverview(); renderLoans(); renderAccounts(); pushStateToSheet();
    showToast('Paid mark ho gaya ✓ — is month due/overdue nahi dikhega.');
    return;
  }
  const unmarkBtn = e.target.closest('[data-unmark-paid]');
  if (unmarkBtn) {
    delete state.paidMarks[unmarkBtn.dataset.unmarkPaid];
    saveState(); renderOverview(); renderLoans(); renderAccounts(); pushStateToSheet();
    showToast('Paid mark hata diya.');
    return;
  }
  const emiRow = e.target.closest('[data-emi-detail]');
  if (emiRow) {
    const id = emiRow.dataset.emiDetail;
    state.activeUpcomingEmiId = state.activeUpcomingEmiId === id ? null : id;
    renderUpcomingEmisCard();
    window.lucide?.createIcons();
    if (state.activeUpcomingEmiId) {
      /* Breakdown list ke neeche khulta hai — scroll karke saamne lao,
         warna khulne par bhi dikhta nahi tha */
      try { document.getElementById('emiBreakdownDetail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (err) {}
    }
  }
});

document.addEventListener('DOMContentLoaded', () => {
  loadState();
  [initPaiseDiye, initTripParty, initHero, populateDropdowns].forEach(fn => { try { fn(); } catch (e) { console.error(fn.name, e); } });
  const today = localDateStr();
  document.getElementById('pDate').value = today;
  document.getElementById('mDate').value = today;

  // Restore last active tab on refresh
  try { switchTab(getSavedTab()); } catch (e) { console.error(e); }
  try { renderAccounts(); } catch (e) { console.error(e); }
  try { renderLoans(); } catch (e) { console.error(e); }
  setTimeout(() => syncFromGoogleSheet(false), 500);

  document.querySelectorAll('.nav-btn, .mobile-nav-btn').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  document.getElementById('syncSheetBtn').addEventListener('click', () => syncFromGoogleSheet(true));
  document.getElementById('pushSheetBtn').addEventListener('click', pushStateToSheet);

  // Calculator modal
  const calcModal = document.getElementById('calcModal');
  document.getElementById('openCalcBtn').addEventListener('click', () => {
    const firstCard = state.cards[0];
    if (firstCard) document.getElementById('calcEmiRate').value = firstCard.emiRateAnnual || getCardRule(firstCard.id).emiRateAnnual;
    updateCalculatorUI();
    calcModal.classList.remove('hidden'); calcModal.classList.add('flex');
  });
  document.getElementById('closeCalcBtn').addEventListener('click', () => {
    calcModal.classList.add('hidden'); calcModal.classList.remove('flex');
  });
  ['calcCard', 'calcMode', 'calcBillDue', 'calcPaid', 'calcDays', 'calcBillEmi', 'calcEmiAmt', 'calcEmiRate', 'calcEmiMonths'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', updateCalculatorUI);
    el.addEventListener('change', () => {
      if (id === 'calcCard') {
        const cId = el.value;
        document.getElementById('calcEmiRate').value = getCardRule(cId).emiRateAnnual;
      }
      updateCalculatorUI();
    });
  });

  document.querySelectorAll('.kpi-card').forEach(btn => btn.addEventListener('click', () => {
    const key = btn.dataset.kpi;
    if (key === 'credit' || key === 'debit') {
      const mk = state.monthFilter === 'current' ? getCurrentMonthKey() : state.monthFilter;
      openHistoryFiltered({ kind: 'month', month: mk, label: mk === 'all' ? 'All Months' : getMonthDisplayLabel(mk) }, key);
      return;
    }
    state.activeKpi = state.activeKpi === key ? null : key;
    renderOverview();
    if (state.activeKpi) {
      requestAnimationFrame(() => {
        document.getElementById('kpiBreakdownPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }));
  document.querySelectorAll('[data-today-filter]').forEach(btn => btn.addEventListener('click', () => {
    openHistoryFiltered({ kind: 'today', date: localDateStr(), label: 'Aaj' }, btn.dataset.todayFilter);
  }));
  document.querySelectorAll('[data-emi-filter]').forEach(btn => btn.addEventListener('click', () => {
    const mk = state.monthFilter === 'current' ? getCurrentMonthKey() : state.monthFilter;
    if(btn.dataset.emiFilter==='paid') openHistoryFiltered({kind:'emiPaid',month:mk,label:mk==='all'?'All Months':getMonthDisplayLabel(mk)},'debit');
    else openHistoryFiltered({kind:'emiLeft',month:getCurrentMonthKey(),label:getMonthDisplayLabel(getCurrentMonthKey())},'all');
  }));
  const clearHist = document.getElementById('clearHistFilter');
  if (clearHist) clearHist.addEventListener('click', () => {
    state.histPeriod = null; state.histType = 'all'; state.histSearch = '';
    document.getElementById('histType').value = 'all';
    const hs = document.getElementById('histSearch'); if (hs) hs.value = '';
    renderHistory();
  });

  document.addEventListener('click', e => {
    const payCardBtn = e.target.closest('[data-pay-card]');
    if (payCardBtn && !e.target.closest('#tab-overview')) {
      const kindLabel={total:'Total Outstanding',current:'Current Due',minimum:'Minimum Due'}[payCardBtn.dataset.payKind]||'Bill';
      populatePayTargetDropdown();
      document.getElementById('mType').value = 'debit';
      document.getElementById('mAmount').value = payCardBtn.dataset.payAmt || '';
      document.getElementById('mMerchant').value = `Bill Paid — ${payCardBtn.dataset.payName || ''} (${kindLabel})`.trim();
      document.getElementById('mCategory').value = 'EMI & Loan';
      document.getElementById('mDate').value = localDateStr();
      if (state.banks.length) document.getElementById('mAccount').value = state.banks[0].id;
      document.getElementById('mPayTarget').value = 'card_bill:' + payCardBtn.dataset.payCard;
      togglePayTargetVisibility();
      addModal.classList.remove('hidden'); addModal.classList.add('flex');
      showToast(kindLabel + ' ki entry taiyaar hai — bank chun kar Save karo, outstanding utna ghat jayega.');
      return;
    }
  });

  document.getElementById('tab-overview').addEventListener('click', e => {
    if (e.target.closest('#closeKpiBreakdownBtn')) {
      state.activeKpi = null;
      renderOverview();
      return;
    }
    const emiEditLoan = e.target.closest('[data-emi-edit-loan]');
    if (emiEditLoan) {
      const l = state.loans.find(x => x.id === emiEditLoan.dataset.emiEditLoan);
      if (l) {
        switchTab('loans');
        document.getElementById('lId').value = l.id;
        document.getElementById('lProvider').value = l.provider;
        document.getElementById('lName').value = l.name;
        document.getElementById('lOutstanding').value = l.outstanding;
        document.getElementById('lEmi').value = l.emi;
        document.getElementById('lTotalMonths').value = l.totalMonths || '';
        document.getElementById('lRemMonths').value = l.remMonths || '';
        document.getElementById('lDueDate').value = l.dueDate || '';
        document.getElementById('loanModalTitle').textContent = `Edit ${l.name}`;
        loanModal.classList.remove('hidden'); loanModal.classList.add('flex');
      }
      return;
    }
    const markBillBtn = e.target.closest('[data-mark-paid-bill]');
    if (markBillBtn) {
      state.paidMarks['bill:' + markBillBtn.dataset.markPaidBill] = { month: getCurrentMonthKey(), amount: parseAmount(markBillBtn.dataset.markAmt), name: markBillBtn.dataset.markName || '', stmt: markBillBtn.dataset.markStmt || '' };
      saveState(); renderOverview(); renderAccounts(); pushStateToSheet();
      showToast('Bill Paid mark ho gaya ✓');
      return;
    }
    const payCardBtn = e.target.closest('[data-pay-card]');
    if (payCardBtn) {
      const kindLabel={total:'Total Outstanding',current:'Current Due',minimum:'Minimum Due'}[payCardBtn.dataset.payKind]||'Bill';
      populatePayTargetDropdown();
      document.getElementById('mType').value = 'debit';
      document.getElementById('mAmount').value = payCardBtn.dataset.payAmt || '';
      document.getElementById('mMerchant').value = `Bill Paid — ${payCardBtn.dataset.payName || ''} (${kindLabel})`.trim();
      document.getElementById('mCategory').value = 'EMI & Loan';
      document.getElementById('mDate').value = localDateStr();
      if (state.banks.length) document.getElementById('mAccount').value = state.banks[0].id;
      document.getElementById('mPayTarget').value = 'card_bill:' + payCardBtn.dataset.payCard;
      togglePayTargetVisibility();
      addModal.classList.remove('hidden'); addModal.classList.add('flex');
      showToast(kindLabel + ' ki entry taiyaar hai — bank chun kar Save karo, outstanding utna ghat jayega.');
      return;
    }
    if (e.target.closest('[data-emi-goto-loans]')) {
      switchTab('loans');
    }
  });

  const sendDailyBtn = document.getElementById('sendTestDailyBtn');
  if (sendDailyBtn) {
    sendDailyBtn.addEventListener('click', async () => {
      try {
        showToast('Sending Daily Report to Dkyadv33@gmail.com...');
        await fetch(getSheetApiUrl(), {
          method: 'POST', mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ key: getApiKey(), action: 'sendDailyReport' })
        });
        showToast('Daily Report triggered! Check Gmail.');
      } catch (e) { showToast('Report trigger failed.'); }
    });
  }

  const sendMonthlyBtn = document.getElementById('sendTestMonthlyBtn');
  if (sendMonthlyBtn) {
    sendMonthlyBtn.addEventListener('click', async () => {
      try {
        showToast('Sending Monthly Report to Dkyadv33@gmail.com...');
        await fetch(getSheetApiUrl(), {
          method: 'POST', mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ key: getApiKey(), action: 'sendMonthlyReport' })
        });
        showToast('Monthly Report triggered! Check Gmail.');
      } catch (e) { showToast('Report trigger failed.'); }
    });
  }

  document.querySelectorAll('.group-pill').forEach(btn => btn.addEventListener('click', () => {
    state.groupFilter = btn.dataset.group; state.accountFilter = 'all'; renderOverview();
  }));
  document.getElementById('accountTabsRow').addEventListener('click', e => {
    const b = e.target.closest('[data-acc-tab]'); if (!b) return;
    if (b.dataset.accTab === 'all') closeAccountLiquid();
    else openAccountLiquid(b.dataset.accTab, b);
  });
  document.getElementById('clearAccountFilterBtn').addEventListener('click', () => {
    closeAccountLiquid();
  });

  document.getElementById('tab-overview').addEventListener('click', e => {
    const eb = e.target.closest('[data-quick-edit-bank]');
    if (eb) { openEditBankModal(eb.dataset.quickEditBank); return; }
    const ec = e.target.closest('[data-quick-edit-card]');
    if (ec) { openEditCardModal(ec.dataset.quickEditCard); return; }
    const focusBtn = e.target.closest('[data-focus-acc]');
    if (focusBtn) { openAccountLiquid(focusBtn.dataset.focusAcc, focusBtn); return; }
    const resetBtn = e.target.closest('[data-acc-reset]');
    if (resetBtn) { closeAccountLiquid(); return; }
  });
  document.getElementById('tab-accounts').addEventListener('click', e => {
    if (e.target.closest('[data-edit-bank],[data-edit-card]')) return;
    const focusBtn = e.target.closest('[data-focus-acc]');
    if (!focusBtn) return;
    switchTab('overview');
    openAccountLiquid(focusBtn.dataset.focusAcc, focusBtn);
  });

  document.getElementById('monthFilter').addEventListener('change', e => { state.monthFilter = e.target.value; renderOverview(); });
  document.getElementById('typeFilter').addEventListener('change', e => { state.typeFilter = e.target.value; renderOverview(); });
  document.getElementById('txSearch').addEventListener('input', e => { state.search = e.target.value.trim(); renderOverview(); });

  document.getElementById('txList').addEventListener('click', e => {
    const b = e.target.closest('[data-del-tx]');
    if (b) { deleteTxById(b.dataset.delTx); return; }
    const row = e.target.closest('[data-tx-detail]');
    if (row) openTxDetail(row.dataset.txDetail);
  });
  document.getElementById('histList').addEventListener('click', e => {
    const row = e.target.closest('[data-tx-detail]');
    if (row) openTxDetail(row.dataset.txDetail);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest && e.target.closest('[data-tx-detail]');
    if (row) { e.preventDefault(); openTxDetail(row.dataset.txDetail); }
  });
  document.getElementById('closeTxDetailBtn').addEventListener('click', closeTxDetail);
  document.getElementById('txDetailDeleteBtn').addEventListener('click', () => { if (txDetailId && deleteTxById(txDetailId)) closeTxDetail(); });
  document.getElementById('txDetailEditBtn').addEventListener('click', () => {
    const t = state.transactions.find(x => String(x.id) === String(txDetailId)); if (!t) return;
    document.getElementById('teType').value = normTxType(t.type);
    document.getElementById('teAmount').value = parseAmount(t.amount);
    document.getElementById('teDate').value = txDateKey(t.date) || '';
    document.getElementById('teMerchant').value = t.merchant || '';
    document.getElementById('teCategory').value = t.category || '';
    document.getElementById('txEditForm').classList.toggle('hidden');
  });
  document.getElementById('txEditForm').addEventListener('submit', e => {
    e.preventDefault();
    const t = state.transactions.find(x => String(x.id) === String(txDetailId)); if (!t) return;
    const amt = parseFloat(document.getElementById('teAmount').value);
    if (!(amt > 0)) { showToast('Amount 0 se zyada dalo.'); return; }
    const oldSnap = { ...t };
    applyTxToBalances(t, -1);
    t.type = document.getElementById('teType').value;
    t.amount = amt;
    t.date = document.getElementById('teDate').value || t.date;
    t.merchant = document.getElementById('teMerchant').value.trim() || t.merchant;
    t.category = document.getElementById('teCategory').value.trim() || t.category;
    if (t.type === 'credit') delete t.payTarget;
    const balChanged = applyTxToBalances(t, 1);
    saveState(); renderOverview(); renderAccounts(); renderLoans(); renderHistory();
    deleteTxFromSheet(oldSnap); pushTxToSheet(t);
    if (balChanged) pushStateToSheet();
    openTxDetail(t.id);
    showToast('Transaction update ho gaya ✓');
  });

  function openEditBankModal(id) {
    const bank = state.banks.find(x => x.id === id); if (!bank) return;
    const modal = document.getElementById('editAccountModal');
    document.getElementById('eaId').value = bank.id;
    document.getElementById('eaGroup').value = 'bank';
    document.getElementById('editAccTitle').textContent = `Edit ${bank.name}`;
    document.getElementById('eaBalance').value = bank.balance || 0;
    document.getElementById('eaBankWrap').classList.remove('hidden');
    document.getElementById('eaCardWrap').classList.add('hidden');
    modal.classList.remove('hidden'); modal.classList.add('flex');
  }

  function openEditCardModal(id) {
    const card = state.cards.find(x => x.id === id); if (!card) return;
    const modal = document.getElementById('editAccountModal');
    document.getElementById('eaId').value = card.id;
    document.getElementById('eaGroup').value = 'card';
    document.getElementById('editAccTitle').textContent = `Edit ${card.name}`;
    document.getElementById('eaLimit').value = card.limit || 0;
    document.getElementById('eaOutstanding').value = card.outstanding || 0;
    document.getElementById('eaDueDate').value = card.dueDate || '';
    document.getElementById('eaStatementDay').value = card.statementDay || '';
    document.getElementById('eaSharedGroup').value = sharedGroupOf(card);
    document.getElementById('eaEmiRate').value = card.emiRateAnnual || getCardRule(card.id).emiRateAnnual;
    renderEmiPlanRows(normalizeEmiPlans(card), card.emiRateAnnual || getCardRule(card.id).emiRateAnnual);
    document.getElementById('eaNameWrap').classList.add('hidden');
    document.getElementById('eaBankWrap').classList.add('hidden');
    document.getElementById('eaCardWrap').classList.remove('hidden');
    modal.classList.remove('hidden'); modal.classList.add('flex');
  }

  document.getElementById('tab-accounts').addEventListener('click', e => {
    const eb = e.target.closest('[data-edit-bank]');
    const ec = e.target.closest('[data-edit-card]');
    if (eb) openEditBankModal(eb.dataset.editBank);
    else if (ec) openEditCardModal(ec.dataset.editCard);
  });

  document.getElementById('tab-accounts').addEventListener('click', e => {
    const rm = e.target.closest('[data-remove-card]'); if (!rm) return;
    const card = state.cards.find(x => x.id === rm.dataset.removeCard); if (!card) return;
    if (!window.confirm(`${card.name} remove kar du? Uske purane transactions delete nahi honge.`)) return;
    state.cards = state.cards.filter(x => x.id !== card.id);
    saveState(); renderAccounts(); renderOverview(); populateDropdowns(); pushStateToSheet();
    showToast(`${card.name} removed. Sheet sync bhej diya.`);
  });
  const addCardBtn = document.getElementById('openAddCardBtn');
  if (addCardBtn) addCardBtn.addEventListener('click', () => {
    const modal = document.getElementById('editAccountModal');
    document.getElementById('eaId').value = ''; document.getElementById('eaGroup').value = 'card';
    document.getElementById('editAccTitle').textContent = 'Add New Credit Card';
    ['eaName', 'eaDueDate', 'eaStatementDay', 'eaSharedGroup'].forEach(id => document.getElementById(id).value = '');
    ['eaLimit', 'eaOutstanding'].forEach(id => document.getElementById(id).value = 0); renderEmiPlanRows([],16);
    document.getElementById('eaEmiRate').value = '';
    document.getElementById('eaNameWrap').classList.remove('hidden');
    document.getElementById('eaBankWrap').classList.add('hidden');
    document.getElementById('eaCardWrap').classList.remove('hidden');
    updateAvailPreview(); modal.classList.remove('hidden'); modal.classList.add('flex');
  });
  document.getElementById('histSearch').addEventListener('input', e => { state.histSearch = e.target.value.trim(); renderHistory(); });
  document.getElementById('histType').addEventListener('change', e => { state.histType = e.target.value; renderHistory(); });
  ['eaLimit', 'eaOutstanding', 'eaEmiRate', 'eaSharedGroup'].forEach(id => document.getElementById(id).addEventListener('input', updateAvailPreview));
  document.getElementById('eaEmiPlans').addEventListener('input', updateAvailPreview);
  document.getElementById('eaEmiPlans').addEventListener('click', e=>{
    const rm=e.target.closest('[data-remove-plan]'); if(!rm) return;
    rm.closest('[data-plan-row]').remove(); updateAvailPreview();
  });
  document.getElementById('eaAddPlanBtn').addEventListener('click', ()=>{
    const plans=collectEmiPlans();
    plans.push({id:'plan'+Date.now(),name:'EMI '+(plans.length+1),principal:0,monthlyEmi:0,totalOutstanding:0,remMonths:0,totalMonths:0,rateAnnual:0});
    renderEmiPlanRows(plans, parseFloat(document.getElementById('eaEmiRate').value)||16);
  });
  document.getElementById('closeEditAccBtn').addEventListener('click', () => {
    const m = document.getElementById('editAccountModal'); m.classList.add('hidden'); m.classList.remove('flex');
  });

  document.getElementById('editAccForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('eaId').value;
    const grp = document.getElementById('eaGroup').value;
    let bankAdjTx = null;
    if (grp === 'bank') {
      const b = state.banks.find(x => x.id === id);
      if (b) {
        const oldBal = round2(b.balance);
        const newBal = round2(parseFloat(document.getElementById('eaBalance').value) || 0);
        const diff = round2(newBal - oldBal);
        b.balance = newBal;
        if (Math.abs(diff) >= 0.01) {
          bankAdjTx = {
            id: 'tx_' + Date.now(),
            type: diff > 0 ? 'credit' : 'debit',
            amount: Math.abs(diff),
            accountId: b.id,
            date: localDateStr(),
            merchant: 'Manual Bank Balance Update',
            category: 'Manual Adjustment',
            source: 'Manual Update',
            rawText: `Manual Bank Balance Update (${formatINR(oldBal)} -> ${formatINR(newBal)})`
          };
          state.transactions.unshift(bankAdjTx);
        }
      }
    } else {
      let c = state.cards.find(x => x.id === id);
      if (!c) {
        const nm = document.getElementById('eaName').value.trim();
        if (!nm) { showToast('Card ka naam dalo.'); return; }
        if (state.cards.some(x => x.name.toLowerCase() === nm.toLowerCase())) { showToast('Is naam ka card pehle se hai.'); return; }
        c = { id: 'card_' + Date.now(), name: nm, color: '#4f46e5', limit: 0, outstanding: 0, dueDate: '', emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 };
        state.cards.push(c);
      }
      if (c) {
        const newLim = parseFloat(document.getElementById('eaLimit').value) || 0;
        c.sharedGroup = (document.getElementById('eaSharedGroup').value || '').trim();
        c.limit = Math.max(0, newLim);
        if (c.sharedGroup) state.cards.forEach(x => { if (sharedGroupOf(x).toLowerCase() === c.sharedGroup.toLowerCase()) x.limit = c.limit; });
        c.outstanding = Math.max(0, parseFloat(document.getElementById('eaOutstanding').value) || 0);
        c.dueDate = document.getElementById('eaDueDate').value.trim();
        c.statementDay = Math.min(31, Math.max(0, parseInt(document.getElementById('eaStatementDay').value,10)||0));
        c.emiPlans = collectEmiPlans().filter(p=>p.principal>0||p.monthlyEmi>0)
          .map(p=>{ const info=planRateInfo(p,c); return {...p,rateAnnual:info.rate!==null?info.rate:(p.rateAnnual||c.emiRateAnnual||16),totalMonths:p.totalMonths||p.remMonths}; });
        c.emiRateAnnual = (c.emiPlans[0]&&c.emiPlans[0].rateAnnual) || c.emiRateAnnual || getCardRule(c.id).emiRateAnnual;
        if(c.emiPlans.length) syncCardEmiAggregates(c);
        else { c.emiOutstanding=0; c.emiMonthly=0; c.emiTotalMonths=0; c.emiRemMonths=0; }
      }
    }
    saveState(); renderAccounts(); renderOverview(); renderLoans(); populateDropdowns();
    const m = document.getElementById('editAccountModal'); m.classList.add('hidden'); m.classList.remove('flex');
    if (bankAdjTx) pushTxToSheet(bankAdjTx);
    pushStateToSheet(grp === 'bank' ? { onlyBanks: true } : {});
    if (bankAdjTx) showToast('Bank balance updated & remark entry added!');
  });

  // Loans / Slice Borrow
  const loanModal = document.getElementById('loanModal');
  document.getElementById('openAddLoanBtn').addEventListener('click', () => {
    document.getElementById('loanForm').reset();
    document.getElementById('lId').value = '';
    document.getElementById('loanModalTitle').textContent = 'Add Borrow / Loan / EMI';
    loanModal.classList.remove('hidden'); loanModal.classList.add('flex');
  });
  document.getElementById('closeLoanModalBtn').addEventListener('click', () => {
    loanModal.classList.add('hidden'); loanModal.classList.remove('flex');
  });
  document.getElementById('editSliceLimitBtn').addEventListener('click', () => {
    document.getElementById('loanForm').reset();
    document.getElementById('lId').value = '__slice_limit__';
    document.getElementById('lProvider').value = 'Slice';
    document.getElementById('lName').value = 'Slice Borrow Limit';
    document.getElementById('lOutstanding').value = state.sliceLimit;
    document.getElementById('lEmi').value = 0;
    document.getElementById('loanModalTitle').textContent = 'Edit Slice Total Limit (put in Remaining)';
    loanModal.classList.remove('hidden'); loanModal.classList.add('flex');
  });

  document.getElementById('loanForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('lId').value;
    if (id === '__slice_limit__') {
      state.sliceLimit = parseFloat(document.getElementById('lOutstanding').value) || 28500;
    } else {
      const obj = {
        id: id || ('loan_' + Date.now()),
        provider: document.getElementById('lProvider').value,
        name: document.getElementById('lName').value.trim(),
        outstanding: parseFloat(document.getElementById('lOutstanding').value) || 0,
        emi: parseFloat(document.getElementById('lEmi').value) || 0,
        totalMonths: parseInt(document.getElementById('lTotalMonths').value, 10) || 0,
        remMonths: parseInt(document.getElementById('lRemMonths').value, 10) || 0,
        dueDate: document.getElementById('lDueDate').value.trim()
      };
      if (id) {
        const idx = state.loans.findIndex(x => x.id === id);
        if (idx >= 0) state.loans[idx] = obj;
      } else {
        state.loans.push(obj);
      }
    }
    saveState(); renderLoans(); renderOverview();
    loanModal.classList.add('hidden'); loanModal.classList.remove('flex');
    pushStateToSheet();
  });

  document.getElementById('tab-loans').addEventListener('click', e => {
    const el = e.target.closest('[data-edit-loan]');
    const dl = e.target.closest('[data-del-loan]');
    if (el) {
      const l = state.loans.find(x => x.id === el.dataset.editLoan); if (!l) return;
      document.getElementById('lId').value = l.id;
      document.getElementById('lProvider').value = l.provider;
      document.getElementById('lName').value = l.name;
      document.getElementById('lOutstanding').value = l.outstanding;
      document.getElementById('lEmi').value = l.emi;
      document.getElementById('lTotalMonths').value = l.totalMonths || '';
      document.getElementById('lRemMonths').value = l.remMonths || '';
      document.getElementById('lDueDate').value = l.dueDate || '';
      document.getElementById('loanModalTitle').textContent = `Edit ${l.name}`;
      loanModal.classList.remove('hidden'); loanModal.classList.add('flex');
    } else if (dl) {
      const removedId = dl.dataset.delLoan;
      const loanObj = state.loans.find(x => x.id === removedId);
      if (!window.confirm(`${loanObj ? loanObj.name : 'Loan'} delete kar du? Transactions delete nahi honge.`)) return;
      state.loans = state.loans.filter(x => x.id !== removedId);
      saveState(); renderLoans(); renderOverview();
      deleteLoanFromSheet(removedId);
      showToast('Loan deleted — Sheet ko bhej diya.');
    }
  });

  // Add Transaction Modal
  const addModal = document.getElementById('addModal');
  document.getElementById('openAddModalBtn').addEventListener('click', () => {
    populatePayTargetDropdown();
    const pt = document.getElementById('mPayTarget');
    if (pt) pt.value = '';
    togglePayTargetVisibility();
    addModal.classList.remove('hidden'); addModal.classList.add('flex');
  });
  document.getElementById('mType').addEventListener('change', togglePayTargetVisibility);
  document.getElementById('mAccount').addEventListener('change', togglePayTargetVisibility);
  document.getElementById('closeAddModalBtn').addEventListener('click', () => { addModal.classList.add('hidden'); addModal.classList.remove('flex'); });
  const isDuplicateTx = tx => state.transactions.some(t => txDateKey(t.date) === txDateKey(tx.date) && normTxType(t.type) === normTxType(tx.type) &&
    Math.abs(parseAmount(t.amount) - parseAmount(tx.amount)) < 0.01 && t.accountId === tx.accountId &&
    String(t.merchant || '').toLowerCase() === String(tx.merchant || '').toLowerCase() && String(t.payTarget || '') === String(tx.payTarget || ''));
  document.getElementById('modalForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!(parseFloat(document.getElementById('mAmount').value) > 0)) { showToast('Amount 0 se zyada dalo.'); return; }
    const payTarget = document.getElementById('mType').value === 'debit'
      ? ((document.getElementById('mPayTarget') && document.getElementById('mPayTarget').value) || '') : '';
    const newTx = {
      id: 'tx_' + Date.now(),
      type: document.getElementById('mType').value,
      amount: parseFloat(document.getElementById('mAmount').value) || 0,
      accountId: document.getElementById('mAccount').value,
      date: document.getElementById('mDate').value,
      merchant: document.getElementById('mMerchant').value.trim(),
      category: document.getElementById('mCategory').value,
      payTarget: payTarget || undefined,
      source: 'Manual'
    };
    if (isDuplicateTx(newTx) && !window.confirm('Bilkul same entry pehle se hai — phir bhi add karu?')) return;
    const balChanged = applyTxToBalances(newTx, 1);
    state.transactions.unshift(newTx);
    let linkedCreditTx = null;
    if (payTarget && payTarget.includes(':')) {
      const [kind, tid] = payTarget.split(':');
      const srcName = getAccountInfo(newTx.accountId).name;
      if (kind === 'card_bill' || kind === 'card_emi') {
        linkedCreditTx = {
          id: 'tx_' + (Date.now() + 1),
          type: 'credit',
          amount: newTx.amount,
          accountId: tid,
          date: newTx.date,
          merchant: `${kind === 'card_emi' ? 'EMI Paid' : 'Bill Paid'} from ${srcName}`,
          category: 'EMI & Loan',
          source: 'Auto'
        };
        state.transactions.unshift(linkedCreditTx);
      }
    }
    saveState(); renderOverview(); renderAccounts(); renderLoans(); populatePayTargetDropdown();
    document.getElementById('modalForm').reset();
    document.getElementById('mDate').value = localDateStr();
    addModal.classList.add('hidden'); addModal.classList.remove('flex');
    pushTxToSheet(newTx);
    if (linkedCreditTx) pushTxToSheet(linkedCreditTx);
    if (balChanged) pushStateToSheet();
    const tgtLbl = getPayTargetLabel(payTarget);
    showToast(tgtLbl ? `Paid! ${getAccountInfo(newTx.accountId).name} debited & ${tgtLbl} updated.` : (balChanged ? 'Entry saved & balance/limit updated!' : 'Entry added & synced to Sheet!'));
  });

  // Parser
  document.getElementById('parseSmsBtn').addEventListener('click', () => {
    const txt = document.getElementById('smsInput').value.trim(); if (!txt) return;
    const p = parseSmsText(txt);
    state.lastParseIsStatement = !!p.isStatement;
    document.getElementById('pType').value = p.type;
    document.getElementById('pAmount').value = p.amount;
    document.getElementById('pAccount').value = p.accountId;
    document.getElementById('pDate').value = p.date;
    document.getElementById('pMerchant').value = p.merchant;
    document.getElementById('pCategory').value = p.category;
    populatePayTargetDropdown();
    const pw = document.getElementById('pPayTargetWrap');
    if (pw) pw.classList.toggle('hidden', p.type !== 'debit' || p.isStatement);
    const ps = document.getElementById('pPayTarget'); if (ps) ps.value = p.payTarget || '';
    const warn = document.getElementById('parseWarn');
    if (warn) {
      const msg = p.blockedReason || (p.isStatement ? 'Ye credit card STATEMENT / due reminder hai, kharcha ya payment nahi. Entry mat banao — amount sirf bill due hai, outstanding isse nahi badhega. Save tabhi karo jab bill pay karo.' : p.needsReview || '');
      warn.classList.toggle('hidden', !msg);
      warn.textContent = msg;
    }
    showToast(p.blockedReason || (p.isStatement ? 'Due reminder mila — entry nahi banegi, outstanding nahi badhega!' : (p.payTarget ? 'Card payment mila — bank debit + card due link ho gaya.' : 'Parsed! Check & Save.')));
  });
  ['pAccount', 'pType'].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('change', () => {
    const isBankDebit = document.getElementById('pType').value === 'debit' && state.banks.some(b => b.id === document.getElementById('pAccount').value);
    const pw = document.getElementById('pPayTargetWrap'); if (pw) pw.classList.toggle('hidden', !isBankDebit);
    if (!isBankDebit) { const ps = document.getElementById('pPayTarget'); if (ps) ps.value = ''; }
  }); });
  document.getElementById('clearSmsBtn').addEventListener('click', () => { document.getElementById('smsInput').value = ''; state.lastParseIsStatement = false; });
  document.getElementById('smsInput').addEventListener('input', () => { /* statement guard submit par re-check hota hai */ });
  document.getElementById('parsedForm').addEventListener('submit', e => {
    e.preventDefault();
    const smsNow = document.getElementById('smsInput').value.trim();
    const recheck = smsNow ? parseSmsText(smsNow) : null;
    if (state.lastParseIsStatement || (recheck && recheck.isStatement)) {
      showToast('Ye STATEMENT / due reminder hai, kharcha nahi — entry save nahi hogi, outstanding nahi badhega. Bill pay karne par debit SMS parse karo.');
      return;
    }
    if (recheck && recheck.blockedReason) { showToast(recheck.blockedReason); return; }
    if (!(parseFloat(document.getElementById('pAmount').value) > 0)) { showToast('Amount 0 se zyada dalo.'); return; }
    if (!document.getElementById('pAccount').value) { showToast('Pehle sahi bank/card select karo.'); return; }
    const pType = document.getElementById('pType').value;
    const newTx = {
      id: 'tx_' + Date.now(),
      type: pType,
      amount: parseFloat(document.getElementById('pAmount').value) || 0,
      accountId: document.getElementById('pAccount').value,
      date: document.getElementById('pDate').value,
      merchant: document.getElementById('pMerchant').value.trim(),
      category: document.getElementById('pCategory').value,
      payTarget: (pType === 'debit' && document.getElementById('pPayTarget') && document.getElementById('pPayTarget').value) || undefined,
      source: 'SMS'
    };
    if (newTx.payTarget && !state.banks.some(b => b.id === newTx.accountId)) { showToast('Card payment bank se hona chahiye — source bank select karo.'); return; }
    if (isDuplicateTx(newTx) && !window.confirm('Bilkul same entry pehle se hai — phir bhi add karu?')) return;
    const balChanged = applyTxToBalances(newTx, 1);
    state.transactions.unshift(newTx);
    let linked = null;
    if (newTx.payTarget && newTx.payTarget.includes(':')) {
      const [kind, tid] = newTx.payTarget.split(':');
      if (kind === 'card_bill' || kind === 'card_emi') {
        linked = { id: 'tx_' + (Date.now() + 1), type: 'credit', amount: newTx.amount, accountId: tid, date: newTx.date, merchant: `${kind === 'card_emi' ? 'EMI Paid' : 'Bill Paid'} from ${getAccountInfo(newTx.accountId).name}`, category: 'EMI & Loan', source: 'Auto' };
        state.transactions.unshift(linked);
      }
    }
    saveState(); renderOverview(); renderAccounts(); renderLoans(); renderHistory(); populatePayTargetDropdown();
    document.getElementById('smsInput').value = '';
    pushTxToSheet(newTx);
    if (linked) pushTxToSheet(linked);
    if (balChanged) pushStateToSheet();
    showToast(balChanged ? 'Saved & balance/limit updated!' : 'Entry saved & synced to Sheet!');
  });


  // Dark mode toggle (preference device par save)
  const themeBtn = document.getElementById('themeToggleBtn');
  const paintThemeBtn = () => {
    if (!themeBtn) return;
    const dark = document.documentElement.classList.contains('dark');
    themeBtn.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}" class="w-4 h-4"></i>`;
    themeBtn.setAttribute('aria-label', dark ? 'Light mode karo' : 'Dark mode karo');
    window.lucide?.createIcons();
  };
  if (themeBtn) themeBtn.addEventListener('click', () => {
    const dark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem('mymoney_theme_v1', dark ? 'dark' : 'light'); } catch (e) {}
    paintThemeBtn();
  });
  window.addEventListener('hashchange', () => switchTab((window.location.hash || '').replace('#', '')));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.fixed.inset-0.flex').forEach(m => { m.classList.add('hidden'); m.classList.remove('flex'); });
    document.body.style.overflow = '';
  });
  document.querySelectorAll('.fixed.inset-0').forEach(m => {
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.addEventListener('click', e => { if (e.target === m) { m.classList.add('hidden'); m.classList.remove('flex'); document.body.style.overflow = ''; } });
  });
  paintThemeBtn();

  // Due alerts banner click -> sahi tab
  const alertsBox = document.getElementById('dueAlertsBanner');
  if (alertsBox) alertsBox.addEventListener('click', e => {
    const b = e.target.closest('[data-alert-tab]');
    if (b) switchTab(b.dataset.alertTab);
  });

  // Payment History CSV (jo filter laga hai wahi export)
  const histCsvBtn = document.getElementById('exportHistCsvBtn');
  if (histCsvBtn) histCsvBtn.addEventListener('click', () => {
    const rows = [['Date', 'Type', 'Amount', 'Account', 'Merchant', 'Category', 'Source']];
    getHistoryList().forEach(t => rows.push([t.date, normTxType(t.type), t.amount, getAccountInfo(t.accountId).name, t.merchant, t.category, t.source || 'Manual']));
    downloadFile(rows.map(r => r.map(v => `"${String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`).join(',')).join('\n'), 'mymoney_payment_history.csv', 'text/csv');
    showToast(`History CSV download ho gaya (${rows.length - 1} rows).`);
  });

  // Export / Import
  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const rows = [['Date', 'Type', 'Amount', 'Account', 'Merchant', 'Category', 'Source']];
    state.transactions.forEach(t => rows.push([t.date, t.type, t.amount, getAccountInfo(t.accountId).name, t.merchant, t.category, t.source || 'Manual']));
    downloadFile(rows.map(r => r.map(v => `"${String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`).join(',')).join('\n'), 'mymoney_expenses.csv', 'text/csv');
  });
  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    downloadFile(JSON.stringify({ sliceLimit: state.sliceLimit, banks: state.banks, cards: state.cards, loans: state.loans, transactions: state.transactions, carLoan: state.carLoan, paiseDiye: state.paiseDiye }, null, 2), 'mymoney_backup.json', 'application/json');
  });
  document.getElementById('importJsonInput').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = ev => {
      try {
        const rawD = JSON.parse(ev.target.result);
        const d = normalizeStateData(rawD);
        if (!d || (!d.banks && !d.cards && !d.loans && !d.transactions)) throw new Error('bad backup');
        if (!window.confirm('Backup import karne se current data replace ho jayega. Pakka import karu?')) return;
        if (d.banks) state.banks = d.banks;
        if (d.cards) state.cards = d.cards;
        if (d.loans) state.loans = d.loans;
        if (Number(rawD.sliceLimit) > 0) state.sliceLimit = Number(rawD.sliceLimit);
        if (d.transactions) state.transactions = d.transactions;
        if (d.carLoan !== undefined) state.carLoan = d.carLoan;
        if (d.paidMarks && typeof d.paidMarks === 'object') state.paidMarks = { ...state.paidMarks, ...d.paidMarks }; /* local mark sync se na ude */
        if (Array.isArray(d.paiseDiye)) state.paiseDiye = d.paiseDiye;
        saveState(); populateDropdowns(); renderOverview(); renderAccounts(); renderLoans(); renderHistory(); renderCarLoan(); pushStateToSheet();
        showToast('Backup restored — Sheet ko bhej diya, Sync karke confirm kar lo.');
      } catch (err) { showToast('Invalid JSON file'); }
    };
    r.readAsText(f); e.target.value = '';
  });
});