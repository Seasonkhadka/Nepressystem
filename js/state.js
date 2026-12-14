/**
 * state.js — the app's single source of truth: STATE, its defaults, and
 * persistence to localStorage.
 *
 * Ingredient shape (Meat / Groceries / Vegetables):
 *   { id, cat, name, unit, purchases: [{ id, date, place, packs, qty, unitPrice, amount }] }
 * packs = number of packets; qty = size of one pack (g, kg, L, …) — size only.
 * ₩ per pack = line total ÷ packets when packs > 0; otherwise ₩ per qty.
 * Line total auto-fills from packets × ₩/pack, or you type it yourself.
 * Lump / no-bill rows (no itemized receipt):
 *   { id, date, place, note, amount }  — you type the line total yourself.
 * Long-term assets (inventory, setup, utensils):
 *   { id, cat, rowCat, included, date, name, qty, unitPrice, amount, lifeMonths, note }
 * setupLoans: [{ id, name, principal, annualRate, termMonths, startMonth ("YYYY-MM"), termNote }]
 * setupFunding: { totalInvestedRecord }
 * setupPlan: { monthlySales, ingPctOfSales, rent, staff, utilities, otherFixed }
 * Labor shifts (variable, by day):
 *   { id, date, name, role, hours, rate, amount, paid }
 * Monthly salaries (staff paid by the month, not by the hour):
 *   { id, name, role, amount, parts: [{ id, date, amount, paid }] }
 * Overhead bills (not-fixed — electricity, water; change each month):
 *   { id, date, name, amount }
 * Fixed overhead (rent, insurance — same every month until you change it):
 *   { id, name, amount }
 * dayArchive: { "YYYY-MM": { 1:{sales...}, ... } } so changing month does not wipe other months.
 *
 * Depends on: data.js (CAT_ORDER, defaultUnit, migrateCat, ASSET_ORDER, defaultAssetLife).
 */

var nextIngId = 1;
var nextPurchaseId = 1;
var nextLumpId = 1;
var nextAssetId = 1;
var nextSetupLoanId = 1;
var nextLaborShiftId = 1;
var nextLaborSalaryId = 1;
var nextSalaryPartId = 1;
var nextOverheadBillId = 1;
var nextOverheadFixedId = 1;

function today(){ return new Date(); }

function monthKey(year, month){
  return String(year) + "-" + pad2(month);
}

function isoForMonth(year, month){
  var y = year, m = month;
  if (!y || !m){
    if (typeof STATE !== "undefined" && STATE && STATE.year){
      y = STATE.year; m = STATE.month;
    } else {
      var now = today();
      y = now.getFullYear(); m = now.getMonth()+1;
    }
  }
  var now = today();
  if (now.getFullYear() === y && now.getMonth()+1 === m) return isoToday();
  return y + "-" + pad2(m) + "-01";
}

function stashDays(year, month, days){
  if (!STATE.dayArchive || typeof STATE.dayArchive !== "object") STATE.dayArchive = {};
  STATE.dayArchive[monthKey(year, month)] = days;
}

function daysFromArchive(year, month){
  var archive = STATE.dayArchive && typeof STATE.dayArchive === "object" ? STATE.dayArchive : {};
  return normalizeDays(archive[monthKey(year, month)], year, month);
}

function daysInMonth(year, month){ return new Date(year, month, 0).getDate(); }

function asArray(v){
  if (Array.isArray(v)) return v.filter(function(x){ return x != null; });
  if (!v || typeof v !== "object") return [];
  return Object.keys(v).sort(function(a,b){ return Number(a) - Number(b); }).map(function(k){ return v[k]; }).filter(function(x){ return x != null; });
}

function normalizeDays(days, year, month){
  var src = days && typeof days === "object" ? days : {};
  var n = daysInMonth(year, month);
  var out = {};
  for (var d=1; d<=n; d++){
    var rec = src[d] || src[String(d)];
    out[d] = rec && typeof rec === "object"
      ? {
          vacation: !!rec.vacation,
          closed: !!rec.closed,
          sales: Number(rec.sales)||0,
          cogsPct: Number(rec.cogsPct)||0,
          labor: Number(rec.labor)||0,
          cash: Number(rec.cash)||0
        }
      : { vacation:false, closed:false, sales:0, cogsPct:0, labor:0, cash:0 };
  }
  return out;
}

function blankPurchase(){
  return { id: nextPurchaseId++, date: isoForMonth(), place: "", packs: 0, qty: 0, unitPrice: 0, amount: 0 };
}

function niceNum(v){
  v = Number(v);
  if (!isFinite(v) || v === 0) return 0;
  return Math.round(v * 10000) / 10000;
}

function purchaseQty(p){
  var qty = Number(p && p.qty) || 0;
  var packs = Number(p && p.packs) || 0;
  return packs > 0 ? packs * qty : qty;
}

function purchasePriceCount(p){
  var packs = Number(p && p.packs) || 0;
  if (packs > 0) return packs;
  return Number(p && p.qty) || 0;
}

function purchaseMeasure(p){
  var weight = purchaseQty(p);
  if (weight > 0) return weight;
  return purchasePriceCount(p);
}

