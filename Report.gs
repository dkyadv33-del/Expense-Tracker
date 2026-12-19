/**
 * MyMoney Tracker — Automated Daily & Monthly Email Reports
 * Add this file as a new script file (Reports.gs) in your Expense Dashboard Apps Script project.
 * One-time setup: Run `setupReportTriggers()` once from the Apps Script editor and approve permissions.
 */

var REPORT_EMAIL = 'Dkyadv33@gmail.com';
var DASHBOARD_URL = 'https://dkyadv33-del.github.io/Expense-Tracker/';
var REPORT_SHEET_ID = '1vktU1aaCR3Gu82rtQKYICXIFm3wzry5rRI9WKdggdek';

function setupReportTriggers() {
  // Remove any old duplicates for these handlers
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var fn = t.getHandlerFunction();
    if (fn === 'sendDailyReport' || fn === 'sendMonthlyReport') {
      ScriptApp.deleteTrigger(t);
    }
  });

  // Daily report at 9:00 AM IST
  ScriptApp.newTrigger('sendDailyReport')
    .timeBased()
    .everyDays(1)
    .atHour(9)
    .inTimezone('Asia/Kolkata')
    .create();

  // Monthly report on the 1st of every month at 9:00 AM IST
  ScriptApp.newTrigger('sendMonthlyReport')
    .timeBased()
    .onMonthDay(1)
    .atHour(9)
    .inTimezone('Asia/Kolkata')
    .create();

  Logger.log('Triggers created: Daily 9 AM IST & Monthly 1st 9 AM IST -> ' + REPORT_EMAIL);
}

function fmtINR_(num) {
  return '₹' + Math.round(Number(num) || 0).toLocaleString('en-IN');
}

function buildReportData_(mode) {
  var ss = SpreadsheetApp.openById(REPORT_SHEET_ID);
  var tz = 'Asia/Kolkata';
  var now = new Date();
  var todayDay = Number(Utilities.formatDate(now, tz, 'd'));
  var todayIso = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var thisMonth = Utilities.formatDate(now, tz, 'yyyy-MM');

  // Previous month for Monthly Report
  var prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  var targetMonth = mode === 'monthly'
    ? Utilities.formatDate(prevMonthDate, tz, 'yyyy-MM')
    : thisMonth;

  // Read Banks & Loans
  var banks = [];
  var loans = [];
  var blSheet = ss.getSheetByName('Banks & Loans');
  if (blSheet && blSheet.getLastRow() > 1) {
    var rows = blSheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var type = String(rows[i][0] || '').trim();
      var name = String(rows[i][1] || '').trim();
      if (!name) continue;
      if (type === 'Bank') {
        banks.push({ name: name, balance: Number(rows[i][2]) || 0 });
      } else if (type === 'Loan' || type === 'Slice' || type === 'Personal Loan' || type === 'Card EMI' || type === 'Other App') {
        loans.push({
          provider: String(rows[i][2] || type),
          name: name,
          outstanding: Number(rows[i][3]) || 0,
          emi: Number(rows[i][4]) || 0,
          dueDate: String(rows[i][7] || '')
        });
      }
    }
  }

  // Read Credit Cards
  var cards = [];
  var ccSheet = ss.getSheetByName('Credit Card Usage');
  if (ccSheet && ccSheet.getLastRow() > 1) {
    var ccRows = ccSheet.getDataRange().getValues();
    for (var c = 1; c < ccRows.length; c++) {
      var cname = String(ccRows[c][0] || '').trim();
      if (!cname) continue;
      cards.push({
        name: cname,
        limit: Number(ccRows[c][1]) || 0,
        outstanding: Number(ccRows[c][2]) || 0,
        avail: Number(ccRows[c][3]) || 0,
        dueDate: String(ccRows[c][4] || ''),
        emiOut: Number(ccRows[c][5]) || 0,
        emiMo: Number(ccRows[c][6]) || 0
      });
    }
  }

  // Read Transactions from Dashboard tab
  var totalCredits = 0;
  var totalDebits = 0;
  var txRows = [];
  var dashSheet = ss.getSheetByName('Dashboard');
  if (dashSheet && dashSheet.getLastRow() > 1) {
    var dRows = dashSheet.getDataRange().getValues();
    for (var r = 1; r < dRows.length; r++) {
      var rawDate = dRows[r][0];
      var dStr = rawDate instanceof Date
        ? Utilities.formatDate(rawDate, tz, 'yyyy-MM-dd')
        : String(rawDate || '').slice(0, 10);
      var tType = String(dRows[r][1] || '').toLowerCase();
      var amt = Number(dRows[r][2]) || 0;
      var acc = String(dRows[r][3] || '');
      var merch = String(dRows[r][4] || '');

      var match = mode === 'daily' ? (dStr === todayIso) : (dStr.slice(0, 7) === targetMonth);
      if (!match) continue;
      if (tType.indexOf('credit') >= 0) totalCredits += amt;
      else totalDebits += amt;
      txRows.push({ date: dStr, type: tType, amount: amt, account: acc, merchant: merch });
    }
  }

  var dueToday = [];
  cards.forEach(function (card) {
    var m = card.dueDate.match(/\d{1,2}/);
    if (m && Number(m[0]) === todayDay && (card.outstanding > 0 || card.emiMo > 0)) {
      dueToday.push(card.name + ' (Due: ' + fmtINR_(card.outstanding + card.emiMo) + ')');
    }
  });
  loans.forEach(function (ln) {
    var m = ln.dueDate.match(/\d{1,2}/);
    if (m && Number(m[0]) === todayDay && ln.emi > 0) {
      dueToday.push(ln.name + ' EMI (' + fmtINR_(ln.emi) + ')');
    }
  });

  var sliceLoans = loans.filter(function (l) { return l.provider === 'Slice'; });
  var sliceCombinedEmi = sliceLoans.reduce(function (s, l) { return s + l.emi; }, 0);
  var sliceCombinedOut = sliceLoans.reduce(function (s, l) { return s + l.outstanding; }, 0);
  var totalBankBal = banks.reduce(function (s, b) { return s + b.balance; }, 0);

  return {
    title: mode === 'daily' ? 'MyMoney Daily Report (' + todayIso + ')' : 'MyMoney Monthly Report (' + targetMonth + ')',
    periodLabel: mode === 'daily' ? todayIso : targetMonth,
    totalBankBal: totalBankBal,
    totalCredits: totalCredits,
    totalDebits: totalDebits,
    banks: banks,
    cards: cards,
    sliceCount: sliceLoans.length,
    sliceCombinedOut: sliceCombinedOut,
    sliceCombinedEmi: sliceCombinedEmi,
    otherLoans: loans.filter(function (l) { return l.provider !== 'Slice'; }),
    dueToday: dueToday,
    txRows: txRows.slice(0, 20),
    sheetUrl: ss.getUrl()
  };
}

