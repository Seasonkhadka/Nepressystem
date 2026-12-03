/**
 * components/monthly.js — Monthly Calculation tab: the consolidated month
 * that feeds the Main Dashboard, with tie-out checks against Daily/Weekly.
 *
 * Depends on: dom-utils.js (el), format.js, copy.js, data.js (MONTH_NAMES),
 * state.js (STATE).
 */

/**
 * Small "Cash this month" card at the top of P&L. Real money only:
 * starts from money made before depreciation (no add-back step), takes out the whole
 * loan payment, recovery, monsoon, vacation + maintenance buckets. Tax is NOT deducted.
 */
function renderPlCashCard(model){
  var host = el("calc-cash");
  if (!host) return;
  var c = model.cashView;
  var a = c.buckets || {};
  var made = c.netProfit + c.depreciation;
  var cash = c.finalLeft + (a.tax || 0);
  host.innerHTML =
    '<section class="card">'+
      '<h2>Cash this month</h2>'+
      '<p class="lede">Real money only — no depreciation, and <b>tax is not deducted</b>.</p>'+
      '<div class="formula-list">'+
        formulaRow("Money made (before depreciation)", made, { signed: true, big: true, note: "sales − COGS − labor − overhead" })+
        formulaRow("− "+labelTip("loanPayment"), c.loanPayment, { less: true })+
        formulaRow("− "+labelTip("recovery"), c.recovery, { less: true })+
        formulaRow("− "+labelTip("monsoon"), c.monsoonShare, { less: true })+
        formulaRow("− Vacation bucket", a.vacation, { less: true })+
        formulaRow("− Maintenance bucket", a.maintenance, { less: true })+
        formulaRow("= Cash (tax not deducted)", cash, { signed: true, big: true, note: "tax bucket "+won(a.tax || 0)+" is still inside this" })+
      '</div>'+
    '</section>';
}

function renderMonthlyTab(model){
  renderPlCashCard(model);
  var m = model.monthly;
  var t = model.tieOut;
  var host = el("calc-monthly");
  if (!host) return;
  host.innerHTML =
    '<section class="card">'+
      '<h2>Monthly — '+MONTH_NAMES[STATE.month-1]+" "+STATE.year+'</h2>'+
      '<p class="lede">The consolidated month. Every figure on the Dashboard comes from here.</p>'+
      '<div class="formula-list">'+
        formulaRow("Total sales (POS, incl. VAT)", m.salesGross)+
        formulaRow("− "+labelTip("vat"), m.vat, { less: true })+
        formulaRow(LABEL.netSales, m.sales)+
        formulaRow("− "+labelTip("cogs"), m.cogsAmt, { less: true, note: pct(m.cogsPct)+" of net sales" })+
        formulaRow(LABEL.grossProfit, m.grossProfit, { signed: true, note: pct(m.grossMarginPct)+" margin" })+
        formulaRow("− "+LABEL.labor, m.labor, { less: true, note: pct(m.laborPct) })+
        formulaRow("− "+LABEL.overhead, m.overhead, { less: true, note: pct(m.overheadPct) })+
        formulaRow("− "+labelTip("depreciation"), m.depreciation, { less: true, note: pct(m.depreciationPct) })+
        formulaRow(LABEL.netProfit, m.netProfit, { signed: true, big: true, note: pct(m.netMarginPct)+" margin" })+
      '</div>'+
      breakEvenHtml(model.breakEven)+
      '<h3 class="labor-subhead">Where the money goes (top to bottom)</h3>'+
      cashStepsHtml(model.cashView)+
      '<div class="tie-out"><span class="check">'+(t.daysOk?"✓":"!")+'</span> Matches sum of daily rows ('+won(t.sumOfDays)+').</div>'+
      '<div class="tie-out"><span class="check">'+(t.weeksOk?"✓":"!")+'</span> Matches sum of weekly rows ('+won(t.sumOfWeeks)+').</div>'+
    '</section>';
}