function applyPurchaseField(pur, field, raw){
  if (field === "date" || field === "place"){
    pur[field] = raw;
    return;
  }
  var n = parseFloat(raw) || 0;
  if (field === "packs"){
    pur.packs = n;
  } else if (field === "qty"){
    pur.qty = n;
    if ((Number(pur.packs)||0) > 0) return;
  } else if (field === "unitPrice"){
    pur.unitPrice = n;
    var q = purchasePriceCount(pur);
    if (q > 0) pur.amount = niceNum(q * n);
    return;
  } else if (field === "amount"){
    pur.amount = n;
    var q = purchasePriceCount(pur);
    if (q > 0) pur.unitPrice = niceNum(n / q);
    return;
  } else {
    return;
  }
  var q = purchasePriceCount(pur);
  if ((Number(pur.unitPrice)||0) > 0){
    pur.amount = niceNum(q * Number(pur.unitPrice));
  } else if (q > 0 && (Number(pur.amount)||0) > 0){
    pur.unitPrice = niceNum(Number(pur.amount) / q);
  }
}

function blankIngredient(cat){
  return { id: nextIngId++, cat: cat, name: "", unit: defaultUnit(cat), purchases: [blankPurchase()] };
}

function blankLump(){
  return { id: nextLumpId++, date: isoForMonth(), place: "", note: "", amount: 0 };
}

function defaultAssetRowCat(sectionCat){
  if (sectionCat === "inventory") return "opening";
  return "equipment";
}

function inferAssetRowCategory(name, sectionCat){
  var raw = String(name || "");
  var n = raw.toLowerCase();
  if (/wholesalemart|wholesale|startup\s*cost|packaging|\bpaper\b|cups|gas canister|opening stock|consumable/i.test(raw)) return "opening";
  if (/damoha|contractor|fit-out|fitout/i.test(n)) return "contractor";
  if (/deposite|deposit|보증|deposito/i.test(n) && !/equipment|fit-out/i.test(n)) return "deposit";
  if (/bankcashexchange|cash float|cash exchange/i.test(n)) return "cashfloat";
  if (sectionCat === "inventory") return "opening";
  return "equipment";
}

function defaultSpreadLife(sectionCat, rowCat){
  return defaultAssetLife(sectionCat === "utensil" ? "utensil" : "setup");
}

function autoTuneAsset(a){
  if (!a || !assetHasData(a)) return;
  var cat = a.cat === "gas" ? "setup" : a.cat;
  if (!a.rowCatManual) a.rowCat = inferAssetRowCategory(a.name, cat);
  if (assetRowSpreads(a.rowCat)){
    var life = Number(a.lifeMonths) || 0;
    if (!life) a.lifeMonths = defaultSpreadLife(cat, a.rowCat);
  }
}

function assetRowSpreads(rowCat){
  var m = ASSET_ROW_CAT[rowCat];
  return !!(m && m.spread);
}

function blankAsset(cat){
  cat = cat === "gas" ? "setup" : (cat || "inventory");
  return {
    id: nextAssetId++,
    cat: cat,
    rowCat: defaultAssetRowCat(cat),
    rowCatManual: false,
    included: true,
    date: isoToday(),
    name: "",
    qty: 0,
    unitPrice: 0,
    amount: 0,
    lifeMonths: defaultAssetLife(cat),
    note: ""
  };
}

function assetHasData(a){
  if (!a) return false;
  if (String(a.name || "").trim()) return true;
  return (Number(a.qty)||0) > 0 || (Number(a.unitPrice)||0) > 0 || (Number(a.amount)||0) > 0;
}

function compactAssets(list){
  var kept = [];
  ASSET_SECTION_ORDER.forEach(function(cat){
    var items = list.filter(function(a){
      var c = a.cat === "gas" ? "setup" : a.cat;
      return c === cat;
    });
    var filled = items.filter(assetHasData);
    if (filled.length) kept = kept.concat(filled);
    else kept.push(blankAsset(cat));
  });
  return kept;
}

/** "YYYY-MM" for a loan's first payment month; defaults to the opening month. */
function normalizeLoanStartMonth(v){
  var m = /^(\d{4})-(\d{1,2})/.exec(String(v || ""));
  if (!m) return OPENING_DATE.slice(0, 7);
  return m[1] + "-" + pad2(Number(m[2]));
}

function blankSetupLoan(seed){
  seed = seed || {};
  return {
    id: nextSetupLoanId++,
    name: seed.name || "Loan",
    principal: Number(seed.principal) || 0,
    annualRate: Number(seed.annualRate) || 0,
    termMonths: Number(seed.termMonths) || DEFAULT_LOAN_TERM,
    startMonth: normalizeLoanStartMonth(seed.startMonth),
    termNote: seed.termNote || "assumed term"
  };
}

function migrateSetupLoans(list){
  var src = asArray(list);
  if (!src.length){
    return SETUP_LOAN_DEFAULTS.map(function(d){ return blankSetupLoan(d); });
  }
  return src.map(function(l){
    if (!l || typeof l !== "object") return blankSetupLoan();
    return {
      id: l.id || nextSetupLoanId++,
      name: l.name || "Loan",
      principal: Number(l.principal) || 0,
      annualRate: Number(l.annualRate) || 0,
      termMonths: Number(l.termMonths) || DEFAULT_LOAN_TERM,
      /* Migration (v67): loans saved before startMonth existed start at the opening month. */
      startMonth: normalizeLoanStartMonth(l.startMonth),
      termNote: l.termNote || "assumed term"
    };
  });
}

