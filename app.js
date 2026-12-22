const SHEET_API_URL = 'https://script.google.com/macros/s/AKfycbx4J8AeXNpYXG0ekehEeQ9DH-TfFl2zKC9BAwIQTwW3B35gA1M12iUPoi1lLXbca73I/exec';
const STORAGE_KEY = 'mymoney_live_v2';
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
  { id: 'onecard', name: 'OneCard', color: '#0f172a', limit: 25000, outstanding: 0, dueDate: '20th', statementDay: 30, emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 },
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

const VALID_TABS = ['overview', 'accounts', 'loans', 'parser', 'history', 'carloan'];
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
  histSearch: '',
  histType: 'all',
  histPeriod: null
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
  const firstMonthGst = firstMonthInterest * 0.18;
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
  // due date: statement ke baad aane wali dueDay wali date
  let due=dateOnDay(lastStmt.getFullYear(),lastStmt.getMonth(),dueDay);
  if(due<=lastStmt) due=dateOnDay(lastStmt.getFullYear(),lastStmt.getMonth()+1,dueDay);
  const txDate=t=>{const d=new Date(String(t.date||'').slice(0,10)+'T00:00:00');return isNaN(d)?null:d;};
  const inRange=(t,a,b)=>{const d=txDate(t);return d&&d>a&&d<=b;};
  const spends=state.transactions.filter(t=>t.accountId===card.id&&t.type==='debit'&&!t.payTarget);
  const billedSpend=spends.filter(t=>inRange(t,prevStmt,lastStmt)).reduce((x,t)=>x+(Number(t.amount)||0),0);
  const currentSpend=spends.filter(t=>inRange(t,lastStmt,nextStmt)).reduce((x,t)=>x+(Number(t.amount)||0),0);
  const paidAfterStmt=state.transactions.filter(t=>{const d=txDate(t);return d&&d>lastStmt&&((t.payTarget==='card_bill:'+card.id)||(t.accountId===card.id&&t.type==='credit'));}).reduce((x,t)=>x+(Number(t.amount)||0),0);
  const hasTx=billedSpend>0||currentSpend>0;
  const billedDue=hasTx?Math.max(0,billedSpend-paidAfterStmt):(Number(card.outstanding)||0);
  return {stmtDay,dueDay,lastStmt,nextStmt,due,billedSpend,currentSpend,paidAfterStmt,billedDue,hasTx,
    dueInDays:Math.round((due-today)/86400000),
    cycleLabel:`${fmtD(new Date(lastStmt.getTime()+86400000))} – ${fmtD(nextStmt)}`,
    billedLabel:`${fmtD(new Date(prevStmt.getTime()+86400000))} – ${fmtD(lastStmt)}`};
}
function billingHtml(c){
  const b=getBillingCycle(c);
  const dueTxt=b.dueInDays<0?`${Math.abs(b.dueInDays)} din overdue`:b.dueInDays===0?'AAJ due hai':`${b.dueInDays} din me due`;
  return `<div class="bg-indigo-50/70 border border-indigo-100 rounded-xl px-2.5 py-2 text-[11px] space-y-1">
    <div class="flex justify-between"><span class="text-indigo-900 font-semibold">🧾 Billed (${b.billedLabel})</span><strong class="text-rose-700">${formatINR(b.billedDue)}</strong></div>
    <div class="flex justify-between"><span class="text-slate-600">Due ${fmtD(b.due)} • ${dueTxt}</span><span class="text-slate-500">Stmt ${b.stmtDay} tarikh</span></div>
    <div class="flex justify-between"><span class="text-slate-600">Next cycle (${b.cycleLabel})</span><strong class="text-indigo-700">${formatINR(b.currentSpend)}</strong></div>
    <p class="text-[10px] text-slate-400">Statement ke baad ka kharcha next bill me aayega.</p></div>`;
}

function getOverdueInfo(dueDateStr, matchNames) {
  const m = String(dueDateStr || '').match(/\d{1,2}/); if (!m) return null;
  const dueDay = parseInt(m[0], 10); const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()));
  if (due >= today) return null;
  const mk = getCurrentMonthKey();
  const paidThisMonth = state.transactions.some(t => t.type === 'debit' && normalizeMonthKey(t.date) === mk &&
    (/emi|loan/i.test(`${t.merchant} ${t.category}`) || String(t.payTarget || '').startsWith('loan:') || String(t.payTarget || '').startsWith('card_emi:')) &&
    (!matchNames || matchNames.some(n => `${t.merchant}`.toLowerCase().includes(String(n).toLowerCase().split(' ')[0]))));
  if (paidThisMonth) return null;
  const days = Math.round((today - due) / 86400000);
  const penalty = days * 25, bounce = 1500, ecs = 590;
  return { days, penalty, bounce, ecs, total: penalty + bounce + ecs };
}
function getUpcomingEmis() {
  const items = [];

  // Combine ALL Slice Borrows into a single combined EMI row
  const sliceLoans = state.loans.filter(l => l.provider === 'Slice' && ((Number(l.emi) || 0) > 0 || (Number(l.outstanding) || 0) > 0));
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
      source: 'slice'
    });
  }

  // Separate rows for non-Slice Loans (Personal Loan, Card EMI, Other App)
  state.loans.filter(l => l.provider !== 'Slice').forEach(l => {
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
      source: 'loan'
    });
  });

  // Credit Card EMIs
  state.cards.forEach(c => {
    const emiOut = Number(c.emiOutstanding) || 0;
    const emiMo = Number(c.emiMonthly) || 0;
    if (emiOut <= 0 && emiMo <= 0) return;
    const rate = Number(c.emiRateAnnual) || getCardRule(c.id).emiRateAnnual;
    const monthlyInterestEst = emiOut * (rate / 12 / 100);
    const gstEst = monthlyInterestEst * 0.18;
    const dueInfo = getDaysUntilDueDay(c.dueDate);
    items.push({
      id: c.id,
      name: `${c.name} EMI`,
      provider: 'Card EMI',
      amount: emiMo,
      gstEstimate: gstEst,
      totalHit: emiMo + gstEst,
      dueDate: c.dueDate || 'Not set',
      dueInfo,
      remainingPrincipal: emiOut,
      totalMonths: Number(c.emiTotalMonths) || 0,
      remMonths: Number(c.emiRemMonths) || 0,
      monthlyInterestEst,
      rateAnnual: rate,
      source: 'card'
    });
  });

  items.forEach(e => {
    const od = getOverdueInfo(e.dueDate, [e.name]);
    if (od) { e.overdue = od; e.totalHit = round2(e.totalHit + od.total); }
  });
  return items.sort((a, b) => {
    const da = a.dueInfo ? a.dueInfo.diffDays : 999;
    const db = b.dueInfo ? b.dueInfo.diffDays : 999;
    return da - db;
  });
}

/* ---------------- Storage & Utility Helpers ---------------- */

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (Array.isArray(p.banks) && p.banks.length) state.banks = p.banks;
      if (Array.isArray(p.cards) && p.cards.length) {
        state.cards = p.cards.map(c => ({
          ...c,
          emiRateAnnual: Number(c.emiRateAnnual) || getCardRule(c.id).emiRateAnnual,
          statementDay: Number(c.statementDay) || (DEFAULT_CARDS.find(d=>d.id===c.id)||{}).statementDay || 0
        }));
      }
      if (Array.isArray(p.loans)) state.loans = p.loans;
      if (Array.isArray(p.transactions)) state.transactions = p.transactions;
      if (Number(p.sliceLimit) > 0) state.sliceLimit = Number(p.sliceLimit);
      if (p.carLoan) state.carLoan = p.carLoan;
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
      carLoan: state.carLoan
    }));
  } catch (e) {}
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

