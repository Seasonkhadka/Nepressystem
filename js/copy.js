/**
 * copy.js — the ONE place for labels and explanation text.
 * One name per concept; numbers come from data.js constants, never typed here.
 *
 * Long explanations are shown once:
 *   - depreciationExplainHtml()  → Setup & Assets tab
 *   - cashGuideHtml()            → Dashboard, under the money path ("How to read the minus")
 * Everywhere else: short label + infoTip(key).
 *
 * Depends on: data.js (constants), format.js (pct).
 */

var LABEL = {
  vat: "VAT",
  netSales: "Net sales",
  cogs: "COGS",
  grossProfit: "Gross profit",
  labor: "Labor",
  overhead: "Overhead",
  depreciation: "Depreciation",
  loanInterest: "Loan interest",
  loanPrincipal: "Loan principal",
  loanPayment: "Loan payment",
  netProfit: "Net profit",
  cashAfterLoans: "Cash after loans",
  monsoon: "Monsoon reserve",
  afterRecovery: "After prior-loss recovery",
  afterMonsoon: "After monsoon",
  finalLeft: "Final money left",
  recovery: "Prior-loss recovery",
  vatSetAside: "VAT to set aside (already excluded from profit)",
  cashSales: "Cash sales (not on POS)",
  breakEven: "Break-even"
};

function monthsText(n){ return (Math.round(n * 10) / 10) + " month" + (n === 1 ? "" : "s"); }

/** Short tooltip text (ⓘ). Functions so they always read the live constants. */
var TIP = {
  vat: function(){ return "POS sales include VAT. VAT = " + pct(VAT_RATE, 2) + " of POS sales (10/110). Net sales = POS − VAT."; },
  cogs: function(){ return "This month's Raw Materials purchases, spread over days by sales."; },
  depreciation: function(){ return "Non-cash cost: setup ÷ " + SETUP_LIFE_MONTHS + " months + utensils ÷ their life, from the opening month. Inventory is not depreciated. Details on Setup & Assets."; },
  loanInterest: function(){ return "Interest part of this month's loan payments (each loan's schedule from its start month). Paid inside the loan payment line, not in net profit."; },
  loanPrincipal: function(){ return "Principal part of this month's loan payments. Paid inside the loan payment line."; },
  loanPayment: function(){ return "The whole monthly installment of all loans (interest + principal), taken out after net profit."; },
  cashAfterLoans: function(){ return "Net profit + depreciation (non-cash) − loan payment (interest + principal)."; },
  monsoon: function(){ return pct(MONSOON_RATE, 0) + " of what is left after prior-loss recovery, when positive; ₩0 otherwise."; },
  recovery: function(){ return "Carried cash loss from months after opening (" + OPENING_DATE.slice(0, 7) + "). Net profit this month → the whole carried loss is subtracted now; no net profit → ÷ " + monthsText(RECOVERY_MONTHS) + ". ₩0 in the opening month, before opening, and in vacation months. Empty months with no sales/costs do not create a loss."; },
  finalLeft: function(){ return "After monsoon − tax, vacation and maintenance buckets. The money that is really free this month."; },
  cashSales: function(){ return "Cash paid by customers that is not registered on the POS. Added to net sales as it is: no VAT or tax is taken off."; },
  vatSetAside: function(){ return "Already removed from net sales — shown so you keep the cash aside, not subtracted again."; },
  breakEven: function(){ return "POS sales needed so net profit ≥ 0 after COGS, labor, overhead and depreciation (loans are paid after net profit)."; }
};

function infoTip(key){
  var t = TIP[key] ? TIP[key]() : "";
  if (!t) return "";
  return ' <span class="info-tip" tabindex="0" role="img" aria-label="'+esc(t)+'" title="'+esc(t)+'">ⓘ</span>';
}

/** Label + tooltip. */
function labelTip(key){ return (LABEL[key] || key) + infoTip(key); }

/** Full depreciation explanation — Setup & Assets tab only. */
function depreciationExplainHtml(){
  return '<p class="lede"><b>'+LABEL.depreciation+'</b> (in P&amp;L, non-cash), counted from the opening month ('+esc(OPENING_DATE)+'):</p>'+
    '<ul class="cash-guide-list">'+
      '<li><b>Setup / equipment / contractor</b> = line total ÷ <b>'+SETUP_LIFE_MONTHS+' months</b> (fixed).</li>'+
      '<li><b>Utensils</b> = line total ÷ the row\'s life (default '+UTENSIL_DEFAULT_LIFE+' months).</li>'+
      '<li><b>Inventory / opening stock, deposit, cash float</b> = not depreciated (capital only).</li>'+
    '</ul>'+
    '<p class="note">The ₩ / month in each row is exactly what the P&amp;L uses. Category, line total and life auto-fill from the item name unless you change the dropdown.</p>';
}

/** "How to read the minus" — Dashboard cash card only. */
function cashGuideHtml(c){
  c = c || {};
  var vac = c.isVacationMonth;
  var mode = c.beforeOpening
    ? "Before opening ("+esc(OPENING_DATE)+") — nothing is carried."
    : (c.openingMonth || (c.lossCarry && c.lossCarry.openingMonth)
      ? "Opening month ("+esc(OPENING_DATE.slice(0, 7))+") — <b>prior-loss recovery is ₩0</b> (no prior month yet)."
      : (vac ? "Vacation month — " + LABEL.recovery.toLowerCase() + " is <b>₩0</b>; old losses wait for working months."
             : (c.lossCarry && c.lossCarry.fullRecovery ? "Working month with net profit — the <b>whole</b> carried loss is subtracted this month." : "Working month with no net profit — carried loss is recovered ÷ " + monthsText(RECOVERY_MONTHS) + ".")));
  return '<div class="cash-guide">'+
    '<div class="eyebrow">How to read the minus (−)</div>'+
    '<p class="lede" style="margin:6px 0 0"><b>This month:</b> '+mode+'</p>'+
    '<ul class="cash-guide-list">'+
      '<li><b>'+LABEL.netProfit+'</b> = sales − COGS, labor, overhead, depreciation. Loans are not in net profit. Recovery and buckets never change net profit.</li>'+
      '<li><b>'+LABEL.cashAfterLoans+'</b> = net profit + depreciation (not real cash out) − the whole loan payment (interest + principal).</li>'+
      '<li><b>'+LABEL.recovery+'</b> = old losses since opening ('+esc(OPENING_DATE)+'). Net profit this month → <b>all</b> of it now; no net profit → ÷ '+monthsText(RECOVERY_MONTHS)+'. ₩0 in vacation months and the opening month.</li>'+
      '<li><b>'+LABEL.monsoon+'</b> = '+pct(MONSOON_RATE, 0)+' of what is left <b>after</b> prior-loss recovery (₩0 if nothing is left).</li>'+
      '<li><b>Profit buckets</b> = tax '+pct(PROFIT_BUCKET.taxRate, 0)+' + maintenance '+pct(PROFIT_BUCKET.maintRate, 0)+' of net profit, plus the vacation bucket.</li>'+
      '<li><b>'+LABEL.finalLeft+'</b> = what is left after all of that. A minus in cash after loans is carried to the next working month.</li>'+
    '</ul></div>';
}