function migrateSetupPlan(p){
  p = p && typeof p === "object" ? p : {};
  var d = SETUP_PLAN_DEFAULT;
  return {
    monthlySales: Number(p.monthlySales) || d.monthlySales,
    ingPctOfSales: Number(p.ingPctOfSales) || d.ingPctOfSales,
    rent: Number(p.rent) || d.rent,
    staff: Number(p.staff) || d.staff,
    utilities: Number(p.utilities) || d.utilities,
    otherFixed: Number(p.otherFixed) || d.otherFixed
  };
}

function applyAssetField(a, field, raw){
  if (field === "included"){
    a.included = raw === true || raw === "yes" || raw === "on" || raw === "1";
    return;
  }
  if (field === "rowCat"){
    a.rowCat = raw;
    a.rowCatManual = true;
    autoTuneAsset(a);
    return;
  }
  if (field === "date" || field === "note"){
    a[field] = raw;
    return;
  }
  if (field === "name"){
    a.name = raw;
    if (!a.rowCatManual) autoTuneAsset(a);
    return;
  }
  var n = parseFloat(raw) || 0;
  if (field === "lifeMonths"){
    a.lifeMonths = n < 0 ? 0 : n;
    return;
  }
  if (field === "qty"){
    a.qty = n;
    if ((Number(a.unitPrice)||0) > 0){
      a.amount = niceNum(n * Number(a.unitPrice));
    } else if (n > 0 && (Number(a.amount)||0) > 0){
      a.unitPrice = niceNum(Number(a.amount) / n);
    }
    return;
  }
  if (field === "unitPrice"){
    a.unitPrice = n;
    var qty = Number(a.qty)||0;
    if (qty > 0) a.amount = niceNum(qty * n);
    return;
  }
  if (field === "amount"){
    a.amount = n;
    var qty = Number(a.qty)||0;
    if (qty > 0) a.unitPrice = niceNum(n / qty);
    autoTuneAsset(a);
  }
}

function migrateAsset(a){
  if (!a || typeof a !== "object") return blankAsset("inventory");
  var cat = ASSET_ORDER.indexOf(a.cat) > -1 ? a.cat : "inventory";
  if (cat === "gas") cat = "setup";
  var name = a.name || "";
  var rowCat = a.rowCat && ASSET_ROW_CAT[a.rowCat] ? a.rowCat : inferAssetRowCategory(name, cat);
  var rowCatManual = !!a.rowCatManual;
  var qty = Number(a.qty) || 0;
  var unitPrice = Number(a.unitPrice);
  var amount = Number(a.amount);
  if (!isFinite(unitPrice) || unitPrice < 0) unitPrice = 0;
  if (!isFinite(amount) || amount < 0) amount = 0;
  if (!amount && qty && unitPrice) amount = qty * unitPrice;
  if (!unitPrice && qty && amount) unitPrice = amount / qty;
  var life = Number(a.lifeMonths);
  if (!isFinite(life) || life < 0) life = defaultAssetLife(cat === "inventory" ? "inventory" : "setup");
  var out = {
    id: a.id || nextAssetId++,
    cat: cat,
    rowCat: rowCat,
    rowCatManual: rowCatManual,
    included: a.included !== false,
    date: a.date || isoToday(),
    name: name,
    qty: qty,
    unitPrice: niceNum(unitPrice),
    amount: niceNum(amount),
    lifeMonths: life,
    note: a.note || ""
  };
  autoTuneAsset(out);
  return out;
}

function migrateSetupFunding(f){
  f = f && typeof f === "object" ? f : {};
  var n = Number(f.totalInvestedRecord);
  var manual = !!f.recordManual;
  return {
    totalInvestedRecord: manual
      ? (isFinite(n) ? n : 0)
      : (isFinite(n) && n > 0 ? n : SETUP_FUNDING_DEFAULT.totalInvestedRecord),
    recordManual: manual
  };
}

function blankLaborShift(){
  return { id: nextLaborShiftId++, date: isoForMonth(), name: "", role: "", hours: 0, rate: 0, amount: 0, paid: false };
}

function blankLaborSalary(){
  return { id: nextLaborSalaryId++, name: "", role: "", amount: 0, parts: [] };
}

function blankSalaryPart(){
  return { id: nextSalaryPartId++, date: isoForMonth(), amount: 0, paid: false };
}

function laborShiftHasData(s){
  if (!s) return false;
  if (String(s.name || "").trim() || String(s.role || "").trim()) return true;
  return (Number(s.hours)||0) > 0 || (Number(s.rate)||0) > 0 || (Number(s.amount)||0) > 0;
}

function laborSalaryHasData(s){
  if (!s) return false;
  return String(s.name || "").trim() || String(s.role || "").trim() || (Number(s.amount)||0) > 0;
}