function showToast(msg) {
  const t = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}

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
  return getAllAccountsList().find(a => a.id === id) || { id: 'other', name: id || 'Other', group: 'bank', color: '#64748b' };
}

function isAxisShared(c) { return AXIS_SHARED_IDS.includes(c.id); }

function getAxisSharedLimit() {
  const first = state.cards.find(x => isAxisShared(x));
  return first ? (Number(first.limit) || 0) : 17000;
}

function getAxisSharedUsed(excludeId = null, overrideUsed = 0) {
  return state.cards.reduce((sum, x) => {
    if (!isAxisShared(x)) return sum;
    if (x.id === excludeId) return sum + overrideUsed;
    return sum + (Number(x.outstanding) || 0) + (Number(x.emiOutstanding) || 0);
  }, 0);
}

function getCardAvailable(c) {
  if (isAxisShared(c)) return Math.max(0, getAxisSharedLimit() - getAxisSharedUsed());
  return Math.max(0, (Number(c.limit) || 0) - (Number(c.outstanding) || 0) - (Number(c.emiOutstanding) || 0));
}

function getTotalCardAvailable() {
  const nonAxisAvail = state.cards.filter(c => !isAxisShared(c)).reduce((s, c) => s + getCardAvailable(c), 0);
  const axisAvail = Math.max(0, getAxisSharedLimit() - getAxisSharedUsed());
  return nonAxisAvail + axisAvail;
}


function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function populatePayTargetDropdown() {
  const sel = document.getElementById('mPayTarget');
  if (!sel) return;
  const current = sel.value;
  const cardBills = state.cards.map(c =>
    `<option value="card_bill:${c.id}">${escapeHtml(c.name)} — Bill Due (${formatINR(c.outstanding)})</option>`
  ).join('');
  const cardEmis = state.cards
    .filter(c => (Number(c.emiOutstanding) || 0) > 0 || (Number(c.emiMonthly) || 0) > 0)
    .map(c => `<option value="card_emi:${c.id}">${escapeHtml(c.name)} — EMI (${formatINR(c.emiOutstanding)} rem)</option>`)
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
  const amt = Number(tx.amount) || 0;
  if (amt <= 0) return false;
  const isCredit = tx.type === 'credit';
  let changed = false;

  // 1) Linked target (Bank debit -> Card Bill / Card EMI / Loan paid)
  if (tx.payTarget && String(tx.payTarget).includes(':')) {
    const [kind, id] = String(tx.payTarget).split(':');
    const srcBank = state.banks.find(b => b.id === tx.accountId);
    if (srcBank) {
      srcBank.balance = round2(srcBank.balance - amt * direction);
      changed = true;
    }
    if (kind === 'card_bill') {
      const card = state.cards.find(c => c.id === id);
      if (card) {
        card.outstanding = Math.max(0, round2(card.outstanding - amt * direction));
        changed = true;
      }
    } else if (kind === 'card_emi') {
      const card = state.cards.find(c => c.id === id);
      if (card) {
        card.emiOutstanding = Math.max(0, round2((Number(card.emiOutstanding) || 0) - amt * direction));
        if ((Number(card.emiTotalMonths) || 0) > 0 || (Number(card.emiRemMonths) || 0) > 0) {
          card.emiRemMonths = Math.max(0, (Number(card.emiRemMonths) || 0) - direction);
        }
        changed = true;
      }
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
    '<optgroup label="Banks">' + state.banks.map(b => `<option value="${b.id}">${b.name}</option>`).join('') + '</optgroup>',
    '<optgroup label="Credit Cards">' + state.cards.map(c => `<option value="${c.id}">${c.name}</option>`).join('') + '</optgroup>',
    '<optgroup label="Loans"><option value="slice_loan">Slice Borrow</option><option value="personal_loan">Personal / Other Loan</option></optgroup>'
  ].join('');
  document.getElementById('pAccount').innerHTML = html;
  document.getElementById('mAccount').innerHTML = html;

  const calcCard = document.getElementById('calcCard');
  if (calcCard) {
    calcCard.innerHTML = state.cards.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  }
  populatePayTargetDropdown();
}

function normalizeMonthKey(dateStr) {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})/);
  if (iso) return `${iso[1]}-${String(iso[2]).padStart(2, '0')}`;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}`;
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }
  return '';
}

function txDateKey(dateStr) {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[1]}-${String(iso[2]).padStart(2, '0')}-${String(iso[3]).padStart(2, '0')}`;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
  const dt = new Date(s);
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-CA');
}
function openHistoryFiltered(period, type) {
  state.histPeriod = period;
  state.histType = type || 'all';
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
  }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/* ---------------- Rendering ---------------- */

