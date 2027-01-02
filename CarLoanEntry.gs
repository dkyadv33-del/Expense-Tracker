/**
 * MyMoney Tracker — Car Loan EMI entry (app -> Google Sheet)
 * Apps Script project me ye function paste karo, aur doPost me jahan
 * action check hota hai wahan ye line jodo:
 *   if (data.action === 'carLoanEntry') return handleCarLoanEntry_(data);
 * Phir Deploy > Manage deployments > Edit > New version > Deploy.
 * Sheet: Car Loan tab. Row pehle se bani hai (formulas C/D/E/G/K me hain),
 * ye sirf H (Pay Date), I (Pay By), J (Pay Amount), L (Left Pay/settlement) bharta hai.
 */
function handleCarLoanEntry_(data) {
  var ss = SpreadsheetApp.openById('1vKtU1aaCR3Gu82rtQKYlCXlFm3wzry5rRI9WKdggdek');
  var sh = ss.getSheetByName('Car Loan');
  if (!sh) return jsonOut_({ error: 'Car Loan tab nahi mila' });
  var last = sh.getLastRow();
  var rows = sh.getRange(3, 1, Math.max(1, last - 2), 12).getValues();
  var target = -1;
  for (var i = 0; i < rows.length; i++) {
    var inst = String(rows[i][0] || '').trim();
    if (!inst) continue;
    if (data.installment && inst.toLowerCase() === String(data.installment).trim().toLowerCase()) { target = i + 3; break; }
  }
  if (target < 0) return jsonOut_({ error: 'EMI row nahi mili: ' + data.installment });
  var payDateCell = sh.getRange(target, 8), payAmtCell = sh.getRange(target, 10);
  if (payDateCell.getValue() || Number(payAmtCell.getValue()) > 0) {
    return jsonOut_({ error: 'Ye EMI pehle se bhari hai, duplicate entry nahi gayi' });
  }
  var d = new Date(data.payDate + 'T00:00:00');
  if (isNaN(d.getTime()) || !(Number(data.amount) > 0)) return jsonOut_({ error: 'Pay Date/Amount galat hai' });
  payDateCell.setValue(d).setNumberFormat('dd/mm/yyyy');
  sh.getRange(target, 9).setValue(String(data.payBy || ''));
  payAmtCell.setValue(Number(data.amount));
  if (data.settleBy) sh.getRange(target, 12).setValue(String(data.settleBy));
  return jsonOut_({ ok: true, row: target });
}
function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