function applyLaborShiftField(s, field, raw){
  if (field === "paid"){
    s.paid = raw === "yes" || raw === true;
    return;
  }
  if (field === "date"){
    s.date = laborDateFromMonthInput(raw) || isoForMonth();
    return;
  }
  if (field === "name" || field === "role"){
    s[field] = raw;
    return;
  }
  var n = parseFloat(raw) || 0;
  if (field === "hours"){
    s.hours = n;
    if ((Number(s.rate)||0) > 0) s.amount = niceNum(n * Number(s.rate));
    else if (n > 0 && (Number(s.amount)||0) > 0) s.rate = niceNum(Number(s.amount) / n);
    return;
  }
  if (field === "rate"){
    s.rate = n;
    var hours = Number(s.hours)||0;
    if (hours > 0) s.amount = niceNum(hours * n);
    return;
  }
  if (field === "amount"){
    s.amount = n;
    var hours = Number(s.hours)||0;
    if (hours > 0) s.rate = niceNum(n / hours);
  }
}

function laborShiftTotal(s){
  return lineTotal({ amount: s.amount, qty: s.hours, unitPrice: s.rate });
}

function migrateLaborShift(s){
  if (!s || typeof s !== "object") return blankLaborShift();
  var hours = Number(s.hours) || 0;
  var rate = Number(s.rate);
  var amount = Number(s.amount);
  if (!isFinite(rate) || rate < 0) rate = 0;
  if (!isFinite(amount) || amount < 0) amount = 0;
  if (!amount && hours && rate) amount = hours * rate;
  if (!rate && hours && amount) rate = amount / hours;
  return {
    id: s.id || nextLaborShiftId++,
    date: s.date || isoToday(),
    name: s.name || "",
    role: s.role || "",
    hours: hours,
    rate: niceNum(rate),
    amount: niceNum(amount),
    paid: !!s.paid
  };
}

function migrateSalaryPart(p){
  if (!p || typeof p !== "object") return blankSalaryPart();
  return {
    id: p.id || nextSalaryPartId++,
    date: p.date || isoForMonth(),
    amount: Number(p.amount) || 0,
    paid: !!p.paid
  };
}

function migrateLaborSalary(s){
  if (!s || typeof s !== "object") return blankLaborSalary();
  return {
    id: s.id || nextLaborSalaryId++,
    name: s.name || "",
    role: s.role || "",
    amount: Number(s.amount) || 0,
    parts: asArray(s.parts).map(migrateSalaryPart)
  };
}

function salaryPartHasData(p){
  if (!p) return false;
  return (Number(p.amount)||0) > 0 || !!String(p.date||"").trim();
}

function findSalaryPart(salary, partId){
  if (!salary || !salary.parts) return null;
  return salary.parts.find(function(p){ return p.id === partId; });
}

function compactLaborShifts(list){
  var filled = asArray(list).filter(laborShiftHasData);
  return filled.length ? filled : [blankLaborShift()];
}

function compactLaborSalaries(list){
  var filled = asArray(list).filter(laborSalaryHasData);
  return filled.length ? filled : [blankLaborSalary()];
}

function blankOverheadBill(){
  return { id: nextOverheadBillId++, date: isoForMonth(), name: "", amount: 0 };
}

function overheadBillHasData(b){
  if (!b) return false;
  return String(b.name || "").trim() || (Number(b.amount)||0) > 0;
}

function migrateOverheadBill(b){
  if (!b || typeof b !== "object") return blankOverheadBill();
  return {
    id: b.id || nextOverheadBillId++,
    date: b.date || isoForMonth(),
    name: b.name || "",
    amount: Number(b.amount) || 0
  };
}

function compactOverheadBills(list){
  var filled = asArray(list).filter(overheadBillHasData);
  return filled.length ? filled : [blankOverheadBill()];
}

function blankOverheadFixed(){
  return { id: nextOverheadFixedId++, name: "", amount: 0 };
}

function overheadFixedHasData(b){
  if (!b) return false;
  return String(b.name || "").trim() || (Number(b.amount)||0) > 0;
}

function migrateOverheadFixed(b){
  if (!b || typeof b !== "object") return blankOverheadFixed();
  return {
    id: b.id || nextOverheadFixedId++,
    name: b.name || "",
    amount: Number(b.amount) || 0
  };
}