function renderUpcomingEmisCard() {
  const box = document.getElementById('upcomingEmiCard');
  if (!box) return;
  const emis = getUpcomingEmis();
  const totalBase = emis.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const totalGst = emis.reduce((s, e) => s + (Number(e.gstEstimate) || 0), 0);
  const totalWithGst = totalBase + totalGst;
  const dueTodayCount = emis.filter(e => e.dueInfo && e.dueInfo.diffDays === 0).length;

  box.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-xl ${dueTodayCount > 0 ? 'bg-rose-100 text-rose-600' : 'bg-violet-50 text-violet-600'} flex items-center justify-center shrink-0">
          <i data-lucide="calendar-clock" class="w-4 h-4"></i>
        </span>
        <div>
          <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
            Upcoming EMIs
            ${dueTodayCount > 0 ? `<span class="text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded-full">${dueTodayCount} Due Today</span>` : ''}
          </h2>
          <p class="text-[11px] text-slate-500">${emis.length} active • Card EMI incl. est. 18% GST (9% CGST + 9% SGST)</p>
        </div>
      </div>
      <div class="text-right">
        <p class="text-lg font-extrabold text-slate-900">${formatINR(totalWithGst)}</p>
        <p class="text-[10px] text-slate-500">${totalGst > 0 ? `Base ${formatINR(totalBase)} + GST ~${formatINR(totalGst)}` : 'Total Monthly EMI'}</p>
      </div>
    </div>
    ${emis.length === 0 ? `<p class="text-xs text-slate-400 bg-slate-50/70 rounded-xl px-3.5 py-3">Abhi koi active Card EMI, Slice Borrow ya Personal Loan EMI nahi hai.</p>` : `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        ${emis.map(e => {
          const isToday = e.dueInfo && e.dueInfo.diffDays === 0;
          const isSoon = e.dueInfo && e.dueInfo.diffDays > 0 && e.dueInfo.diffDays <= 3;
          const rowClass = isToday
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
            <button type="button" data-emi-detail="${escapeHtml(e.id)}" class="text-left w-full rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 transition-all hover:scale-[1.01] cursor-pointer ${rowClass} ${isSelected ? 'ring-2 ring-indigo-500' : ''}">
              <div class="min-w-0">
                <p class="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
                  ${isToday ? '<span class="emi-due-dot shrink-0"></span>' : ''}
                  <span class="truncate">${escapeHtml(e.name)}</span>
                </p>
                <p class="text-[10px] font-medium ${isToday ? 'text-rose-700 font-bold' : isSoon ? 'text-amber-700' : 'text-slate-500'} mt-0.5">
                  ${escapeHtml(e.provider)} • ${e.overdue ? `<span class="text-rose-700 font-bold">OVERDUE ${e.overdue.days}d • Bounce ${formatINR(e.overdue.bounce)} + Penalty ${formatINR(e.overdue.penalty)} + ECS ${formatINR(e.overdue.ecs)} jud gaya</span>` : statusLabel + ' • Tap breakdown'}
                </p>
              </div>
              <div class="text-right shrink-0">
                <p class="text-sm font-bold ${isToday ? 'text-rose-700' : 'text-slate-900'}">${formatINR(e.totalHit)}</p>
                ${e.gstEstimate > 0 ? `<p class="text-[10px] text-violet-700">incl. GST ~${formatINR(e.gstEstimate)}</p>` : ''}
              </div>
            </button>`;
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
  const estTotalRemaining = e.remMonths > 0 ? (e.totalHit * e.remMonths) : e.remainingPrincipal;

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
  const payBtn = payTargetVal
    ? `<button type="button" data-pay-emi-target="${escapeHtml(payTargetVal)}" data-pay-emi-amt="${round2(e.totalHit || e.amount)}" data-pay-emi-name="${escapeHtml(e.name)}" class="text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 rounded-lg">Pay EMI</button>`
    : '';
  const editBtn = payBtn + (e.source === 'card'
    ? ` <button type="button" data-quick-edit-card="${escapeHtml(e.id)}" class="text-[11px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg">Edit Card EMI</button>`
    : (e.source === 'loan'
      ? ` <button type="button" data-emi-edit-loan="${escapeHtml(e.id)}" class="text-[11px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg">Edit Loan</button>`
      : ` <button type="button" data-emi-goto-loans="1" class="text-[11px] font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 px-2.5 py-1 rounded-lg">Manage Slice</button>`));

  return `
    <div class="anim-fade-up rounded-xl bg-slate-50 border ${isToday ? 'border-rose-300' : 'border-indigo-200/80'} p-3.5 sm:p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            ${isToday ? '<span class="emi-due-dot"></span>' : ''}
            ${escapeHtml(e.name)} — EMI Breakdown
          </p>
          <p class="text-[10px] text-slate-500 mt-0.5">Due: <strong class="${isToday ? 'text-rose-700' : 'text-slate-700'}">${escapeHtml(e.dueDate)}${e.dueInfo ? (isToday ? ' (TODAY)' : ` (in ${e.dueInfo.diffDays} days)`) : ''}</strong>${e.rateAnnual > 0 ? ` • Rate: ${e.rateAnnual}% p.a.` : ''}</p>
        </div>
        <div class="flex items-center gap-2">
          ${editBtn}
          <button type="button" id="closeEmiDetailBtn" class="text-[11px] font-semibold text-slate-500 hover:text-slate-900 bg-white border border-slate-200 px-2 py-1 rounded-lg">✕</button>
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
          <p class="text-sm font-extrabold text-indigo-700 mt-0.5">${e.remMonths || 0}${e.totalMonths ? ` / ${e.totalMonths}` : ''} mo</p>
        </div>
        <div class="bg-white rounded-xl p-2.5 border border-slate-200/70">
          <p class="text-[10px] text-slate-500">Est. Remaining Payable</p>
          <p class="text-sm font-extrabold text-slate-900 mt-0.5">${formatINR(estTotalRemaining)}</p>
        </div>
      </div>

      ${e.gstEstimate > 0 ? `<p class="text-[11px] text-violet-900 bg-violet-50 border border-violet-200/80 rounded-lg px-3 py-1.5">Est. Monthly Interest: <strong>${formatINRDec(e.monthlyInterestEst)}</strong> • GST 18%: <strong>${formatINRDec(e.gstEstimate)}</strong> (CGST ${formatINRDec(e.gstEstimate / 2)} + SGST ${formatINRDec(e.gstEstimate / 2)})</p>` : ''}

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
        const share = totalBankBal > 0 ? Math.round((Number(b.balance || 0) / totalBankBal) * 100) : 0;
        return `<div class="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="flex items-center gap-1.5 text-xs font-bold text-slate-800 truncate"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${b.color}"></span>${escapeHtml(b.name)}</span>
            <button type="button" data-quick-edit-bank="${b.id}" class="text-[10px] font-semibold text-indigo-600 hover:underline shrink-0">Edit</button>
          </div>
          <p class="text-lg font-extrabold text-slate-900">${formatINR(b.balance)}</p>
          <div class="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${share}%;background:${b.color}"></div></div>
          <p class="text-[10px] text-slate-500">${share}% of total balance</p>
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

function renderOverview() {
  populateMonthFilter();
  const txs = getFilteredTransactions();
  const curMonth = state.monthFilter !== 'all' ? state.monthFilter : getCurrentMonthKey();

  const totalBankBal = state.banks.reduce((s, b) => s + (Number(b.balance) || 0), 0);
  const totalCardOut = state.cards.reduce((s, c) => s + (Number(c.outstanding) || 0) + (Number(c.emiOutstanding) || 0), 0);
  const totalCardAvail = getTotalCardAvailable();
  const totalLoansOut = state.loans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0);

  const allPeriodTxs = state.transactions.filter(t => state.monthFilter === 'all' || normalizeMonthKey(t.date) === state.monthFilter);
  const isAutoLinked = t => t.source === 'Auto' && /bill paid|emi paid/i.test(t.merchant || '');
  const allCredits = allPeriodTxs.filter(t => t.type === 'credit' && !isAutoLinked(t));
  const allDebits = allPeriodTxs.filter(t => t.type === 'debit');
  const allSumCredit = allCredits.reduce((s, t) => s + Number(t.amount || 0), 0);
  const allSumDebit = allDebits.reduce((s, t) => s + Number(t.amount || 0), 0);
  const periodLabel = state.monthFilter === 'all' ? 'All time' : getMonthDisplayLabel(state.monthFilter);

  document.getElementById('kpiBankBalance').textContent = formatINR(totalBankBal);
  document.getElementById('kpiBankMeta').textContent = `${state.banks.length} banks • Tap breakdown`;
  document.getElementById('kpiCredits').textContent = formatINR(allSumCredit);
  document.getElementById('kpiCreditCount').textContent = `${allCredits.length} credit • ${periodLabel} • Tap: sirf ye`;
  document.getElementById('kpiDebits').textContent = formatINR(allSumDebit);
  document.getElementById('kpiDebitCount').textContent = `${allDebits.length} debit • ${periodLabel} • Tap: sirf ye`;
  document.getElementById('kpiDues').textContent = formatINR(totalCardOut + totalLoansOut);
  document.getElementById('kpiAvailLimit').textContent = `Card Avail: ${formatINR(totalCardAvail)} • Loan ${formatINR(totalLoansOut)}`;
  const todayStr = new Date().toLocaleDateString('en-CA');
  const todayTxs = state.transactions.filter(t => txDateKey(t.date) === todayStr && !isAutoLinked(t));
  const tCr = todayTxs.filter(t => t.type === 'credit'), tDb = todayTxs.filter(t => t.type === 'debit');
  document.getElementById('kpiTodayCredit').textContent = formatINR(tCr.reduce((s, t) => s + Number(t.amount || 0), 0));
  document.getElementById('kpiTodayCreditMeta').textContent = `${tCr.length} entry • Aaj • Tap: sirf aaj`;
  document.getElementById('kpiTodayDebit').textContent = formatINR(tDb.reduce((s, t) => s + Number(t.amount || 0), 0));
  document.getElementById('kpiTodayDebitMeta').textContent = `${tDb.length} entry • Aaj • Tap: sirf aaj`;
  const loanEmiPaid = allPeriodTxs.filter(t => t.type === 'debit' && (String(t.payTarget || '').startsWith('loan:') || String(t.payTarget || '').startsWith('card_emi:') || /emi paid|loan.*paid/i.test(t.merchant || '')));
  document.getElementById('kpiLoanEmiPaid').textContent = formatINR(loanEmiPaid.reduce((s, t) => s + Number(t.amount || 0), 0));
  document.getElementById('kpiLoanEmiPaidMeta').textContent = `${loanEmiPaid.length} payment • ${periodLabel}`;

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
          <p class="text-lg font-bold text-slate-900">${formatINR(b.balance)}</p>
          <p class="text-[11px] text-rose-600 font-medium mt-0.5">Used: ${formatINR(monthSpend)}</p>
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
        <div class="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 px-1 rounded-xl transition-colors">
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
            <button data-del-tx="${t.id}" class="p-1.5 text-slate-300 hover:text-rose-600 rounded-lg"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>`;
    }).join('');
  }
  lucide.createIcons();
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
    const monthSpend = state.transactions.filter(t => t.accountId === bank.id && t.type === 'debit' && (t.date || '').startsWith(curMonth)).reduce((s, t) => s + Number(t.amount || 0), 0);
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
          <p class="text-3xl font-extrabold text-slate-900 mt-0.5">${formatINR(bank.balance)}</p>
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
    const effLimit = shared ? getAxisSharedLimit() : (Number(card.limit) || 0);
    const out = Number(card.outstanding) || 0;
    const emiOut = Number(card.emiOutstanding) || 0;
    const totalUsed = shared ? getAxisSharedUsed() : (out + emiOut);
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
              <span class="text-[10px] font-bold uppercase tracking-wider ${shared ? 'text-fuchsia-700 bg-fuchsia-50' : 'text-indigo-700 bg-indigo-50'} px-2 py-0.5 rounded-md">${shared ? 'Shared Axis Card' : 'Credit Card'}</span>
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
        ${out > 0 ? `<p class="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">Sirf MAD bharne par 30 din mein ~<strong>${formatINRDec(madEst.interest)}</strong> interest + <strong>${formatINRDec(madEst.gst)}</strong> GST (9% CGST + 9% SGST) lagega.</p>` : ''}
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
  container.innerHTML = state.cards.map(c => {
    const shared = isAxisShared(c);
    const out = Number(c.outstanding) || 0;
    const emiOut = Number(c.emiOutstanding) || 0;
    const totalUsed = shared ? getAxisSharedUsed() : (out + emiOut);
    const effLimit = shared ? getAxisSharedLimit() : (Number(c.limit) || 0);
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
    const monthSpend = state.transactions.filter(t => t.accountId === b.id && t.type === 'debit' && normalizeMonthKey(t.date) === curMonth).reduce((s, t) => s + Number(t.amount || 0), 0);
    const monthCr = state.transactions.filter(t => t.accountId === b.id && t.type === 'credit' && normalizeMonthKey(t.date) === curMonth).reduce((s, t) => s + Number(t.amount || 0), 0);
    return `
      <div class="bg-white rounded-2xl p-4 card-shadow space-y-3">
        <div class="flex items-start justify-between">
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-2.5 h-8 rounded-full shrink-0" style="background:${b.color}"></div>
            <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(b.name)}</p>
          </div>
          <button data-edit-bank="${b.id}" class="text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded-lg">Edit</button>
        </div>
        <div>
          <p class="text-[11px] text-slate-500">Current Balance</p>
          <p class="text-xl font-bold text-slate-900">${formatINR(b.balance)}</p>
        </div>
        <div class="flex justify-between text-[11px] pt-2 border-t border-slate-100">
          <span class="text-emerald-600 font-semibold">In: +${formatINR(monthCr)}</span>
          <span class="text-rose-600 font-semibold">Used: -${formatINR(monthSpend)}</span>
        </div>
      </div>`;
  }).join('');

  document.getElementById('cardsGrid').innerHTML = state.cards.map(c => {
    const shared = isAxisShared(c);
    const rule = getCardRule(c.id);
    const effLimit = shared ? getAxisSharedLimit() : (Number(c.limit) || 0);
    const totalUsed = shared ? getAxisSharedUsed() : ((Number(c.outstanding) || 0) + (Number(c.emiOutstanding) || 0));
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
            <div class="flex justify-between"><span>EMI Remaining:</span><strong>${formatINR(c.emiOutstanding)}</strong></div>
            <div class="flex justify-between"><span>Base EMI/mo:</span><strong>${formatINR(c.emiMonthly)}</strong></div>
            <div class="flex justify-between"><span>Est. GST (18%):</span><strong>~${formatINRDec(emiGstEst)}</strong></div>
            <div class="flex justify-between"><span>Tenure:</span><strong>${c.emiRemMonths || 0} / ${c.emiTotalMonths || 0} mo left</strong></div>
          </div>` : ''}
        ${billingHtml(c)}
        <div>
          <div class="flex justify-between text-[10px] text-slate-500 mb-1"><span>Total Used: ${formatINR(totalUsed)}</span><span>${pct}%</span></div>
          <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${barColor} rounded-full" style="width:${pct}%"></div></div>
        </div>
      </div>`;
  }).join('');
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
          <button data-del-loan="${l.id}" class="p-1 text-slate-300 hover:text-rose-600 rounded-lg"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] text-slate-500">Remaining</p><p class="text-base font-bold text-slate-900">${formatINR(l.outstanding)}</p></div>
        <div class="bg-slate-50 rounded-xl p-2"><p class="text-[10px] text-slate-500">Monthly EMI</p><p class="text-base font-bold text-violet-700">${formatINR(l.emi)}</p></div>
      </div>
      <p class="text-[11px] ${isToday ? 'text-rose-700 font-bold' : 'text-slate-500'}">Months left: <strong>${l.remMonths || 0} / ${l.totalMonths || 0}</strong> • Due: <strong>${escapeHtml(l.dueDate || 'Not set')}${isToday ? ' (TODAY!)' : ''}</strong></p>
    </div>`;
}