function sendReportEmail_(mode) {
  var d = buildReportData_(mode);
  var dueHtml = d.dueToday.length
    ? '<div style="background:#fef2f2;border:1px solid #f87171;border-radius:10px;padding:12px;margin:14px 0;color:#b91c1c;"><strong>Due Today:</strong><br>' + d.dueToday.join('<br>') + '</div>'
    : '';

  var bankHtml = d.banks.map(function (b) {
    return '<tr><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">' + b.name + '</td><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">' + fmtINR_(b.balance) + '</td></tr>';
  }).join('');

  var cardHtml = d.cards.map(function (c) {
    return '<tr><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">' + c.name + '</td><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;color:#be123c;">' + fmtINR_(c.outstanding) + '</td><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;color:#047857;">' + fmtINR_(c.avail) + '</td></tr>';
  }).join('');

  var html = ''
    + '<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;background:#f8fafc;padding:20px;border-radius:14px;">'
    + '<h2 style="margin:0 0 4px;">' + d.title + '</h2>'
    + '<p style="margin:0 0 14px;color:#64748b;font-size:13px;">Automated summary from your MyMoney Google Sheet &amp; Dashboard</p>'
    + dueHtml
    + '<table style="width:100%;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden;margin-bottom:14px;">'
    + '<tr><td style="padding:10px;"><strong>Total Bank Balance</strong><br><span style="font-size:18px;">' + fmtINR_(d.totalBankBal) + '</span></td>'
    + '<td style="padding:10px;"><strong>Credits (' + d.periodLabel + ')</strong><br><span style="font-size:18px;color:#059669;">' + fmtINR_(d.totalCredits) + '</span></td>'
    + '<td style="padding:10px;"><strong>Debits (' + d.periodLabel + ')</strong><br><span style="font-size:18px;color:#e11d48;">' + fmtINR_(d.totalDebits) + '</span></td></tr>'
    + '</table>'
    + (d.sliceCount > 0 ? '<p style="background:#f5f3ff;border:1px solid #ddd6fe;padding:10px 12px;border-radius:10px;font-size:13px;"><strong>Slice Borrow (Combined • ' + d.sliceCount + '):</strong> Remaining ' + fmtINR_(d.sliceCombinedOut) + ' | Monthly EMI ' + fmtINR_(d.sliceCombinedEmi) + '</p>' : '')
    + '<h3 style="font-size:14px;margin:14px 0 6px;">Bank Balances</h3>'
    + '<table style="width:100%;border-collapse:collapse;background:#fff;border-radius:10px;font-size:13px;">' + (bankHtml || '<tr><td style="padding:8px;">No bank rows</td></tr>') + '</table>'
    + '<h3 style="font-size:14px;margin:14px 0 6px;">Credit Cards (Out / Avail)</h3>'
    + '<table style="width:100%;border-collapse:collapse;background:#fff;border-radius:10px;font-size:13px;">'
    + '<tr style="background:#f1f5f9;"><th style="text-align:left;padding:6px 8px;">Card</th><th style="text-align:right;padding:6px 8px;">Out</th><th style="text-align:right;padding:6px 8px;">Avail</th></tr>'
    + (cardHtml || '<tr><td colspan="3" style="padding:8px;">No card rows</td></tr>') + '</table>'
    + '<p style="margin:18px 0 4px;font-size:13px;">'
    + '<a href="' + DASHBOARD_URL + '" style="background:#4f46e5;color:#fff;padding:9px 14px;border-radius:8px;text-decoration:none;font-weight:bold;margin-right:8px;">Open Live Dashboard</a>'
    + '<a href="' + d.sheetUrl + '" style="background:#0f172a;color:#fff;padding:9px 14px;border-radius:8px;text-decoration:none;font-weight:bold;">Open Google Sheet</a>'
    + '</p></div>';

  MailApp.sendEmail({
    to: REPORT_EMAIL,
    subject: d.title,
    htmlBody: html
  });
}

function sendDailyReport() {
  sendReportEmail_('daily');
}

function sendMonthlyReport() {
  sendReportEmail_('monthly');
}