function overheadFixedNameKey(name){
  return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function seedDefaultOverheadFixed(){
  return DEFAULT_OVERHEAD_FIXED.map(function(d){
    var b = blankOverheadFixed();
    b.name = d.name;
    b.amount = d.amount;
    return b;
  });
}

function ensureDefaultFixedTemplate(list){
  list = asArray(list).map(migrateOverheadFixed);
  if (!list.some(overheadFixedHasData)) return seedDefaultOverheadFixed();
  DEFAULT_OVERHEAD_FIXED.forEach(function(d){
    var key = overheadFixedNameKey(d.name);
    var found = list.some(function(b){ return overheadFixedNameKey(b.name) === key; });
    if (!found){
      var b = blankOverheadFixed();
      b.name = d.name;
      b.amount = d.amount;
      list.push(b);
    }
  });
  return list.filter(overheadFixedHasData);
}

function cloneFixedOverheadList(list){
  return asArray(list).map(function(b){
    return migrateOverheadFixed({ id: b.id, name: b.name, amount: b.amount });
  });
}

function fixedOverheadFromTemplate(defaults){
  var tmpl = ensureDefaultFixedTemplate(defaults || (STATE && STATE.overheadFixedDefaults) || seedDefaultOverheadFixed());
  return tmpl.map(function(b){
    var row = blankOverheadFixed();
    row.name = b.name;
    row.amount = b.amount;
    return row;
  });
}

function migrateFixedOverheadArchive(arch){
  if (!arch || typeof arch !== "object") return {};
  var out = {};
  Object.keys(arch).forEach(function(k){
    out[k] = asArray(arch[k]).map(migrateOverheadFixed);
  });
  return out;
}

function stashFixedOverhead(year, month){
  if (!STATE) return;
  if (!STATE.overheadFixedArchive) STATE.overheadFixedArchive = {};
  var filled = asArray(STATE.overheadFixedItems).filter(overheadFixedHasData);
  STATE.overheadFixedArchive[monthKey(year, month)] = cloneFixedOverheadList(filled);
}

function loadFixedOverheadForMonth(year, month){
  if (!STATE) return;
  if (!STATE.overheadFixedArchive) STATE.overheadFixedArchive = {};
  var key = monthKey(year, month);
  if (Object.prototype.hasOwnProperty.call(STATE.overheadFixedArchive, key)){
    var arch = cloneFixedOverheadList(STATE.overheadFixedArchive[key]);
    STATE.overheadFixedItems = arch.length ? arch : [blankOverheadFixed()];
    return;
  }
  STATE.overheadFixedItems = fixedOverheadFromTemplate();
}

function markFixedOverheadTouched(){
  if (STATE) STATE._fixedOverheadTouched = true;
}

/** Not-fixed % of sales for one calendar month (falls back to legacy global rate). */
function overheadVarRateForMonth(year, month){
  var rates = (typeof STATE !== "undefined" && STATE && STATE.overheadVariableRates && typeof STATE.overheadVariableRates === "object")
    ? STATE.overheadVariableRates : {};
  var key = monthKey(year, month);
  if (Object.prototype.hasOwnProperty.call(rates, key)) return Number(rates[key]) || 0;
  return Number(typeof STATE !== "undefined" && STATE ? STATE.overheadVariableRate : 0) || 0;
}

function setOverheadVarRateForMonth(year, month, rate){
  if (!STATE) return;
  if (!STATE.overheadVariableRates || typeof STATE.overheadVariableRates !== "object") STATE.overheadVariableRates = {};
  STATE.overheadVariableRates[monthKey(year, month)] = Number(rate) || 0;
}

function migrateOverheadVariableRates(map){
  if (!map || typeof map !== "object") return {};
  var out = {};
  Object.keys(map).forEach(function(k){
    var parts = String(k).split("-");
    var y = Number(parts[0]), m = Number(parts[1]);
    if (!y || !m || m < 1 || m > 12) return;
    out[monthKey(y, m)] = Number(map[k]) || 0;
  });
  return out;
}

function compactOverheadFixed(list){
  var filled = asArray(list).filter(overheadFixedHasData);
  return filled.length ? filled : [blankOverheadFixed()];
}

function migrateLump(p){
  if (!p || typeof p !== "object") return blankLump();
  return {
    id: p.id || nextLumpId++,
    date: p.date || isoToday(),
    place: p.place || "",
    note: p.note || "",
    amount: Number(p.amount) || 0
  };
}

function ingredientHasData(i){
  if (!i) return false;
  if (String(i.name || "").trim()) return true;
  return (i.purchases || []).some(function(p){
    return String(p.place || "").trim() || (Number(p.qty)||0) > 0 || (Number(p.packs)||0) > 0 || (Number(p.unitPrice)||0) > 0 || (Number(p.amount)||0) > 0;
  });
}

function compactIngredients(list){
  var kept = [];
  CAT_ORDER.forEach(function(cat){
    var items = list.filter(function(i){ return i.cat === cat; });
    var filled = items.filter(ingredientHasData);
    if (filled.length) kept = kept.concat(filled);
    else kept.push(blankIngredient(cat));
  });
  return kept;
}

function migratePurchase(p){
  if (!p || typeof p !== "object") return blankPurchase();
  var qty = Number(p.qty) || 0;
  var packs = Number(p.packs) || 0;
  var unitPrice = Number(p.unitPrice);
  var amount = Number(p.amount);
  if (!isFinite(unitPrice) || unitPrice < 0){
    var total = Number(p.total) || 0;
    unitPrice = qty > 0 ? total / qty : 0;
  }
  if (!isFinite(amount) || amount < 0) amount = 0;
  var priceCount = packs > 0 ? packs : qty;
  var weight = packs > 0 && qty > 0 ? packs * qty : qty;
  if (packs > 0 && amount > 0 && weight > 0){
    var perPack = amount / packs;
    var perWeight = amount / weight;
    if (Math.abs(perPack - perWeight) > 0.05){
      var up = Number(unitPrice) || 0;
      if (Math.abs(up - perWeight) <= Math.abs(up - perPack) + 0.0001){
        unitPrice = perPack;
      }
    }
  }
  if (!amount && priceCount && unitPrice) amount = priceCount * unitPrice;
  if (!unitPrice && priceCount && amount) unitPrice = amount / priceCount;
  return {
    id: p.id || nextPurchaseId++,
    date: p.date || isoToday(),
    place: p.place || "",
    packs: packs,
    qty: qty,
    unitPrice: niceNum(unitPrice),
    amount: niceNum(amount)
  };
}

function migrateIngredient(i){
  if (!i) return blankIngredient("veg");
  var unit = i.unit || defaultUnit(i.cat);
  var purchases;
  if (Array.isArray(i.purchases) && i.purchases.length){
    purchases = i.purchases.map(migratePurchase);
  } else if (i.purchases && typeof i.purchases === "object"){
    purchases = asArray(i.purchases).map(migratePurchase);
    if (!purchases.length) purchases = [blankPurchase()];
  } else {
    var amount = Number(i.amount) || 0;
    purchases = amount > 0
      ? [{ id: nextPurchaseId++, date: isoToday(), place: "", packs: 0, qty: 1, unitPrice: amount, amount: amount }]
      : [blankPurchase()];
  }
  return { id: i.id || nextIngId++, cat: migrateCat(i.cat), name: i.name || "", unit: unit, purchases: purchases };
}

function blankDaysForMonth(year, month){
  var n = daysInMonth(year, month);
  var days = {};
  for (var d=1; d<=n; d++){
    days[d] = { vacation:false, closed:false, sales:0, cogsPct:0, labor:0 };
  }
  return days;
}

function defaultState(){
  var t = today();
  var year = t.getFullYear(), month = t.getMonth()+1;
  return {
    meta: { name:"", subtitle:"" },
    year: year, month: month,
    overheadFixedMonthly: 0,
    overheadVariableRate: 0,
    overheadVariableRates: {},
    ingredients: CAT_ORDER.map(function(c){ return blankIngredient(c); }),
    lumps: [blankLump()],
    assets: ASSET_SECTION_ORDER.map(function(c){ return blankAsset(c); }),
    setupLoans: SETUP_LOAN_DEFAULTS.map(function(d){ return blankSetupLoan(d); }),
    setupFunding: migrateSetupFunding(null),
    setupPlan: migrateSetupPlan(null),
    laborShifts: [blankLaborShift()],
    laborSalaries: [blankLaborSalary()],
    overheadBills: [blankOverheadBill()],
    overheadFixedDefaults: seedDefaultOverheadFixed(),
    overheadFixedArchive: {},
    overheadFixedItems: seedDefaultOverheadFixed(),
    dayArchive: {},
    days: blankDaysForMonth(year, month),
    vacationSchedule: defaultVacationSchedule(),
    vacationYearDates: {}
  };
}

function normalizeParsedState(parsed){
  if (!parsed || typeof parsed !== "object") return defaultState();
  var year = Number(parsed.year) || today().getFullYear();
  var month = Number(parsed.month) || (today().getMonth()+1);
  parsed.year = year;
  parsed.month = month;
  parsed.days = normalizeDays(parsed.days, year, month);
  var list = asArray(parsed.ingredients);
  var maxIng = 0, maxPur = 0;
  list.forEach(function(i){
    if (i && i.id > maxIng) maxIng = i.id;
  });
  nextIngId = maxIng + 1;
  parsed.ingredients = compactIngredients(list.map(migrateIngredient));
  parsed.ingredients.forEach(function(i){
    if (i && i.id > maxIng) maxIng = i.id;
    (i.purchases || []).forEach(function(p){ if (p && p.id > maxPur) maxPur = p.id; });
  });
  nextIngId = maxIng + 1;
  nextPurchaseId = maxPur + 1;
  var maxLump = 0;
  var lumps = asArray(parsed.lumps).map(migrateLump);
  lumps.forEach(function(p){ if (p && p.id > maxLump) maxLump = p.id; });
  nextLumpId = maxLump + 1;
  parsed.lumps = lumps.length ? lumps : [blankLump()];
  var maxAsset = 0;
  var assets = asArray(parsed.assets).map(migrateAsset);
  assets.forEach(function(a){ if (a && a.id > maxAsset) maxAsset = a.id; });
  nextAssetId = maxAsset + 1;
  parsed.assets = compactAssets(assets);
  parsed.assets.forEach(function(a){ if (a && a.id > maxAsset) maxAsset = a.id; });
  nextAssetId = maxAsset + 1;
  var maxLoan = 0;
  parsed.setupLoans = migrateSetupLoans(parsed.setupLoans);
  parsed.setupLoans.forEach(function(l){ if (l && l.id > maxLoan) maxLoan = l.id; });
  nextSetupLoanId = maxLoan + 1;
  parsed.setupFunding = migrateSetupFunding(parsed.setupFunding);
  parsed.setupPlan = migrateSetupPlan(parsed.setupPlan);
  var maxShift = 0, maxSalary = 0, maxPart = 0;
  var shifts = asArray(parsed.laborShifts).map(migrateLaborShift);
  shifts.forEach(function(s){ if (s && s.id > maxShift) maxShift = s.id; });
  nextLaborShiftId = maxShift + 1;
  parsed.laborShifts = compactLaborShifts(shifts);
  parsed.laborShifts.forEach(function(s){ if (s && s.id > maxShift) maxShift = s.id; });
  nextLaborShiftId = maxShift + 1;
  var salaries = asArray(parsed.laborSalaries).map(migrateLaborSalary);
  salaries.forEach(function(s){
    if (s && s.id > maxSalary) maxSalary = s.id;
    asArray(s.parts).forEach(function(p){ if (p && p.id > maxPart) maxPart = p.id; });
  });
  nextLaborSalaryId = maxSalary + 1;
  nextSalaryPartId = maxPart + 1;
  parsed.laborSalaries = compactLaborSalaries(salaries);
  parsed.laborSalaries.forEach(function(s){
    if (s && s.id > maxSalary) maxSalary = s.id;
    asArray(s.parts).forEach(function(p){ if (p && p.id > maxPart) maxPart = p.id; });
  });
  nextLaborSalaryId = maxSalary + 1;
  nextSalaryPartId = maxPart + 1;
  var maxBill = 0;
  var bills = asArray(parsed.overheadBills).map(migrateOverheadBill);
  bills.forEach(function(b){ if (b && b.id > maxBill) maxBill = b.id; });
  nextOverheadBillId = maxBill + 1;
  parsed.overheadBills = compactOverheadBills(bills);
  parsed.overheadBills.forEach(function(b){ if (b && b.id > maxBill) maxBill = b.id; });
  nextOverheadBillId = maxBill + 1;
  if (!parsed.overheadFixedArchive || typeof parsed.overheadFixedArchive !== "object") parsed.overheadFixedArchive = {};
  parsed.overheadFixedArchive = migrateFixedOverheadArchive(parsed.overheadFixedArchive);
  var tmplSeed = asArray(parsed.overheadFixedDefaults).length
    ? parsed.overheadFixedDefaults
    : asArray(parsed.overheadFixedItems);
  parsed.overheadFixedDefaults = ensureDefaultFixedTemplate(tmplSeed.map(migrateOverheadFixed));
  var curFixedKey = monthKey(year, month);
  var legacyFixed = asArray(parsed.overheadFixedItems).map(migrateOverheadFixed);
  if (legacyFixed.some(overheadFixedHasData) && !Object.prototype.hasOwnProperty.call(parsed.overheadFixedArchive, curFixedKey)){
    parsed.overheadFixedArchive[curFixedKey] = cloneFixedOverheadList(legacyFixed.filter(overheadFixedHasData));
  }
  var maxFix = 0;
  parsed.overheadFixedDefaults.forEach(function(b){ if (b && b.id > maxFix) maxFix = b.id; });
  Object.keys(parsed.overheadFixedArchive).forEach(function(k){
    asArray(parsed.overheadFixedArchive[k]).forEach(function(b){ if (b && b.id > maxFix) maxFix = b.id; });
  });
  nextOverheadFixedId = maxFix + 1;
  if (Object.prototype.hasOwnProperty.call(parsed.overheadFixedArchive, curFixedKey)){
    var arch = cloneFixedOverheadList(parsed.overheadFixedArchive[curFixedKey]);
    parsed.overheadFixedItems = arch.length ? arch : [blankOverheadFixed()];
  } else {
    parsed.overheadFixedItems = fixedOverheadFromTemplate(parsed.overheadFixedDefaults);
  }
  parsed.overheadFixedItems.forEach(function(b){ if (b && b.id > maxFix) maxFix = b.id; });
  nextOverheadFixedId = maxFix + 1;
  if (!parsed.meta) parsed.meta = { name:"", subtitle:"" };
  parsed.vacationSchedule = migrateVacationSchedule(parsed.vacationSchedule);
  if (!parsed.vacationYearDates || typeof parsed.vacationYearDates !== "object") parsed.vacationYearDates = {};
  parsed.overheadFixedMonthly = Number(parsed.overheadFixedMonthly)||0;
  parsed.overheadVariableRate = Number(parsed.overheadVariableRate)||0;
  parsed.overheadVariableRates = migrateOverheadVariableRates(parsed.overheadVariableRates);
  if (!parsed.dayArchive || typeof parsed.dayArchive !== "object") parsed.dayArchive = {};
  Object.keys(parsed.dayArchive).forEach(function(k){
    var parts = String(k).split("-");
    var y = Number(parts[0]), m = Number(parts[1]);
    if (y && m) parsed.dayArchive[k] = normalizeDays(parsed.dayArchive[k], y, m);
  });
  return syncDaysForViewMonth(parsed);
}

function totalSalesInDays(days){
  if (!days || typeof days !== "object") return 0;
  var t = 0;
  Object.keys(days).forEach(function(k){
    var d = days[k];
    if (d) t += (Number(d.sales) || 0) + (Number(d.cash) || 0);
  });
  return t;
}

function pickDaysForMonth(archived, root, year, month){
  var a = archived ? normalizeDays(archived, year, month) : null;
  var r = root ? normalizeDays(root, year, month) : null;
  if (a && r){
    var sa = totalSalesInDays(a), sr = totalSalesInDays(r);
    if (sr > sa) return r;
    if (sa > sr) return a;
    return a;
  }
  return a || r || {};
}

/** Daily rows for the month shown in the picker — prefer the copy that has sales. */
function syncDaysForViewMonth(parsed){
  if (!parsed.dayArchive || typeof parsed.dayArchive !== "object") parsed.dayArchive = {};
  var y = Number(parsed.year) || today().getFullYear();
  var m = Number(parsed.month) || (today().getMonth() + 1);
  parsed.year = y;
  parsed.month = m;
  var mk = monthKey(y, m);
  parsed.days = normalizeDays(pickDaysForMonth(parsed.dayArchive[mk], parsed.days, y, m), y, m);
  parsed.dayArchive[mk] = parsed.days;
  return parsed;
}

/** On open, show today’s calendar month and load that month’s saved daily sales. */
function openToCalendarMonth(parsed){
  var now = today();
  var cy = now.getFullYear(), cm = now.getMonth() + 1;
  if (!parsed.dayArchive || typeof parsed.dayArchive !== "object") parsed.dayArchive = {};
  if (parsed.year !== cy || parsed.month !== cm){
    parsed.dayArchive[monthKey(parsed.year, parsed.month)] = normalizeDays(parsed.days, parsed.year, parsed.month);
    parsed.year = cy;
    parsed.month = cm;
    parsed.days = null;
  }
  return syncDaysForViewMonth(parsed);
}

function loadState(){
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return openToCalendarMonth(normalizeParsedState(JSON.parse(raw)));
  } catch(e){ return defaultState(); }
}