function renderLoans() {
  const sliceLoans = state.loans.filter(l => l.provider === 'Slice');
  const otherLoans = state.loans.filter(l => l.provider !== 'Slice');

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

  lucide.createIcons();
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
        key: getApiKey(),
        action: 'saveState',
        onlyBanks: !!opts.onlyBanks,
        onlyLoans: !!opts.onlyLoans,
        sliceLimit: state.sliceLimit,
        banks: state.banks,
        cards: opts.onlyBanks ? undefined : state.cards,
        loans: opts.onlyBanks ? undefined : state.loans
      })
    });
    showToast('Saved to Sheet (Credit Card Usage & Banks & Loans)!');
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

async function syncFromGoogleSheet(showMsg = false) {
  const btn = document.getElementById('syncSheetBtn');
  const icon = btn ? btn.querySelector('svg, i') : null;
  if (icon) icon.classList.add('animate-spin');
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      if (showMsg) showToast('Secret key required to sync.');
      return;
    }
    const res = await fetch(getSheetApiUrl() + '?key=' + encodeURIComponent(apiKey) + '&t=' + Date.now());
    const raw = await res.text();
    let data;
    try { data = JSON.parse(raw); } catch (e) {
      // HTML aaya matlab deployment public nahi hai (Access Denied / login page)
      if (showMsg) showToast(res.status === 403
        ? 'Sync failed — Apps Script deployment access band hai. Deploy > Anyone karo.'
        : 'Sync failed — server ne JSON nahi bheja (HTTP ' + res.status + ').');
      return;
    }
    if (data && data.error === 'Unauthorized') {
      localStorage.removeItem(API_KEY_STORAGE);
      if (showMsg) showToast('Wrong Secret Key — please try again.');
      return;
    }
    if (data && Array.isArray(data.transactions)) {
      const seen = new Set();
      const cleaned = [];
      data.transactions.forEach(t => {
        const mLow = String(t.merchant || '').toLowerCase();
        if (mLow.includes('view the below e-mailer') || mLow.includes('choosing dbs')) return;
        const norm = {
          id: t.id,
          date: t.date,
          type: t.type === 'credit' ? 'credit' : 'debit',
          amount: Number(t.amount) || 0,
          accountId: ACCOUNT_NAME_TO_ID[t.accountName] || (state.cards.find(c => c.name.toLowerCase() === String(t.accountName || '').toLowerCase()) || {}).id || (state.banks.find(b => b.name.toLowerCase() === String(t.accountName || '').toLowerCase()) || {}).id || 'idfc_bank',
          merchant: String(t.merchant || t.accountName || 'Transaction').replace(/\s+on\s+\d{1,2}\s*[A-Za-z]{3}.*$/i, '').trim(),
          category: t.category || 'Other',
          source: t.source || 'Sheet'
        };
        const key = `${norm.date}|${norm.type}|${norm.amount}|${norm.accountId}`;
        if (seen.has(key)) return;
        seen.add(key);
        cleaned.push(norm);
      });
      state.transactions = cleaned;
    }
    if (Array.isArray(data.banks) && data.banks.length) state.banks = data.banks;
    if (Array.isArray(data.cards) && data.cards.length) {
      state.cards = data.cards.map(c => ({
        ...c,
        emiRateAnnual: Number(c.emiRateAnnual) || getCardRule(c.id).emiRateAnnual,
          statementDay: Number(c.statementDay) || (DEFAULT_CARDS.find(d=>d.id===c.id)||{}).statementDay || 0
      }));
    }
    if (Array.isArray(data.loans)) state.loans = data.loans;
    if (Number(data.sliceLimit) > 0) state.sliceLimit = Number(data.sliceLimit);
    if (data.carLoan) state.carLoan = data.carLoan;

    saveState();
    renderOverview();
    renderAccounts();
    renderLoans();
    renderHistory();
    renderCarLoan();
    populateDropdowns();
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
  const isStatement = /(statement.*(generated|ready|available)|total amount due|minimum amount due|payment due date|bill.*generated|e-statement)/.test(low) && !/(debited|credited|spent|payment received|paid successfully)/.test(low);
  const isDebitStrong = /(debited\s+by|is\s+debited|spent\s+on|a\/c.*debited|paid\s+to|trf\s+to|withdrawn|purchase\s+of)/.test(low);
  const isCreditStrong = /(credited\s+to\s+your|credited\s+by|has\s+been\s+credited|received\s+(?:rs|inr|₹)|refund\s+of|cashback\s+of|salary\s+credited|deposited\s+to)/.test(low);
  const isCredit = isDebitStrong && !isCreditStrong ? false : (isCreditStrong || (/(credited|received|refund|cashback|salary|deposited)/.test(low) && !/(debited|spent|paid|trf to)/.test(low)));

  const dueMatch = text.match(/(?:total amount due|total due|amount due)\D{0,20}(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  const amtMatch = dueMatch || text.match(/(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i)
    || text.match(/(?:debited\s+by|credited\s+by|spent|paid|transferred|of)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  const amount = amtMatch ? parseFloat(amtMatch[1].replace(/,/g, '')) : '';

  const rules = [
    { id: 'axis_flipkart', keys: ['axis flipkart', 'flipkart credit card', 'flipkart axis'] },
    { id: 'axis_neo', keys: ['axis neo', 'neo credit card'] },
    { id: 'axis_amaze', keys: ['axis amaze', 'amaze credit card'] },
    { id: 'onecard', keys: ['onecard', 'one card'] },
    { id: 'kotak_ledge', keys: ['kotak ledge', 'kotak league', 'kotak credit card', 'kotak card'] },
    { id: 'idfc_swyp', keys: ['swyp', 'idfc first swyp', 'idfc first credit card', 'idfc credit card', 'idfc card'] },
    { id: 'rbl', keys: ['rbl bank', 'rbl card', 'rbl'] },
    { id: 'roar', keys: ['roarbank', 'roar card', 'roar'] },
    { id: 'slice_loan', keys: ['slice'] },
    { id: 'idfc_bank', keys: ['idfc first', 'idfc bank', 'idfc'] },
    { id: 'kotak_bank', keys: ['kotak mahindra', 'kotak bank', 'kotak'] },
    { id: 'dbs_bank', keys: ['dbs bank', 'digibank', 'dbs'] },
    { id: 'sbi_bank', keys: ['state bank', 'sbi', 'upi user'] }
  ];
  let accountId = 'idfc_bank';
  for (const r of rules) { if (r.keys.some(k => low.includes(k))) { accountId = r.id; break; } }
  // Card bill payment: bank se debit, card due kam — dono link karo
  let payTarget = '';
  const cardRule = rules.find(r => state.cards.some(c => c.id === r.id) && r.keys.some(k => low.includes(k)));
  const bankRule = rules.find(r => state.banks.some(b => b.id === r.id) && r.keys.some(k => low.includes(k)));
  const isCardPayment = cardRule && /(credit card payment|card payment|payment.*towards|towards.*credit card|bill payment|paid.*credit card|debited.*credit card)/.test(low);
  if (isCardPayment && !isStatement) {
    payTarget = `card_bill:${cardRule.id}`;
    accountId = bankRule ? bankRule.id : accountId;
    if (!bankRule) accountId = state.banks[0] ? state.banks[0].id : accountId;
  }

  let category = 'Other';
  if (/swiggy|zomato|blinkit|zepto|starbucks|cafe|restaurant/.test(low)) category = 'Food & Dining';
  else if (/amazon|flipkart|myntra|ajio|shopping/.test(low)) category = 'Shopping';
  else if (/uber|ola|petrol|fuel|metro|irctc/.test(low)) category = 'Travel & Fuel';
  else if (/jio|airtel|electricity|bill|recharge|fiber/.test(low)) category = 'Bills & Recharge';
  else if (/emi|loan|slice/.test(low)) category = 'EMI & Loan';
  else if (/salary/.test(low)) category = 'Salary / Income';
  else if (/refund|cashback/.test(low)) category = 'Cashback / Refund';
  else if (/upi|trf|neft|imps/.test(low)) category = 'Transfer / UPI';

  const merchMatch = text.match(/(?:trf\s+to|at|to|from|towards|for)\s+([A-Za-z0-9 &._-]{2,26}?)(?=\s+on|\s+refno|\.|,|$)/i);
  let merchant = merchMatch ? merchMatch[1].trim() : getAccountInfo(accountId).name;
  if (isStatement) merchant = `${getAccountInfo(accountId).name} Statement`;
  if (payTarget) merchant = `${getAccountInfo(cardRule.id).name} Bill Payment`;
  const dateMatch = text.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
  const date = dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : new Date().toISOString().slice(0, 10);
  return { type: isStatement ? 'debit' : (isCredit ? 'credit' : 'debit'), amount, accountId, category: isStatement ? 'Bills & Recharge' : category, merchant, date, payTarget, isStatement };
}

/* ---------------- Payment History & Car Loan ---------------- */
function txRowHtml(t) {
  const info = getAccountInfo(t.accountId); const isCr = t.type === 'credit';
  return `<div class="py-3 flex items-center justify-between gap-3 px-1">
    <div class="min-w-0"><p class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(t.merchant)}</p>
    <p class="text-[10px] text-slate-500">${escapeHtml(info.name)} • ${escapeHtml(t.date)} • ${escapeHtml(t.category || '')}</p></div>
    <span class="font-bold text-sm ${isCr ? 'text-emerald-600' : 'text-rose-600'} shrink-0">${isCr ? '+' : '-'}${formatINR(t.amount)}</span></div>`;
}
function renderHistory() {
  const el = document.getElementById('histList'); if (!el) return;
  const all = [...state.transactions].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const cr = all.filter(t => t.type === 'credit' && !(t.source === 'Auto' && /bill paid|emi paid/i.test(t.merchant || '')));
  const db = all.filter(t => t.type === 'debit');
  document.getElementById('histTotalCredit').textContent = formatINR(cr.reduce((s, t) => s + Number(t.amount || 0), 0));
  document.getElementById('histTotalDebit').textContent = formatINR(db.reduce((s, t) => s + Number(t.amount || 0), 0));
  const q = state.histSearch.toLowerCase();
  const hp = state.histPeriod;
  const isAutoLinked = t => t.source === 'Auto' && /bill paid|emi paid/i.test(t.merchant || '');
  const inPeriod = t => !hp || (hp.kind === 'today' ? txDateKey(t.date) === hp.date : (hp.month === 'all' || normalizeMonthKey(t.date) === hp.month));
  const list = all.filter(t => inPeriod(t) && (state.histType === 'all' || t.type === state.histType) &&
    !(hp && t.type === 'credit' && isAutoLinked(t)) &&
    (!q || `${t.merchant} ${t.category} ${getAccountInfo(t.accountId).name}`.toLowerCase().includes(q)));
  const chip = document.getElementById('histFilterChip');
  if (chip) {
    chip.classList.toggle('hidden', !hp);
    if (hp) chip.querySelector('[data-chip-label]').textContent = `${hp.label} • ${state.histType === 'all' ? 'Credit + Debit' : state.histType === 'credit' ? 'Sirf Credit' : 'Sirf Debit'} • ${formatINR(list.reduce((sum, t) => sum + Number(t.amount || 0), 0))}`;
  }
  document.getElementById('histCount').textContent = hp ? `${list.length} transactions • ${hp.label}` : `${list.length} transactions (saari ek saath)`;
  el.innerHTML = list.length ? list.map(txRowHtml).join('') : '<p class="py-8 text-center text-sm text-slate-400">Is filter me koi transaction nahi hai.</p>';
}
function parseDMY(s) {
  const m = String(s || '').trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d;
}
function renderCarLoan() {
  const wrap = document.getElementById('carLoanWrap'); if (!wrap) return;
  const cl = state.carLoan || {};
  const emis = Array.isArray(cl.emis) ? cl.emis : [];
  const totalEmi = cl.totalEmi || emis.length || 60;
  const emiAmount = cl.emiAmount || 12527;
  const paidEmis = emis.filter(e => Number(e.payAmount) > 0);
  const paidCount = cl.paidCount != null ? cl.paidCount : (emis.length ? paidEmis.length : 33);
  const leftCount = cl.leftCount != null ? cl.leftCount : Math.max(0, totalEmi - paidCount);
  const paidAmount = cl.totalPaid != null ? cl.totalPaid : paidEmis.reduce((s, e) => s + Number(e.payAmount || 0), 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let next = emis.find(e => !(Number(e.payAmount) > 0));
  let nextDate = next ? parseDMY(next.emiDate) : null;
  if (!nextDate) { nextDate = new Date(today.getFullYear(), today.getMonth(), 2); if (nextDate <= today) nextDate = new Date(today.getFullYear(), today.getMonth() + 1, 2); }
  const nextLabel = nextDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const overdueDays = nextDate < today ? Math.round((today - nextDate) / 86400000) : 0;
  const overdueCharge = overdueDays > 0 ? 1500 + 590 + overdueDays * 25 : 0;
  const currentDue = emiAmount + overdueCharge;
  const payers = cl.payers || { Papa: 264027, Pardeep: 75162, Deepak: 89054 };
  const last6 = [...paidEmis].slice(-6).reverse();
  const diff = cl.difference != null ? cl.difference : (emis.length ? emis.reduce((s, e) => s + (Number(e.totalAmount || e.emiAmount || 0) - Number(e.payAmount || 0)), 0) : null);
  wrap.innerHTML = `
    <div class="bg-gradient-to-br from-indigo-600 to-violet-700 text-white rounded-3xl p-5 sm:p-6 shadow-lg space-y-4">
      <div class="flex flex-wrap justify-between gap-3">
        <div><p class="text-[11px] uppercase tracking-wide text-indigo-200">Car Loan ${cl.vehicle ? '• ' + escapeHtml(cl.vehicle) : ''}</p>
        <h2 class="text-2xl font-extrabold mt-1">${formatINR(currentDue)}</h2>
        <p class="text-xs text-indigo-100">Current EMI • Due ${nextLabel}${overdueDays ? ` • <strong class="text-rose-200">OVERDUE ${overdueDays}d, bounce+penalty+ECS ${formatINR(overdueCharge)} juda hai</strong>` : ' • Abhi paid hai, next EMI ye hai'}</p></div>
        <div class="text-right"><p class="text-[11px] text-indigo-200">EMI Paid / Left</p><p class="text-xl font-extrabold">${paidCount} / ${leftCount}</p><p class="text-[11px] text-indigo-100">Total ${totalEmi} EMI</p></div>
      </div>
      <div class="w-full h-2 bg-white/20 rounded-full overflow-hidden"><div class="h-full bg-white rounded-full transition-all" style="width:${totalEmi ? Math.round(paidCount / totalEmi * 100) : 0}%"></div></div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        ${[['EMI Amount', formatINR(emiAmount)], ['Paid Amount', formatINR(paidAmount)], ['Difference', diff == null ? 'Sync ke baad' : formatINR(diff)], ['Settled By', cl.settledBy || 'Papa / Pardeep / Deepak']].map(([k, v]) => `<div class="bg-white/15 rounded-2xl p-2.5"><p class="text-[10px] text-indigo-100">${k}</p><p class="text-sm font-bold truncate">${v}</p></div>`).join('')}
      </div>
    </div>
    <div class="grid grid-cols-3 gap-3">
      ${['Pardeep', 'Papa', 'Deepak'].map(n => `<div class="bg-white rounded-2xl p-4 card-shadow text-center"><p class="text-[11px] font-semibold text-slate-500">${n}</p><p class="text-lg font-extrabold text-slate-900 mt-1">${formatINR(payers[n] || 0)}</p><p class="text-[10px] text-slate-500">total diya</p></div>`).join('')}
    </div>
    <div class="bg-white rounded-2xl p-4 sm:p-5 card-shadow">
      <h3 class="text-sm font-bold text-slate-900 mb-1">Payment History — Last 6 EMI</h3>
      <p class="text-[11px] text-slate-500 mb-2">Pay Date • Pay By • Pay Amount</p>
      ${last6.length ? `<div class="divide-y divide-slate-100">${last6.map(e => `<div class="py-2.5 flex justify-between gap-2 text-xs">
        <div><p class="font-bold text-slate-900">${escapeHtml(e.installment || '')} EMI</p><p class="text-[10px] text-slate-500">EMI ${escapeHtml(e.emiDate || '')} • Pay ${escapeHtml(e.payDate || '-')} • By ${escapeHtml(e.payBy || '-')}</p></div>
        <div class="text-right"><p class="font-bold text-emerald-700">${formatINR(e.payAmount)}</p><p class="text-[10px] text-slate-500">Total ${formatINR(e.totalAmount || e.emiAmount)}${Number(e.bounce || 0) + Number(e.penalty || 0) + Number(e.ecs || 0) > 0 ? ` • Charges ${formatINR(Number(e.bounce || 0) + Number(e.penalty || 0) + Number(e.ecs || 0))}` : ''}</p></div></div>`).join('')}</div>`
      : '<p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">Sheet se Car Loan data sync hone ke baad last 6 EMI yahan dikhengi. Apps Script update + redeploy baki hai — tab tak upar wala summary sheet ke hisab se hai, koi data delete nahi hua.</p>'}
    </div>`;
  lucide.createIcons();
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
    btn.className = `nav-btn px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5 ${a ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`;
  });
  document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
    const a = btn.dataset.tab === safeTab;
    btn.className = `mobile-nav-btn flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${a ? 'text-indigo-600' : 'text-slate-500'}`;
  });
  if (safeTab === 'overview') renderOverview();
  if (safeTab === 'accounts') renderAccounts();
  if (safeTab === 'loans') renderLoans();
  if (safeTab === 'history') renderHistory();
  if (safeTab === 'carloan') renderCarLoan();
  lucide.createIcons();
}

function updateAvailPreview() {
  const id = document.getElementById('eaId').value;
  const lim = parseFloat(document.getElementById('eaLimit').value) || 0;
  const out = parseFloat(document.getElementById('eaOutstanding').value) || 0;
  const emi = parseFloat(document.getElementById('eaEmiOut').value) || 0;
  const emiRate = parseFloat(document.getElementById('eaEmiRate').value) || getCardRule(id).emiRateAnnual;

  if (AXIS_SHARED_IDS.includes(id)) {
    const sharedUsed = getAxisSharedUsed(id, out + emi);
    document.getElementById('eaAvailPreview').textContent = `Axis Shared Available: ${formatINR(Math.max(0, lim - sharedUsed))} (Total Axis Used: ${formatINR(sharedUsed)})`;
  } else {
    document.getElementById('eaAvailPreview').textContent = `Available Limit: ${formatINR(Math.max(0, lim - out - emi))}`;
  }

  const gstEl = document.getElementById('eaGstPreview');
  if (gstEl) {
    if (emi > 0) {
      const moInt = emi * (emiRate / 12 / 100);
      const gst = moInt * 0.18;
      gstEl.textContent = `Est. Monthly Interest: ${formatINRDec(moInt)} • GST 18%: ${formatINRDec(gst)} (CGST ${formatINRDec(gst / 2)} + SGST ${formatINRDec(gst / 2)})`;
    } else {
      gstEl.textContent = 'EMI GST (18% = 9% CGST + 9% SGST) sirf interest component par lagti hai.';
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
      <div class="flex justify-between text-rose-700"><span>CGST (9%) + SGST (9%) = 18%:</span><strong>${formatINRDec(res.cgst)} + ${formatINRDec(res.sgst)} = ${formatINRDec(res.gst)}</strong></div>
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
      <div class="flex justify-between text-violet-800"><span>1st Month CGST (9%) + SGST (9%):</span><strong>${formatINRDec(res.cgst)} + ${formatINRDec(res.sgst)} = ${formatINRDec(res.firstMonthGst)}</strong></div>
      <div class="flex justify-between font-bold text-violet-900"><span>1st Month Total Card Bill Hit:</span><span>${formatINRDec(res.firstMonthTotalHit)}</span></div>
      <div class="flex justify-between border-t border-violet-300/70 pt-1.5"><span>Total Interest (${months} mo):</span><strong>${formatINRDec(res.totalInterest)}</strong></div>
      <div class="flex justify-between"><span>Total GST (18% on Interest):</span><strong>${formatINRDec(res.totalGst)}</strong></div>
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

document.addEventListener('DOMContentLoaded', () => {
  loadState();
  populateDropdowns();
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById('pDate').value = today;
  document.getElementById('mDate').value = today;

  // Restore last active tab on refresh
  switchTab(getSavedTab());
  renderAccounts();
  renderLoans();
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
  }));
  document.querySelectorAll('[data-today-filter]').forEach(btn => btn.addEventListener('click', () => {
    openHistoryFiltered({ kind: 'today', date: new Date().toLocaleDateString('en-CA'), label: 'Aaj' }, btn.dataset.todayFilter);
  }));
  const clearHist = document.getElementById('clearHistFilter');
  if (clearHist) clearHist.addEventListener('click', () => {
    state.histPeriod = null; state.histType = 'all';
    document.getElementById('histType').value = 'all';
    renderHistory();
  });

  document.getElementById('tab-overview').addEventListener('click', e => {
    if (e.target.closest('#closeKpiBreakdownBtn')) {
      state.activeKpi = null;
      renderOverview();
      return;
    }
    if (e.target.closest('#closeEmiDetailBtn')) {
      state.activeUpcomingEmiId = null;
      renderUpcomingEmisCard();
      lucide.createIcons();
      return;
    }
    const emiRow = e.target.closest('[data-emi-detail]');
    if (emiRow) {
      const id = emiRow.dataset.emiDetail;
      state.activeUpcomingEmiId = state.activeUpcomingEmiId === id ? null : id;
      renderUpcomingEmisCard();
      lucide.createIcons();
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
    const payEmiBtn = e.target.closest('[data-pay-emi-target]');
    if (payEmiBtn) {
      populatePayTargetDropdown();
      document.getElementById('mType').value = 'debit';
      document.getElementById('mAmount').value = payEmiBtn.dataset.payEmiAmt || '';
      document.getElementById('mMerchant').value = `EMI Paid — ${payEmiBtn.dataset.payEmiName || ''}`.trim();
      document.getElementById('mCategory').value = 'EMI & Loan';
      document.getElementById('mDate').value = new Date().toISOString().slice(0, 10);
      if (state.banks.length) document.getElementById('mAccount').value = state.banks[0].id;
      document.getElementById('mPayTarget').value = payEmiBtn.dataset.payEmiTarget;
      togglePayTargetVisibility();
      addModal.classList.remove('hidden'); addModal.classList.add('flex');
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
    state.accountFilter = b.dataset.accTab; renderOverview();
  });
  document.getElementById('clearAccountFilterBtn').addEventListener('click', () => {
    state.accountFilter = 'all'; renderOverview();
  });

  document.getElementById('tab-overview').addEventListener('click', e => {
    const focusBtn = e.target.closest('[data-focus-acc]');
    if (focusBtn) {
      state.accountFilter = focusBtn.dataset.focusAcc;
      renderOverview();
      document.getElementById('accountTabsRow').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const resetBtn = e.target.closest('[data-acc-reset]');
    if (resetBtn) { state.accountFilter = 'all'; renderOverview(); return; }
    const eb = e.target.closest('[data-quick-edit-bank]');
    if (eb) { openEditBankModal(eb.dataset.quickEditBank); return; }
    const ec = e.target.closest('[data-quick-edit-card]');
    if (ec) { openEditCardModal(ec.dataset.quickEditCard); }
  });

  document.getElementById('monthFilter').addEventListener('change', e => { state.monthFilter = e.target.value; renderOverview(); });
  document.getElementById('typeFilter').addEventListener('change', e => { state.typeFilter = e.target.value; renderOverview(); });
  document.getElementById('txSearch').addEventListener('input', e => { state.search = e.target.value.trim(); renderOverview(); });

  document.getElementById('txList').addEventListener('click', e => {
    const b = e.target.closest('[data-del-tx]'); if (!b) return;
    const target = state.transactions.find(t => t.id === b.dataset.delTx);
    const balChanged = target ? applyTxToBalances(target, -1) : false;
    state.transactions = state.transactions.filter(t => t.id !== b.dataset.delTx);
    saveState(); renderOverview(); renderAccounts(); renderLoans();
    deleteTxFromSheet(target);
    if (balChanged) pushStateToSheet();
    showToast(balChanged ? 'Deleted & balance/limit restored!' : 'Deleted & synced to Sheet!');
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
    document.getElementById('eaEmiRate').value = card.emiRateAnnual || getCardRule(card.id).emiRateAnnual;
    document.getElementById('eaEmiOut').value = card.emiOutstanding || 0;
    document.getElementById('eaEmiMonthly').value = card.emiMonthly || 0;
    document.getElementById('eaEmiTotalMonths').value = card.emiTotalMonths || 0;
    document.getElementById('eaEmiRemMonths').value = card.emiRemMonths || 0;
    updateAvailPreview();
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
    ['eaName', 'eaDueDate', 'eaStatementDay'].forEach(id => document.getElementById(id).value = '');
    ['eaLimit', 'eaOutstanding', 'eaEmiOut', 'eaEmiMonthly', 'eaEmiTotalMonths', 'eaEmiRemMonths'].forEach(id => document.getElementById(id).value = 0);
    document.getElementById('eaEmiRate').value = 16;
    document.getElementById('eaNameWrap').classList.remove('hidden');
    document.getElementById('eaBankWrap').classList.add('hidden');
    document.getElementById('eaCardWrap').classList.remove('hidden');
    updateAvailPreview(); modal.classList.remove('hidden'); modal.classList.add('flex');
  });
  document.getElementById('histSearch').addEventListener('input', e => { state.histSearch = e.target.value.trim(); renderHistory(); });
  document.getElementById('histType').addEventListener('change', e => { state.histType = e.target.value; renderHistory(); });
  ['eaLimit', 'eaOutstanding', 'eaEmiOut', 'eaEmiRate'].forEach(id => document.getElementById(id).addEventListener('input', updateAvailPreview));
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
            date: new Date().toISOString().slice(0, 10),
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
        c = { id: 'card_' + Date.now(), name: nm, color: '#4f46e5', limit: 0, outstanding: 0, dueDate: '', emiOutstanding: 0, emiMonthly: 0, emiTotalMonths: 0, emiRemMonths: 0, emiRateAnnual: 16 };
        state.cards.push(c);
      }
      if (c) {
        const newLim = parseFloat(document.getElementById('eaLimit').value) || 0;
        if (isAxisShared(c)) state.cards.forEach(x => { if (isAxisShared(x)) x.limit = newLim; });
        else c.limit = newLim;
        c.outstanding = parseFloat(document.getElementById('eaOutstanding').value) || 0;
        c.dueDate = document.getElementById('eaDueDate').value.trim();
        c.statementDay = Math.min(31, Math.max(0, parseInt(document.getElementById('eaStatementDay').value,10)||0));
        c.emiRateAnnual = parseFloat(document.getElementById('eaEmiRate').value) || getCardRule(c.id).emiRateAnnual;
        c.emiOutstanding = parseFloat(document.getElementById('eaEmiOut').value) || 0;
        c.emiMonthly = parseFloat(document.getElementById('eaEmiMonthly').value) || 0;
        c.emiTotalMonths = parseInt(document.getElementById('eaEmiTotalMonths').value, 10) || 0;
        c.emiRemMonths = parseInt(document.getElementById('eaEmiRemMonths').value, 10) || 0;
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
      state.loans = state.loans.filter(x => x.id !== removedId);
      saveState(); renderLoans(); renderOverview();
      deleteLoanFromSheet(removedId);
      showToast('Loan deleted from Sheet.');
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
  document.getElementById('modalForm').addEventListener('submit', e => {
    e.preventDefault();
    const payTarget = (document.getElementById('mPayTarget') && document.getElementById('mPayTarget').value) || '';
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
    document.getElementById('mDate').value = new Date().toISOString().slice(0, 10);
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
    document.getElementById('pType').value = p.type;
    document.getElementById('pAmount').value = p.amount;
    document.getElementById('pAccount').value = p.accountId;
    document.getElementById('pDate').value = p.date;
    document.getElementById('pMerchant').value = p.merchant;
    document.getElementById('pCategory').value = p.category;
    populatePayTargetDropdown();
    const pw = document.getElementById('pPayTargetWrap');
    if (pw) pw.classList.toggle('hidden', !(p.payTarget || p.type === 'debit'));
    const ps = document.getElementById('pPayTarget'); if (ps) ps.value = p.payTarget || '';
    const warn = document.getElementById('parseWarn');
    if (warn) {
      warn.classList.toggle('hidden', !p.isStatement);
      if (p.isStatement) warn.textContent = 'Ye credit card STATEMENT hai, payment nahi. iOS shortcut se statement aane par entry mat banao — amount sirf bill due hai. Save tabhi karo jab bill pay karo.';
    }
    showToast(p.isStatement ? 'Statement mila — payment entry nahi hai!' : (p.payTarget ? 'Card payment mila — bank debit + card due link ho gaya.' : 'Parsed! Check & Save.'));
  });
  document.getElementById('clearSmsBtn').addEventListener('click', () => { document.getElementById('smsInput').value = ''; });
  document.getElementById('parsedForm').addEventListener('submit', e => {
    e.preventDefault();
    const newTx = {
      id: 'tx_' + Date.now(),
      type: document.getElementById('pType').value,
      amount: parseFloat(document.getElementById('pAmount').value) || 0,
      accountId: document.getElementById('pAccount').value,
      date: document.getElementById('pDate').value,
      merchant: document.getElementById('pMerchant').value.trim(),
      category: document.getElementById('pCategory').value,
      payTarget: (document.getElementById('pPayTarget') && document.getElementById('pPayTarget').value) || undefined,
      source: 'SMS'
    };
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

  // Export / Import
  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const rows = [['Date', 'Type', 'Amount', 'Account', 'Merchant', 'Category', 'Source']];
    state.transactions.forEach(t => rows.push([t.date, t.type, t.amount, getAccountInfo(t.accountId).name, t.merchant, t.category, t.source || 'Manual']));
    downloadFile(rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'), 'mymoney_expenses.csv', 'text/csv');
  });
  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    downloadFile(JSON.stringify({ sliceLimit: state.sliceLimit, banks: state.banks, cards: state.cards, loans: state.loans, transactions: state.transactions }, null, 2), 'mymoney_backup.json', 'application/json');
  });
  document.getElementById('importJsonInput').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = ev => {
      try {
        const d = JSON.parse(ev.target.result);
        if (d.banks) state.banks = d.banks;
        if (d.cards) state.cards = d.cards;
        if (d.loans) state.loans = d.loans;
        if (d.sliceLimit) state.sliceLimit = d.sliceLimit;
        if (d.transactions) state.transactions = d.transactions;
        saveState(); renderOverview(); renderAccounts(); renderLoans(); pushStateToSheet();
        showToast('Backup restored & synced!');
      } catch (err) { showToast('Invalid JSON file'); }
    };
    r.readAsText(f); e.target.value = '';
  });
});