function replaceState(parsed){
  STATE = syncDaysForViewMonth(normalizeParsedState(parsed));
}

function stateHasUserData(s){
  s = s || STATE;
  if (!s) return false;
  if (s.meta && String(s.meta.name || "").trim()) return true;
  if (s.meta && String(s.meta.subtitle || "").trim()) return true;
  if ((Number(s.overheadFixedMonthly) || 0) > 0) return true;
  if ((Number(s.overheadVariableRate) || 0) > 0) return true;
  if (s.overheadVariableRates && typeof s.overheadVariableRates === "object"){
    if (Object.keys(s.overheadVariableRates).some(function(k){ return (Number(s.overheadVariableRates[k]) || 0) > 0; })) return true;
  }
  if (asArray(s.ingredients).some(function(i){
    if (!i) return false;
    if (String(i.name || "").trim()) return true;
    return asArray(i.purchases).some(function(p){
      if (!p) return false;
      return String(p.place || "").trim() || (Number(p.qty)||0) > 0 || (Number(p.packs)||0) > 0 || (Number(p.unitPrice)||0) > 0 || (Number(p.amount)||0) > 0;
    });
  })) return true;
  if (asArray(s.lumps).some(function(p){
    if (!p) return false;
    return String(p.place || "").trim() || String(p.note || "").trim() || (Number(p.amount)||0) > 0;
  })) return true;
  if (asArray(s.assets).some(assetHasData)) return true;
  if (asArray(s.laborShifts).some(laborShiftHasData)) return true;
  if (asArray(s.laborSalaries).some(laborSalaryHasData)) return true;
  if (asArray(s.overheadBills).some(overheadBillHasData)) return true;
  if (asArray(s.overheadFixedItems).some(overheadFixedHasData)) return true;
  if (s.overheadFixedArchive && typeof s.overheadFixedArchive === "object"){
    if (Object.keys(s.overheadFixedArchive).some(function(k){
      return asArray(s.overheadFixedArchive[k]).some(overheadFixedHasData);
    })) return true;
  }
  if (s.days){
    var keys = Object.keys(s.days);
    for (var i = 0; i < keys.length; i++){
      var d = s.days[keys[i]];
      if (!d) continue;
      if (d.vacation) return true;
      if ((Number(d.sales) || 0) > 0 || (Number(d.cash) || 0) > 0 || (Number(d.labor) || 0) > 0 || (Number(d.cogsPct) || 0) > 0) return true;
    }
  }
  if (s.dayArchive && typeof s.dayArchive === "object"){
    var monthKeys = Object.keys(s.dayArchive);
    for (var a = 0; a < monthKeys.length; a++){
      var monthDays = s.dayArchive[monthKeys[a]];
      if (!monthDays) continue;
      var dayKeys = Object.keys(monthDays);
      for (var b = 0; b < dayKeys.length; b++){
        var rec = monthDays[dayKeys[b]];
        if (!rec) continue;
        if (rec.vacation) return true;
        if ((Number(rec.sales) || 0) > 0 || (Number(rec.cash) || 0) > 0 || (Number(rec.labor) || 0) > 0 || (Number(rec.cogsPct) || 0) > 0) return true;
      }
    }
  }
  return false;
}

function statesDiffer(a, b){
  try { return JSON.stringify(a) !== JSON.stringify(b); } catch(e){ return true; }
}

function saveState(){
  if (STATE && STATE.year && STATE.days) stashDays(STATE.year, STATE.month, STATE.days);
  if (STATE && STATE._fixedOverheadTouched){
    stashFixedOverhead(STATE.year, STATE.month);
    STATE._fixedOverheadTouched = false;
  }
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(STATE)); } catch(e){}
  if (typeof scheduleCloudSave === "function") scheduleCloudSave();
}

var STATE = loadState();
