/* ============================ Helpers ============================ */
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = (el, on = true) => el.classList.toggle('hidden', !on);

const S = { token: null, user: null, cards: [], seq: 0, rows: [], chart: null, scanTarget: null, reader: null };
const DEFAULT_MIN_PH = 2;      // photos needed when Photos is required and the admin set no minimum
const MAX_PHOTOS = 10;
const MAX_VIDEOS = 2, MAX_VIDEO_MB = 15;
const MAX_MERCHANTS = 10;
/* Categories and activities come from the server (admin can edit them); this is the starting set / offline fallback. */
const DEFAULT_CATALOG = [
  { name: 'QR', code: 'QR', tid: false, subs: [{ n: 'Installation', code: 'I' }, { n: 'Refreshment', code: 'G' }, { n: 'Market Coverage', code: 'MC' }, { n: 'Night Business', code: 'NB' }, { n: 'Public Holiday', code: 'PH' }], acts: [{ n: 'Refreshment' }, { n: 'Installation', inst: true }] },
  { name: 'POS', code: 'POS', tid: true, acts: [
    { n: 'Maintenance', contact: true }, { n: 'Fixed Issue', contact: true }, { n: 'New Install', inst: true, contact: true, bizinfo: true },
    { n: 'Paper Roll' }, { n: 'Battery Replacement', contact: true }, { n: 'Replace', contact: true, replace: true },
    { n: 'Item Removal' }, { n: 'Deployment' }, { n: 'Refreshment Training' }] },
  { name: 'SB', code: 'SB', tid: true, acts: [
    { n: 'Maintenance', contact: true }, { n: 'Fixed Issue', contact: true }, { n: 'Battery Replacement', contact: true },
    { n: 'New Install', inst: true, contact: true }, { n: 'Replace', contact: true, replace: true }] },
  { name: 'Payway Inspection', code: 'PAYWAY', tid: false, acts: [{ n: 'Inspection' }, { n: 'Merchant Inquiries' }] }
];
/* Box levels per activity: 0 = hidden, 1 = optional, 2 = must fill (red *). Same rules as the server. */
const YN_KEYS = ['sim', 'standee'];      // Yes/No toggles under TID (default No): hidden or shown, never "must"
const DEV_KEYS = ['merchant', 'mid', 'tid', 'sim', 'standee', 'serial', 'oldSn', 'newSn', 'business', 'btype', 'ptype', 'hours', 'group', 'zone', 'remarks', 'phone', 'tag', 'custom', 'items', 'ret'], DEV_DEF = ['merchant', 'mid', 'tid', 'serial', 'oldSn', 'newSn', 'ret'];      // boxes a device can have of its own (Each) or share with device 1 (Shared)
const DEV_XK = ['business', 'btype', 'ptype', 'group', 'zone', 'remarks', 'phone', 'tag'], DEV_NAMES = { custom: 'Added fields', items: 'Items used', ret: 'Returned items' };
const FIELD_KEYS = ['items', 'merchant', 'mid', 'tid', 'sim', 'standee', 'business', 'remarks', 'photo', 'phone', 'tag', 'btype', 'hours', 'group', 'serial', 'oldSn', 'newSn', 'location', 'ptype', 'commune', 'zone', 'province'];
const FIELD_NAMES = { merchant: 'Merchant name', mid: 'MID', tid: 'TID', items: 'Items used', sim: 'SIM', standee: 'POS Standee', business: 'Business name', remarks: 'Remarks', photo: 'Photos', phone: 'Phone number', tag: 'Tag', btype: 'Business type', hours: 'Business hours', group: 'Group name', serial: 'Serial number', oldSn: 'Old S/N', newSn: 'New S/N', location: 'Location', ptype: 'Product type', commune: 'District', zone: 'Zone / Area', province: 'Province' };
function legacyLevel(cat, a, k) {
  const rq = a.req && typeof a.req === 'object' ? a.req : {};
  const lv = (on, d) => !on ? 0 : (typeof rq[k] === 'boolean' ? (rq[k] ? 2 : 1) : d);
  if (k === 'merchant' || k === 'mid' || k === 'photo') return 2;
  if (k === 'tid') return cat && cat.tid ? 2 : 0;
  if (k === 'business') return /^pos$/i.test(String(cat && cat.name)) ? 0 : 1;
  if (k === 'remarks' || k === 'location' || k === 'items') return 1;
  if (k === 'phone' || k === 'tag') return lv(a.contact, 1);
  if (k === 'btype' || k === 'hours' || k === 'group') return lv(a.bizinfo, 1);
  if (k === 'oldSn' || k === 'newSn') return lv(a.replace, 2);
  return 0;
}
const vtClean = l => { const out = []; (Array.isArray(l) ? l : []).forEach(x => { const n = String((x && x.n) || '').replace(/[|\n]/g, ' ').trim().slice(0, 30); if (n && !out.some(y => y.n.toLowerCase() === n.toLowerCase()) && out.length < 4) { const o = { n }; if (+x.p > 0) o.p = Math.min(10000, Math.round(+x.p * 100) / 100); if (+x.pf > 0) o.pf = Math.min(10000, Math.round(+x.pf * 100) / 100); out.push(o); } }); return out; };
const retClean = l => (Array.isArray(l) ? l : []).map(x => String(x).replace(/[:,|\n]/g, ' ').trim().slice(0, 40)).filter((x, i, y) => x && y.indexOf(x) === i).slice(0, 30);
function retNorm(r) {      // Returned items: { on, items: [{ n, s: linked to Stock }] }
  if (!r || r.on !== true) return null;
  const seen = {}, items = [];
  (Array.isArray(r.items) ? r.items : []).forEach(x => { const n = retClean([x && x.n])[0]; if (!n || seen[n.toLowerCase()] || items.length >= 30) return; seen[n.toLowerCase()] = 1; items.push(Object.assign({ n, s: !!(x && x.s) }, x && /^[ndl]$/.test(x.df) ? { df: x.df } : {})); });
  return items.length ? { on: true, items } : null;
}
/** Point changes: [{ d, pt, ptFail, ptOther }] by date; the points an activity gives on a date. */
const ptSchedClean = (l, rev) => { const seen = {}, n = v => { v = Math.round(+v * 100) / 100; return v > 0 ? Math.min(10000, v) : 0; }; return (Array.isArray(l) ? l : []).filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.d || '').slice(0, 10)) && !seen[String(x.d).slice(0, 10)] && (seen[String(x.d).slice(0, 10)] = 1)).slice(0, 12).map(x => { const o = { d: String(x.d).slice(0, 10), pt: n(x.pt), ptFail: n(x.ptFail) }; if (rev) o.ptOther = n(x.ptOther); return o; }).sort((p, q) => p.d < q.d ? -1 : 1); };
const ptOn = (a, k, d) => { d = d || ymd(new Date()); let best = null; ((a && a.ptSched) || []).forEach(x => { if (x.d <= d && (!best || x.d > best.d)) best = x; }); return best ? (+best[k] || 0) : (a && +a[k]) || 0; };
function normAct(cat, a) {
  const o = { n: a.n }; { const ps = ptSchedClean(a.ptSched, !!a.review); if (ps.length) o.ptSched = ps; } if (a.dist && a.dist.on === true) o.dist = { on: true, steps: (Array.isArray(a.dist.steps) ? a.dist.steps : []).slice(0, 6).map(x => ({ km: Math.round(+x.km * 10) / 10 || 0, pt: Math.round(+x.pt * 100) / 100 || 0 })) }; { const g = String(a.grp || '').replace(/[|<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30); if (g) o.grp = g; } if (a.inst) o.inst = true; if (a.noScan === true) o.noScan = true; if (a.noUp === true) o.noUp = true; if (a.pdf || a.zip) o.pdf = true; if (a.autoStock) o.autoStock = true; if (a.review) o.review = true; if (a.tkChk === true) o.tkChk = true; if (a.vt && a.vt.on === true) { o.vt = { on: true, o: vtClean(a.vt.o) }; const vn = String(a.vt.name || '').replace(/[:|\n{}<>]/g, ' ').trim().slice(0, 30); if (vn) o.vt.name = vn; }; { const rn = retNorm(a.ret); if (rn) o.ret = rn; } if (a.pt > 0) o.pt = +a.pt; if (a.ptFail > 0) o.ptFail = +a.ptFail; if (a.review && a.ptOther > 0) o.ptOther = +a.ptOther; if (!a.review && Array.isArray(a.bonus)) { const bn = a.bonus.filter(b => b && b.t && b.a && +b.pt > 0).slice(0, 5).map(b => b.free ? { t: b.t, a: String(b.a).slice(0, 80), pt: +b.pt, free: true } : { t: b.t, a: b.a, pt: +b.pt }); if (bn.length) o.bonus = bn; } if (a.tgChat) o.tgChat = String(a.tgChat); if (a.tgTopic) o.tgTopic = String(a.tgTopic); if (a.res && a.res.on === true) o.res = { on: true, r: (Array.isArray(a.res.r) ? a.res.r : []).map(x => String(x).trim()).filter(Boolean), o: a.res.o !== false, ph: a.res.ph === true, b: a.res.b && typeof a.res.b === 'object' ? a.res.b : {} }; if (Array.isArray(a.lk)) o.lk = a.lk.filter((k, i, x) => (k === 'merchant' || k === 'mid') && x.indexOf(k) === i); if (a.qrchk === true || a.qrchk === false) o.qrchk = a.qrchk; if (a.stock && (a.stock.mode === 'out' || a.stock.mode === 'return' || a.stock.mode === 'both')) o.stock = { mode: a.stock.mode, kind: a.stock.kind === 'serial' || a.stock.kind === 'qty' ? a.stock.kind : '', items: a.stock.items || [] }; if (a.pq === 'high' || a.pq === 'max') o.pq = a.pq; if (a.code) o.code = String(a.code).toUpperCase(); if (a.tg) o.tg = a.tg;
  { const sl = Array.isArray(a.subs) ? a.subs.map(String) : (a.sub ? [String(a.sub)] : []), su = sl.filter((x, i) => sl.indexOf(x) === i); if (su.length && !(su.length === 1 && su[0] === '')) o.subs = su; }      // sub categories it appears under ('' = also stand-alone)
  if (+a.minPh > 0) o.minPh = Math.min(MAX_PHOTOS, Math.floor(+a.minPh));
  if (a.bulk === true) o.bulk = true;      // bulk KPI log: not on the New tab, logged from the Points tab
  if (a.dev === true) { o.dev = true; o.devMax = Math.max(2, Math.min(10, Math.floor(+a.devMax) || 10)); if (Array.isArray(a.de)) o.de = DEV_KEYS.filter(k => a.de.includes(k)); if (a.devPts === 'fixed' && +a.ptMulti > 0) { o.devPts = 'fixed'; o.ptMulti = Math.min(10000, Math.round(+a.ptMulti * 100) / 100); } }      // Multiple devices
  o.f = {}; FIELD_KEYS.forEach(k => { const v = a.f ? Number(a.f[k]) : NaN; o.f[k] = (v === 0 || v === 1 || v === 2) ? v : legacyLevel(cat, a, k); if (YN_KEYS.includes(k)) o.f[k] = o.f[k] ? 1 : 0; });
  if (o.minPh && !o.f.photo) o.f.photo = 1;
  if (Array.isArray(a.custom) && a.custom.length) o.custom = a.custom;
  if (Array.isArray(a.ord) && a.ord.length) o.ord = a.ord.map(x => String(x).slice(0, 40)).filter((x, i, l) => x && l.indexOf(x) === i).slice(0, 60);
  return o;
}
const normCat = list => list.map(t => ({ name: t.name, code: t.code, icon: /^[a-z0-9-]{1,30}$/.test(String(t.icon || '')) ? t.icon : '', subs: (Array.isArray(t.subs) ? t.subs : (t.subs === undefined && (DEFAULT_CATALOG.find(d => d.name === t.name) || {}).subs) || []).map(s => { const r = { n: s.n, code: s.code }; { const g = String(s.grp || '').replace(/[|<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30); if (g) r.grp = g; } if (s.f && typeof s.f === 'object') { const f = {}; FIELD_KEYS.forEach(k => { if ([0, 1, 2].includes(s.f[k])) f[k] = s.f[k]; }); if (Object.keys(f).length) r.f = f; } if (+s.minPh > 0) r.minPh = Math.min(MAX_PHOTOS, Math.floor(+s.minPh)); return r; }), acts: (t.acts || []).map(a => normAct(t, a)) }));
/** QR only: a 9-digit number is an account number, a 15-digit one is a MID. POS MIDs start with 2, SB MIDs with 6. */
function midLabelFor(type, v) { return /^qr$/i.test(type || '') && /^\d{9}$/.test(String(v || '').replace(/\s/g, '')) ? 'Account number' : 'MID'; }
/** A MID has 9 digits (an account number) or 15 digits: '' when the value is fine. */
function midLenMsg(d, v) {
  v = String(v || '').trim(); if (!d || !v || v === NOQR) return '';
  const dg = v.replace(/\s/g, ''); return /^\d+$/.test(dg) && (dg.length === 9 || dg.length === 15) ? '' : 'the MID must be 9 or 15 digits.';
}
/** The boxes staff cannot type (scan only). Default: Merchant name and MID. An explicit list (even an empty one) is the admin's choice. */
const lkOf = d => Array.isArray(d && d.lk) ? d.lk.filter(k => k === 'merchant' || k === 'mid') : ['merchant', 'mid'];
/** The TID is read from the KHQR (EMVCo tag 62 > 07, Terminal label) or typed. It is no longer worked out from the MID. */
function autoTid(el) {}
function midPrefix(type) { const t = typeDef(type), k = String((t && t.code) || type || '').toUpperCase(), n = String(type || '').toUpperCase(); return k === 'POS' || n === 'POS' ? '2' : (k === 'SB' || n === 'SB' ? '6' : ''); }
function refreshMidLabel(inp, type) { const w = inp.closest('[data-fk="mid"]'), t = w && $('.mid-t', w); if (t) t.textContent = midLabelFor(type, inp.value); }
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('.f-tid')) { delete e.target.dataset.auto; delete e.target.dataset.qr; } if (e.target.matches && e.target.matches('.f-mid')) { refreshMidLabel(e.target, curType); const c = S.cards.find(x => x.el.contains(e.target)); if (c) autoTid(c.el); } else if (e.target.id === 'eMid') refreshMidLabel(e.target, window._eType); });
/** Every toggle starts at No (off): used for a new merchant card and whenever the activity changes. */
function resetToggles(el) { $$('.yn-row input', el).forEach(i => { delete i.dataset.manual; delete i.dataset.auto; i.disabled = false; if (i.checked) { i.checked = false; syncYn(i); } }); $$('.yn-row.yn-lock', el).forEach(r => r.classList.remove('yn-lock')); }
function syncYn(inp) { const row = inp.closest('.yn-row'); if (!row) return; row.classList.toggle('on', inp.checked); const t = $('.yn-t', row); if (t) t.textContent = inp.checked ? 'Yes' : 'No'; }
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('.yn-row input')) { syncYn(e.target); if (e.isTrusted) e.target.dataset.manual = '1'; } });
/** SIM: when the MID / TID is filled, Stock is asked whether a terminal with that TID has a SIM; found = SIM turns to Yes, not found = it stays as it is (No). A choice made by hand is never changed. */
const simMemo = {}; let simT = null;
function simCheckSoon(card) { clearTimeout(simT); simT = setTimeout(() => { simCheck(card); resvCheck(card); }, 450); }
/** Items reserved in Stock for the TID on the form: shown switched ON ("taken from stock"). The staff can switch one off: it is then recorded only and the stock is left alone. */
async function resvCheck(card) {
  if (!card || !card.el.isConnected) return;
  const ti = $('.f-tid', card.el), tid = ti ? ti.value.trim().toUpperCase() : '', act = ($('.f-act', card.el) || {}).value, d = act ? effDef(curType, act, S.sub || '') : null;
  if (!d || !d.stock || d.stock.mode === 'return' || tid.length < 4) { if (card.resv && card.resv.length) { card.resv = []; paintResv(card); } return; }
  try {
    if (!(tid in simMemo)) simMemo[tid] = api('reservedByTid', S.token, tid).then(r => r || {}, () => ({}));
    const r = await simMemo[tid]; if (!(r.items || []).length) delete simMemo[tid];
    if (ti.value.trim().toUpperCase() !== tid) return;
    const list = r.items || [];
    if (JSON.stringify(list) !== JSON.stringify(card.resv || [])) { card.resv = list; card.resvOff = []; paintResv(card, d); lockYn(card); }
  } catch (x) {}
}
const resvOnOf = card => (card.resv || []).filter(n => !(card.resvOff || []).includes(n));
function paintResv(card, d) {
  let w = $('.resv-wrap', card.el), sw = $('.stock-wrap', card.el);
  if (!w) { w = document.createElement('div'); w.className = 'resv-wrap mb-3 hidden'; sw.after(w); }
  w.style.order = sw.style.order || '';
  const list = (card.resv || []).filter(n => !isYnItem(n)); show(w, list.length > 0);
  w.innerHTML = list.length ? '<label class="form-label"><i class="bi bi-link-45deg me-1"></i>Reserved in Stock for this TID</label>' + list.map(n => { const on = true; return '<div class="acc-row" data-n="' + esc(n) + '"><span class="acc-n">' + esc(n) + '</span><div class="form-check form-switch m-0 d-flex align-items-center gap-2"><input class="form-check-input resv-sw" type="checkbox" role="switch" aria-label="' + esc(n) + '" checked disabled><span class="small fw-semibold resv-t"><i class="bi bi-lock-fill me-1"></i>Taken from stock</span></div></div>'; }).join('') + '<div class="small text-muted mt-1">Matched by TID, so it is taken from stock automatically.</div>' : '';
  if (d && d.stock) renderStockBox(card, d);      // the list of items used no longer repeats these items
}
document.addEventListener('change', e => {
  if (!e.target.classList || !e.target.classList.contains('resv-sw')) return;
  const card = S.cards.find(c => c.el.contains(e.target)), row = e.target.closest('.acc-row'); if (!card || !row) return;
  const n = row.dataset.n; card.resvOff = (card.resvOff || []).filter(x => x !== n); if (!e.target.checked) card.resvOff.push(n);
  $('.resv-t', row).textContent = e.target.checked ? 'Taken from stock' : 'Record only';
});
/** SIM / POS Standee follow Stock: reserved for the TID on the form (typed or read from the KHQR) = ON and locked (taken from stock). Not reserved = free: ON means recorded only, the stock is left alone. */
function lockYn(card) {
  ['sim', 'standee'].forEach(k => {
    const sw = $('.f-' + k, card.el), row = $('.yn-row[data-fk="' + k + '"]', card.el); if (!sw || !row) return;
    const res = !!(card.ynRes && card.ynRes[k]);
    if (res) { sw.checked = true; sw.dataset.auto = '1'; sw.disabled = true; }
    else { if (sw.disabled && sw.dataset.auto === '1' && sw.dataset.manual !== '1') sw.checked = false; sw.disabled = false; delete sw.dataset.auto; }
    syncYn(sw); row.classList.toggle('yn-lock', res); row.title = res ? 'Reserved in Stock for this TID: taken from stock automatically' : '';
  });
}
async function simCheck(card) {
  if (!card || !card.el.isConnected) return;
  const ti = $('.f-tid', card.el); if (!ti) return;
  const tid = ti.value.trim().toUpperCase();
  if (tid.length < 4) { if (card.ynRes) { card.ynRes = {}; lockYn(card); } return; }
  try {
    if (!(tid in simMemo)) simMemo[tid] = api('reservedByTid', S.token, tid).then(r => r || {}, () => ({}));
    const r = await simMemo[tid]; if (!r.sim || !r.standee) delete simMemo[tid];      // not found: asked again next time (stock may change)
    if (ti.value.trim().toUpperCase() !== tid) return;
    card.ynRes = { sim: !!r.sim, standee: !!r.standee }; lockYn(card);
  } catch (x) {}
}
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('.f-mid, .f-tid')) { const c = S.cards.find(x => x.el.contains(e.target)); if (c) simCheckSoon(c); } });
const lvl = (d, k) => (d && d.f && d.f[k]) || 0;
const isReq = (d, k) => lvl(d, k) === 2;
let CATALOG = DEFAULT_CATALOG, TYPES = [], ACTIVITIES = {};
const typeDef = n => CATALOG.find(t => t.name === n) || null;
/** Activities named like Deployment / Removal need no stock setup: staff pick the item type themselves (an admin stock rule, if set, wins). */
const freeStock = n => /liabil/i.test(n) ? { mode: 'out', kind: '', items: [], free: true, liab: true } : /remov/i.test(n) ? { mode: 'return', kind: '', items: [], free: true, auto: true } : /return|terminat/i.test(n) ? { mode: 'return', kind: '', items: [], auto: true } : /deploy/i.test(n) ? { mode: 'out', kind: '', items: [], free: true } : /replac/i.test(n) ? { mode: 'both', kind: '', items: [], auto: true } : /install/i.test(n) ? { mode: 'out', kind: '', items: [], auto: true } : null;
const actDef = (t, a) => { const d = typeDef(t); let x = d ? (d.acts.find(y => y.n === a) || null) : null; if (x && x.custom && x.custom.some(f => f.off)) x = Object.assign({}, x, { custom: x.custom.filter(f => !f.off) });      // an extra field the admin set to Off is not on the form
  if (!x || x.stock || !x.autoStock) return x; const fs = freeStock(x.n); return fs ? Object.assign({}, x, { stock: fs }) : x; };
const actSubs = a => (a && a.subs && a.subs.length) ? a.subs : [''];      // the sub categories an activity appears under; [''] = not linked to any (category without links)
/** Once any activity is linked to a sub category, every activity belongs to at least one: unlinked ones appear under all sub categories (there is no stand-alone group). */
function allocSubs(t) {
  const names = (t.subs || []).map(x => x.n).filter(Boolean);
  t.acts.forEach(a => { if (a.subs) { a.subs = a.subs.filter(x => x && names.includes(x)); if (!a.subs.length) delete a.subs; } });
  if (names.length && t.acts.some(a => a.subs && a.subs.length)) t.acts.forEach(a => { if (!a.subs || !a.subs.length) a.subs = names.slice(); });
  return t;
}
/** The activity as it behaves under a sub category: that sub category's box rules (admin) win over the activity's own. */
function effDef(t, a, sub) {
  const d = actDef(t, a), td = typeDef(t), sd = sub && td && td.subs ? td.subs.find(s => s.n === sub) : null;
  if (!d || !sd || (!sd.f && !sd.minPh)) return d;
  const o = Object.assign({}, d, { f: Object.assign({}, d.f, sd.f || {}) });
  if (sd.minPh > 0) o.minPh = sd.minPh;
  if (o.minPh && !o.f.photo) o.f.photo = 1;
  return o;
}
const isInstall = (t, a) => { const d = actDef(t, a); return d ? !!d.inst : (a === 'Installation' || a === 'New Install'); };
const dateLabel = (a, t) => !a ? 'Installed / action date' : (isInstall(t || curType, a) ? 'Installed date' : 'Action date');
const BIZ_TYPES = ['Restaurant', 'Cafe', 'Mini mart', 'Grocery store', 'Health and Fitness', 'Education', 'Massage / Spa', 'Construction Material', 'Financial / Consultant', 'Supermarket', 'Pharmacy', 'Clothing shop', 'Beauty / Salon', 'Hotel / Guesthouse', 'Gas station', 'Electronics', 'Bakery', 'Others'];
const TAB_ICONS = { 'QR': 'bi-qr-code', 'POS': 'bi-credit-card-2-front', 'SB': 'bi-speaker', 'Payway Inspection': 'bi-clipboard2-check' };
const CAT_ICONS = ['qr-code', 'credit-card-2-front', 'speaker', 'clipboard2-check', 'grid', 'shop', 'bag', 'box-seam', 'cart', 'wallet2', 'phone', 'tools', 'wrench', 'house-door', 'building', 'geo-alt', 'truck', 'star', 'heart', 'lightning', 'cup-hot', 'lamp', 'tag', 'person-badge', 'gift', 'printer', 'wifi', 'cash-coin', 'patch-check', 'calendar-check'];
const iconOf = n => { const d = CATALOG.find(t => t.name === n); return d && d.icon ? 'bi-' + d.icon : (TAB_ICONS[n] || 'bi-grid'); };
const shortName = n => n === 'Payway Inspection' ? 'Payway' : n;
let curType = (function () { try { return localStorage.getItem('it_type') || 'QR'; } catch (e) { return 'QR'; } })();
const SUB_NONE = '__none__';      // report filter value: records without a sub category
function actInSub(t, a, fs) { return !fs || !isLinked(t) || (fs === SUB_NONE ? actSubs(a).includes('') : actSubs(a).includes(fs)); }
function setCatalog(c) {
  if (!Array.isArray(c) || !c.length) c = DEFAULT_CATALOG;
  c = normCat(c).map(allocSubs);
  CATALOG = c; TYPES = c.map(t => t.name); ACTIVITIES = {};
  c.forEach(t => { ACTIVITIES[t.name] = t.acts.map(a => a.n); });
  if (!TYPES.includes(curType)) curType = TYPES[0];
  const tabs = $('#typeTabs');
  tabs.classList.remove('scroll'); tabs.classList.add('fit'); tabs.classList.toggle('stack', TYPES.length > 4);
  tabs.style.setProperty('--tf', TYPES.length <= 4 ? '.92rem' : TYPES.length <= 5 ? '.76rem' : TYPES.length <= 7 ? '.68rem' : '.6rem');
  tabs.innerHTML = TYPES.map(t => '<button type="button" data-type="' + esc(t) + '"><i class="bi ' + iconOf(t) + '"></i><span class="tl">' + esc(shortName(t)) + '</span></button>').join('');
  $$('#typeTabs button').forEach(b => b.classList.toggle('active', b.dataset.type === curType));
  if (typeof fillTypeSlicer === 'function') { fillTypeSlicer(); fillSubFilter(); fillActivityFilter(); }
  try { if ($('#mfType')) mfFillCats(); } catch (e) {}
  try { localStorage.setItem('it_catalog', JSON.stringify(c)); } catch (e) {}
}
(function () { let c = null; try { c = JSON.parse(localStorage.getItem('it_catalog')); } catch (e) {} setCatalog(c); })();

/** Rebuilds a card's activity buttons for the current tab (keeps the choice if still valid). */
/** Linked mode: once an activity is linked to a sub category, each sub category (and "General") shows only its own activities. */
function isLinked(t) { return !!(t && t.subs && t.subs.length && t.acts.some(a => a.subs && a.subs.some(Boolean))); }
const actsFor = type => { const t = typeDef(type); return !t ? [] : isLinked(t) ? t.acts.filter(a => !a.bulk && actSubs(a).includes(S.sub || '')).map(a => a.n) : t.acts.filter(a => !a.bulk).map(a => a.n); };      // a bulk KPI activity is not on the New tab
const actKey = () => curType + (isLinked(typeDef(curType)) ? '|' + (S.sub || '') : '');
/* Activity picker: the 3 most recently used activities as chips + "More activities" (searchable list); short lists show every chip. */
const ACT_USE = (() => { try { return JSON.parse(localStorage.getItem('it_act_use') || '{}') || {}; } catch (e) { return {}; } })();
const ACT_SHOW = 3;
function actShownList(list, sel) {
  if (list.length <= ACT_SHOW + 1) return list.slice();
  const shown = [];
  (ACT_USE[actKey()] || []).concat(list).forEach(a => { if (list.includes(a) && !shown.includes(a) && shown.length < ACT_SHOW) shown.push(a); });
  if (sel && list.includes(sel) && !shown.includes(sel)) shown.push(sel);
  return shown;
}
function actChips(card) {
  const list = actsFor(curType), sel = $('.f-act', card.el).value, shown = actShownList(list, sel);
  $('.act-chips', card.el).innerHTML = shown.map(a => '<button type="button" class="chip' + (a === sel ? ' active' : '') + '" data-a="' + esc(a) + '">' + esc(a) + '</button>').join('') +
    (shown.length < list.length ? '<button type="button" class="chip chip-more" data-more="1">More activities <b>▾ ' + (list.length - shown.length) + '</b></button>' : '');
}
function pickAct(card, a) {
  setAct(card, a);
  if (card === S.cards[0]) followFirst(); else card.own = true;     // changing a later merchant by hand stops it following merchant 1
}
function openActSheet(card) {
  const list = actsFor(curType);
  pkSheet({ title: 'Choose activity', search: false, items: list, sel: () => $('.f-act', card.el).value,
    sections: () => [['', list]],
    onPick: a => pickAct(card, a) });
}
/* Bottom sheet with search, used by the activity and business-type pickers. */
const pk = { o: null };
function pkClose() { const ov = $('#pkSheet'); if (ov) ov.classList.add('hidden'); document.body.classList.remove('pk-open'); pk.o = null; }
function pkRender() {
  const ov = $('#pkSheet'), o = pk.o; if (!o) return;
  const q = $('.pk-q', ov).value.trim().toLowerCase(), sel = (o.sel() || '').toLowerCase(), pins = o.pins ? o.pins().map(x => x.toLowerCase()) : null;
  const row = t => '<div class="pk-it' + (t.toLowerCase() === sel ? ' on' : '') + '" data-v="' + esc(t) + '"><span class="pk-n">' + esc(t) + '</span>' +
    (t.toLowerCase() === sel ? '<i class="bi bi-check2 pk-ck"></i>' : '') + (pins ? '<button type="button" class="pk-pin' + (pins.includes(t.toLowerCase()) ? ' on' : '') + '" data-p="1" aria-label="Pin"><i class="bi bi-' + (pins.includes(t.toLowerCase()) ? 'pin-angle-fill' : 'pin-angle') + '"></i></button>' : '') + '</div>';
  let h = '', any = false, exact = false;
  o.sections().forEach(sc => {
    const it = sc[1].filter(t => !q || t.toLowerCase().includes(q)); if (!it.length) return;
    any = true; h += (sc[0] ? '<div class="pk-gh">' + esc(sc[0]) + '</div>' : '') + it.map(row).join('');
  });
  o.sections().forEach(sc => sc[1].forEach(t => { if (t.toLowerCase() === q) exact = true; }));
  if (o.custom && q && !exact) h += '<div class="pk-it pk-use" data-v="' + esc($('.pk-q', ov).value.trim()) + '"><span class="pk-n">Use “' + esc($('.pk-q', ov).value.trim()) + '”</span></div>';
  else if (!any) h = '<div class="pk-empty">Nothing found</div>';
  $('.pk-list', ov).innerHTML = h;
}
function pkSheet(o) {
  let ov = $('#pkSheet');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'pkSheet'; ov.className = 'pk-ov hidden';
    ov.innerHTML = '<div class="pk-bg"></div><div class="pk-box"><div class="pk-grab"></div><div class="pk-top"><b class="pk-t"></b><button type="button" class="btn-close pk-x" aria-label="Close"></button></div><div class="pk-note small text-muted"></div><input class="form-control pk-q" placeholder="Search…" autocomplete="off"><div class="pk-list"></div></div>';
    document.body.appendChild(ov);
    $('.pk-bg', ov).onclick = pkClose; $('.pk-x', ov).onclick = pkClose;
    $('.pk-q', ov).addEventListener('input', pkRender);
    $('.pk-list', ov).addEventListener('click', e => {
      const r = e.target.closest('.pk-it'); if (!r || !pk.o) return;
      if (e.target.closest('.pk-pin')) { pk.o.onPin(r.dataset.v); pkRender(); return; }
      const f = pk.o.onPick, v = r.dataset.v; pkClose(); f(v);
    });
  }
  pk.o = o; $('.pk-t', ov).textContent = o.title; $('.pk-q', ov).value = ''; $('.pk-q', ov).style.display = o.search === false ? 'none' : '';
  $('.pk-note', ov).textContent = o.note || ''; show($('.pk-note', ov), !!o.note);
  ov.classList.remove('hidden'); document.body.classList.add('pk-open'); pkRender();
  if (o.search !== false) setTimeout(() => { try { $('.pk-q', ov).focus(); } catch (e) {} }, 60);
}
/* Business type: your pinned types show as chips; "More types" opens the full list (tap the pin to add or remove one). */
let BT_PINS = (() => { try { const l = JSON.parse(localStorage.getItem('it_btype_pins') || 'null'); if (Array.isArray(l)) return l.filter(x => BIZ_TYPES.includes(x)); } catch (e) {} return BIZ_TYPES.slice(0, 6); })();
function btChips(el) {
  $('.btype-chips', el).innerHTML = BT_PINS.map(t => '<button type="button" class="chip" data-t="' + esc(t) + '">' + esc(t) + '</button>').join('') +
    (BT_PINS.length < BIZ_TYPES.length ? '<button type="button" class="chip chip-more" data-more="1">More types <b>▾ ' + (BIZ_TYPES.length - BT_PINS.length) + '</b></button>' : '');
  syncBtype(el);
}
function openBtypeSheet(el) {
  pkSheet({ title: 'Business type', note: 'Tap the pin to keep a type on the form. Not in the list? Type it in the search box.', items: BIZ_TYPES, custom: true,
    sel: () => $('.f-btype', el).value.trim(), pins: () => BT_PINS,
    sections: () => [['Pinned', BIZ_TYPES.filter(t => BT_PINS.includes(t))], ['All types', BIZ_TYPES.filter(t => !BT_PINS.includes(t))]],
    onPin: t => {
      BT_PINS = BT_PINS.includes(t) ? BT_PINS.filter(x => x !== t) : BT_PINS.concat(t);
      BT_PINS = BIZ_TYPES.filter(x => BT_PINS.includes(x));
      try { localStorage.setItem('it_btype_pins', JSON.stringify(BT_PINS)); } catch (e) {}
      S.cards.forEach(c => btChips(c.el));
    },
    onPick: t => { const i = $('.f-btype', el); i.value = t; syncBtype(el); } });
}
function fillActivities(card) {
  const list = actsFor(curType), keep = $('.f-act', card.el).value, single = list.length === 1;
  actChips(card);
  show($('.act-wrap', card.el), !single);
  { const ap = $('.act-pill', card.el); if (ap) { ap.textContent = single ? list[0] : ''; show(ap, single); } }       // one activity only: its name sits beside the category
  setAct(card, list.includes(keep) ? keep : (single ? list[0] : startAct(card, list)));
}
/* Merchants 2-10 start on merchant 1's activity and follow it until you pick their own; the first card starts on the activity used last time. */
const lastActs = (() => { try { return JSON.parse(localStorage.getItem('it_last_act') || '{}') || {}; } catch (e) { return {}; } })();
function startAct(card, list) {
  const first = S.cards[0];
  if (first && first !== card) { if (card.own) return ''; const v = $('.f-act', first.el).value; return list.includes(v) ? v : ''; }
  return list.includes(lastActs[actKey()]) ? lastActs[actKey()] : '';
}
function followFirst() {
  const first = S.cards[0]; if (!first) return;
  const v = $('.f-act', first.el).value, list = actsFor(curType);
  S.cards.slice(1).forEach(c => { if (!c.own && list.includes(v) && $('.f-act', c.el).value !== v) setAct(c, v); });
}
/* Sub category (QR: Installation, Refreshment ...): one choice for the whole submit, remembered for next time. */
const lastSubs = (() => { try { return JSON.parse(localStorage.getItem('it_last_sub') || '{}') || {}; } catch (e) { return {}; } })();
function subOptions() {
  const t = typeDef(curType) || {}, subs = t.subs || [], o = subs.map(s => ({ n: s.n, name: s.n, code: s.code }));
  return o;
}
const sessSubs = {};      // linked categories: the sub category used earlier in this visit (a fresh visit starts on the stand-alone activities)
function fillSubs() {
  const t = typeDef(curType) || {}, opts = subOptions();
  show($('#subWrap'), (t.subs || []).length > 0);
  if (!opts.some(o => o.n === S.sub)) { const lk = isLinked(t), r = lk ? sessSubs[curType] : lastSubs[curType]; S.sub = opts.some(o => o.n === r) ? r : (lk && opts.length ? opts[0].n : null); }
  $('#subChips').style.setProperty('--sc', opts.length <= 4 ? Math.max(1, opts.length) : opts.length <= 6 ? 3 : 4);      // equal-width tabs; more than 4 wrap onto a second row
  $('#subChips').innerHTML = opts.map(o => '<button type="button" class="' + (o.n === S.sub ? 'active' : '') + '" role="tab" aria-selected="' + (o.n === S.sub) + '" data-s="' + esc(o.n) + '">' + esc(o.name) + (o.code ? ' <span class="sc">' + esc(o.code) + '</span>' : '') + '</button>').join('');
}
$('#subChips').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; S.sub = b.dataset.s;
  $$('#subChips button').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', x === b); });
  if (isLinked(typeDef(curType))) { S.cards.forEach(fillActivities); followFirst(); }
  else S.cards.forEach(c => { const a = $('.f-act', c.el).value; if (a) setAct(c, a); });      // this sub category's box rules apply right away
  updateLocCard(); S.cards.forEach(qcSync);
});
/* Tag and Zone/Area stay filled after a submit (they rarely change within a day). */
const keep = (() => { try { return JSON.parse(localStorage.getItem('it_keep') || '{}') || {}; } catch (e) { return {}; } })();
function rememberAct(a) {
  if (a) { const u = (ACT_USE[actKey()] || []).filter(x => x !== a); u.unshift(a); ACT_USE[actKey()] = u.slice(0, 10); try { localStorage.setItem('it_act_use', JSON.stringify(ACT_USE)); } catch (e) {} }
  lastActs[actKey()] = a; if (S.sub != null) { lastSubs[curType] = S.sub; sessSubs[curType] = S.sub; }
  try { localStorage.setItem('it_last_act', JSON.stringify(lastActs)); localStorage.setItem('it_last_sub', JSON.stringify(lastSubs)); localStorage.setItem('it_keep', JSON.stringify(keep)); } catch (e) {}
}
/** Product type buttons come from the category names (QR, POS, SB ...). */
function fillPtypeChips(card) {
  $('.ptype-chips', card.el).innerHTML = TYPES.map(t => '<button type="button" class="chip" data-t="' + esc(t) + '">' + esc(t) + '</button>').join('');
  syncPtype(card.el);
}
function syncPtype(el) {
  const picked = $('.f-ptype', el).value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);       // several product types can be chosen: "QR, POS"
  $$('.ptype-chips .chip', el).forEach(b => b.classList.toggle('active', picked.includes(b.dataset.t.toLowerCase())));
}
/** District from the current location (the address lookup), unless the staff typed their own. One box under the location, used for every merchant. */
function fillCommuneAll(force, clear) {
  const c = (geo.place && geo.place.district) || ''; if (!c && !clear) return;
  const i = $('#fDistrict'); if (force || !i.dataset.touched) i.value = c;      // clear = the place changed: drop the old, now wrong, value
  const pv = (geo.place && geo.place.province) || '';      // Province: from the same location lookup, on every merchant card, unless the staff typed their own
  { const pi = $('#fProvince'); if (pv || clear) { if (force || !pi.dataset.touched) pi.value = pv; } }
}
$('#fProvince').addEventListener('input', e => { e.target.dataset.touched = '1'; });
$('#fDistrict').addEventListener('input', e => { e.target.dataset.touched = '1'; });
async function fillFromPlace() {      // the small buttons: take the District and the Province from the location again
  if (!geo.pos) await refreshGeo(8000);
  try { await geo.lookup; } catch (e) {}
  const c = geo.place && geo.place.district, p = geo.place && geo.place.province, i = $('#fDistrict'), pi = $('#fProvince');
  if (c) { i.value = c; delete i.dataset.touched; } if (p) { pi.value = p; delete pi.dataset.touched; }
  if (!c && !p) toast('No district or province found for this location. Type them.', 'warning');
}
function syncBtype(el) {
  const v = $('.f-btype', el).value.trim().toLowerCase();
  $$('.btype-chips .chip', el).forEach(b => b.classList.toggle('active', (b.dataset.t || '').toLowerCase() === v));
}
const phone0 = v => { v = String(v || '').trim(); if (/^855/.test(v)) return '+' + v; return /^[1-9]/.test(v) ? '0' + v : v; };      // task phone: 855... gets a +, other numbers start with 0
const PHONE_RE = /^[0-9+\-\s()]{6,20}$/;
/** HTML of one admin-added box: text / number / phone / date / serial (with scan) / drop-down / tick boxes. */
/** A spin number starts at zero (or at its lowest value when zero is outside its range). */
const spinDef = f => { const mn = f.min == null ? 0 : +f.min, mx = f.max == null ? 100 : +f.max; return 0 >= mn && 0 <= mx ? 0 : mn; };
/** Extra boxes sit on one line (name left, box right). A long name or a box with many / long values goes full width, name on top. */
function cfStack(f) {
  const o = f.opts || [], tot = o.reduce((n, x) => n + String(x).length, 0);
  if (String(f.label || '').length > 18) return true;
  if (f.kind === 'radio' || f.kind === 'check') return cfDir(f) === 'v' || o.length > 3 || tot > 26 || o.some(x => String(x).length > 12);
  if (f.kind === 'spin') return cfDir(f) === 'v';
  return false;
}
const CF_OTHER_IN = '<input class="form-control mt-1 cf-other hidden" maxlength="80" autocomplete="off" placeholder="Type the other value">';
function cfOtherSync(el) {      // the box for the typed value shows only while Other is picked
  if (!el || el.dataset.other !== '1') return;
  const v = el.dataset.kind === 'radio' ? (($('.rc-chip.active', el) || {}).dataset || {}).v : el.value, t = el.parentNode.querySelector('.cf-other');
  if (t) show(t, v === 'Other');
}
function customFieldHtml(f) {
  const sc = cfStack(f) ? ' cf-stack' : '';
  const lab = '<label class="form-label">' + esc(f.label) + (f.req ? ' <span class="rq">*</span>' : '') + '</label>';
  if (f.kind === 'select') return '<div class="mb-3' + sc + '">' + lab + '<select class="form-select" data-fid="' + esc(f.id) + '" data-kind="select"' + (f.other ? ' data-other="1"' : '') + '><option value="">Select…</option>' +
    (f.opts || []).map(o => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('') + (f.other ? '<option value="Other">Other</option>' : '') + '</select>' + (f.other ? CF_OTHER_IN : '') + '</div>';
  if (f.kind === 'info') return '<div class="mb-3 info-lbl">' + (f.label ? '<div class="fw-semibold">' + esc(f.label) + '</div>' : '') + '<div class="small" style="white-space:pre-wrap">' + esc(f.text || '') + '</div></div>';
  if (f.kind === 'scan') return '<div class="mb-3' + sc + '">' + lab + '<div class="scan-field" data-fid="' + esc(f.id) + '" data-kind="scan"><div class="scan-thumbs"></div><button type="button" class="btn btn-soft scan-btn"><i class="bi bi-file-earmark-text me-1"></i>Scan document</button><input type="file" accept="image/*" capture="environment" class="scan-file hidden"><div class="small text-muted scan-note">Take a photo of the paper. It is straightened and cleaned like a scanner and sent to Telegram as one PDF.</div></div></div>';
  if (f.kind === 'toggle') return '<div class="yn-row" data-fid="' + esc(f.id) + '" data-kind="toggle"><label class="form-check-label">' + esc(f.label) + '</label><div class="form-check form-switch m-0"><input class="form-check-input" type="checkbox" role="switch" aria-label="' + esc(f.label) + '"><span class="yn-t small fw-semibold">No</span></div></div>';
  const vert = cfDir(f) === 'v';
  if (f.kind === 'radio') return '<div class="mb-3' + sc + '">' + lab + '<div class="chips' + (vert ? ' opt-v' : '') + '" data-fid="' + esc(f.id) + '" data-kind="radio"' + (f.other ? ' data-other="1"' : '') + '>' +
    (f.opts || []).map(o => '<button type="button" class="chip rc-chip" data-v="' + esc(o) + '">' + esc(o) + '</button>').join('') + (f.other ? '<button type="button" class="chip rc-chip" data-v="Other">Other</button>' : '') + '</div>' + (f.other ? CF_OTHER_IN : '') + '</div>';
  if (f.kind === 'check') return '<div class="mb-3' + sc + '">' + lab + '<div data-fid="' + esc(f.id) + '" data-kind="check">' +
    (f.opts || []).map(o => '<div class="form-check' + (vert ? '' : ' form-check-inline') + '"><label class="form-check-label"><input class="form-check-input" type="checkbox" value="' + esc(o) + '"> ' + esc(o) + '</label></div>').join('') + '</div></div>';
  if (f.kind === 'spin' && vert) return '<div class="mb-3' + sc + '">' + lab + '<div class="spin spin-v" data-fid="' + esc(f.id) + '" data-kind="spin" data-min="' + (f.min == null ? 0 : f.min) + '" data-max="' + (f.max == null ? 100 : f.max) + '" data-step="' + (f.step || 1) + '">' +
    '<button type="button" class="btn btn-soft spin-up" aria-label="More"><i class="bi bi-plus-lg"></i></button><input class="form-control text-center spin-in" inputmode="decimal" autocomplete="off" value="' + spinDef(f) + '" placeholder="' + (f.min == null ? 0 : f.min) + ' – ' + (f.max == null ? 100 : f.max) + '">' +
    '<button type="button" class="btn btn-soft spin-dn" aria-label="Less"><i class="bi bi-dash-lg"></i></button></div></div>';
  if (f.kind === 'spin') return '<div class="mb-3' + sc + '">' + lab + '<div class="input-group spin" style="max-width:220px" data-fid="' + esc(f.id) + '" data-kind="spin" data-min="' + (f.min == null ? 0 : f.min) + '" data-max="' + (f.max == null ? 100 : f.max) + '" data-step="' + (f.step || 1) + '">' +
    '<button type="button" class="btn btn-soft spin-dn" aria-label="Less"><i class="bi bi-dash-lg"></i></button><input class="form-control text-center spin-in" inputmode="decimal" autocomplete="off" value="' + spinDef(f) + '" placeholder="' + (f.min == null ? 0 : f.min) + ' – ' + (f.max == null ? 100 : f.max) + '">' +
    '<button type="button" class="btn btn-soft spin-up" aria-label="More"><i class="bi bi-plus-lg"></i></button></div></div>';
  const t = f.kind === 'date' ? 'date' : (f.kind === 'phone' ? 'tel' : 'text'), im = f.kind === 'number' ? 'decimal' : (f.kind === 'phone' ? 'tel' : 'text');
  const inp = '<input class="form-control" data-fid="' + esc(f.id) + '" data-kind="' + f.kind + '" type="' + t + '" inputmode="' + im + '" autocomplete="off"' + (f.kind === 'serial' ? ' autocapitalize="characters"' : '') + '>';
  return '<div class="mb-3' + sc + '">' + lab + (f.kind === 'serial' ? '<div class="input-group">' + inp + '<button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div>' : inp) + '</div>';
}
document.addEventListener('click', e => {      // spin number bar: - / +
  const b = e.target.closest('.spin-dn, .spin-up'); if (!b) return;
  const w = b.closest('.spin'), i = $('.spin-in', w), mn = +w.dataset.min, mx = +w.dataset.max, st = +w.dataset.step || 1, cur = parseFloat(i.value);
  let v = isNaN(cur) ? mn : cur + (b.classList.contains('spin-up') ? st : -st);
  v = Math.min(mx, Math.max(mn, Math.round(v * 1e6) / 1e6)); i.value = v;
});
document.addEventListener('click', e => {      // option buttons: pick one, tap again to clear
  const b = e.target.closest('.rc-chip'); if (!b) return;
  const on = !b.classList.contains('active'); $$('.rc-chip', b.parentNode).forEach(x => x.classList.remove('active')); b.classList.toggle('active', on); cfOtherSync(b.parentNode);
});
document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.other === '1') cfOtherSync(e.target); });
/** Value of an extra box: text, or an array of ticked values for tick boxes. */
function cfOtherVal(el, v) { if (v !== 'Other' || el.dataset.other !== '1') return v; const t = el.parentNode.querySelector('.cf-other'), x = t ? t.value.trim() : ''; return x ? 'Other – ' + x : 'Other'; }
function customVal(el) {
  if (el.dataset.kind === 'radio') { const a = $('.rc-chip.active', el); return cfOtherVal(el, a ? a.dataset.v : ''); }
  if (el.dataset.kind === 'spin') return String($('.spin-in', el).value || '').trim();
  if (el.dataset.kind === 'toggle') return $('input', el).checked ? 'Yes' : 'No';
  if (el.dataset.kind === 'scan') { const n = (el._pages || []).length; return n ? n + (n > 1 ? ' pages' : ' page') : (el.dataset.saved || ''); }
  return el.dataset.kind === 'check' ? $$('input:checked', el).map(i => i.value) : cfOtherVal(el, String(el.value || '').trim());
}
function setCustomVal(el, v) {      // an "Other – text" value goes back into the Other choice and its box
  if (el.dataset.other === '1') { const s = String(Array.isArray(v) ? v[0] : (v == null ? '' : v)), m = /^Other(?: – (.*))?$/.exec(s); if (m) { setCustomVal0(el, 'Other'); const t = el.parentNode.querySelector('.cf-other'); if (t) t.value = m[1] || ''; cfOtherSync(el); return; } }
  setCustomVal0(el, v); cfOtherSync(el);
}
function setCustomVal0(el, v) {
  if (el.dataset.kind === 'radio') { $$('.rc-chip', el).forEach(b => b.classList.toggle('active', b.dataset.v === (Array.isArray(v) ? v[0] : v))); return; }
  if (el.dataset.kind === 'spin') { const sv = Array.isArray(v) ? v[0] : v; $('.spin-in', el).value = sv == null || sv === '' ? (+el.dataset.min <= 0 && +el.dataset.max >= 0 ? 0 : el.dataset.min) : sv; return; }
  if (el.dataset.kind === 'scan') { if (!(el._pages || []).length) { el.dataset.saved = Array.isArray(v) ? v[0] || '' : (v == null ? '' : v); scanPaint(el); } return; }
  if (el.dataset.kind === 'toggle') { const i = $('input', el); i.checked = /^yes$/i.test(String(Array.isArray(v) ? v[0] : (v == null ? '' : v))); syncYn(i); return; }
  if (el.dataset.kind === 'check') { const set = Array.isArray(v) ? v : String(v || '').split(', '); $$('input', el).forEach(i => { i.checked = set.includes(i.value); }); }
  else el.value = Array.isArray(v) ? v[0] || '' : (v == null ? '' : v);
}
/** (Re)draws the admin-added boxes inside box, keeping what was typed. */
function renderCustom(box, d) {
  const old = {}, pg = {}; $$('[data-fid]', box).forEach(i => { old[i.dataset.fid] = customVal(i); if (i.dataset.kind === 'scan') pg[i.dataset.fid] = i._pages || []; });
  const list = (d && d.custom) || [];
  box.innerHTML = list.map(customFieldHtml).join('');
  $$('[data-fid]', box).forEach(i => { if (i.dataset.kind === 'scan') { i._pages = pg[i.dataset.fid] || []; scanPaint(i); } else if (old[i.dataset.fid] != null) setCustomVal(i, old[i.dataset.fid]); });
  show(box, list.length > 0);
}
/* ---- Order of the boxes on the form: the admin can move boxes up / down per activity (a.ord = list of keys). Not set = the built-in order. ---- */
const CARD_ORDER = ['merchant', 'mid', 'tid', 'sim', 'standee', 'business', 'serial', 'oldSn', 'newSn', 'btype', 'ptype', 'hours', 'group', 'province', 'zone', 'phone', 'tag', 'qc', 'custom', 'stock', 'remarks', 'photo'];
/** The boxes of an activity in the order the form shows them: [{ k: key, n: name }]. */
function ordList(a, t) {
  const cf = (a.custom || []).filter(f => f.id), base = [];
  CARD_ORDER.forEach(k => {
    if (k === 'custom') cf.forEach(f => base.push({ k: 'x:' + f.id, n: (f.label || (f.kind === 'info' ? 'Info text' : 'New field')) + ' (field)' }));
    else if (k === 'qc') { if (t && qcEff(t.name, a)) base.push({ k, n: 'QR materials & scan' }); }
    else if (k === 'stock') { if (a.stock) base.push({ k, n: 'Items used / stock items' }); }
    else if (lvl(a, k) > 0) base.push({ k, n: FIELD_NAMES[k] });
  });
  const pos = {}; (a.ord || []).forEach((k, i) => { pos[k] = i; });
  return base.map((x, i) => ({ x, r: x.k in pos ? pos[x.k] : 1000 + i })).sort((p, q) => p.r - q.r).map(p => p.x);
}
/** Puts the boxes of one merchant card in the admin's order (nothing changes when no order is set). */
function applyOrder(root, d) {
  const ord = d && Array.isArray(d.ord) && d.ord.length ? d.ord : null;
  root.classList.toggle('ordered', !!ord);
  const kids = Array.from(root.children).concat(Array.from($('.custom-wrap', root).children));
  kids.forEach(el => { el.style.order = ''; });
  if (!ord) { placeDev(root, d); return; }
  const pos = {}; ord.forEach((k, i) => { pos[k] = i; });
  const at = (k, dflt) => (k in pos ? pos[k] : dflt);
  Array.from(root.children).forEach((el, i) => {
    const fk = el.dataset && el.dataset.fk;
    if (fk) el.style.order = at(fk, 1000 + i);
    else if (el.classList.contains('qc-wrap')) el.style.order = at('qc', 1000 + i);
    else if (el.classList.contains('stock-wrap')) el.style.order = at('stock', 1000 + i);
    else if (el.classList.contains('ret-wrap')) el.style.order = at('stock', 1000 + i) - 0.1;
    else if (el.classList.contains('dev-wrap')) el.style.order = 2000 + i;
    else if (!el.classList.contains('custom-wrap')) el.style.order = -1;        // head, activity, date stay on top
  });
  (d.custom || []).forEach((f, i) => { const el = $('.custom-wrap', root).children[i]; if (el) el.style.order = at('x:' + f.id, 1000 + i); });
  placeDev(root, d);
}
/** "More devices" sits between the boxes each device has of its own and the shared boxes: right after the last Each box. */
function placeDev(root, d) {
  const w = $('.dev-wrap', root); if (!w || !d || !d.dev) return;
  const ek = DEV_KEYS.filter(k => devAvail(d, k) && devDe(d).includes(k)), kids = Array.from(root.children), cl = el => el.classList;
  const els = kids.filter(el => (el.dataset && ek.includes(el.dataset.fk)) || (ek.includes('custom') && cl(el).contains('custom-wrap')) || (ek.includes('items') && cl(el).contains('stock-wrap')) || (ek.includes('ret') && cl(el).contains('ret-wrap'))); if (!els.length) return;
  const rank = el => el.style.order !== '' ? parseFloat(el.style.order) : kids.indexOf(el);
  const last = els.reduce((m, el) => (rank(el) >= rank(m) ? el : m));
  last.after(w); w.style.order = last.style.order;
}
/** The same admin order in the Edit window. */
function applyOrderEdit(d) {
  const root = $('#editModal .modal-body'); if (!root) return;
  const ord = d && Array.isArray(d.ord) && d.ord.length ? d.ord : null;
  root.classList.toggle('ordered', !!ord);
  const kids = Array.from(root.children), cust = $('#eCustom') ? Array.from($('#eCustom').children) : [];
  kids.concat(cust).forEach(el => { el.style.order = ''; });
  if (!ord) return;
  const pos = {}; ord.forEach((k, i) => { pos[k] = i; });
  const at = (k, dflt) => (k in pos ? pos[k] : dflt);
  const isF = el => (el.dataset && el.dataset.fk) || el.id === 'eCustom';
  const first = kids.findIndex(isF), last = kids.length - 1 - kids.slice().reverse().findIndex(isF);
  kids.forEach((el, i) => {
    if (el.id === 'eCustom') return;
    if (el.dataset && el.dataset.fk) el.style.order = at(el.dataset.fk, 1000 + i);
    else el.style.order = i < first ? -1 : (i > last ? 5000 + i : 1000 + i);
  });
  (d.custom || []).forEach((f, i) => { if (cust[i]) cust[i].style.order = at('x:' + f.id, 1000 + i); });
}
/** Shows only the boxes the activity needs (data-fk="key") and puts the red * on the must-fill ones. */
function applyLevels(root, d) {
  $$('.f-mid', root).forEach(i => refreshMidLabel(i, curType));
  FIELD_KEYS.forEach(k => $$('[data-fk="' + k + '"]', root).forEach(w => { show(w, lvl(d, k) > 0); $$('.rq', w).forEach(x => show(x, lvl(d, k) === 2)); }));
  [['merchant', '.f-name'], ['mid', '.f-mid']].forEach(([k, s]) => $$(s, root).forEach(i => {      // scan-only boxes: no typing or pasting, filled from the QR
    if (i.dataset.ph === undefined) i.dataset.ph = i.placeholder;
    const lk = !!(d && lkOf(d).includes(k) && lvl(d, k) > 0); i.readOnly = lk; i.classList.toggle('f-locked', lk); i.placeholder = lk ? 'Scan or upload the QR to fill' : i.dataset.ph;
  }));
  const mp = lvl(d, 'photo') ? ((d.minPh || 0) > 0 ? d.minPh : (lvl(d, 'photo') === 2 ? DEFAULT_MIN_PH : 0)) : 0;       // the admin's minimum number of photos / videos (2 when Photos is required and none is set)
  $$('[data-fk="photo"]', root).forEach(w => { if (mp) $$('.rq', w).forEach(x => show(x, true)); const pm = $('.ph-min', w); if (pm) { pm.textContent = mp > 1 ? '(at least ' + mp + ')' : ''; show(pm, mp > 1); } });
}
/* ---- Stock lines on the activity form (activities that take items out of stock, or take them back) ---- */
S.stockItems = []; S.stockAlert = null;
async function loadStockItems() { try { const r = await api('getStockItems', S.token); S.stockItems = r.items || []; S.stockAlert = r.alert; } catch (e) { S.stockItems = []; } }
const stkAllowed = d => S.stockItems.filter(it => (!d.stock.kind || d.stock.kind === it.kind) && (!d.stock.items.length || d.stock.items.some(n => n.toLowerCase() === it.name.toLowerCase())));
const stkDirOf = (rule, l) => rule.mode === 'return' ? 'return' : 'out';      // S/Ns going out or coming back are read from the S/N boxes by the system; the box here is only for quantities (and the free Deployment box)
const stkKind = n => (S.stockItems.find(x => x.name === n) || {}).kind;
const stkIt = n => S.stockItems.find(x => x.name === n) || {};
const stkStep = n => Math.max(1, +stkIt(n).step || 1), stkMax = n => Math.min(9999, +stkIt(n).max || 9999), stkOne = n => stkIt(n).one === true, stkStart = n => stkOne(n) ? 1 : stkStep(n);      // a spin number starts at its step
/* Serial numbers need no stock box: the S/N is scanned or typed in its box and the system finds it in stock. The box is only for quantity items and for things taken back. */
const isYnItem = n => /sim|standee/i.test(n || '');      // SIM and POS Standee are the Yes/No toggles on the form (locked ON when reserved for the TID, otherwise record only)
const stkQtyItems = d => stkAllowed(d).filter(it => it.kind === 'qty' && !isYnItem(it.name));
const stkNeedsBox = d => !!(d && d.stock && (d.stock.free || (d.stock.mode !== 'return' && lvl(d, 'items') > 0 && d.stock.items.length && stkQtyItems(d).length)));      // Items used: a normal box (Off / Optional / Must) listing the items the admin chose; an empty list shows nothing
const stkTaken = (card, skip) => (card.stock || []).filter((l, j) => j !== skip && stkKind(l.item) === 'qty').map(l => l.item);      // a quantity item is listed once: its quantity is changed in its own line
function stkNewLine(rule, items, mode, taken) {
  taken = taken || []; items = items.filter(x => x.kind !== 'qty' || !taken.includes(x.name));
  if (rule.free) { const it = items.filter(x => x.kind === 'serial')[0] || items[0]; return { item: it ? it.name : '', dir: rule.mode, kind: it ? it.kind : 'serial', sn: '', qty: it ? stkStart(it.name) : 1, cond: '', reason: '' }; }
  const dir = 'out', it = items.filter(x => x.kind === 'qty' && !taken.includes(x.name)); return { item: it[0] ? it[0].name : '', dir, sn: '', qty: it[0] ? stkStart(it[0].name) : 1, cond: '', reason: '' }; }
/** Items used: every item the admin chose is on the form with one input (quantity: − 0 +; "Always 1": Yes / No). Nothing to add or pick. */
function renderItemsUsed(card, d) {
  const box = $('.stock-wrap', card.el), items = stkQtyItems(d).filter(x => !(card.resv || []).includes(x.name)), must = lvl(d, 'items') === 2 && !resvOnOf(card).length;
  const key = items.map(x => x.name).join('|'); if (!card.iu || card.iuKey !== key) { card.iuKey = key; card.iu = {}; }
  box.innerHTML = '<label class="form-label"><i class="bi bi-box-seam me-1"></i>Items used' + (must ? ' <span class="rq">*</span>' : '') + '</label>' + items.map(x => {
    const q = +card.iu[x.name] || 0;
    return '<div class="acc-row iu-row" data-n="' + esc(x.name) + '"><span class="acc-n">' + esc(x.name) + '</span>' + (stkOne(x.name)
      ? '<div class="form-check form-switch m-0 d-flex align-items-center gap-2"><input class="form-check-input iu-sw" type="checkbox" role="switch" aria-label="' + esc(x.name) + '"' + (q ? ' checked' : '') + '><span class="small fw-semibold iu-t">' + (q ? 'Yes' : 'No') + '</span></div>'
      : '<div class="stk-spin"><button type="button" class="iu-minus" aria-label="Less">−</button><input type="number" min="0" max="' + stkMax(x.name) + '" step="' + stkStep(x.name) + '" inputmode="numeric" class="iu-qty" value="' + q + '"><button type="button" class="iu-plus" aria-label="More">+</button></div>') + '</div>';
  }).join('');
  show(box, true);
}
$('#merchantList').addEventListener('click', e => {
  const b = e.target.closest('.iu-minus, .iu-plus'); if (!b) return;
  const card = S.cards.find(c => c.el.contains(b)), row = b.closest('.iu-row'); if (!card || !row) return;
  const n = row.dataset.n, st = stkStep(n), mx = stkMax(n), v = Math.floor(+card.iu[n]) || 0;
  card.iu[n] = b.classList.contains('iu-plus') ? Math.min(mx, v + st) : Math.max(0, v - st); $('.iu-qty', row).value = card.iu[n];
});
$('#merchantList').addEventListener('input', e => { if (!e.target.classList.contains('iu-qty')) return; const card = S.cards.find(c => c.el.contains(e.target)), row = e.target.closest('.iu-row'); if (card && row) card.iu[row.dataset.n] = Math.max(0, Math.min(stkMax(row.dataset.n), Math.floor(+e.target.value) || 0)); });
$('#merchantList').addEventListener('change', e => { if (!e.target.classList.contains('iu-sw')) return; const card = S.cards.find(c => c.el.contains(e.target)), row = e.target.closest('.iu-row'); if (!card || !row) return; card.iu[row.dataset.n] = e.target.checked ? 1 : 0; $('.iu-t', row).textContent = e.target.checked ? 'Yes' : 'No'; });
function renderStockBox(card, d) {
  const box = $('.stock-wrap', card.el), rule = d && d.stock;
  if (!rule || !stkNeedsBox(d)) { card.stock = []; card.stockMode = rule ? rule.mode : ''; box.innerHTML = ''; show(box, false); return; }
  if (card.stockMode !== rule.mode) card.stock = [];
  card.stockMode = rule.mode;
  if (!rule.free) { renderItemsUsed(card, d); return; }
  const items = stkAllowed(d), req = false;
  if (rule.free && !card.stock.length && items.length) card.stock.push(stkNewLine(rule, items, rule.mode));
  const title = rule.liab ? 'Items given to the merchant (lost / damaged) *' : rule.free ? (rule.mode === 'return' ? 'Items removed (battery, charger, SIM ...)' : 'Items deployed') : 'Items used (quantity)';
  box.innerHTML = '<label class="form-label"><i class="bi bi-box-seam me-1"></i>' + title + (req ? ' <span class="rq">*</span>' : '') + '</label>' +
    card.stock.map((l, i) => {
      const dir = stkDirOf(rule, l), out = dir === 'out', its = (rule.free ? items.filter(x => x.kind === (l.kind || 'serial')) : out ? items.filter(x => x.kind === 'qty') : items).filter(x => x.kind !== 'qty' || x.name === l.item || !stkTaken(card, i).includes(x.name)), serial = stkKind(l.item) !== 'qty';
      return '<div class="stk-line" data-li="' + i + '">' +
        (rule.free ? '<div class="chips mb-1">' + [['serial', 'With S/N'], ['qty', 'No S/N']].map(c => '<button type="button" class="chip stk-kind' + ((l.kind || 'serial') === c[0] ? ' active' : '') + '" data-k="' + c[0] + '">' + c[1] + '</button>').join('') + '</div>' : '') +
        '<div class="d-flex gap-2 mb-1"><select class="form-select form-select-sm stk-item">' + its.map(it => '<option' + (it.name === l.item ? ' selected' : '') + '>' + esc(it.name) + '</option>').join('') + '</select>' +
        '<button type="button" class="btn btn-sm btn-outline-danger border-0 stk-del" aria-label="Remove"><i class="bi bi-x-lg"></i></button></div>' +
        (serial ? '<div class="input-group input-group-sm"><input class="form-control stk-sn" placeholder="Serial number (scan or type)" value="' + esc(l.sn) + '" autocomplete="off" style="text-transform:uppercase"><button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div>'
                : stkOne(l.item) ? '<div class="d-flex align-items-center gap-2"><span class="small">Quantity</span><span class="stk-fix">× 1 (automatic)</span></div>'
                : '<div class="d-flex align-items-center gap-2"><span class="small">Quantity</span><div class="stk-spin"><button type="button" class="stk-minus" aria-label="Less">−</button><input type="number" min="1" max="' + stkMax(l.item) + '" step="' + stkStep(l.item) + '" inputmode="numeric" class="stk-qty" value="' + (l.qty || stkStart(l.item)) + '"><button type="button" class="stk-plus" aria-label="More">+</button></div>' + (stkStep(l.item) > 1 ? '<span class="small text-muted">by ' + stkStep(l.item) + '</span>' : '') + '</div>') +
        (out ? '' : '<input class="form-control form-control-sm mt-2 stk-reason" maxlength="100" placeholder="Note (optional): condition, why it comes back" value="' + esc(l.reason) + '">') + '</div>';
    }).join('') + (rule.free || items.some(x => x.kind === 'qty' && !stkTaken(card, -1).includes(x.name)) ? '<button type="button" class="btn btn-soft btn-sm stk-add"><i class="bi bi-plus-lg me-1"></i>Add item</button>' : '');
  show(box, true);
}
$('#merchantList').addEventListener('click', e => {
  const w = e.target.closest('.stock-wrap'); if (!w) return;
  const card = S.cards.find(c => c.el.contains(w)); if (!card) return;
  const ln = e.target.closest('[data-li]'), li = ln ? +ln.dataset.li : -1, d = effDef(curType, $('.f-act', card.el).value, S.sub || '');
  if (e.target.closest('.stk-minus') || e.target.closest('.stk-plus')) { const l = card.stock[li], st = stkStep(l.item), mx = stkMax(l.item), up = !!e.target.closest('.stk-plus'), v = Math.floor(+l.qty) || 0; l.qty = up ? Math.min(mx, v + st) : Math.max(st, v - st); $('.stk-qty', ln).value = l.qty; }
  else if (e.target.closest('.stk-del')) { card.stock.splice(li, 1); renderStockBox(card, d); }
  else if (e.target.closest('.stk-add')) { const nl = stkNewLine(d.stock, stkAllowed(d), 'out', stkTaken(card, -1)); if (!nl.item) { toast('Every item is already listed. Change its quantity instead.', 'warning'); return; } card.stock.push(nl); renderStockBox(card, d); }
  else if (e.target.closest('.stk-kind')) { const l = card.stock[li]; l.kind = e.target.closest('.stk-kind').dataset.k; l.item = (stkAllowed(d).filter(x => x.kind === l.kind && (x.kind !== 'qty' || !stkTaken(card, li).includes(x.name)))[0] || {}).name || ''; l.sn = ''; l.qty = stkStart(l.item); renderStockBox(card, d); }
  else if (e.target.closest('.stk-dir')) { const l = card.stock[li]; l.dir = e.target.closest('.stk-dir').dataset.d; const its = stkAllowed(d).filter(x => l.dir === 'out' ? x.kind === 'qty' : true); l.item = (its[0] || {}).name || ''; l.sn = ''; l.cond = ''; renderStockBox(card, d); }
});
$('#merchantList').addEventListener('input', e => {
  const w = e.target.closest('.stock-wrap'); if (!w) return;
  const card = S.cards.find(c => c.el.contains(w)), ln = e.target.closest('[data-li]'); if (!card || !ln) return;
  const l = card.stock[+ln.dataset.li];
  if (e.target.classList.contains('stk-sn')) l.sn = e.target.value.toUpperCase().replace(/\s+/g, '');
  else if (e.target.classList.contains('stk-qty')) l.qty = Math.floor(+e.target.value) || 0;
  else if (e.target.classList.contains('stk-reason')) l.reason = e.target.value;
});
$('#merchantList').addEventListener('change', e => {
  if (!e.target.classList.contains('stk-item')) return;
  const card = S.cards.find(c => c.el.contains(e.target)), ln = e.target.closest('[data-li]'); if (!card || !ln) return;
  const l = card.stock[+ln.dataset.li]; l.item = e.target.value; l.sn = ''; l.qty = stkStart(l.item); renderStockBox(card, effDef(curType, $('.f-act', card.el).value, S.sub || ''));
});
/** Selects an activity: highlights it and shows the extra boxes it needs (phone/tag, old/new S/N). */
/* ---- Track result: Successful / Unsuccessful with a reason (per activity, set by the admin) ---- */
/** The activity's boxes when a record is Unsuccessful (serial / S/N and stock are always off; the admin's Off / Optional / Must per box; photos optional unless kept). */
function failDef(d) {
  const rs = d.res || {}, b = rs.b || {}, o = Object.assign({}, d, { f: Object.assign({}, d.f) });
  FIELD_KEYS.forEach(k => {
    if (k === 'serial' || k === 'oldSn' || k === 'newSn') { o.f[k] = 0; return; }
    if (b[k] === 0 || b[k] === 1 || b[k] === 2) o.f[k] = (k === 'merchant' || k === 'mid') && !b[k] ? 1 : b[k];
  });
  ['sim', 'standee'].forEach(k => { if (o.f[k] > 1) o.f[k] = 1; });
  if (b.photo === undefined && !rs.ph) { o.minPh = 0; if (o.f.photo === 2) o.f.photo = 1; }
  else if (b.photo !== undefined && b.photo !== 2) o.minPh = 0;
  if (o.minPh && !o.f.photo) o.f.photo = 1;
  o.custom = (d.custom || []).filter(f => f.kind !== 'serial' && b[f.id] !== 0).map(f => b[f.id] === 1 ? Object.assign({}, f, { req: false }) : b[f.id] === 2 ? Object.assign({}, f, { req: true }) : f);
  return o;
}
/* ---- Other devices: one record can carry up to 20 devices, each with its own terminal name, MID, TID and serial number ---- */
const devCf = d => ((d && d.custom) || []).filter(f => f.kind !== 'info' && f.kind !== 'scan' && !f.off);      // added fields a device card can show
/** Can this box be set to Shared / Each for the activity? (only boxes the activity shows) */
const devAvail = (d, k) => k === 'custom' ? devCf(d).length > 0 : k === 'items' ? !!(d && d.stock && !d.stock.free && lvl(d, 'items') > 0 && stkQtyItems(d).length) : k === 'ret' ? !!(d && d.ret && d.ret.on) : lvl(d, k) > 0;
const devDe = d => Array.isArray(d && d.de) ? d.de : DEV_DEF;
const devMaxOf = d => Math.max(2, Math.min(10, +(d && d.devMax) || 10));
function devSync(card) {      // keeps what was typed in the device rows
  const rows = $$('.dev-row', card.el); if (!rows.length) return;
  const old = card.devs || [];
  card.devs = rows.map((r, i) => Object.assign({}, old[i] || {}, { name: ($('.dv-name', r) || {}).value || '', mid: ($('.dv-mid', r) || {}).value || '', tid: ($('.dv-tid', r) || {}).value || '', sn: (($('.dv-sn', r) || {}).value || '').toUpperCase(), old: (($('.dv-old', r) || {}).value || '').toUpperCase(), nw: (($('.dv-new', r) || {}).value || '').toUpperCase(), x: Object.assign({}, (old[i] || {}).x, ...$$('.dv-x', r).map(e => ({ [e.dataset.k]: e.value }))), yn: Object.assign({}, (old[i] || {}).yn, ...$$('.dv-yn', r).map(e => ({ [e.dataset.k]: e.checked }))), iu: Object.assign({}, (old[i] || {}).iu, ...$$('.dv-iu', r).map(e => ({ [e.dataset.n]: Math.max(0, Math.floor(+e.value) || 0) }))), cx: Object.assign({}, (old[i] || {}).cx, ...$$('.dv-cx [data-fid]', r).map(e => ({ [e.dataset.fid]: customVal(e) }))) }));
}
function renderDevs(card, d, nosync) {
  const w = $('.dev-wrap', card.el), on = !!(d && d.dev) && !qcOn(card);
  show(w, on); if (!on) { card.devs = []; w.innerHTML = ''; return; }
  if (!nosync) devSync(card); card.devs = card.devs || [];
  const dd = card.res === 'fail' && d.res && d.res.on ? failDef(d) : d, L0 = k => lvl(dd, k), L = k => devDe(d).includes(k) ? L0(k) : 0, EC = k => devDe(d).includes(k) && devAvail(dd, k), max = devMaxOf(d), star = k => L(k) === 2 ? ' <span class="rq">*</span>' : '';
  const retOn = !!(d.ret && d.ret.on) && card.res !== 'fail' && devDe(d).includes('ret');
  const firstQ = ['merchant', 'mid', 'tid'].find(k => L(k) > 0);      // the small Scan / Upload QR buttons sit beside the first QR-related box, as on device 1
  const qTools = (d.noScan && d.noUp) ? '' : '<span class="qr-tools d-inline-flex gap-1 flex-none">' + (d.noScan ? '' : '<button type="button" class="btn btn-soft btn-xs dv-scan"><i class="bi bi-qr-code-scan me-1"></i>Scan QR</button>') + (d.noUp ? '' : '<button type="button" class="btn btn-soft btn-xs dv-up"><i class="bi bi-image me-1"></i>Upload QR</button>') + '</span>';
  const lblQ = (k, name, input) => L(k) ? '<div class="mb-2"><div class="d-flex justify-content-between align-items-end gap-2 mb-1 lbl-row"><label class="form-label mb-0">' + name + star(k) + '</label>' + (k === firstQ ? '<span class="qr-slot">' + qTools + '</span>' : '') + '</div>' + input + '</div>' : '';
  const row = (v, i) => { v.ret = v.ret || {};
    return '<div class="dev-row' + (v.col ? ' dv-col' : '') + '" data-i="' + i + '"><div class="d-flex justify-content-between align-items-center mb-1 dv-hd" role="button" tabindex="0" aria-expanded="' + (v.col ? 'false' : 'true') + '"><span class="d-flex align-items-center gap-2 min-w-0"><i class="bi bi-chevron-down dv-chev"></i><b class="small">Device ' + (i + 2) + '</b><span class="dv-sum small text-muted text-truncate">' + esc([v.name, v.mid].filter(Boolean).join(' · ')) + '</span></span><button type="button" class="btn btn-sm btn-outline-danger border-0 dv-del" aria-label="Remove device"><i class="bi bi-x-lg"></i></button></div><div class="dev-body">' +
    lblQ('merchant', 'Terminal name', '<input class="form-control dv-name" maxlength="120" autocomplete="off" value="' + esc(v.name || '') + '">') +
    lblQ('mid', 'MID', '<input class="form-control dv-mid" inputmode="numeric" maxlength="20" autocomplete="off" value="' + esc(v.mid || '') + '">') +
    lblQ('tid', 'TID', '<input class="form-control dv-tid" maxlength="30" autocomplete="off" value="' + esc(v.tid || '') + '">') +
    (firstQ ? '<input type="file" accept="image/*" class="dv-qrfile hidden">' : '') +
    ['sim', 'standee'].map(k => L(k) ? '<div class="yn-row mb-2' + ((v.yn || {})[k] ? ' on' : '') + '"><label class="form-check-label">' + FIELD_NAMES[k] + '</label><div class="form-check form-switch m-0"><input class="form-check-input dv-yn" data-k="' + k + '" type="checkbox" role="switch" aria-label="' + FIELD_NAMES[k] + '"' + ((v.yn || {})[k] ? ' checked' : '') + '><span class="yn-t small fw-semibold">' + ((v.yn || {})[k] ? 'Yes' : 'No') + '</span></div></div>' : '').join('') +
    (L('serial') ? '<div class="mb-1"><label class="form-label">Serial number' + star('serial') + '</label><div class="input-group"><input class="form-control dv-sn" autocapitalize="characters" autocomplete="off" value="' + esc(v.sn || '') + '"><button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div></div>' : '') +
    (L('oldSn') ? '<div class="mb-2"><label class="form-label">Old S/N' + star('oldSn') + '</label><div class="input-group"><input class="form-control dv-old" autocapitalize="characters" autocomplete="off" value="' + esc(v.old || '') + '"><button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div></div>' : '') +
    (L('newSn') ? '<div class="mb-2"><label class="form-label">New S/N' + star('newSn') + '</label><div class="input-group"><input class="form-control dv-new" autocapitalize="characters" autocomplete="off" value="' + esc(v.nw || '') + '"><button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div></div>' : '') +
    (L('hours') ? '<div class="mb-2"><label class="form-label">Business hours' + star('hours') + '</label><div class="d-flex align-items-center gap-2"><span class="small text-muted">Open</span><input type="time" class="form-control dv-x" data-k="hOpen" value="' + esc((v.x || {}).hOpen || '') + '"><span class="small text-muted">Close</span><input type="time" class="form-control dv-x" data-k="hClose" value="' + esc((v.x || {}).hClose || '') + '"></div></div>' : '') +
    (EC('custom') ? '<div class="dv-cx"></div>' : '') +
    (EC('items') ? '<div class="acc-wrap"><div class="form-label mt-2"><i class="bi bi-box-seam me-1"></i>Items used</div>' + stkQtyItems(dd).map(x => '<div class="acc-row"><span class="acc-n">' + esc(x.name) + '</span><input type="number" class="form-control dv-iu" data-n="' + esc(x.name) + '" min="0" max="' + (stkOne(x.name) ? 1 : stkMax(x.name)) + '" step="' + (stkOne(x.name) ? 1 : stkStep(x.name)) + '" inputmode="numeric" style="width:90px" value="' + ((v.iu || {})[x.name] || 0) + '"></div>').join('') + '</div>' : '') +
    DEV_XK.map(k => L(k) ? '<div class="mb-2"><label class="form-label">' + FIELD_NAMES[k] + star(k) + '</label><input class="form-control dv-x" data-k="' + k + '" maxlength="' + (k === 'remarks' ? 500 : 120) + '" autocomplete="off" value="' + esc((v.x || {})[k] || '') + '"></div>' : '').join('') +
    (retOn ? '<div class="acc-wrap"><div class="form-label mt-2"><i class="bi bi-box-arrow-in-down me-1"></i>Returned items</div>' + d.ret.items.map(x => { const s = v.ret[x.n] || x.df || '1'; return '<div class="acc-row" data-n="' + esc(x.n) + '"><span class="acc-n">' + esc(x.n) + '</span><span class="acc-st">' + RET_ST.map(p => '<button type="button" class="acc-b' + (s === p[0] ? ' on-' + p[0] : '') + '" data-s="' + p[0] + '">' + p[1] + '</button>').join('') + '</span></div>'; }).join('') + '</div>' : '') +
    '</div></div>'; };
  w.innerHTML = '<div class="dev-title"><i class="bi bi-hdd-network me-1"></i>More devices of this merchant' + (card.devs.length > 1 ? '<button type="button" class="btn btn-link btn-sm p-0 ms-2 dv-allcol">' + (card.devs.every(x => x.col) ? 'Expand all' : 'Collapse all') + '</button>' : '') + '</div>' + card.devs.map(row).join('') +
    (card.devs.length + 1 < max ? '<button type="button" class="btn btn-soft btn-sm dv-add"><i class="bi bi-plus-lg me-1"></i>Add device <span class="text-muted">(' + card.devs.length + '/' + (max - 1) + ')</span></button>' : '<div class="small text-muted">That is the most devices for one record (' + max + ').</div>');
  const cfl = devCf(dd);
  $$('.dev-row', w).forEach((r, i) => { const bx = $('.dv-cx', r); if (!bx) return; renderCustom(bx, { custom: cfl }); $$('[data-fid]', bx).forEach(el => { const sv = ((card.devs[i] || {}).cx || {})[el.dataset.fid]; if (sv != null) setCustomVal(el, sv); }); });
}
function devWire(card) {
  const w = $('.dev-wrap', card.el), cur = () => { const a = $('.f-act', card.el).value; return a ? effDef(curType, a, S.sub || '') : null; };
  w.addEventListener('change', async e => { const f = e.target.closest('.dv-qrfile'); if (f) { const row = f.closest('.dev-row'); await decodeFile({ dev: row }, f.files[0], $('.dv-up', row)); f.value = ''; } });
  w.addEventListener('click', e => {
    if (e.target.closest('.dv-add')) { devSync(card); card.devs.push({}); renderDevs(card, cur(), true); /* no auto focus: the keyboard opens only when the user taps a box */ return; }      // focus now (inside the tap) and once more after the layout settles, so the keyboard and cursor appear
    const up = e.target.closest('.dv-up'); if (up) { const f = $('.dv-qrfile', up.closest('.dev-row')); if (f) f.click(); return; }
    const sc = e.target.closest('.dv-scan'); if (sc) { S.qcCard = null; S.scanTarget = { dev: sc.closest('.dev-row') }; S.snInput = null; scanMode(false); scanModal.show(); return; }
    const rb = e.target.closest('.acc-b');
    if (rb) { devSync(card); const r = rb.closest('.dev-row'), v = card.devs[+r.dataset.i]; v.ret = v.ret || {}; v.ret[rb.closest('.acc-row').dataset.n] = rb.dataset.s; $$('.acc-b', rb.parentNode).forEach(x => { x.className = 'acc-b' + (x === rb ? ' on-' + x.dataset.s : ''); }); return; }
    const del = e.target.closest('.dv-del');
    if (del) { devSync(card); card.devs.splice(+del.closest('.dev-row').dataset.i, 1); renderDevs(card, cur(), true); }
  });
  const devToggle = (r, col) => { const i = +r.dataset.i, v = card.devs[i]; if (!v) return; v.col = col; r.classList.toggle('dv-col', col); const h = $('.dv-hd', r); if (h) h.setAttribute('aria-expanded', col ? 'false' : 'true'); const sm = $('.dv-sum', r); if (sm) sm.textContent = [$('.dv-name', r) && $('.dv-name', r).value.trim(), $('.dv-mid', r) && $('.dv-mid', r).value.trim()].filter(Boolean).join(' · '); const ab = $('.dv-allcol', w); if (ab) ab.textContent = card.devs.every(x => x.col) ? 'Expand all' : 'Collapse all'; };
  w.addEventListener('click', e => { if (e.target.closest('.dv-del, .dv-add')) return; const ac = e.target.closest('.dv-allcol'); if (ac) { const to = !card.devs.every(x => x.col); $$('.dev-row', w).forEach(r => devToggle(r, to)); return; } const h = e.target.closest('.dv-hd'); if (h) { const r = h.closest('.dev-row'); devToggle(r, !r.classList.contains('dv-col')); } });
  w.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('dv-hd')) { e.preventDefault(); const r = e.target.closest('.dev-row'); devToggle(r, !r.classList.contains('dv-col')); } });
  w.addEventListener('change', e => { if (e.target.classList.contains('dv-yn')) syncYn(e.target); });
  w.addEventListener('input', e => {
    const t = e.target;
    if (t.classList.contains('dv-tid')) t.dataset.auto = '';

  });
}
/** The boxes shown on a merchant card follow its result: the normal rules, or the Unsuccessful rules. */
/* ---- Visit type (On site / Remote ...): the admin names the types and the points of each ---- */
const vtName = d => (d && d.vt && d.vt.name) || 'Visit type';
function renderVt(card, d) {
  const w = $('.vt-wrap', card.el), on = !!(d && d.vt && d.vt.on && d.vt.o.length);
  show(w, on); if (!on) { card.vt = ''; w.innerHTML = ''; return; }
  if (!d.vt.o.some(x => x.n === card.vt)) card.vt = '';
  w.innerHTML = '<label class="form-label">' + esc(vtName(d)) + ' <span class="rq">*</span></label><div class="chips">' + d.vt.o.map(x => '<button type="button" class="chip vt-chip' + (card.vt === x.n ? ' active' : '') + '" data-n="' + esc(x.n) + '">' + esc(x.n) + '</button>').join('') + '</div>';
}
/* ---- Returned items (Return / Terminate): each item is 1 / N/a / Damaged / Lost, set per activity by the admin; Replacement can also ask the condition of the old POS ---- */
const RET_ST = [['1', '1'], ['n', 'N/a'], ['d', 'Damaged'], ['l', 'Lost']];
function renderRet(card, d) {
  const w = $('.ret-wrap', card.el), fail = card.res === 'fail';
  const list = d && d.ret && d.ret.on && !fail ? d.ret.items : [];
  show(w, !!list.length); if (!list.length) { card.ret = null; w.innerHTML = ''; return; }
  const key = list.map(x => x.n).join('|');
  if (!card.ret || card.retKey !== key) { card.retKey = key; card.ret = {}; list.forEach(x => { card.ret[x.n] = x.df || '1'; }); }
  w.innerHTML = '<div class="form-label"><i class="bi bi-box-arrow-in-down me-1"></i>Returned items</div>' + list.map(x => '<div class="acc-row" data-n="' + esc(x.n) + '"><span class="acc-n">' + esc(x.n) + '</span><span class="acc-st">' + RET_ST.map(p => '<button type="button" class="acc-b' + (card.ret[x.n] === p[0] ? ' on-' + p[0] : '') + '" data-s="' + p[0] + '">' + p[1] + '</button>').join('') + '</span></div>').join('');
}
function retWire(card) {
  $('.ret-wrap', card.el).addEventListener('click', e => { const b = e.target.closest('.acc-b'); if (!b) return; card.ret[b.closest('.acc-row').dataset.n] = b.dataset.s; $$('.acc-b', b.parentNode).forEach(x => { x.className = 'acc-b' + (x === b ? ' on-' + x.dataset.s : ''); }); });
}
function vtWire(card) {
  $('.vt-wrap', card.el).addEventListener('click', e => { const b = e.target.closest('.vt-chip'); if (!b) return; card.vt = b.dataset.n; $$('.vt-chip', card.el).forEach(x => x.classList.toggle('active', x === b)); });
}
function resApply(card) {
  const a = $('.f-act', card.el).value; if (!a) return;
  const d = effDef(curType, a, S.sub || ''); if (!d) return;
  const fail = card.res === 'fail' && d.res && d.res.on, dd = fail ? failDef(d) : d;
  applyLevels(card.el, dd);
  if (fail || card._cf) { renderCustom($('.custom-wrap', card.el), dd); card._cf = !!fail; }
  renderDevs(card, d);      // extra fields are redrawn only when the result switches
  renderRet(card, d);
  updateLocCard();
}
function resDef(card) { const a = $('.f-act', card.el).value, d = a ? effDef(curType, a, S.sub || '') : null; return d && d.res && d.res.on ? d.res : null; }
function renderRes(card, d) {
  const rs = d && d.res && d.res.on ? d.res : null;
  show($('.res-wrap', card.el), !!rs);
  card.el.classList.toggle('res-ph', !!(rs && rs.ph));
  if (!rs) { card.res = 'ok'; card.why = ''; card.el.classList.remove('res-fail'); return; }
  paintRes(card, rs);
}
function paintRes(card, rs) {
  const fail = card.res === 'fail', was = card._rf;
  card.el.classList.toggle('res-fail', fail);
  if (was !== fail) { card._rf = fail; resApply(card); }
  $$('.res-seg button', card.el).forEach(b => b.classList.toggle('active', b.dataset.v === (card.res || 'ok')));
  show($('.res-why', card.el), fail);
  if (!fail) return;
  const list = rs.r.concat(rs.o ? ['Other'] : []);
  $('.res-chips', card.el).innerHTML = list.map(x => '<button type="button" class="chip' + (card.why === x ? ' active' : '') + '" data-r="' + esc(x) + '">' + esc(x) + '</button>').join('');
  show($('.res-note-w', card.el), !!card.why);
  $('.res-note', card.el).placeholder = card.why === 'Other' ? 'Write the reason (required)' : 'Note (optional)';
  $('.res-hint', card.el).textContent = 'Serial number and stock boxes are skipped.' + (rs.ph ? ' Photos are still required.' : ' Photos are optional.');
}
function resWire(card) {
  $('.res-seg', card.el).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; card.res = b.dataset.v; if (card.res !== 'fail') card.why = '';
    const rs = resDef(card); if (rs) paintRes(card, rs);
  });
  $('.res-chips', card.el).addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return; card.why = card.why === b.dataset.r ? '' : b.dataset.r;
    const rs = resDef(card); if (rs) paintRes(card, rs);
    if (card.why === 'Other') $('.res-note', card.el).focus();
  });
}
function setAct(card, a) {
  const changed = $('.f-act', card.el).value !== a;
  $('.f-act', card.el).value = a;
  if (a && !$$('.act-chips .chip', card.el).some(b => b.dataset.a === a)) actChips(card);
  $$('.act-chips .chip', card.el).forEach(b => b.classList.toggle('active', b.dataset.a === a));
  const d = effDef(curType, a, S.sub || '');
  applyLevels(card.el, d);
  { // the small Scan / Upload QR buttons sit beside the first QR-related box this activity shows (merchant name, else MID, else TID)
    const first = ['merchant', 'mid', 'tid'].find(k => lvl(d, k) > 0), tools = $('.qr-tools', card.el);
    if (first) { $('[data-fk="' + first + '"] .qr-slot', card.el).appendChild(tools); }
    show(tools, !!first);
    show($('.btn-scan', tools), !(d && d.noScan)); show($('.btn-upload', tools), !(d && d.noUp)); if (d && d.noScan && d.noUp) show(tools, false);      // the admin can hide either button per activity
  }
  show($('.act-hint', card.el), !d);
  if (changed) { card.res = 'ok'; card.why = ''; card.devs = []; $('.dev-wrap', card.el).innerHTML = ''; card.vt = ''; card.ret = null; }
  renderRes(card, d);
  renderCustom($('.custom-wrap', card.el), d);
  renderStockBox(card, d); resvCheck(card);      // a TID typed before the activity was chosen is matched now
  renderDevs(card, d);
  renderVt(card, d);
  renderRet(card, d);
  applyOrder(card.el, d);
  card._rf = undefined; if (card.res === 'fail') resApply(card);
  if (changed) { resetToggles(card.el); card.ynRes = {}; simCheckSoon(card); }      // every toggle starts at No
  updateDateLabel(card); updateLocCard(); fillCommuneAll(); qcSync(card);
}
/** The location card is shown while some merchant card still needs a location (admin: Location box = optional or must). */
function updateLocCard() {
  const ds = S.cards.map(c => { const a = $('.f-act', c.el).value, d0 = a ? effDef(curType, a, S.sub || '') : null; return d0 && d0.res && d0.res.on && c.res === 'fail' ? failDef(d0) : d0; });
  const lockLoc = ds.some(d => d && d.dist && d.dist.on), needLoc = lockLoc || ds.some(d => d && lvl(d, 'location') > 0), needDist = ds.some(d => d && lvl(d, 'commune') > 0), needProv = ds.some(d => d && lvl(d, 'province') > 0);
  show($('#locCard'), needLoc || needDist || needProv); show($('#locRow'), needLoc); show($('#distRow'), needDist || needProv); show($('#distWrap'), needDist); show($('#provWrap'), needProv); $('#provWrap').classList.toggle('col-12', needProv && !needDist); $('#provWrap').classList.toggle('col-6', !(needProv && !needDist)); $('#distWrap').classList.toggle('col-12', needDist && !needProv); $('#distWrap').classList.toggle('col-6', !(needDist && !needProv));
  show($('#provStar'), ds.some(d => d && lvl(d, 'province') === 2));
  show($('#locStar'), lockLoc || ds.some(d => d && lvl(d, 'location') === 2)); show($('#locStar2'), lockLoc || ds.some(d => d && lvl(d, 'location') === 2));
  /* distance points: the place must be the real GPS position (no pin on the map, no typed coordinates) */
  $('#locLat').readOnly = $('#locLon').readOnly = lockLoc; show($('#locPick'), !lockLoc); $$('#locRow .loc-x').forEach(b => show(b, !lockLoc));
  $('#locRefresh').parentNode.className = lockLoc ? 'col-12' : 'col-6'; show($('#locLock'), lockLoc);
  if (lockLoc && geo.manual) refreshLocation();
  show($('#distStar'), ds.some(d => d && lvl(d, 'commune') === 2));
}
function updateDateLabel(card) {
  $('.date-lbl', card.el).textContent = dateLabel($('.f-act', card.el).value);
}
/** Applies the current tab to one card: its activity list (the boxes follow the chosen activity). */
function applyType(card) {
  fillActivities(card); fillPtypeChips(card);
}
function setType(t) {
  if (!TYPES.includes(t)) t = TYPES[0];
  curType = t;
  try { localStorage.setItem('it_type', t); } catch (e) {}
  $$('#typeTabs button').forEach(b => b.classList.toggle('active', b.dataset.type === t));
  $$('.ty').forEach(el => { el.textContent = t; });
  try { paintSummary(); } catch (e) {}
  fillSubs(); S.cards.forEach(applyType);
  const sb = $('#submitBtn');
  if (sb && !sb.disabled) sb.innerHTML = '<i class="bi bi-send me-1"></i>Submit ' + t + ' records';
}

// Paste your Apps Script Web app URL (ends with /exec) here:
const API_URL = (window.APP_CONFIG && window.APP_CONFIG.apiUrl) || 'PASTE_YOUR_WEB_APP_URL_HERE';      // the address now lives in config.js, so a new app.js never needs it pasted

async function api(fn, ...args) {
  let json;
  try {
    // No Content-Type header on purpose: keeps it a "simple" request, so no CORS preflight.
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ fn, args }), redirect: 'follow' });
    json = await res.json();
  } catch (e) {
    const ne = new Error('Cannot reach the server. Check your connection and API_URL.'); ne.net = true; throw ne;
  }
  if (!json.ok) {
    const msg = String(json.error || 'Unknown error');
    if (msg.includes('SESSION_EXPIRED')) { logout(true); throw new Error('Session expired. Please sign in again.'); }
    throw new Error(msg.replace(/^Error:\s*/, ''));
  }
  return json.data;
}

function toast(msg, type = 'dark') {
  const el = document.createElement('div');
  el.className = 'toast align-items-center text-bg-' + type + ' border-0';
  el.innerHTML = '<div class="d-flex"><div class="toast-body">' + esc(msg) + '</div><button class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div>';
  $('#toasts').appendChild(el);
  const t = new bootstrap.Toast(el, { delay: 3200 });
  el.addEventListener('hidden.bs.toast', () => el.remove());
  t.show();
}

function busy(btn, on, label) {
  if (on) { btn.dataset.html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>' + (label || 'Please wait…'); }
  else { btn.disabled = false; btn.innerHTML = btn.dataset.html || btn.innerHTML; }
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

/* ============================ Theme (light / dark) ============================ */
const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function isDark() {
  const t = document.documentElement.getAttribute('data-theme');
  return t ? t === 'dark' : !!(darkQuery && darkQuery.matches);
}
function applyTheme() {
  const dark = isDark();
  $$('.theme-toggle i').forEach(i => { i.className = 'bi ' + (dark ? 'bi-sun-fill' : 'bi-moon-stars-fill'); });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0f1020' : '#4f46e5');
  if (window.Chart && S.chart) drawChart();
}
$$('.theme-toggle').forEach(b => b.addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  store.set('it_theme', next);
  applyTheme();
}));
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);

/* ============================ Auth ============================ */
function showLogin() { show($('#appView'), false); show($('#loginView'), true); $('#loginUser').focus(); }

/** The role as people see it: the stored value "Supervisor" is shown as "Admin Lite". */
const roleName = r => r === 'Supervisor' ? 'Admin Lite' : r;
/** Admin or Supervisor: may look at other people's records (a supervisor: the staff of their branch, read-only). */
const isWide = () => !!(S.user && (S.user.role === 'Admin' || S.user.role === 'Supervisor'));
/** Chart.js, Leaflet and ZXing are not needed for the first screen: they load after the app is up, or the first time they are used. */
const LIB_URL = { zxing: 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js', leaflet: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js', chart: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js' };
const LIB_OK = { zxing: () => typeof ZXing !== 'undefined', leaflet: () => typeof L !== 'undefined' && !!L.map, chart: () => typeof Chart !== 'undefined' }, libP = {};
function ensureLib(k) {
  if (LIB_OK[k]()) return Promise.resolve();
  return libP[k] || (libP[k] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = LIB_URL[k]; s.onload = res; s.onerror = () => { delete libP[k]; rej(new Error('Could not load ' + k)); }; document.head.appendChild(s); }));
}
function libsIdle() { const go = () => ['chart', 'leaflet', 'zxing'].forEach(k => ensureLib(k).catch(() => {})); if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 6000 }); else setTimeout(go, 3000); }
async function showApp() {
  show($('#loginView'), false); show($('#appView'), true);
  {   // the form opens at once from the saved catalog; the fresh one is fetched meanwhile (and replaces it when nothing has been filled in yet)
    let saved = null; try { saved = JSON.parse(store.get('it_catalog') || 'null'); } catch (e) {}
    const fresh = api('getCatalog', S.token).then(c => { try { store.set('it_catalog', JSON.stringify(c)); } catch (e) {} return c; });
    if (saved && Array.isArray(saved) && saved.length) {
      setCatalog(saved);
      fresh.then(c => { if (JSON.stringify(c) !== JSON.stringify(saved) && S.cards.every(cd => !$('.f-act', cd.el).value)) { setCatalog(c); setType(curType); } }).catch(() => {});
    } else { try { setCatalog(await fresh); } catch (e) {} }
  }
  loadStockItems().then(() => S.cards.forEach(cd => { const a = $('.f-act', cd.el).value, d = a ? effDef(curType, a, S.sub || '') : null; if (d && d.stock) renderStockBox(cd, d); }));      // the stock list no longer holds the screen back
  libsIdle();
  const admin = S.user.role === 'Admin';
  $('#whoName').textContent = S.user.username;
  $('#whoRole').textContent = ' · ' + roleName(S.user.role);
  show($('#navUsers'), admin); paintTabs();
  paintStaffVis(); show($('#branchWrap'), admin); setTimeout(tkBadge, 4000); show($('#reviewBtn'), admin);
  deskSync();
  show($('#chartCard'), false);
  show($('#catCard'), admin); show($('#rulesCard'), admin);
  if (!S.cards.length) addMerchant();
  setType(curType);
  switchTab('new');
  loadSummary(); loadLast();
  refreshLocation();
  setTimeout(loadStampCfg, 1500);      // not needed to open the form: the first screen's calls go first
  S.deferProbe = new Promise(ok => setTimeout(ok, 1800)).then(() => api('deferInfo', S.token)).then(() => { S.deferOk = true; }, e => { S.deferOk = e.net ? undefined : false; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token) api('ping', S.token).catch(() => {}); });
  clearInterval(S.keep); S.keep = setInterval(() => { if (!document.hidden && S.token) api('ping', S.token).catch(() => {}); }, 240000);      // keeps the server awake while the app is open, so the next tap is not a cold start      // an older backend: the photos go with the record as before
  qMeta(); qKick(1500);
}

function logout(silent) {
  if (S.token) api('logout', S.token).catch(() => {});
  S.token = null; S.user = null;
  deskBuilt = false; $('#deskNav').innerHTML = ''; document.body.classList.remove('desk'); show($('#deskNav'), false);      // the sidebar is rebuilt for whoever signs in next
  store.del('it_token');
  $('#loginPin').value = '';
  showLogin();
  if (!silent) toast('Signed out');
}

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#loginBtn'), err = $('#loginError');
  show(err, false); busy(btn, true, 'Signing in…');
  try {
    const r = await api('login', $('#loginUser').value, $('#loginPin').value, await deviceInfo());
    S.token = r.token; S.user = r.user; store.set('it_token', r.token);
    showApp();
  } catch (ex) { err.textContent = ex.message; show(err, true); }
  busy(btn, false);
});
$('#logoutBtn').addEventListener('click', () => logout(false));
const pinModal = new bootstrap.Modal($('#pinModal'));
$('#whoBtn').addEventListener('click', () => {
  ['#pinCur', '#pinNew', '#pinCfm'].forEach(s => { $(s).value = ''; }); show($('#pinError'), false);
  $('#pinWho').textContent = S.user ? S.user.username + (S.user.staffId ? ' · Staff ID ' + S.user.staffId : '') + (S.user.branch ? ' · Branch ' + S.user.branch : '') : '';
  pinModal.show();
});
$('#pinForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#pinSave'), err = $('#pinError'); show(err, false);
  if ($('#pinNew').value !== $('#pinCfm').value) { err.textContent = 'The new PIN and the confirmation do not match.'; show(err, true); return; }
  busy(btn, true, 'Saving…');
  try { await api('changePin', S.token, $('#pinCur').value, $('#pinNew').value, $('#pinCfm').value); pinModal.hide(); toast('PIN changed. Use it the next time you sign in.', 'success'); }
  catch (ex) { err.textContent = ex.message; show(err, true); }
  busy(btn, false);
});

/* ============================ Tabs ============================ */
function switchTab(name) {
  if (['records', 'tasks', 'stock', 'points'].includes(name) && !canTab(name)) name = 'new';      // a tab the admin did not allow
  ['new', 'records', 'map', 'stock', 'tasks', 'users', 'points'].forEach(t => show($('#pane-' + t), t === name));
  $$('.bottom-nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  if (typeof sbPaint === 'function') sbPaint();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'records') { loadRecords(); loadTeam(); }
  if (name === 'map') mapTabOpen();
  if (name === 'stock') { loadStock(); loadStockReq(); }
  if (name === 'points') { bkBtn(); loadPoints(); }
  if (name === 'tasks') loadTasks();
  if (name === 'users') { loadUsers(); renderCatSummary(); loadTemplate(); loadCols(); loadArch(); api('getEditRules', S.token).then(r => { S.gRules = r; paintRules(); }).catch(() => {}); }
  deskPaint(name);
}
$$('.bottom-nav button').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

/* ============================ Summary ============================ */
async function loadSummary() {
  try {
    if (!S.sum) { const c = store.get('it_sum_' + S.user.username); if (c) { S.sum = JSON.parse(c); paintSummary(); } }      // the last card shows at once, the fresh numbers replace it
    const s = await api('getSummary', S.token);
    S.sum = s; paintSummary(); try { store.set('it_sum_' + S.user.username, JSON.stringify(s)); } catch (e) {}
    S.pending = s.pending || 0; paintPending();
  } catch (e) { /* non-fatal */ }
}
/** The compact card: points this month against the target, today / month / all time, today's counts by category, and the chosen category's activities (counts only). */
function sumOpen(on) { $('#sumCard').classList.toggle('sm-closed', !on); $('#sumTog').setAttribute('aria-expanded', on ? 'true' : 'false'); try { localStorage.setItem('it_sum_open', on ? '1' : '0'); } catch (e) {} }
$('#sumTog').addEventListener('click', e => { e.stopPropagation(); sumOpen($('#sumCard').classList.contains('sm-closed')); });
try { if (localStorage.getItem('it_sum_open') === '1') sumOpen(true); } catch (e) {}
function paintSummary() {
  const s = S.sum; if (!s) return;
  const m = s.month, sp = '<span class="sp">·</span>', n2 = v => String(Math.round((+v || 0) * 100) / 100), MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const scope = s.isSup ? 'Branch ' + (s.branch || '') + ' today' : s.isAdmin ? 'All staff today' : 'Today';
  if (m) {
    const mn = MN[(+m.ym.slice(5, 7) || 1) - 1];
    $('#sumPtLab').textContent = 'Your points · ' + mn;
    $('#sumPts').textContent = n2(m.pts);
    $('#sumTgt').textContent = m.target ? '/ ' + n2(m.target) : 'pts';
    const wdm = m.daily > 0, has = m.target > 0, pct = has ? Math.min(100, Math.round(m.pts / m.target * 100)) : 0, exp = !has ? 0 : wdm ? m.daily * m.wdDone : m.target * m.dom / m.dim, diff = has ? Math.round(m.pts - exp) : 0, left = wdm ? m.wdTotal - m.wdDone : m.dim - m.dom, frac = wdm ? (m.wdTotal ? m.wdDone / m.wdTotal : 0) : m.dom / m.dim;
    show($('#sumBar'), has); show($('#sumSub'), has); show($('#sumPace'), has);
    if (has) {
      $('#sumFill').style.width = pct + '%'; $('#sumTick').style.left = Math.min(99, Math.round(frac * 100)) + '%';
      $('#sumPct').textContent = Math.round(m.pts / m.target * 100) + '%' + (wdm ? ' · ' + m.wdDone + ' of ' + m.wdTotal + ' working days' : '');
      $('#sumLeft').textContent = (m.pts >= m.target ? 'Target reached' : n2(m.target - m.pts) + ' to go') + ' · ' + (left ? left + (wdm ? ' working ' : ' ') + (left > 1 ? 'days' : 'day') + ' left' : (wdm ? 'no working days left' : 'last day'));
      const pl = $('#sumPace'); pl.classList.toggle('g', diff >= 0); pl.textContent = diff >= 0 ? (diff ? diff + ' ahead of pace' : 'On pace') : Math.abs(diff) + ' behind pace';
    }
  } else { $('#sumPtLab').textContent = 'Points'; $('#sumPts').textContent = '–'; $('#sumTgt').textContent = ''; show($('#sumBar'), false); show($('#sumSub'), false); show($('#sumPace'), false); }
  $('#sumL1').innerHTML = scope + ' <b>' + s.today + '</b>' + (m && m.daily > 0 ? (m.rest ? sp + 'Rest day' : sp + '<b>' + n2(m.ptsToday) + '</b> / ' + n2(m.daily) + ' pts') : '') + (m ? sp + 'Month <b>' + m.n + '</b>' : '');
  const bt = s.byType || [];
  show($('#sumL2'), false);      // the per-category list of today is gone: the "Today" line of the selected category below replaces it
  const c = m && m.byType && m.byType[curType], l3 = $('#sumL3');
  if (m && TYPES.includes(curType)) {
    let h = '<b>' + esc(shortName(curType)) + '</b> · this month ' + (c ? '<b>' + c.n + '</b>' : '<b>0</b>');
    if (c && c.nToday) h += sp + 'today <b>' + c.nToday + '</b>';
    const acts = c ? Object.keys(c.acts).sort((x, y) => c.acts[y] - c.acts[x]) : [];
    if (acts.length) h += '<br>' + acts.map(k => esc(k) + ' <i>' + c.acts[k] + '</i>').join('<span class="sp">|</span>');
    const td = c && c.td ? Object.keys(c.td).sort((x, y) => c.td[y].pts - c.td[x].pts || c.td[y].n - c.td[x].n) : [];
    h += '<br><b>Today</b> ' + (td.length ? td.map(k => esc(k) + ' <i>' + c.td[k].n + '</i> <span style="font-size:.85em">' + n2(c.td[k].pts) + ' pts</span>').join('<span class="sp">|</span>') : '<span class="text-muted">no records yet</span>');
    l3.innerHTML = h; show(l3, true);
  } else show(l3, false);
}

/* ============================ KHQR parsing ============================ */
function parseTLV(str) {
  const out = {}; let i = 0;
  while (i + 4 <= str.length) {
    const tag = str.substr(i, 2), len = parseInt(str.substr(i + 2, 2), 10);
    if (isNaN(len) || i + 4 + len > str.length) break;
    out[tag] = str.substr(i + 4, len);
    i += 4 + len;
  }
  return out;
}
function parseKHQR(text) {
  const top = parseTLV(text.trim());
  if (!top['00'] && !top['59']) return null;
  const name = (top['59'] || '').trim();
  let mid = '';
  if (top['30']) { const s = parseTLV(top['30']); mid = s['01'] || s['00'] || ''; }
  if (!mid && top['29']) { const s = parseTLV(top['29']); mid = s['01'] || s['00'] || ''; }
  let tid = '';
  if (top['62']) { const s = parseTLV(top['62']); tid = (s['07'] || '').trim(); }   // Additional data > Terminal label
  return { name, mid, tid };
}
const NOQR = 'No QR found';
function setQRFields(card, name, mid, tid) {
  const n = $('.f-name', card.el), m = $('.f-mid', card.el);
  { const ti = $('.f-tid', card.el); if (tid) { ti.value = tid.toUpperCase(); delete ti.dataset.auto; ti.dataset.qr = '1'; } else if (ti.dataset.qr === '1') { ti.value = ''; delete ti.dataset.qr; } }      // the TID comes from the QR tag; an old one read from an earlier QR is cleared
  simCheckSoon(card);
  // Overwrite with new values; clear an old "No QR found" marker; leave manual text alone otherwise.
  if (name) n.value = name; else if (n.value === NOQR) n.value = '';
  if (mid) m.value = mid; else if (m.value === NOQR) m.value = '';
  refreshMidLabel(m, curType); autoTid(card.el);
}
function markNoQR(card) {
  if (!card || !card.el) return;      // an other-device row has no placeholder boxes to mark
  $('.f-name', card.el).value = NOQR;
  $('.f-mid', card.el).value = NOQR;
}
function applyDevQR(row, text) {      // an other-device card: fill its name, MID and TID from the KHQR
  const r = parseKHQR(text);
  if (!r || (!r.name && !r.mid && !r.tid)) { toast('QR read, but it is not a KHQR code.', 'warning'); return false; }
  const set = (sel, v, up) => { const e = $(sel, row); if (e && v) { e.value = up ? v.toUpperCase() : v; if (sel === '.dv-tid') e.dataset.auto = ''; e.dispatchEvent(new Event('input', { bubbles: true })); } };
  set('.dv-name', r.name); set('.dv-mid', r.mid); set('.dv-tid', r.tid, true);
  toast('QR filled: ' + (r.name || r.mid || '') + (r.tid ? ' · TID ' + r.tid : ''), 'success');
  return true;
}
function applyQR(card, text) {
  if (card && card.dev) return applyDevQR(card.dev, text);
  const r = parseKHQR(text);
  if (!r || (!r.name && !r.mid && !r.tid)) { markNoQR(card); toast('QR read, but it is not a KHQR code.', 'warning'); return false; }
  setQRFields(card, r.name, r.mid, r.tid);
  toast('QR filled: ' + (r.name || r.mid || '') + (r.tid ? ' · TID ' + r.tid : ''), 'success');
  return true;
}

/* ---- camera ---- */
const scanModal = new bootstrap.Modal($('#scanModal'));
function scanMode(sn) {
  $('#scanTitle').textContent = sn ? 'Scan barcode / serial number' : 'Scan KHQR';
  $('#scanHelp').innerHTML = sn ? 'Hold the phone 15–20 cm away and keep the barcode inside the frame. Tap <b>Light</b> in the dark, or slide to zoom. If the camera is blocked, use <b>Read from a photo</b> or type it.' : 'Point the camera at the merchant QR. If the camera is blocked, close this and use <b>Upload</b>.';
  show($('#snFileWrap'), !!sn);
}
/** Opens the scanner to fill one serial-number box. ret = a modal to come back to afterwards. */
function openSnScan(inp, ret) {
  S.qcCard = null; S.scanTarget = null; S.snInput = inp; S.scanReturn = ret || null; scanMode(true);
  if (ret) { ret.hide(); setTimeout(() => scanModal.show(), 350); } else scanModal.show();
}
function applySn(text) {
  const inp = S.snInput; if (!inp) return;
  const v = String(text || '').trim().toUpperCase().slice(0, 60);
  if (inp.tagName === 'TEXTAREA') { const have = inp.value.split(/[\n,;]+/).map(x => x.trim().toUpperCase()); if (have.includes(v)) toast(v + ' is already in the list.', 'warning'); else { inp.value = (inp.value.trim() ? inp.value.replace(/\s+$/, '') + '\n' : '') + v; toast('Added ' + v + '. Tap Scan S/N for the next one.', 'success'); } }
  else inp.value = v;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  scanModal.hide();
}
const SN_FORMATS = ['code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'codabar', 'data_matrix', 'qr_code', 'pdf417'];
/** ZBar (WebAssembly): much better than ZXing on thin, dense Code 128 stickers. Loaded only when the phone has no built-in barcode detector (iPhone); if it cannot load, ZXing is used. */
let zbarP = null;
function loadZbar() {
  if (window.zbarWasm) return Promise.resolve(window.zbarWasm);
  if (zbarP) return zbarP;
  zbarP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@undecaf/zbar-wasm@0.11.0/dist/index.js';
    s.onload = () => window.zbarWasm && window.zbarWasm.scanImageData ? res(window.zbarWasm) : rej(new Error('no zbar'));
    s.onerror = () => rej(new Error('load')); document.head.appendChild(s); setTimeout(() => rej(new Error('timeout')), 10000);
  }).catch(() => { zbarP = null; return null; });
  return zbarP;
}
/** Camera scanner. Uses the phone's own barcode detector when it has one (fast, reads small / curved stickers), else ZXing with "try harder". HD video, continuous focus, light and zoom where the phone allows. */
async function startScan() {
  if (typeof ZXing === 'undefined') { try { await ensureLib('zxing'); } catch (e) {} }
  show($('#scanError'), false); show($('#scanTools'), false); $('#scanEngine').textContent = '';
  const sn = !!S.snInput, video = $('#scanVideo');
  $('#scanFrame').classList.toggle('qr', !sn);
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('no camera');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    const track = stream.getVideoTracks()[0], caps = (track && track.getCapabilities && track.getCapabilities()) || {};
    const sc = S.scan = { stream, track, done: false, timer: null };
    video.srcObject = stream; await video.play().catch(() => {});
    try { if (caps.focusMode && caps.focusMode.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) {}
    show($('#scanTorch'), !!caps.torch); $('#scanTorch').classList.remove('active'); $('#scanTorch').setAttribute('aria-pressed', 'false');
    const z = $('#scanZoom'); show($('#scanZoomWrap'), !!caps.zoom);
    if (caps.zoom) { z.min = caps.zoom.min; z.max = caps.zoom.max; z.step = caps.zoom.step || 0.1; z.value = caps.zoom.min; }
    show($('#scanTools'), !!(caps.torch || caps.zoom));
    const found = text => {
      text = String(text || '').trim(); if (!text || sc.done) return; sc.done = true;
      try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
      if (sn) applySn(text);
      else if (S.mhScan) { S.mhScan = false; scanModal.hide(); const kr = parseKHQR(text), v = (kr && (kr.mid || kr.tid)) || text; $('#mhQ').value = v; setTimeout(() => { lkModal.show(); mhRun(v); }, 350); }
      else if (S.qcCard) { const qc = S.qcCard; scanModal.hide(); qcScanned(qc, text); }
      else if (S.scanTarget) { const t = S.scanTarget; scanModal.hide(); applyQR(t, text); }
    };
    let det = null;
    if (window.BarcodeDetector) {
      try {
        const sup = BarcodeDetector.getSupportedFormats ? await BarcodeDetector.getSupportedFormats() : SN_FORMATS;
        const formats = (sn ? SN_FORMATS : ['qr_code']).filter(f => sup.includes(f));
        if (formats.length) det = new BarcodeDetector({ formats });
      } catch (e) { det = null; }
    }
    if (det) {
      $('#scanEngine').textContent = 'Reader: built-in';
      let busy = false;
      sc.timer = setInterval(async () => {
        if (busy || sc.done || video.readyState < 2) return; busy = true;
        try { const r = await det.detect(video); if (r && r[0]) found(r[0].rawValue); } catch (e) {}
        busy = false;
      }, 120);
    } else {
      const hints = new Map();
      hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
      const F = ZXing.BarcodeFormat;
      hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, sn ? [F.CODE_128, F.CODE_39, F.CODE_93, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.ITF, F.CODABAR, F.DATA_MATRIX, F.QR_CODE, F.PDF_417] : [F.QR_CODE]);
      if (sn && ZXing.MultiFormatReader && ZXing.HTMLCanvasElementLuminanceSource && ZXing.HybridBinarizer && ZXing.GlobalHistogramBinarizer && ZXing.BinaryBitmap) {
        // iPhone / browsers without a built-in detector: read the middle strip of each frame, enlarged, several times a second.
        // Thin Code 128 bars need many pixels per bar; the strip is much faster and clearer than the whole frame.
        const mfr = new ZXing.MultiFormatReader(); mfr.setHints(hints);
        const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
        let zb = null; loadZbar().then(z => { zb = z; $('#scanEngine').textContent = 'Reader: ' + (z ? 'ZBar' : 'ZXing'); });
        $('#scanEngine').textContent = 'Reader: ZXing (loading ZBar…)';
        const passes = [{ y: .25, h: .5, b: 'h' }, { y: .25, h: .5, b: 'g' }, { y: .35, h: .3, b: 'h' }, { y: 0, h: 1, b: 'h' }, { y: .35, h: .3, b: 'g' }];
        let n = 0, busy = false;
        const tryPass = async ps => {
          const vw = video.videoWidth, vh = video.videoHeight; if (!vw || !vh) return null;
          const sy = Math.round(vh * ps.y), sh = Math.round(vh * ps.h), k = Math.min(1.5, 1800 / vw);
          cv.width = Math.round(vw * k); cv.height = Math.round(sh * k);
          cx.drawImage(video, 0, sy, vw, sh, 0, 0, cv.width, cv.height);
          if (zb) {
            try { const r = await zb.scanImageData(cx.getImageData(0, 0, cv.width, cv.height)); if (r && r.length) { const t = r[0].decode ? r[0].decode() : new TextDecoder().decode(r[0].data); if (t) return t; } } catch (e) {}
          }
          const src = new ZXing.HTMLCanvasElementLuminanceSource(cv);
          const bin = ps.b === 'g' ? new ZXing.GlobalHistogramBinarizer(src) : new ZXing.HybridBinarizer(src);
          try { return mfr.decode(new ZXing.BinaryBitmap(bin)).getText(); } catch (e) { return null; }
        };
        sc.timer = setInterval(async () => {
          if (busy || sc.done || video.readyState < 2) return; busy = true;
          try { const t = await tryPass(passes[n++ % passes.length]); if (t) found(t); } catch (e) {}
          busy = false;
        }, 90);
      } else {
        S.reader = sn ? new ZXing.BrowserMultiFormatReader(hints, 80) : new ZXing.BrowserQRCodeReader(hints, 80);
        await S.reader.decodeFromStream(stream, video, result => { if (result) found(result.getText()); });
      }
    }
  } catch (e) {
    stopCamera();
    $('#scanError').textContent = S.snInput ? 'Camera is not available here. Close this and type the number, or use Read from a photo.' : 'Camera is not available here. Close this and tap Upload instead.';
    show($('#scanError'), true);
  }
}
function stopCamera() {
  const sc = S.scan; S.scan = null;
  if (sc) { clearInterval(sc.timer); sc.done = true; try { sc.stream.getTracks().forEach(t => t.stop()); } catch (e) {} }
  try { S.reader && S.reader.reset(); } catch (e) {} S.reader = null;
  const v = $('#scanVideo'); try { v.pause(); v.srcObject = null; } catch (e) {}
}
$('#scanTorch').addEventListener('click', async () => {
  const sc = S.scan; if (!sc) return; const on = !$('#scanTorch').classList.contains('active');
  try { await sc.track.applyConstraints({ advanced: [{ torch: on }] }); $('#scanTorch').classList.toggle('active', on); $('#scanTorch').setAttribute('aria-pressed', String(on)); } catch (e) { toast('This phone cannot switch the light from here.', 'warning'); }
});
$('#scanZoom').addEventListener('input', async e => { const sc = S.scan; if (sc) { try { await sc.track.applyConstraints({ advanced: [{ zoom: +e.target.value }] }); } catch (er) {} } });
function stopScan() {
  stopCamera(); S.qcCard = null;
  S.snInput = null;
  if (S.scanReturn) { const r = S.scanReturn; S.scanReturn = null; setTimeout(() => r.show(), 200); }
}
$('#scanModal').addEventListener('shown.bs.modal', startScan);
$('#scanModal').addEventListener('hidden.bs.modal', stopScan);
$('#snFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let text = null, loaded = null;
  try {
    loaded = await loadImage(f);
    if (window.BarcodeDetector) {      // the phone's own detector first: best on small or curved stickers
      try { const r = await new BarcodeDetector().detect(loaded.img); if (r && r[0] && r[0].rawValue) text = r[0].rawValue; } catch (er) {}
    }
    if (!text) {
    let hints = null; try { hints = new Map(); hints.set(ZXing.DecodeHintType.TRY_HARDER, true); } catch (er) { hints = null; }
    const rd = hints ? new ZXing.BrowserMultiFormatReader(hints) : new ZXing.BrowserMultiFormatReader();
    for (const src of [loaded.url, () => scaledDataUrl(loaded.img, 1000), () => scaledDataUrl(loaded.img, 1600), () => scaledDataUrl(loaded.img, 600)]) {
      try { text = (await rd.decodeFromImageUrl(typeof src === 'function' ? src() : src)).getText(); break; } catch (er) { /* next */ }
    }
    }
  } catch (er) {}
  if (loaded) URL.revokeObjectURL(loaded.url);
  if (text) applySn(text); else toast('No barcode found in that photo.', 'warning');
});
// every scan button next to a serial-number box (form cards and the edit window)
document.addEventListener('click', e => {
  const b = e.target.closest('.btn-sn'); if (!b) return;
  const inp = $('input', b.parentElement); if (!inp) return;
  openSnScan(inp, b.closest('#editModal') ? editModal : null);
});

/* ---- upload screenshot ---- */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Unreadable image')); };
    img.src = url;
  });
}
function scaledDataUrl(img, maxSide) {
  const r = maxSide / Math.max(img.naturalWidth, img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * r));
  c.height = Math.max(1, Math.round(img.naturalHeight * r));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
async function decodeFile(card, file, btnEl) {
  if (!file) return;
  const btn = btnEl || $('.btn-upload', card.el);
  busy(btn, true, 'Reading…');
  let text = null, loaded = null;
  const deadline = Date.now() + 3000;      // never wait more than 3 seconds for a QR picture
  const left = () => Math.max(0, deadline - Date.now());
  const within = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), left()))]);
  try {
    loaded = await within(loadImage(file));
    if (window.BarcodeDetector) { try { const r = await within(new BarcodeDetector({ formats: ['qr_code'] }).detect(loaded.img)); if (r && r[0] && r[0].rawValue) text = r[0].rawValue; } catch (e) {} }      // the phone's own reader first: instant
    const reader = new ZXing.BrowserQRCodeReader();
    // 1) original image, 2+) resized copies (helps with huge or tiny screenshots)
    const sources = [loaded.url, () => scaledDataUrl(loaded.img, 1000), () => scaledDataUrl(loaded.img, 600), () => scaledDataUrl(loaded.img, 1600)];
    for (const src of (text ? [] : sources)) {
      if (!left()) break;
      try { text = (await within(reader.decodeFromImageUrl(typeof src === 'function' ? src() : src))).getText(); break; }
      catch (e) { /* try next */ }
    }
  } catch (e) { /* unreadable or too slow */ }
  if (loaded) URL.revokeObjectURL(loaded.url);
  busy(btn, false);

  if (text) applyQR(card, text);
  else { markNoQR(card); toast('No QR code found in that image (stopped after 3 seconds). Try a clearer picture or scan with the camera.', 'warning'); }
}

/* ============================ Merchant cards ============================ */
function addMerchant() {
  const id = ++S.seq;
  const el = document.createElement('div');
  el.className = 'card-x fade-in';
  el.innerHTML =
    '<div class="merchant-head"><span class="badge-num">Merchant <span class="n"></span></span><span class="flex-grow-1 ms-2"><span class="pill ty"></span> <span class="pill act-pill hidden"></span></span>' +
    '<button class="btn btn-sm btn-outline-danger border-0 btn-remove" type="button"><i class="bi bi-trash3"></i></button></div>' +
    '<div class="mb-3 act-wrap"><label class="form-label">Activity <span class="rq">*</span></label><div class="chips act-chips"></div></div><input type="hidden" class="f-act">' +
    '<div class="small text-muted mb-3 act-hint hidden">Choose an activity to see the boxes it needs.</div>' +
    '<div class="vt-wrap hidden mb-3"></div>' +
    '<div class="mb-3"><label class="form-label"><span class="date-lbl">Installed / action date</span> <span class="rq">*</span></label><input type="date" class="form-control f-date"></div>' +
    '<div class="res-wrap hidden mb-3"><label class="form-label">Result</label><div class="res-seg"><button type="button" class="res-ok active" data-v="ok"><i class="bi bi-check-circle me-1"></i>Successful</button><button type="button" class="res-no" data-v="fail"><i class="bi bi-x-circle me-1"></i>Unsuccessful</button></div>' +
      '<div class="res-why hidden mt-2"><label class="form-label">Reason <span class="rq">*</span></label><div class="chips res-chips"></div><div class="res-note-w hidden mt-2"><textarea class="form-control res-note" rows="2" maxlength="200"></textarea></div><div class="small text-muted mt-2 res-hint">Serial number and stock boxes are skipped. Photos are optional.</div></div></div>' +
    '<input type="file" accept="image/*" class="qr-file hidden">' +
    '<div class="mb-3 hidden" data-fk="merchant"><div class="d-flex justify-content-between align-items-end gap-2 mb-1 lbl-row"><label class="form-label mb-0">Merchant name <span class="rq hidden">*</span></label><span class="qr-slot"><span class="qr-tools d-inline-flex gap-1 flex-none"><button type="button" class="btn btn-soft btn-scan btn-xs"><i class="bi bi-qr-code-scan me-1"></i>Scan QR</button><button type="button" class="btn btn-soft btn-upload btn-xs"><i class="bi bi-image me-1"></i>Upload QR</button></span></span></div><input class="form-control f-name" placeholder="Auto-filled from KHQR"></div>' +
    '<div class="mb-3 hidden" data-fk="mid"><div class="d-flex justify-content-between align-items-end gap-2 mb-1 lbl-row"><label class="form-label mb-0"><span class="mid-t">MID</span> <span class="rq hidden">*</span></label><span class="qr-slot"></span></div><input class="form-control f-mid" inputmode="text" placeholder="Auto-filled from KHQR"></div>' +
    '<div class="mb-3 hidden" data-fk="tid"><div class="d-flex justify-content-between align-items-end gap-2 mb-1 lbl-row"><label class="form-label mb-0">TID <span class="text-lowercase fw-normal">(terminal ID)</span> <span class="rq hidden">*</span></label><span class="qr-slot"></span></div><input class="form-control f-tid" autocapitalize="characters" autocomplete="off" placeholder="Auto-filled from KHQR, or type it"></div>' +
    '<div class="hidden yn-row" data-fk="sim"><label class="form-check-label">SIM</label><div class="form-check form-switch m-0"><input class="form-check-input f-sim" type="checkbox" role="switch" aria-label="SIM"><span class="yn-t small fw-semibold">No</span></div></div>' +
    '<div class="hidden yn-row" data-fk="standee"><label class="form-check-label">POS Standee</label><div class="form-check form-switch m-0"><input class="form-check-input f-standee" type="checkbox" role="switch" aria-label="POS Standee"><span class="yn-t small fw-semibold">No</span></div></div>' +
    '<div class="mb-3 hidden" data-fk="business"><label class="form-label">Business name <span class="rq hidden">*</span></label><input class="form-control f-biz" placeholder="N/A"></div>' +
    '<div class="mb-3 hidden" data-fk="serial"><label class="form-label">Serial number <span class="rq hidden">*</span></label><div class="input-group"><input class="form-control f-serial" autocapitalize="characters" autocomplete="off"><button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div></div>' +
    '<div class="mb-3 hidden" data-fk="oldSn"><label class="form-label">Old S/N <span class="rq hidden">*</span></label><div class="input-group"><input class="form-control f-old" autocapitalize="characters" autocomplete="off"><button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div></div>' +
    '<div class="mb-3 hidden" data-fk="newSn"><label class="form-label">New S/N <span class="rq hidden">*</span></label><div class="input-group"><input class="form-control f-new" autocapitalize="characters" autocomplete="off"><button type="button" class="btn btn-soft btn-sn" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button></div></div>' +
    '<div class="dev-wrap hidden mb-3"></div>' +
    '<div class="mb-3 hidden" data-fk="btype"><label class="form-label">Business type <span class="rq hidden">*</span></label><input class="form-control f-btype mb-2" maxlength="60" autocomplete="off" placeholder="Type, or tap one below">' +
      '<div class="chips btype-chips"></div></div>' +
    '<div class="mb-3 hidden" data-fk="ptype"><label class="form-label">Product type <span class="rq hidden">*</span></label><input type="hidden" class="f-ptype" maxlength="120"><div class="chips ptype-chips"></div></div>' +
    '<div class="mb-3 hidden" data-fk="hours"><label class="form-label">Business hours <span class="rq hidden">*</span></label><div class="d-flex align-items-center gap-2 hours-line"><label class="small text-muted mb-0">Open</label><input type="time" class="form-control f-open" aria-label="Open" value="08:00"><label class="small text-muted mb-0 ms-1">Close</label><input type="time" class="form-control f-close" aria-label="Close" value="20:00"></div></div>' +
    '<div class="mb-3 hidden" data-fk="group"><label class="form-label">Group name <span class="rq hidden">*</span></label><input class="form-control f-group" maxlength="100" autocomplete="off" placeholder="e.g. owner / chain / group name"></div>' +
    '<div class="mb-3 hidden" data-fk="zone"><label class="form-label">Zone / Area <span class="rq hidden">*</span></label><input class="form-control f-zone" maxlength="80" autocomplete="off" placeholder="e.g. Zone A / Area name"></div>' +
    '<div class="mb-3 hidden" data-fk="phone"><label class="form-label">Phone number <span class="rq hidden">*</span></label><input class="form-control f-phone" type="tel" inputmode="tel" autocomplete="off" placeholder="e.g. 012 345 678"></div>' +
    '<div class="mb-3 hidden" data-fk="tag"><label class="form-label">Tag <span class="rq hidden">*</span></label><input class="form-control f-tag" maxlength="200" autocomplete="off" placeholder="Extra remark / tag"></div>' +
    '<div class="qc-wrap hidden mb-3"><div class="d-flex justify-content-between align-items-center mb-1"><label class="form-label mb-0">QR materials given to the merchant <span class="rq">*</span></label><button type="button" class="btn btn-link btn-sm p-0 qc-reset hidden">Start over</button></div>' +
      '<div class="qc-step"><button type="button" class="btn btn-soft qc-minus">−</button><b class="qc-n">0</b><button type="button" class="btn btn-soft qc-plus">+</button><span class="small text-muted ms-2">QR stands / stickers</span></div>' +
      '<div class="progress qc-bar mt-2"><div class="progress-bar" style="width:0%"></div></div><div class="small text-muted qc-sum mt-1">Set the quantity, then scan every QR.</div>' +
      '<button type="button" class="btn btn-primary w-100 mt-2 qc-scan"><i class="bi bi-qr-code-scan me-1"></i>Scan QR</button><div class="qc-list mt-2"></div></div>' +
    '<div class="custom-wrap hidden"></div>' +
    '<div class="ret-wrap acc-wrap hidden mb-3"></div>' +
    '<div class="stock-wrap hidden mb-3"></div>' +
    '<div class="mb-3 hidden" data-fk="remarks"><label class="form-label">Remarks <span class="rq hidden">*</span></label><textarea class="form-control f-rem" rows="2"></textarea></div>' +
    '<div class="hidden" data-fk="photo"><label class="form-label">Photos / videos <span class="rq hidden">*</span> <span class="ph-min fw-semibold hidden"></span> <span class="text-lowercase fw-normal">(max ' + MAX_PHOTOS + ', videos ≤ ' + MAX_VIDEOS + ' × ' + MAX_VIDEO_MB + ' MB)</span></label>' +
    '<div class="row g-2">' +
      '<div class="col-6"><button type="button" class="btn btn-soft w-100 btn-cam"><i class="bi bi-camera me-1"></i>Take photo</button></div>' +
      '<div class="col-6"><button type="button" class="btn btn-soft w-100 btn-photo"><i class="bi bi-images me-1"></i>Photos or Videos</button></div>' +
    '</div>' +
    '<input type="file" accept="image/*" capture="environment" class="cam-file hidden">' +
    '<input type="file" accept="image/*,video/*" multiple class="photo-file hidden">' +
    '<div class="form-check form-switch mt-2"><input class="form-check-input stamp-sw" type="checkbox" role="switch"><label class="form-check-label small">Stamp date, GPS &amp; name on photos from <b>Take photo</b></label></div>' +
    '<div class="small text-muted mt-1">' + (S.user && S.user.role === 'Admin' ? '<button type="button" class="btn btn-link btn-sm p-0 align-baseline stamp-link">Stamp settings</button> · ' : '') + 'Prefer another camera app? Take the photos there, then tap <b>Choose photos</b>.</div>' +
    '<div class="progress prog mt-2"><div class="progress-bar progress-bar-striped progress-bar-animated" style="width:0%"></div></div>' +
    '<div class="photo-grid"></div></div>';
  $('#merchantList').appendChild(el);

  if (keep.tag) $('.f-tag', el).value = keep.tag; if (keep.zone) $('.f-zone', el).value = keep.zone;
  const dt = $('.f-date', el); dt.value = ymd(new Date()); dt.max = ymd(new Date());
  const card = { id, el, photos: [], qc: qcFresh() };
  S.cards.push(card);
  applyType(card);
  btChips(el);
  $('.btype-chips', el).addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (b.dataset.more) { openBtypeSheet(el); return; }
    const inp = $('.f-btype', el); inp.value = b.dataset.t; syncBtype(el);
  });
  $('.f-btype', el).addEventListener('input', () => syncBtype(el));
  $('.ptype-chips', el).addEventListener('click', e => {       // tap to add, tap again to remove; none chosen = blank
    const b = e.target.closest('.chip'); if (!b) return;
    const cur = $('.f-ptype', el).value.split(',').map(x => x.trim()).filter(Boolean), at = cur.findIndex(x => x.toLowerCase() === b.dataset.t.toLowerCase());
    if (at >= 0) cur.splice(at, 1); else cur.push(b.dataset.t);
    const order = x => { const i = TYPES.findIndex(t => t.toLowerCase() === x.toLowerCase()); return i < 0 ? 999 : i; };      // keep the category order, typed extras last
    $('.f-ptype', el).value = cur.sort((a, c) => order(a) - order(c)).join(', '); syncPtype(el);
  });
  $('.f-ptype', el).addEventListener('input', () => syncPtype(el));
  $('.act-chips', el).addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (b.dataset.more) { openActSheet(card); return; }
    pickAct(card, b.dataset.a);
  });

  qcWire(card); resWire(card); devWire(card); vtWire(card); retWire(card);
  $('.btn-scan', el).onclick = () => { S.qcCard = null; S.scanTarget = card; S.snInput = null; scanMode(false); scanModal.show(); };
  $('.btn-upload', el).onclick = () => $('.qr-file', el).click();
  $('.qr-file', el).onchange = async e => { await decodeFile(card, e.target.files[0]); e.target.value = ''; };
  $('.btn-photo', el).onclick = () => $('.photo-file', el).click();
  $('.photo-file', el).onchange = async e => { await addPhotos(card, Array.from(e.target.files), false); e.target.value = ''; };
  $('.btn-cam', el).onclick = () => { if (stampOn && stampCfg.compass) { startCompass(); hdg.snap = null; hdg.armed = true; } $('.cam-file', el).click(); };
  $('.cam-file', el).onchange = async e => { await addPhotos(card, Array.from(e.target.files), true); e.target.value = ''; };
  const sl = $('.stamp-link', el); if (sl) sl.onclick = openStampSettings;
  const sw = $('.stamp-sw', el); if (sw) sw.checked = stampOn;
  $('.btn-cam', el).addEventListener('click', () => { if (stampOn && needGeo()) refreshGeo(10000); });   // warm up GPS while the camera opens
  if (sw) sw.addEventListener('change', () => { stampOn = sw.checked; store.set('it_stamp', stampOn ? '1' : '0'); $$('.stamp-sw').forEach(x => { x.checked = stampOn; }); });
  $('.btn-remove', el).onclick = () => {
    if (S.cards.length === 1) { toast('At least one merchant is required.', 'warning'); return; }
    S.cards = S.cards.filter(c => c !== card); el.remove(); renumber();
  };
  renumber();
  return card;
}
function renumber() {
  S.cards.forEach((c, i) => { $('.n', c.el).textContent = i + 1; show($('.btn-remove', c.el), S.cards.length > 1);
    $('.act-wrap', c.el).style.display = i ? 'none' : ''; $('.act-hint', c.el).style.display = i ? 'none' : ''; });  // merchants 2+ always use merchant 1's activity
  if (typeof updateAddBtn === 'function') updateAddBtn();
  $$('.ty').forEach(el => { el.textContent = curType; });
  if (typeof updateLocCard === 'function') updateLocCard();
}
function updateAddBtn() {
  const btn = $('#addMerchantBtn'), full = S.cards.length >= MAX_MERCHANTS;
  btn.disabled = full;
  btn.innerHTML = full
    ? '<i class="bi bi-check2-circle me-1"></i>Maximum ' + MAX_MERCHANTS + ' merchants reached'
    : '<i class="bi bi-plus-lg me-1"></i>Add another merchant (' + S.cards.length + '/' + MAX_MERCHANTS + ')';
}
$('#typeTabs').addEventListener('click', e => { const b = e.target.closest('button[data-type]'); if (b) setType(b.dataset.type); });
$('#addMerchantBtn').addEventListener('click', () => {
  if (S.cards.length >= MAX_MERCHANTS) { toast('You can add up to ' + MAX_MERCHANTS + ' merchants per submission.', 'warning'); return; }
  const c = addMerchant();
  c.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/* ---- photos ---- */
/* ---- photo stamp: settings (all remembered on this phone) ---- */
const STAMP_DEF = { logo: true, map: true, title: true, time: true, coords: true, addr: true, titleText: 'Merchant Support', user: true, logoData: '', fontScale: 100, mapScale: 20, mapZoom: 17, logoScale: 100, compass: false, cv: 2, compassScale: 100, opCompass: 100, opText: 100, opMap: 100, opLogo: 100, fontColor: '#ffffff' };
let stampOn = store.get('it_stamp') !== '0';          // on by default; remembered
let stampCfg = (() => {
  let c = {}; try { c = JSON.parse(store.get('it_stamp_cfg') || '{}') || {}; } catch (e) {}
  const old = store.get('it_stamp_title'); if (c.titleText === undefined && old !== null) c.titleText = old;
  if (c.coords === undefined && store.get('it_stamp_geo') === '0') { c.coords = false; c.addr = false; c.map = false; }
  if (c.cv !== 2) { c.compass = false; c.cv = 2; }      // the compass is off for everyone by default; anyone can switch it on in the stamp settings
  return Object.assign({}, STAMP_DEF, c);
})();
const saveStampCfg = () => store.set('it_stamp_cfg', JSON.stringify(stampCfg));
/** The stamp is set by the admin: every phone takes it from the server (the last copy is kept for offline use). Staff cannot change it. */
async function loadStampCfg() {
  try {
    const r = await api('getStampConfig', S.token);
    if (r.set || (S.user && S.user.role !== 'Admin')) stampCfg = Object.assign({}, STAMP_DEF, r.set ? r.cfg : {}, { logoData: r.set ? (r.logoData || '') : '' });      // before the admin saves once, the admin's own phone keeps its settings
    saveStampCfg();
  } catch (e) {}
}
const needGeo = () => stampCfg.coords || stampCfg.addr || stampCfg.map;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = n => String(n).padStart(2, '0');
/** "Oct 21, 2026 8:14:34 PM" */
function stampDateTime(ms) {
  const d = new Date(ms || Date.now()), h12 = d.getHours() % 12 || 12;
  return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + ' ' + h12 + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM');
}
/** "13.36813 103.83870666666665" – plain decimals, like the sample */
const coordText = p => +p.lat.toFixed(6) + ' ' + +p.lon.toFixed(6);
/** Open Location (Plus) Code, 11 digits, first 4 dropped ("9R9Q+6M2") */
function plusCode(lat, lon) {
  const A = '23456789CFGHJMPQRVWX';
  let la = Math.floor((Math.min(90, Math.max(-90, lat)) + 90) * 40000 + 1e-7), lo = Math.floor((((lon + 180) % 360 + 360) % 360) * 32000 + 1e-7);
  let out = A[(la % 5) * 4 + (lo % 4)]; la = Math.floor(la / 5); lo = Math.floor(lo / 4);
  const pairs = [];
  for (let i = 0; i < 5; i++) { pairs.unshift(A[lo % 20]); pairs.unshift(A[la % 20]); la = Math.floor(la / 20); lo = Math.floor(lo / 20); }
  const full = pairs.join('');                       // 10 digits
  return full.slice(4, 8) + '+' + full.slice(8) + out;
}

/* ---- GPS + address + map tile, cached while you stay in the same spot ---- */
const geo = { manual: false, pos: null, place: null, key: '', lookup: null, map: null, mapKey: '', mapLookup: null };
function readPosition(timeout) {
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy || 0, t: Date.now() }),
      () => res(null), { enableHighAccuracy: true, timeout: timeout || 10000, maximumAge: 30000 });
  });
}
/** The district (Khan / Srok / Krong): prefer a name that says so, else the address' city district, district or county. */
function districtOf(a) {
  const skip = /^(country|country_code|postcode|road|house_number|village|hamlet|isolated_dwelling|neighbourhood|suburb|quarter|amenity|ISO3166.*)$/i;
  const named = Object.keys(a).filter(k => !skip.test(k)).map(k => String(a[k])).find(v => /\b(khan|srok|krong|district)\b/i.test(v));
  return named || a.city_district || a.district || a.county || a.state_district || '';
}
function lookupPlace(p) {
  const key = p.lat.toFixed(3) + ',' + p.lon.toFixed(3);                 // ~100 m
  if (key === geo.key) return geo.lookup;
  geo.key = key; geo.place = null; delete $('#fDistrict').dataset.touched; delete $('#fProvince').dataset.touched; fillCommuneAll(false, true);      // a new place (GPS or a pin): both boxes follow it again
  const ctl = window.AbortController ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 6000) : null;
  const rev = layer => fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en' + (layer ? '&layer=address' : '') + '&lat=' + p.lat + '&lon=' + p.lon, ctl ? { signal: ctl.signal } : {}).then(r => r.json());
  geo.lookup = rev(true).then(j => j && j.address ? j : rev(false))      // street and area names only; if that finds nothing, the plain lookup
    .then(j => {
      const a = j.address || {};
      // a business / shop / office name is not part of an address
      const POI = ['amenity', 'office', 'shop', 'tourism', 'leisure', 'craft', 'building', 'healthcare', 'historic', 'man_made', 'name', 'brand', 'club'];
      const poi = POI.map(k => String(a[k] || '').toLowerCase()).filter(Boolean), BIZ = /\b(services?|consult\w*|company|co\.?,? ?ltd|ltd|bank|hotel|villa|guesthouse|restaurant|cafe|shop|mart|market|pharmacy|clinic|hospital|school|office|center|centre|spa|salon)\b/i;
      const ok = v => v && !poi.includes(String(v).toLowerCase()) && !BIZ.test(v);
      const first = (...v) => v.find(ok) || '';
      const street = first(a.road, a.pedestrian, a.path, a.footway, a.suburb, a.neighbourhood, a.village);
      const city = first(a.city, a.town, a.municipality, a.county, String(a.state || '').replace(/ Province$/i, ''));
      geo.place = { street, city, country: a.country || '', province: String(a.state || a.province || a.region || a.state_district || a.city || '').replace(/\s+(Province|Municipality|Capital|City)$/i, '').replace(/^(Khet|Krong)\s+/i, '').trim(), district: districtOf(a), commune: a.suburb || a.quarter || a.neighbourhood || a.village || a.hamlet || '' };
      fillCommuneAll(false, true);
    }).catch(() => { geo.place = null; geo.key = ''; }).then(() => { if (timer) clearTimeout(timer); });
  return geo.lookup;
}
/** Small square street-map picture around the point with a red pin (OpenStreetMap tiles). null if offline. */
function loadMap(p) {
  const Z = Math.min(19, Math.max(13, Math.round(Number(stampCfg.mapZoom) || 17)));
  const key = p.lat.toFixed(4) + ',' + p.lon.toFixed(4) + ',' + Z;
  if (key === geo.mapKey) return geo.mapLookup;
  geo.mapKey = key; geo.map = null;
  const n = Math.pow(2, Z);
  const fx = (p.lon + 180) / 360 * n, lr = p.lat * Math.PI / 180;
  const fy = (1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n;
  const tx = Math.floor(fx), ty = Math.floor(fy), T = 256;
  const tile = (dx, dy) => new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    const t = setTimeout(() => res(null), 6000);
    im.onload = () => { clearTimeout(t); res(im); }; im.onerror = () => { clearTimeout(t); res(null); };
    im.src = 'https://tile.openstreetmap.org/' + Z + '/' + (tx + dx) + '/' + (ty + dy) + '.png';
  });
  const jobs = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) jobs.push(tile(dx, dy).then(im => ({ dx, dy, im })));
  geo.mapLookup = Promise.all(jobs).then(list => {
    if (!list.some(o => o.im)) { geo.mapKey = ''; return null; }
    const S3 = T * 3, cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const x = cv.getContext('2d'); x.fillStyle = '#e8e4dc'; x.fillRect(0, 0, 256, 256);
    const cx = (fx - tx + 1) * T, cy = (fy - ty + 1) * T;       // point inside the 3x3 mosaic
    list.forEach(o => { if (o.im) x.drawImage(o.im, (o.dx + 1) * T - cx + 128, (o.dy + 1) * T - cy + 128); });
    // red pin
    x.fillStyle = '#ea4335'; x.strokeStyle = '#a52714'; x.lineWidth = 3;
    x.beginPath(); x.arc(128, 112, 20, Math.PI * 0.8, Math.PI * 0.2, false); x.lineTo(128, 150); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#7b1a10'; x.beginPath(); x.arc(128, 112, 7, 0, 7); x.fill();
    geo.map = cv; return cv;
  }).catch(() => { geo.mapKey = ''; return null; });
  return geo.mapLookup;
}
async function refreshGeo(timeout, force) {
  if (geo.manual && !force && geo.pos) return geo.pos;       // a place picked on the map stays until you tap "use my GPS"
  const p = await readPosition(timeout);
  if (p) { geo.pos = p; lookupPlace(p); loadMap(p); }
  return geo.pos;
}
const addrText = p => [plusCode(p.lat, p.lon), geo.place && geo.place.street, geo.place && geo.place.city, geo.place && geo.place.country].filter(Boolean).join(', ');
/** { lat, lon, addr } for the Telegram message, or null when the phone gives no position. */
async function currentLocation() {
  let p = geo.pos && Date.now() - geo.pos.t < 120000 ? geo.pos : await refreshGeo(8000);
  p = p || geo.pos;
  if (!p) return null;
  try { await Promise.race([geo.lookup, new Promise(r => setTimeout(r, 1500))]); } catch (e) {}      // the street name may take a moment: wait at most 1.5 s, the coordinates are what matter
  return { lat: p.lat, lon: p.lon, addr: addrText(p) };
}
/* ---- "Current location" card on the form ---- */
function paintLoc() {
  const p = geo.pos;
  if (!p) return;
  $('#locAddr').textContent = addrText(p);
  $('#locCoords').textContent = coordText(p);
  { const la = $('#locLat'), lo = $('#locLon'); if (document.activeElement !== la) la.value = p.lat.toFixed(6); if (document.activeElement !== lo) lo.value = p.lon.toFixed(6);
    const pv = geo.place && geo.place.province, shown = !$('#provWrap').classList.contains('hidden') || !$('#distWrap').classList.contains('hidden');
    $('#locStatus').innerHTML = '<span class="ok">' + (geo.manual ? 'Chosen on the map or typed' : 'From GPS' + (p.acc ? ' · accuracy ±' + Math.round(p.acc) + ' m' : '')) + '</span>' + (pv && shown ? '<br><span class="chk">Province set to ' + esc(pv) + ' from this point – check it.</span>' : ''); }
  show($('#locTag'), !!geo.manual);
  if (geo.map) { try { $('#locMap').src = geo.map.toDataURL('image/png'); show($('#locMap'), true); } catch (e) {} }
}
async function refreshLocation() {
  geo.manual = false; show($('#locTag'), false);
  $('#locAddr').textContent = 'Finding your location…'; $('#locCoords').textContent = ''; $('#locStatus').textContent = 'Finding your location…'; $('#locLat').value = ''; $('#locLon').value = '';
  const p = await refreshGeo(10000, true);
  if (!p) { $('#locAddr').textContent = 'Location unavailable. Allow location access in your browser, then tap refresh.'; return; }
  paintLoc();
  try { await geo.lookup; } catch (e) {} paintLoc();
  try { await geo.mapLookup; } catch (e) {} paintLoc();
}
$('#locRefresh').addEventListener('click', refreshLocation);
/* typed coordinates: both numbers must be valid, then Province / District / address / map follow the new point */
async function applyCoords() {
  const la = parseFloat(String($('#locLat').value).replace(',', '.')), lo = parseFloat(String($('#locLon').value).replace(',', '.'));
  if (!(la >= -90 && la <= 90 && lo >= -180 && lo <= 180)) { if (geo.pos) { if ($('#locLat').value.trim() && $('#locLon').value.trim()) toast('Latitude must be between -90 and 90, Longitude between -180 and 180.', 'warning'); paintLoc(); } return; }
  if (geo.pos && Math.abs(geo.pos.lat - la) < 1e-6 && Math.abs(geo.pos.lon - lo) < 1e-6) return;
  geo.manual = true; geo.key = ''; geo.mapKey = ''; geo.pos = { lat: la, lon: lo, acc: 0, t: Date.now() };
  lookupPlace(geo.pos); loadMap(geo.pos); $('#locAddr').textContent = 'Finding the address…'; paintLoc();
  try { await geo.lookup; } catch (e) {} paintLoc();
  try { await geo.mapLookup; } catch (e) {} paintLoc();
}
$('#locLat').addEventListener('change', applyCoords); $('#locLon').addEventListener('change', applyCoords);
$$('.loc-x').forEach(b => b.addEventListener('click', () => { const i = $('#' + b.dataset.for); i.value = ''; i.focus(); }));
/* time boxes (business hours): one tap opens the phone's time picker */
document.addEventListener('click', e => { const i = e.target.closest && e.target.closest('input[type=time]'); if (i && i.showPicker) { try { i.showPicker(); } catch (x) {} } });

/* ---- choose the location on a map ---- */
const mapModal = new bootstrap.Modal($('#mapModal'));
const pick = { map: null, marker: null, pt: null };
function setPick(lat, lon, pan) {
  pick.pt = { lat, lon };
  pick.marker.setLatLng([lat, lon]);
  if (pan) pick.map.setView([lat, lon], Math.max(pick.map.getZoom(), 17));
  $('#pickCoords').textContent = +lat.toFixed(6) + ', ' + +lon.toFixed(6);
  $('#pickUse').disabled = false;
}
function openPick() {
  if (!window.L || !L.map) { ensureLib('leaflet').then(openPick, () => toast('The map could not load. Check your internet connection.', 'warning')); return; }
  mapModal.show();
  setTimeout(() => {
    const start = geo.pos ? [geo.pos.lat, geo.pos.lon] : [11.5564, 104.9282];
    if (!pick.map) {
      pick.map = L.map('pickMap').setView(start, geo.pos ? 17 : 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(pick.map);
      pick.marker = L.marker(start, { draggable: true, icon: L.divIcon({ className: '', html: '<div style="font-size:30px;line-height:30px;margin:-28px 0 0 -9px">📍</div>', iconSize: [0, 0] }) }).addTo(pick.map);
      pick.map.on('click', e => setPick(e.latlng.lat, e.latlng.lng, false));
      pick.marker.on('dragend', () => { const l = pick.marker.getLatLng(); setPick(l.lat, l.lng, false); });
    } else pick.map.setView(start, geo.pos ? 17 : pick.map.getZoom());
    pick.marker.setLatLng(start);
    pick.pt = geo.pos ? { lat: geo.pos.lat, lon: geo.pos.lon } : null;
    $('#pickCoords').textContent = geo.pos ? +geo.pos.lat.toFixed(6) + ', ' + +geo.pos.lon.toFixed(6) : '';
    $('#pickUse').disabled = !geo.pos;
    pick.map.invalidateSize();
  }, 300);
}
$('#locPick').addEventListener('click', openPick);
async function pickSearch() {
  const q = $('#pickQ').value.trim(); if (!q || !pick.map) return;
  try {
    const r = await (await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=en&q=' + encodeURIComponent(q))).json();
    if (!r.length) { toast('Place not found. Try a different name.', 'warning'); return; }
    setPick(+r[0].lat, +r[0].lon, true);
  } catch (e) { toast('Search failed. Check your internet connection.', 'warning'); }
}
$('#pickGo').addEventListener('click', pickSearch);
$('#pickQ').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pickSearch(); } });
$('#pickGps').addEventListener('click', async () => {
  const p = await readPosition(8000);
  if (p) setPick(p.lat, p.lon, true); else toast('Could not read your GPS. Allow location access.', 'warning');
});
$('#pickUse').addEventListener('click', async () => {
  if (!pick.pt) return;
  geo.manual = true; geo.key = ''; geo.mapKey = '';
  geo.pos = { lat: pick.pt.lat, lon: pick.pt.lon, acc: 0, t: Date.now() };
  mapModal.hide();
  lookupPlace(geo.pos); loadMap(geo.pos);
  $('#locAddr').textContent = 'Finding the address…'; paintLoc();
  try { await geo.lookup; } catch (e) {} paintLoc();
  try { await geo.mapLookup; } catch (e) {} paintLoc();
  toast('Location set from the map. Telegram and photo stamps will use it.', 'success');
});
const logoImg = { src: '', img: null };
function getLogo() {
  if (!stampCfg.logoData) return Promise.resolve(null);
  if (logoImg.src === stampCfg.logoData && logoImg.img) return Promise.resolve(logoImg.img);
  return new Promise(res => { const im = new Image(); im.onload = () => { logoImg.src = stampCfg.logoData; logoImg.img = im; res(im); }; im.onerror = () => res(null); im.src = stampCfg.logoData; });
}

/* ---- compass heading (phone sensor) ---- */
const hdg = { v: null, on: false };
const normDeg = d => ((d % 360) + 360) % 360;
function onOrient(e) {
  let v = null;
  if (typeof e.webkitCompassHeading === 'number') { v = e.webkitCompassHeading; const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0; hdg.v = normDeg(v + ang); hdg.t = Date.now(); return; }      // iPhone: degrees from north (tilt compensated)
  if (e.alpha == null || !(e.absolute || e.type === 'deviceorientationabsolute')) return;
  // Android: the direction the BACK CAMERA looks at = minus the phone's z axis, flattened onto the ground (x east, y north)
  const r = Math.PI / 180, a = e.alpha * r, b = (e.beta || 0) * r, g = (e.gamma || 0) * r;
  const zx = Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g), zy = Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g);
  if (Math.hypot(zx, zy) > 0.35) v = normDeg(Math.atan2(-zx, -zy) / r);      // the phone is up in front of you, not flat
  else { const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0; v = normDeg(360 - e.alpha + ang); }      // flat on a table: the top of the phone
  if (v == null || isNaN(v)) return;
  hdg.v = v; hdg.t = Date.now();
}
/* The phone's own camera app takes the picture and this page cannot read the sensor while that app is open: the heading from just before it opens (while aiming) is kept for the stamp. */
document.addEventListener('visibilitychange', () => { if (document.hidden && hdg.armed && hdg.v != null) { hdg.snap = { v: hdg.v, at: Date.now() }; hdg.armed = false; } });
/** Start listening. Must be called from a tap on iPhone (permission prompt). Safe to call many times. */
async function startCompass() {
  if (hdg.on) return;
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return;
    }
  } catch (e) { return; }
  hdg.on = true;
  window.addEventListener('deviceorientationabsolute', onOrient, true);
  window.addEventListener('deviceorientation', onOrient, true);
}
const CARD8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const headText = v => Math.round(v) % 360 + '° ' + CARD8[Math.round(v / 45) % 8];
/** The stamp's address, as at the start: plus code, street, city, country. */
const stampAddr = (pl, p) => [p && plusCode(p.lat, p.lon), pl && pl.street, pl && pl.city, pl && pl.country].filter(Boolean).join(', ');      // the original address: plus code, street, city, country
/** Everything one stamp needs (the time is filled in per photo). */
async function stampData() {
  const d = { title: '', user: '', time: stampCfg.time, coords: '', addr: '', map: null, logo: null, fontScale: stampCfg.fontScale, mapScale: stampCfg.mapScale, logoScale: stampCfg.logoScale,
    compass: null, compassScale: stampCfg.compassScale, opCompass: stampCfg.opCompass, opText: stampCfg.opText, opMap: stampCfg.opMap, opLogo: stampCfg.opLogo, fontColor: stampCfg.fontColor };
  if (stampCfg.compass) { const hs = hdg.snap && Date.now() - hdg.snap.at < 600000 ? hdg.snap.v : null; d.compass = { deg: hs != null ? hs : (hdg.v != null && Date.now() - (hdg.t || 0) < 600000 ? hdg.v : null) }; if (d.compass.deg == null) toast('No compass reading from this phone yet. Move the phone a little, then take the photo again.', 'warning'); }
  if (stampCfg.title && stampCfg.titleText) d.title = stampCfg.titleText;
  if (stampCfg.user && S.user) d.user = S.user.username;
  if (stampCfg.logo) d.logo = await getLogo();
  if (needGeo()) {
    let p = geo.pos && Date.now() - geo.pos.t < 120000 ? geo.pos : await refreshGeo(8000);
    p = p || geo.pos;
    if (p) {
      if (stampCfg.coords) d.coords = coordText(p);
      if (stampCfg.addr) {
        try { await geo.lookup; } catch (e) {}
        const pl = geo.place;
        d.addr = stampAddr(pl, p);
      }
      if (stampCfg.map) { try { loadMap(p); d.map = await geo.mapLookup; } catch (e) {} }   // loadMap is cached per spot + zoom
    }
  }
  return d;
}


const STAMP_FONT = '-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';      // the stamp's font, as before
const opOf = v => { v = Number(v); return isNaN(v) ? 1 : Math.min(1, Math.max(0.1, v / 100)); };
const shadowFor = c => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); if (!m) return 'rgba(0,0,0,0.7)'; const n = parseInt(m[1], 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l < 0.45 ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.7)'; };
/** Compass dial: red arrow points to north, so it turns against the phone's heading. */
function drawCompass(ctx, x0, y0, size, deg, color, alpha, fs) {
  const none = deg == null; if (none) deg = 0;
  const r = size / 2, cx = x0 + r, cy = y0 + r;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, size * 0.03);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.translate(cx, cy); ctx.rotate(-deg * Math.PI / 180);
  const L = r * 0.72, W = r * 0.17;
  ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.moveTo(0, -L); ctx.lineTo(W, 0); ctx.lineTo(-W, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, L); ctx.lineTo(W, 0); ctx.lineTo(-W, 0); ctx.closePath(); ctx.fill();
  ctx.font = '700 ' + Math.max(8, Math.round(size * 0.17)) + 'px ' + STAMP_FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
  ctx.save(); ctx.translate(0, -r * 0.86); ctx.rotate(deg * Math.PI / 180); ctx.fillText('N', 0, 0); ctx.restore();   // letter stays upright
  ctx.restore();
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.shadowColor = shadowFor(color); ctx.shadowBlur = Math.max(2, fs * 0.16);
  ctx.font = '600 ' + Math.max(9, Math.round(fs * 0.8)) + 'px ' + STAMP_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(none ? '--' : headText(deg), cx, cy + r + Math.max(2, size * 0.04)); ctx.restore();
}
/** Sample layout: logo top-right, map bottom-left, white right-aligned text bottom-right. Wraps long lines. */
function drawStamp(ctx, w, h, d, ms) {
  const base = Math.min(w, h);
  let fs = Math.max(10, Math.round(base * 0.034 * (d.fontScale || 100) / 100));
  const font = s => '600 ' + s + 'px ' + STAMP_FONT;
  const mx = Math.round(w * 0.035), my = Math.round(base * 0.03);
  const mapS = d.map ? Math.round(base * (d.mapScale || 20) / 100) : 0, gap = d.map ? Math.round(base * 0.02) : 0;
  const maxW = w - mx * 2 - mapS - gap;
  const raw = [];
  if (d.title) raw.push(d.title);
  if (d.user) raw.push(d.user);
  if (d.time) raw.push(stampDateTime(ms));
  if (d.coords) raw.push(d.coords);
  if (d.addr) raw.push(d.addr);
  ctx.save();
  ctx.font = font(fs);
  const wrap = t => {                       // break on spaces so nothing runs off the photo
    const words = t.split(' '), out = []; let cur = '';
    words.forEach(wd => { const t2 = cur ? cur + ' ' + wd : wd; if (cur && ctx.measureText(t2).width > maxW) { out.push(cur); cur = wd; } else cur = t2; });
    if (cur) out.push(cur); return out;
  };
  const lines = []; raw.forEach(t => wrap(t).forEach(x => lines.push(x)));
  const lh = Math.round(fs * 1.25);
  // logo, top-right, in a white rounded box
  if (d.logo) {
    // the white box hugs the logo, so the logo itself grows with the Logo size slider
    const sc = (d.logoScale || 100) / 100, asp = d.logo.width / d.logo.height, pad = Math.max(2, Math.round(base * 0.0045 * sc));
    let ih = base * 0.07 * sc, iw = ih * asp;
    const maxW = w * 0.7 - 2 * pad, maxH = h * 0.4 - 2 * pad;
    if (iw > maxW) { iw = maxW; ih = iw / asp; }
    if (ih > maxH) { ih = maxH; iw = ih * asp; }
    iw = Math.round(iw); ih = Math.round(ih);
    const bw = iw + pad * 2, bh = ih + pad * 2, x0 = w - mx - bw, y0 = my;
    ctx.save(); ctx.globalAlpha = opOf(d.opLogo);
    ctx.fillStyle = '#fff'; ctx.beginPath(); (ctx.roundRect ? ctx.roundRect(x0, y0, bw, bh, Math.max(3, pad * 1.6)) : ctx.rect(x0, y0, bw, bh)); ctx.fill();
    ctx.drawImage(d.logo, x0 + pad, y0 + pad, iw, ih); ctx.restore();
  }
  // compass, top-left
  if (d.compass) drawCompass(ctx, mx, my, Math.round(base * 0.15 * (d.compassScale || 100) / 100), d.compass.deg, d.fontColor || '#ffffff', opOf(d.opCompass), fs);
  // map thumbnail, bottom-left
  if (d.map) {
    const x0 = mx, y0 = h - my - mapS;
    ctx.save(); ctx.globalAlpha = opOf(d.opMap); ctx.beginPath(); (ctx.roundRect ? ctx.roundRect(x0, y0, mapS, mapS, mapS * 0.06) : ctx.rect(x0, y0, mapS, mapS)); ctx.clip();
    ctx.drawImage(d.map, x0, y0, mapS, mapS); ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(1.5, base * 0.003);
    ctx.beginPath(); (ctx.roundRect ? ctx.roundRect(x0, y0, mapS, mapS, mapS * 0.06) : ctx.rect(x0, y0, mapS, mapS)); ctx.stroke();
  }
  ctx.font = font(fs); ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';      // set again: the text size must follow the Text size slider
  ctx.globalAlpha = opOf(d.opText);
  ctx.shadowColor = shadowFor(d.fontColor); ctx.shadowBlur = Math.max(2, fs * 0.16); ctx.shadowOffsetY = Math.max(1, fs * 0.04);
  ctx.fillStyle = d.fontColor || '#ffffff';
  lines.forEach((t, i) => ctx.fillText(t, w - mx, h - my - fs * 0.2 - (lines.length - 1 - i) * lh));
  ctx.restore();
}
const PQ = { '': { max: 1280, q: 0.72 }, high: { max: 2048, q: 0.85 }, max: { max: 2560, q: 0.9 } };      // photo quality set per activity
function compress(file, opts) {
  opts = opts || {};
  const max = opts.max || 1280, q = opts.q || 0.72;
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.round(img.width * r), h = Math.round(img.height * r);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      if (opts.stamp && opts.data) drawStamp(ctx, w, h, opts.data, file.lastModified || Date.now());
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Unreadable image')); };
    img.src = url;
  });
}
const isVideoSrc = src => /^data:video\//i.test(src);
const isVideoFile = f => /^video\//i.test(f.type) || /\.(mp4|mov|m4v|webm|3gp)$/i.test(f.name || '');
function readVideo(f) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).replace(/^data:[^;,]*/, m => /^data:video\//i.test(m) ? m : 'data:video/mp4'));
    r.onerror = () => rej(new Error('Unreadable video')); r.readAsDataURL(f);
  });
}
/** A 64-bit difference hash of a photo (16 hex): a resized or re-sent copy of the same picture gets (almost) the same fingerprint. '' when it cannot be read. */
async function photoFp(f) {
  try {
    const bmp = await createImageBitmap(f), c1 = document.createElement('canvas'); c1.width = c1.height = 64;
    const x1 = c1.getContext('2d'); x1.imageSmoothingQuality = 'high'; x1.drawImage(bmp, 0, 0, 64, 64); if (bmp.close) bmp.close();
    const c2 = document.createElement('canvas'); c2.width = 9; c2.height = 8; const x2 = c2.getContext('2d'); x2.imageSmoothingQuality = 'high'; x2.drawImage(c1, 0, 0, 9, 8);
    const d = x2.getImageData(0, 0, 9, 8).data, g = (x, y) => { const i = (y * 9 + x) * 4; return d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; };
    let bits = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += g(x, y) > g(x + 1, y) ? '1' : '0';
    let h = ''; for (let i = 0; i < 64; i += 4) h += parseInt(bits.substr(i, 4), 2).toString(16);
    return h;
  } catch (e) { return ''; }
}
async function addPhotos(card, files, fromCamera) {
  if (!card.fps) card.fps = [];
  const room = MAX_PHOTOS - card.photos.length;
  if (room <= 0) { toast('Photo limit reached (' + MAX_PHOTOS + ').', 'warning'); return; }
  if (files.length > room) toast('Only ' + room + ' more photo(s) allowed.', 'warning');
  files = files.slice(0, room);

  const doStamp = !!(fromCamera && stampOn);
  const prog = $('.prog', card.el), bar = $('.progress-bar', card.el);
  show(prog, true); prog.style.display = 'flex'; bar.style.width = '5%';
  const pq = PQ[((effDef(curType, $('.f-act', card.el).value, S.sub || '') || {}).pq) || ''] || PQ[''];      // the activity chosen now decides the photo quality
  const sd = doStamp ? await stampData() : null;       // GPS can take a few seconds the first time
  for (let i = 0; i < files.length; i++) {
    try {
      const f = files[i];
      if (isVideoFile(f)) {
        if (card.photos.filter(isVideoSrc).length >= MAX_VIDEOS) { toast('At most ' + MAX_VIDEOS + ' videos per merchant.', 'warning'); continue; }
        if (f.size > MAX_VIDEO_MB * 1048576) { toast('Video is ' + Math.round(f.size / 1048576) + ' MB; the limit is ' + MAX_VIDEO_MB + ' MB. Record a shorter clip or lower the video quality.', 'warning'); continue; }
        card.photos.push(await readVideo(f)); card.fps[card.photos.length - 1] = '';
      } else { const fp = fromCamera ? '' : await photoFp(f); card.photos.push(await compress(f, Object.assign({ stamp: doStamp, data: sd }, pq))); card.fps[card.photos.length - 1] = fp; }      // each photo keeps its own time; a fresh camera shot cannot be a reused picture
    } catch (e) { toast('Skipped an unreadable file.', 'warning'); }
    bar.style.width = Math.round(((i + 1) / files.length) * 100) + '%';
  }
  setTimeout(() => { prog.style.display = 'none'; }, 350);
  renderPhotos(card);
}
function renderPhotos(card) {
  const grid = $('.photo-grid', card.el);
  grid.innerHTML = '';
  card.photos.forEach((src, i) => {
    const d = document.createElement('div'); d.className = 'ph';
    d.innerHTML = (isVideoSrc(src) ? '<video src="' + src + '" muted playsinline preload="metadata"></video><span class="vbadge"><i class="bi bi-play-fill"></i></span>' : '<img src="' + src + '" alt="">') + '<button type="button" aria-label="Remove">✕</button>';
    $('button', d).onclick = () => { card.photos.splice(i, 1); if (card.fps) card.fps.splice(i, 1); renderPhotos(card); };
    grid.appendChild(d);
  });
}

/* ---- submit ---- */
$('#submitBtn').addEventListener('click', async () => {
  $$('.dev-row.dv-col').forEach(r => { r.classList.remove('dv-col'); const h = $('.dv-hd', r); if (h) h.setAttribute('aria-expanded', 'true'); });      // a folded device is opened so a missing box can be seen
  const items = [], keepNew = {}, docSets = [];
  if (((typeDef(curType) || {}).subs || []).length && S.sub == null) { toast('Select the sub category.', 'danger'); $('#subWrap').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  for (let i = 0; i < S.cards.length; i++) {
    const c = S.cards[i], g = s => $(s, c.el).value.trim();
    const bad = (m, sel) => { toast('Merchant ' + (i + 1) + ': ' + m, 'danger'); if (sel) $(sel, c.el).focus(); c.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    if (!g('.f-act')) { bad('select an activity.'); return; }
    const ad0 = effDef(curType, g('.f-act'), S.sub || ''), rsd = ad0 && ad0.res && ad0.res.on ? ad0.res : null, fail = !!(rsd && c.res === 'fail'), ad = fail ? failDef(ad0) : ad0, L = k => lvl(ad, k);      // Track result: an Unsuccessful record uses its own box rules
    if (!g('.f-date')) { bad('pick the date.', '.f-date'); return; }
    if (fail) {
      if (!c.why) { bad('choose the reason why it was not successful.'); $('.res-wrap', c.el).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (c.why === 'Other' && !$('.res-note', c.el).value.trim()) { bad('write the reason (Other).', '.res-note'); return; }
    }
    const must = [['merchant', '.f-name', 'the merchant name'], ['mid', '.f-mid', 'the MID'], ['tid', '.f-tid', 'the TID'], ['business', '.f-biz', 'the business name'],
      ['serial', '.f-serial', 'the serial number'], ['oldSn', '.f-old', 'the Old S/N'], ['newSn', '.f-new', 'the New S/N'], ['btype', '.f-btype', 'the business type'],
      ['group', '.f-group', 'the group name'], ['ptype', '.f-ptype', 'the product type'], ['zone', '.f-zone', 'the Zone / Area'], ['phone', '.f-phone', 'the phone number'], ['tag', '.f-tag', 'the Tag'], ['remarks', '.f-rem', 'a remark']];
    { const m = midLenMsg(ad, g('.f-mid')); if (L('mid') && m) { bad(m, '.f-mid'); return; } }
    if (L('mid') && g('.f-mid') && g('.f-mid') !== NOQR && midPrefix(curType) && g('.f-mid')[0] !== midPrefix(curType)) { bad('the MID of ' + curType + ' must start with ' + midPrefix(curType) + '.', '.f-mid'); return; }
    if (L('oldSn') && L('newSn') && g('.f-old') && g('.f-new') && g('.f-old').toUpperCase() === g('.f-new').toUpperCase()) { bad('the new S/N must be different from the old S/N.', '.f-new'); return; }
    for (const [k, sel, txt] of must) if (L(k) === 2 && !g(sel) && !(fail && (k === 'serial' || k === 'oldSn' || k === 'newSn'))) { bad('enter ' + txt + '.', sel); return; }
    if (qcOn(c) && !fail) {      // QR Installation: every QR given must be scanned, and all of them belong to this merchant's MID
      const q = c.qc;
      if (!(q.given >= 1)) { bad('enter how many QR materials you gave the merchant.'); $('.qc-wrap', c.el).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (q.scans.length < q.given) { bad('scan every QR you gave (' + q.scans.length + ' of ' + q.given + ' scanned).'); $('.qc-wrap', c.el).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (L('mid') && g('.f-mid') && qcNorm(g('.f-mid')) !== qcNorm(q.expMid)) { bad('the MID does not match the scanned QRs (' + q.expMid + '). Fix it or tap Start over.', '.f-mid'); return; }
    }
    if (L('province') === 2 && !$('#fProvince').value.trim()) { bad('enter the Province.'); $('#fProvince').focus(); return; }
    if (L('commune') === 2 && !$('#fDistrict').value.trim()) { bad('enter the District.'); $('#fDistrict').focus(); return; }
    if (L('hours') && ((L('hours') === 2 && !g('.f-open')) || (!!g('.f-open') !== !!g('.f-close')))) { bad('enter both opening and closing time.', g('.f-open') ? '.f-close' : '.f-open'); return; }
    if (L('phone') && g('.f-phone') && !PHONE_RE.test(g('.f-phone'))) { bad('the phone number looks wrong.', '.f-phone'); return; }
    const extra = {}, docs = [];
    for (const f of ((ad && ad.custom) || [])) {
      const inp = $('.custom-wrap [data-fid="' + f.id + '"]', c.el), v = inp ? customVal(inp) : '';
      if (f.kind === 'spin' && v.length && parseFloat(v) === 0) continue;      // zero = nothing to record
      if (!v.length) { if (f.req) { bad((f.kind === 'select' || f.kind === 'radio' ? 'choose ' : f.kind === 'check' ? 'tick at least one ' : f.kind === 'scan' ? 'scan ' : 'enter ') + f.label + '.'); if (inp && inp.focus) inp.focus(); return; } continue; }
      if ((f.kind === 'number' || f.kind === 'spin') && !/^-?\d+(\.\d+)?$/.test(v)) { bad(f.label + ' must be a number.'); return; }
      if (f.kind === 'spin' && (+v < f.min || +v > f.max)) { bad(f.label + ' must be between ' + f.min + ' and ' + f.max + '.'); return; }
      if (f.kind === 'phone' && !PHONE_RE.test(v)) { bad(f.label + ' looks wrong.'); return; }
      extra[f.id] = v;
      if (f.kind === 'scan' && inp._pages && inp._pages.length) docs.push({ label: f.label, pages: inp._pages });
    }
    let stockLines;
    if (ad && ad.stock && !fail) {
      stockLines = c.stock || [];
      if (!ad.stock.free) {      // Items used: the items above 0 / Yes
        stockLines = Object.keys(c.iu || {}).filter(n => (+c.iu[n] || 0) > 0).map(n => ({ item: n, dir: 'out', kind: 'qty', sn: '', qty: +c.iu[n], cond: '', reason: '' }));
        if (L('items') === 2 && !stockLines.length && !resvOnOf(c).length) { bad('Items used: enter at least one item.'); const sw = $('.stock-wrap', c.el); if (sw) sw.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      }
      if (ad.stock.liab && !stockLines.some(l => stkKind(l.item) === 'qty' ? l.qty >= 1 : !!l.sn)) { bad('add the item given to the merchant.'); return; }
      if (ad.stock.free) stockLines = stockLines.filter(l => (stkKind(l.item) === 'qty' ? (l.qty >= 1 && l.qty !== undefined) : !!l.sn));      // a blank deployment line is just ignored
      for (const l of stockLines) {
        const k = stkKind(l.item), dir = stkDirOf(ad.stock, l);
        if (!l.item) { bad('choose the stock item.'); return; }
        if (k !== 'qty' && !l.sn) { bad(l.item + ': enter the serial number.'); return; }
        if (k === 'qty' && stkOne(l.item)) l.qty = 1;
        if (k === 'qty' && !(l.qty >= 1 && l.qty <= stkMax(l.item))) { bad(l.item + ': enter the quantity (1 to ' + stkMax(l.item) + ').'); return; }
      }
    }
    const needPh = L('photo') ? ((ad && ad.minPh) > 0 ? ad.minPh : (L('photo') === 2 ? DEFAULT_MIN_PH : 0)) : 0;
    if (c.photos.length < needPh) { bad(needPh > 1 ? 'attach at least ' + needPh + ' photos or videos (you have ' + c.photos.length + ').' : 'attach at least one photo.'); return; }
    if (L('tag')) keepNew.tag = g('.f-tag'); if (L('zone')) keepNew.zone = g('.f-zone');
    const v = (k, sel) => L(k) ? g(sel) : '';
    const qrx = qcOn(c) ? { qrSid: c.qc.sid, qrGiven: c.qc.given } : {};
    const resx = rsd ? { result: fail ? 'fail' : 'ok', reason: fail ? c.why : '', reasonNote: fail ? $('.res-note', c.el).value.trim() : '' } : {};
    items.push({ type: curType, activity: g('.f-act'), date: g('.f-date'), extra, locLv: L('location'), ...qrx, ...resx,
      merchant: v('merchant', '.f-name'), mid: v('mid', '.f-mid'), tid: v('tid', '.f-tid'), sim: L('sim') ? $('.f-sim', c.el).checked : false, standee: L('standee') ? $('.f-standee', c.el).checked : false, business: v('business', '.f-biz'), remarks: v('remarks', '.f-rem'),
      serial: v('serial', '.f-serial'), oldSn: v('oldSn', '.f-old'), newSn: v('newSn', '.f-new'), phone: v('phone', '.f-phone'), tag: v('tag', '.f-tag'),
      stockSkip: (c.resvOff || []).length ? c.resvOff.slice() : undefined,
      btype: v('btype', '.f-btype'), ptype: v('ptype', '.f-ptype'), commune: L('commune') ? $('#fDistrict').value.trim() : '', zone: v('zone', '.f-zone'), province: L('province') ? $('#fProvince').value.trim() : '', sub: S.sub || '', group: v('group', '.f-group'), hours: L('hours') && g('.f-open') ? g('.f-open') + ' - ' + g('.f-close') : '', photos: L('photo') ? c.photos : [], fps: L('photo') ? (c.fps || []).slice() : [], stock: stockLines ? stockLines.map(l => ({ item: l.item, dir: stkDirOf(ad.stock, l), sn: l.sn, qty: l.qty, cond: l.cond, reason: l.reason })) : stockLines });
    if (ad0 && ad0.vt && ad0.vt.on && ad0.vt.o.length && !c.vt) { bad('choose the ' + vtName(ad0).toLowerCase() + '.'); $('.vt-wrap', c.el).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (ad0 && ad0.vt && ad0.vt.on && c.vt) items[items.length - 1].vt = c.vt;
    if (ad0 && ad0.ret && ad0.ret.on && !fail && c.ret) items[items.length - 1].ret = ad0.ret.items.map(x => ({ n: x.n, s: c.ret[x.n] || x.df || '1' }));
    docSets.push(docs);
    if (ad0 && ad0.dev && !qcOn(c)) {      // other devices: each becomes its own record that shares this one's date, location, photos and boxes
      devSync(c);
      const lead = items.length - 1, main = items[lead], seen = {}, sn0 = String(main.serial || '').toUpperCase();
      if (sn0) seen[sn0] = 1;
      for (let di = 0; di < c.devs.length; di++) {
        const v = c.devs[di], tag = 'Device ' + (di + 2) + ': ', no = m => { toast('Merchant ' + (i + 1) + ' · ' + tag + m, 'danger'); $('.dev-wrap', c.el).scrollIntoView({ behavior: 'smooth', block: 'center' }); };
        const f = $$('.dev-row', c.el)[di], E = k => devDe(ad0).includes(k) ? L(k) : 0, EC = k => devDe(ad0).includes(k), vx = v.x || {}, dx = {};
        if (E('merchant') === 2 && !v.name.trim()) { no('enter the terminal name.'); if (f) $('.dv-name', f).focus(); return; }
        if (E('mid') && v.mid.trim()) { const m = midLenMsg(ad, v.mid.trim()); if (m) { no(m); return; } if (midPrefix(curType) && v.mid.trim()[0] !== midPrefix(curType)) { no('the MID of ' + curType + ' must start with ' + midPrefix(curType) + '.'); return; } }
        if (E('mid') === 2 && !v.mid.trim()) { no('enter the MID.'); if (f) $('.dv-mid', f).focus(); return; }
        if (E('tid') === 2 && !v.tid.trim()) { no('enter the TID.'); if (f) $('.dv-tid', f).focus(); return; }
        if (E('serial') === 2 && !v.sn.trim()) { no('enter the serial number.'); if (f) $('.dv-sn', f).focus(); return; }
        if (E('oldSn') === 2 && !(v.old || '').trim()) { no('enter the Old S/N.'); if (f) $('.dv-old', f).focus(); return; }
        if (E('newSn') === 2 && !(v.nw || '').trim()) { no('enter the New S/N.'); if (f) $('.dv-new', f).focus(); return; }
        if (v.old && v.nw && v.old.trim() === v.nw.trim()) { no('the new S/N must be different from the old S/N.'); if (f) $('.dv-new', f).focus(); return; }
        if (E('hours') && (E('hours') === 2 ? !(vx.hOpen && vx.hClose) : !!vx.hOpen !== !!vx.hClose)) { no('enter both opening and closing time.'); return; }
        if (EC('custom') && devCf(ad0).length) { for (const cf of devCf(ad0)) { const el = f && $('.dv-cx [data-fid="' + cf.id + '"]', f), cv = el ? customVal(el) : ''; if (!cv.length) { if (cf.req) { no((cf.kind === 'select' || cf.kind === 'radio' ? 'choose ' : cf.kind === 'check' ? 'tick at least one ' : 'enter ') + cf.label + '.'); return; } continue; } if (cf.kind === 'spin' && parseFloat(cv) === 0) continue; if ((cf.kind === 'number' || cf.kind === 'spin') && !/^-?\d+(\.\d+)?$/.test(cv)) { no(cf.label + ' must be a number.'); return; } if (cf.kind === 'phone' && !PHONE_RE.test(cv)) { no(cf.label + ' looks wrong.'); return; } dx[cf.id] = cv; } }
        for (const k of DEV_XK) { if (E(k) === 2 && !(vx[k] || '').trim()) { no('enter ' + FIELD_NAMES[k] + '.'); return; } }
        if (EC('items') && devAvail(ad0, 'items') && E('items') === 0 && lvl(ad0, 'items') === 2 && !Object.keys(v.iu || {}).some(n => +v.iu[n] > 0)) { no('Items used: enter at least one item.'); return; }
        if (E('phone') && (vx.phone || '').trim() && !PHONE_RE.test(vx.phone.trim())) { no('the phone number looks wrong.'); return; }
        if (!v.name.trim() && !v.mid.trim() && !v.tid.trim() && !v.sn.trim() && !(v.old || '').trim() && !(v.nw || '').trim() && !Object.keys(vx).some(k => E(k) && (vx[k] || '').trim())) { no('fill it in or remove it.'); return; }
        const sn = v.sn.trim().toUpperCase(); if (sn) { if (seen[sn]) { no('the serial number ' + sn + ' is used twice.'); return; } seen[sn] = 1; }
        items.push(Object.assign({}, main, { merchant: E('merchant') ? v.name.trim() : main.merchant, mid: E('mid') ? v.mid.trim() : main.mid, tid: E('tid') ? v.tid.trim().toUpperCase() : main.tid, serial: E('serial') ? sn : main.serial, sim: E('sim') ? !!(v.yn || {}).sim : main.sim, standee: E('standee') ? !!(v.yn || {}).standee : main.standee, oldSn: E('oldSn') ? (v.old || '').trim() : main.oldSn, newSn: E('newSn') ? (v.nw || '').trim() : main.newSn, ...Object.fromEntries(DEV_XK.filter(k => E(k)).map(k => [k, (vx[k] || '').trim() || (k === 'business' ? 'N/A' : '')])),
          photos: [], taskId: undefined, stockSkip: undefined, hours: E('hours') ? (vx.hOpen && vx.hClose ? vx.hOpen + ' - ' + vx.hClose : '') : main.hours, extra: Object.assign({}, main.extra, dx),
          stock: EC('items') && !fail && ad0.stock && !ad0.stock.free ? Object.keys(v.iu || {}).filter(n => +v.iu[n] > 0).map(n => ({ item: n, dir: 'out', kind: 'qty', sn: '', qty: +v.iu[n], cond: '', reason: '' })) : undefined,
          ret: EC('ret') && ad0.ret && ad0.ret.on && !fail ? ad0.ret.items.map(x => ({ n: x.n, s: (v.ret || {})[x.n] || x.df || '1' })) : undefined, devOf: lead }));
        docSets.push([]);
      }
    }
  }
  if (S.taskLink && items[0] && items[0].type === S.taskLink.type && items[0].activity === S.taskLink.activity) items[0].taskId = S.taskLink.id;      // started from a task: saving the record completes it
  const fpSets = items.map(it => (it.fps || []).filter(Boolean)); items.forEach(it => { delete it.fps; });      // the photo fingerprints go to the server only after the record is saved (photoAfter)
  const photoSets = items.map(it => it.photos);      // the photos wait on the phone: the record is saved first, the photos are sent to Telegram afterwards
  const bytes = Math.max(0, ...photoSets.map(ps => ps.reduce((u, p) => u + p.length, 0)));
  if (bytes > 32e6) { toast('Photos and videos of one merchant are too big to send together (' + Math.round(bytes / 1e6) + ' MB). Submit fewer merchants at once or remove a video.', 'danger'); return; }
  const btn = $('#submitBtn');
  const tkOn = it => ((actDef(it.type, it.activity) || {}).tkChk === true) && ((it.mid && it.mid !== NOQR) || it.tid);      // the activity can switch the check off
  if (S.tk.anyOpen !== false && items.some(tkOn)) {      // is there an open task for this merchant? (skipped when no task is open anywhere)
    busy(btn, true, 'Checking tasks…');
    let found = []; try { const r = await api('taskLookup', S.token, items.map(it => tkOn(it) ? { mid: it.mid === NOQR ? '' : it.mid, tid: it.tid } : { mid: '', tid: '' })); found = r.map((tasks, idx) => ({ idx, tasks: tasks.filter(t => !(idx === 0 && S.taskLink && t.id === S.taskLink.id)) })).filter(g => g.tasks.length); } catch (e) {}
    busy(btn, false);
    if (found.length) {
      const pick = await tkAsk(found, items); if (!pick) return;
      Object.keys(pick).forEach(i => { items[i].taskId = pick[i].id; if (pick[i].take) items[i].taskTake = true; });
    }
  }
  busy(btn, true, 'Submitting…'); S.submitting = true; pgStart(items.length);
  try {
    const needLoc = items.some(it => it.locLv > 0);
    const loc = needLoc ? await currentLocation() : null;
    if (!loc && items.some(it => it.locLv === 2)) { toast('The location is required. Allow GPS (tap the refresh arrow) or choose the spot with the pin button.', 'danger'); busy(btn, false); S.submitting = false; pgEnd('Not saved', 'bad', 300); return; }
    items.forEach(it => { if (loc && it.locLv > 0) it.location = loc; delete it.locLv; });
    if (!S.batchId) S.batchId = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);     // same id on a retry, so a repeated send is saved only once
    if (S.deferOk === undefined) { try { await S.deferProbe; } catch (e) {} }
    const defer = S.deferOk === true, t0 = Date.now();
    if (!defer && docSets.some(d => d.length)) { toast('Scanned documents need the latest backend (Code.gs). Update it first.', 'danger'); busy(btn, false); S.submitting = false; pgEnd('Not saved', 'bad', 300); return; }
    if (defer) items.forEach((it, i) => { it.photoCount = photoSets[i].length; it.photos = []; });
    const r = await api('submitInstallations', S.token, items, S.batchId, defer || undefined);
    S.batchId = null;
    const leadIx = r.stamps.map((st, i) => i).filter(i => items[i].devOf == null);      // other devices share their first record's photos and Telegram message
    if (defer && r.deferred) pgSaved(leadIx.map(i => r.stamps[i])); else pgEnd('Saved', 'ok');
    if (defer && r.deferred) await qAdd(leadIx.map((i, k) => ({ id: S.user.username + '|' + r.stamps[i], stamp: r.stamps[i], user: S.user.username, n: k + 1, total: leadIx.length, photos: photoSets[i], docs: docSets[i], tries: 0, next: 0, t: Date.now() })));
    r.telegram = defer && r.deferred ? 'photos are sending in the background' : r.telegram;
    r.secs = ((Date.now() - t0) / 1000).toFixed(1);
    const slow = r.ms && r.ms.total > 3000 ? ' [server ' + (r.ms.total / 1000).toFixed(1) + 's: prepare ' + (r.ms.prep / 1000).toFixed(1) + 's, waited for other requests ' + (r.ms.lock / 1000).toFixed(1) + 's, sheet work ' + (r.ms.work / 1000).toFixed(1) + 's (' + Object.keys(r.ms.parts || {}).map(k => k + ' ' + (r.ms.parts[k] / 1000).toFixed(1)).join(', ') + ')]' : '';
    toast('Saved ' + r.saved + ' ' + curType + ' (' + r.stamps[0] + (r.stamps.length > 1 ? ' … ' + r.stamps[r.stamps.length - 1].slice(-3) : '') + ') in ' + r.secs + 's. Telegram: ' + r.telegram + slow, /FAILED|not configured/.test(r.telegram) ? 'warning' : 'success');
    if (r.stock) toast(r.stock, 'warning');
    { const n = items.filter(it => it.taskId).length; if (n) { toast(n > 1 ? n + ' tasks completed ✅' : 'Task completed ✅', 'success'); S.taskLink = null; tkBanner(); S.tk.d = null; setTimeout(tkBadge, 1500); } }
    Object.assign(keep, keepNew);
    if (items[0] && items[0].activity) rememberAct(items[0].activity);
    $('#merchantList').innerHTML = ''; S.cards = []; addMerchant();
    if (!loc && needLoc) toast('Location was not available, so it was not added to Telegram.', 'warning');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    doneSheet(r, items); sbPaint();
    distAfter(r.stamps, items); photoAfter(r.stamps, fpSets); if (r.taskCheck) setTimeout(() => { api('taskAfter', S.token, r.stamps).catch(() => {}); }, 2500);
    loadSummary(); loadLast();
  } catch (e) { pgEnd('Not saved', 'bad', 2500); if (!e.net) S.batchId = null; toast(e.message + (e.net ? ' If you retry, nothing is saved twice.' : ''), 'danger'); }
  S.submitting = false; busy(btn, false);
});

/* ---- Done sheet (New tab) + device count in the merchant header ---- */
let SB_T = null;
function sbPaint() {
  clearTimeout(SB_T); SB_T = setTimeout(() => {
    (S.cards || []).forEach(c => { const n = $('.merchant-head .n', c.el); if (!n) return; let t = $('.dvc', c.el); if (!t) { t = document.createElement('span'); t.className = 'dvc'; n.parentNode.appendChild(t); } const k = (c.devs || []).length; t.textContent = k ? ' · ' + (k + 1) + ' devices' : ''; });
  }, 200);
}
$('#pane-new').addEventListener('change', sbPaint);
/** After a submit: when an activity has distance points, measure the road distance in the background (the submit never waits for it). */
/** Background, after the save: the server compares the photo fingerprints with the earlier ones and tells the admin about a reused photo. The staff see nothing and nothing is blocked. */
function photoAfter(stamps, fpSets) {
  try {
    const list = (stamps || []).map((st, i) => ({ stamp: st, fps: fpSets[i] || [] })).filter(x => x.fps.length);
    if (!list.length) return;
    const run = n => api('photoCheck', S.token, { items: list }).catch(() => { if (n < 2) setTimeout(() => run(n + 1), 10000); });
    setTimeout(() => run(0), 4000);
  } catch (e) {}
}
function distAfter(stamps, items) {
  try {
    if (!stamps || !stamps.length || !items.some(i => { const d = actDef(i.type, i.activity); return d && d.dist && d.dist.on; })) return;
    const run = n => api('calcDistance', S.token, { stamps }).then(() => { setTimeout(() => { try { loadLast(); } catch (e) {} }, 300); }).catch(() => { if (n < 2) setTimeout(() => run(n + 1), 8000); });
    setTimeout(() => run(0), 1500);
  } catch (e) {}
}
function doneSheet(r, items) {
  const n = (r && r.saved) || items.length, act = items[0] && items[0].activity;
  $('#dsTitle').textContent = n > 1 ? n + ' records saved' : 'Record saved';
  $('#dsSub').textContent = (r && r.stamps && r.stamps[0] ? r.stamps[0] + (r.stamps.length > 1 ? ' … ' + r.stamps[r.stamps.length - 1] : '') : '') + ((r && r.telegram) ? ' · Telegram: ' + r.telegram : '');
  const same = $('#dsSame'); same.dataset.a = act || ''; show(same, !!act); same.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i>Same activity again · ' + esc(act || '');
  show($('#doneSheet'), true);
}
const dsHide = () => show($('#doneSheet'), false);
$('#dsClose').addEventListener('click', dsHide);
$('#dsAdd').addEventListener('click', () => { dsHide(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('#dsSame').addEventListener('click', e => { const a = e.currentTarget.dataset.a; dsHide(); const c = (S.cards || [])[0]; if (!c) return; const b = $$('.act-chips .chip', c.el).find(x => x.dataset.a === a); if (b && !b.classList.contains('active')) b.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('#doneSheet').addEventListener('click', e => { if (e.target.id === 'doneSheet') dsHide(); });

/* ============================ Document scanner (extra field "Document scanner") ============================ */
const DOC = { el: null, src: null, pts: [], scale: 1, drag: -1, bw: true };
const DOC_MAX_PAGES = 10;
function scanPaint(el) {      // thumbnails of the scanned pages + the note
  const pages = el._pages || [], th = $('.scan-thumbs', el); if (!th) return;
  th.innerHTML = pages.map((p, i) => '<div class="scan-th"><img src="' + p + '" alt="Page ' + (i + 1) + '"><button type="button" class="scan-x" data-i="' + i + '" aria-label="Remove page ' + (i + 1) + '">&times;</button><span>' + (i + 1) + '</span></div>').join('');
  const b = $('.scan-btn', el); if (b) b.innerHTML = '<i class="bi bi-file-earmark-text me-1"></i>' + (pages.length ? 'Add page' : 'Scan document');
  const n = $('.scan-note', el);
  if (n) n.textContent = pages.length ? pages.length + (pages.length > 1 ? ' pages' : ' page') + ' ready. They are sent to Telegram as one PDF.' : (el.dataset.saved ? 'Scanned: ' + el.dataset.saved + ' (cannot be changed here)' : 'Take a photo of the paper. It is straightened and cleaned like a scanner and sent to Telegram as one PDF.');
}
document.addEventListener('click', e => {
  const b = e.target.closest('.scan-btn'); if (b) { const f = b.closest('.scan-field'); if ((f._pages || []).length >= DOC_MAX_PAGES) { toast('At most ' + DOC_MAX_PAGES + ' pages.', 'warning'); return; } $('.scan-file', f).click(); return; }
  const x = e.target.closest('.scan-x'); if (x) { const f = x.closest('.scan-field'); (f._pages || []).splice(+x.dataset.i, 1); scanPaint(f); }
});
document.addEventListener('change', async e => {
  const inp = e.target.closest && e.target.closest('.scan-file'); if (!inp || !inp.files[0]) return;
  const file = inp.files[0], f = inp.closest('.scan-field'); inp.value = '';
  try { await docOpen(f, file); } catch (err) { toast('That picture could not be read.', 'warning'); }
});
const docModal = new bootstrap.Modal($('#docModal'));
/** Loads the picture (at most 1800 px on the long side) and finds the paper. */
async function docOpen(field, file) {
  const url = URL.createObjectURL(file);
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
  const r = Math.min(1, 1800 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  DOC.el = field; DOC.src = c; DOC.pts = docDetect(c); DOC.drag = -1;
  const v = $('#docView'), w = Math.min(window.innerWidth - 56, 420);      // preview canvas
  DOC.scale = w / c.width; v.width = Math.round(c.width * DOC.scale); v.height = Math.round(c.height * DOC.scale);
  docDraw(); docModal.show();
}
/** Paper corners (top-left, top-right, bottom-right, bottom-left, in picture pixels): the bright area that is the biggest blob. Falls back to a frame with a margin. */
function docDetect(c) {
  const W = c.width, H = c.height, k = 160 / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
  const s = document.createElement('canvas'); s.width = w; s.height = h; const x = s.getContext('2d'); x.drawImage(c, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h), hist = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) { const v = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]); g[i] = v; hist[v]++; }
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];      // Otsu: the brightness that best splits paper from table
  let wB = 0, sB = 0, best = 0, th = 128; const tot = w * h;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, bt = wB * wF * (mB - mF) * (mB - mF); if (bt > best) { best = bt; th = t; } }
  const mask = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) mask[i] = g[i] > th ? 1 : 0;
  const lab = new Int32Array(w * h), q = new Int32Array(w * h); let bestN = 0, bestId = 0, id = 0;      // biggest bright blob
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i]) continue; id++; let qa = 0, qb = 0, n = 0; q[qb++] = i; lab[i] = id;
    while (qa < qb) { const p = q[qa++]; n++; const px = p % w, py = (p - px) / w; for (const nb of [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, py > 0 ? p - w : -1, py < h - 1 ? p + w : -1]) if (nb >= 0 && mask[nb] && !lab[nb]) { lab[nb] = id; q[qb++] = nb; } }
    if (n > bestN) { bestN = n; bestId = id; }
  }
  const frame = () => { const mx = W * 0.06, my = H * 0.06; return [{ x: mx, y: my }, { x: W - mx, y: my }, { x: W - mx, y: H - my }, { x: mx, y: H - my }]; };
  if (bestN < tot * 0.15 || bestN > tot * 0.985) return frame();
  let tl = null, tr = null, br = null, bl = null, a1 = 1e9, a2 = -1e9, a3 = -1e9, a4 = 1e9;
  for (let i = 0; i < w * h; i++) {
    if (lab[i] !== bestId) continue; const px = i % w, py = (i - px) / w, s1 = px + py, s2 = px - py;
    if (s1 < a1) { a1 = s1; tl = { x: px, y: py }; } if (s2 > a2) { a2 = s2; tr = { x: px, y: py }; } if (s1 > a3) { a3 = s1; br = { x: px, y: py }; } if (s2 < a4) { a4 = s2; bl = { x: px, y: py }; }
  }
  const out = [tl, tr, br, bl].map(p => ({ x: Math.min(W, Math.max(0, (p.x + 0.5) / k)), y: Math.min(H, Math.max(0, (p.y + 0.5) / k)) }));
  const area = Math.abs((out[0].x * out[1].y - out[1].x * out[0].y) + (out[1].x * out[2].y - out[2].x * out[1].y) + (out[2].x * out[3].y - out[3].x * out[2].y) + (out[3].x * out[0].y - out[0].x * out[3].y)) / 2;
  return area < W * H * 0.12 ? frame() : out;
}
function docDraw() {
  const v = $('#docView'), x = v.getContext('2d'), p = DOC.pts.map(q => ({ x: q.x * DOC.scale, y: q.y * DOC.scale }));
  x.clearRect(0, 0, v.width, v.height); x.drawImage(DOC.src, 0, 0, v.width, v.height);
  x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.rect(0, 0, v.width, v.height); x.moveTo(p[0].x, p[0].y); for (let i = 3; i >= 0; i--) x.lineTo(p[i].x, p[i].y); x.closePath(); x.fill('evenodd');
  x.strokeStyle = '#4f46e5'; x.lineWidth = 2.5; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y)); x.closePath(); x.stroke();
  p.forEach(q => { x.fillStyle = '#fff'; x.strokeStyle = '#4f46e5'; x.lineWidth = 3; x.beginPath(); x.arc(q.x, q.y, 11, 0, 7); x.fill(); x.stroke(); });
}
(function () {      // drag a corner
  const v = $('#docView'), pos = e => { const r = v.getBoundingClientRect(); return { x: (e.clientX - r.left) * (v.width / r.width) / DOC.scale, y: (e.clientY - r.top) * (v.height / r.height) / DOC.scale }; };
  v.addEventListener('pointerdown', e => { const m = pos(e); let bi = -1, bd = 1e9; DOC.pts.forEach((q, i) => { const dd = Math.hypot(q.x - m.x, q.y - m.y) * DOC.scale; if (dd < bd) { bd = dd; bi = i; } }); if (bd < 40) { DOC.drag = bi; v.setPointerCapture(e.pointerId); e.preventDefault(); } });
  v.addEventListener('pointermove', e => { if (DOC.drag < 0) return; const m = pos(e); DOC.pts[DOC.drag] = { x: Math.min(DOC.src.width, Math.max(0, m.x)), y: Math.min(DOC.src.height, Math.max(0, m.y)) }; docDraw(); e.preventDefault(); });
  ['pointerup', 'pointercancel'].forEach(t => v.addEventListener(t, () => { DOC.drag = -1; }));
})();
/** Straightens the paper (perspective) into a flat page and cleans it: even lighting, white paper, dark ink. Returns a JPEG data URL. */
function docRender(src, pts, clean) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let w = Math.max(d(pts[0], pts[1]), d(pts[3], pts[2])), h = Math.max(d(pts[0], pts[3]), d(pts[1], pts[2]));
  const r = Math.min(1, 1500 / Math.max(w, h)); w = Math.max(40, Math.round(w * r)); h = Math.max(40, Math.round(h * r));
  // homography from the output rectangle to the picture (4 point pairs, 8 unknowns)
  const dst = [[0, 0], [w, 0], [w, h], [0, h]], A = [], B = [];
  for (let i = 0; i < 4; i++) { const [u, v] = dst[i], { x, y } = pts[i]; A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); B.push(x); A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); B.push(y); }
  const M = A.map((row, i) => row.concat(B[i]));
  for (let i = 0; i < 8; i++) { let p = i; for (let j = i + 1; j < 8; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; [M[i], M[p]] = [M[p], M[i]]; for (let j = i + 1; j < 8; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k < 9; k++) M[j][k] -= f * M[i][k]; } }
  const hh = new Array(8); for (let i = 7; i >= 0; i--) { let s = M[i][8]; for (let j = i + 1; j < 8; j++) s -= M[i][j] * hh[j]; hh[i] = s / M[i][i]; }
  const sc = src.getContext('2d').getImageData(0, 0, src.width, src.height), sd = sc.data, sw = src.width, sh = src.height;
  const out = document.createElement('canvas'); out.width = w; out.height = h; const ox = out.getContext('2d'), od = ox.createImageData(w, h), o = od.data, gray = new Float32Array(w * h);
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const den = hh[6] * u + hh[7] * v + 1, X = (hh[0] * u + hh[1] * v + hh[2]) / den, Y = (hh[3] * u + hh[4] * v + hh[5]) / den;
    const x0 = Math.max(0, Math.min(sw - 2, Math.floor(X))), y0 = Math.max(0, Math.min(sh - 2, Math.floor(Y))), fx = Math.min(1, Math.max(0, X - x0)), fy = Math.min(1, Math.max(0, Y - y0)), i = (v * w + u) * 4;
    for (let c = 0; c < 3; c++) { const p00 = sd[(y0 * sw + x0) * 4 + c], p10 = sd[(y0 * sw + x0 + 1) * 4 + c], p01 = sd[((y0 + 1) * sw + x0) * 4 + c], p11 = sd[((y0 + 1) * sw + x0 + 1) * 4 + c]; o[i + c] = p00 * (1 - fx) * (1 - fy) + p10 * fx * (1 - fy) + p01 * (1 - fx) * fy + p11 * fx * fy; }
    o[i + 3] = 255; gray[v * w + u] = 0.299 * o[i] + 0.587 * o[i + 1] + 0.114 * o[i + 2];
  }
  if (clean) {      // background = a wide average of the page; paper / background = 1 (white), ink stays dark
    const rad = Math.max(8, Math.round(Math.max(w, h) / 24)), I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - rad), x2 = Math.min(w, x + rad + 1), y1 = Math.max(0, y - rad), y2 = Math.min(h, y + rad + 1);
      const bg = (I[y2 * (w + 1) + x2] - I[y1 * (w + 1) + x2] - I[y2 * (w + 1) + x1] + I[y1 * (w + 1) + x1]) / ((x2 - x1) * (y2 - y1));
      let n = gray[y * w + x] / Math.max(40, bg); n = Math.min(1, n);
      const val = Math.round(255 * Math.min(1, Math.max(0, (n - 0.55) / 0.38))), i = (y * w + x) * 4; o[i] = o[i + 1] = o[i + 2] = val;
    }
  }
  ox.putImageData(od, 0, 0);
  return out.toDataURL('image/jpeg', clean ? 0.7 : 0.8);
}
$('#docUse').addEventListener('click', () => {
  const btn = $('#docUse'); busy(btn, true, '…');
  setTimeout(() => {      // lets the button show before the page is worked out
    try {
      const url = docRender(DOC.src, DOC.pts, DOC.bw), f = DOC.el; f._pages = (f._pages || []).concat(url); scanPaint(f); docModal.hide();
    } catch (e) { toast('Could not make the page. Try again.', 'danger'); }
    busy(btn, false);
  }, 30);
});
$('#docRetake').addEventListener('click', () => { const f = DOC.el; docModal.hide(); if (f) setTimeout(() => $('.scan-file', f).click(), 300); });
$('#docBw').addEventListener('click', () => { DOC.bw = !DOC.bw; $('#docBw').classList.toggle('active', DOC.bw); $('#docBw').textContent = DOC.bw ? 'Black & white' : 'Colour'; });

/* ============================ Merchant map (Records > Map) ============================ */
const MAP = { map: null, layer: null, pts: [], first: true };
const MAP_COL = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#06b6d4', '#8b5cf6', '#ec4899', '#84cc16'];
const mapColor = t => { const i = (typeof TYPES !== 'undefined' ? TYPES : []).indexOf(t); return MAP_COL[(i < 0 ? 0 : i) % MAP_COL.length]; };
const locLatLon = r => { const m = /(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/.exec(String(r.loc || '')); if (!m) return null; const la = +m[1], lo = +m[2]; return la >= -90 && la <= 90 && lo >= -180 && lo <= 180 ? [la, lo] : null; };
/** The map is its own card (desktop: its own tab, phone: a card in Records); Hide / Show keeps the phone from loading map tiles when it is not needed (remembered). */
const mapOpen = () => { try { return store.get('it_map_open') !== '0'; } catch (e) { return true; } };
function mapToggleSet(open) {
  try { store.set('it_map_open', open ? '1' : '0'); } catch (e) {}
  show($('#mapBody'), open); $('#mapToggle').innerHTML = open ? '<i class="bi bi-chevron-up me-1"></i>Hide' : '<i class="bi bi-chevron-down me-1"></i>Show';
  if (open) { if (MF.loaded) renderMap(); else mfLoad(true); }
}
document.addEventListener('click', e => { if (e.target.closest('#mapToggle')) mapToggleSet(!mapOpen()); });
/** Full screen: the map card covers the whole screen (works on every phone); Close or Esc goes back. */
function mapFullSet(on) {
  const c = $('#mapCard'); c.classList.toggle('map-full', on); document.body.classList.toggle('map-fs', on);
  $('#mapFull').innerHTML = on ? '<i class="bi bi-fullscreen-exit me-1"></i><span>Close</span>' : '<i class="bi bi-arrows-fullscreen me-1"></i><span>Full screen</span>';
  if (on && !mapOpen()) mapToggleSet(true);
  setTimeout(() => { if (MAP.map) { MAP.map.invalidateSize(); if (MAP.pts.length) MAP.map.fitBounds(L.latLngBounds(MAP.pts.map(p => p.ll)), { padding: [30, 30], maxZoom: 17 }); mapDraw(); } }, 120);
}
document.addEventListener('click', e => { if (e.target.closest('#mapFull')) mapFullSet(!$('#mapCard').classList.contains('map-full')); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#mapCard').classList.contains('map-full')) mapFullSet(false); });
/** Desktop: the Merchant map tab was opened. */
function mapTabOpen() {
  if (typeof L === 'undefined' || !L.map) { ensureLib('leaflet').then(mapTabOpen, () => {}); return; }
  show($('#mapBody'), true);
  if (!MF.loaded) mfLoad(true); else setTimeout(() => { if (MAP.map) MAP.map.invalidateSize(); }, 60);
}
function mapInit() {
  if (MAP.map || typeof L === 'undefined' || !L.map) return !!MAP.map;
  MAP.map = L.map('recMap', { zoomControl: true, attributionControl: true }).setView([11.5564, 104.9282], 11);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(MAP.map);
  MAP.layer = L.layerGroup().addTo(MAP.map);
  MAP.map.on('zoomend', mapDraw);
  return true;
}
/* The map has its own filters and its own data (getMapPoints): the Records filters do not change it. */
const MF = { period: 'all', branchOff: new Set(), branches: [], qr: '', loaded: false, seq: 0, t: null, total: 0 };
const MF_PERIODS = [{ v: 'all', l: 'All time' }, { v: 'today', l: 'Today' }, { v: 'week', l: 'This week' }, { v: 'month', l: 'This month' }, { v: 'lastm', l: 'Last month' }, { v: 'custom', l: 'Custom…' }];
function mfRange() {
  const now = new Date(), p = MF.period;
  if (p === 'today') return { from: ymd(now), to: ymd(now) };
  if (p === 'week') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return { from: ymd(d), to: ymd(now) }; }
  if (p === 'month') return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
  if (p === 'lastm') return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (p === 'custom') return { from: $('#mfFrom').value, to: $('#mfTo').value };
  return { from: '', to: '' };
}
const mfChips = (el, opts, cur) => { el.innerHTML = opts.map(o => '<button type="button" class="chip' + (o.v === cur ? ' active' : '') + '" data-v="' + esc(o.v) + '">' + esc(o.l) + '</button>').join(''); };
function mfFillCats() {
  const ty = $('#mfType'), cur = ty.value;
  ty.innerHTML = '<option value="">All categories</option>' + (CATALOG || []).map(t => '<option>' + esc(t.name) + '</option>').join(''); ty.value = (CATALOG || []).some(t => t.name === cur) ? cur : '';
  mfFillSub();
}
function mfFillSub() {
  const t = $('#mfType').value, names = new Set();
  (CATALOG || []).filter(x => !t || x.name === t).forEach(x => (x.subs || []).forEach(s => names.add(s.n)));
  const sb = $('#mfSub'), cur = sb.value; sb.innerHTML = '<option value="">All</option>' + Array.from(names).map(n => '<option>' + esc(n) + '</option>').join(''); sb.value = names.has(cur) ? cur : '';
  show($('#mfSubW'), names.size > 0); mfFillAct();
}
function mfFillAct() {
  const t = $('#mfType').value, fs = $('#mfSub').value, set = new Set();
  (CATALOG || []).filter(x => !t || x.name === t).forEach(x => x.acts.forEach(ad => { if (actInSub(x, ad, fs)) set.add(ad.n); }));
  const el = $('#mfAct'), cur = el.value; el.innerHTML = '<option value="">All activities</option>' + Array.from(set).map(n => '<option>' + esc(n) + '</option>').join(''); el.value = set.has(cur) ? cur : '';
}
function mfLoad(now) { clearTimeout(MF.t); MF.t = setTimeout(mfFetch, now ? 0 : 280); }
async function mfFetch() {
  if (!S.token) return;
  const my = ++MF.seq, r = mfRange();
  const f = { from: r.from, to: r.to, user: $('#mfUser').value, type: $('#mfType').value, sub: $('#mfSub').value, activity: $('#mfAct').value, qrType: MF.qr, q: $('#mfQ').value.trim() };
  if (S.user && S.user.role === 'Admin' && MF.branchOff.size && MF.branches.length) f.branches = MF.branches.filter(b => !MF.branchOff.has(b));
  $('#mapNote').textContent = 'Loading…';
  try {
    const d = await api('getMapPoints', S.token, f);
    if (my !== MF.seq) return;
    MF.loaded = true; MF.branches = d.branches || []; MF.total = d.total || 0;
    if (S.user && S.user.role === 'Admin') { MF.branchOff = new Set(Array.from(MF.branchOff).filter(b => MF.branches.includes(b))); mfChips($('#mfBranch'), MF.branches.map(b => ({ v: b, l: b })), ''); $$('#mfBranch .chip').forEach(x => x.classList.toggle('active', !MF.branchOff.has(x.dataset.v))); show($('#mfBrW'), MF.branches.length > 1); }
    const wide = isWide(); show($('#mfUserW'), wide);
    if (wide) { const cu = $('#mfUser').value; $('#mfUser').innerHTML = '<option value="">All staff</option>' + (d.users || []).map(u => '<option>' + esc(u) + '</option>').join(''); $('#mfUser').value = (d.users || []).includes(cu) ? cu : ''; }
    const qs = Object.keys(d.qrCounts || {}); show($('#mfQrW'), qs.length > 0 || !!MF.qr);
    mfChips($('#mfQr'), [{ v: '', l: 'All' }].concat(qs.map(k => ({ v: k, l: k + ' ' + d.qrCounts[k] }))), MF.qr);
    MAP.pts = []; (d.points || []).forEach(r => { const ll = locLatLon(r); if (ll) MAP.pts.push({ r, ll }); });
    renderMap();
  } catch (e) { if (my === MF.seq) $('#mapNote').textContent = 'Could not load the map: ' + e.message; }
}
function mfInit() {
  mfChips($('#mfPeriod'), MF_PERIODS, MF.period); mfFillCats();
  $('#mfPeriod').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; MF.period = b.dataset.v; $$('#mfPeriod .chip').forEach(x => x.classList.toggle('active', x === b)); show($('#mfCustom'), MF.period === 'custom'); if (MF.period !== 'custom') mfLoad(true); });
  $('#mfFrom').addEventListener('change', () => mfLoad(true)); $('#mfTo').addEventListener('change', () => mfLoad(true));
  $('#mfBranch').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; const c = b.dataset.v; if (MF.branchOff.has(c)) MF.branchOff.delete(c); else if (MF.branches.filter(x => !MF.branchOff.has(x)).length > 1) MF.branchOff.add(c); else { toast('Keep at least one branch included.', 'warning'); return; } b.classList.toggle('active', !MF.branchOff.has(c)); mfLoad(); });
  $('#mfQr').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; MF.qr = b.dataset.v; $$('#mfQr .chip').forEach(x => x.classList.toggle('active', x === b)); mfLoad(true); });
  $('#mfUser').addEventListener('change', () => mfLoad(true));
  $('#mfType').addEventListener('change', () => { mfFillSub(); mfLoad(true); });
  $('#mfSub').addEventListener('change', () => { mfFillAct(); mfLoad(true); });
  $('#mfAct').addEventListener('change', () => mfLoad(true));
  $('#mfQ').addEventListener('input', () => mfLoad());
  $('#mfRefresh').onclick = () => mfLoad(true);
  $('#mfReset').onclick = () => { MF.period = 'all'; MF.branchOff = new Set(); MF.qr = ''; $('#mfQ').value = ''; $('#mfUser').value = ''; $('#mfType').value = ''; $('#mfFrom').value = ''; $('#mfTo').value = ''; mfChips($('#mfPeriod'), MF_PERIODS, 'all'); show($('#mfCustom'), false); mfFillSub(); mfLoad(true); };
  $('#mapFilt').onclick = () => $('#mapFp').classList.toggle('open');
}
mfInit();
function renderMap() {
  const pts = MAP.pts, nogps = Math.max(0, MF.total - pts.length);
  $('#mapCount').textContent = pts.length;
  const cats = {}; pts.forEach(p => { cats[p.r.type] = (cats[p.r.type] || 0) + 1; });
  $('#mapLegend').innerHTML = Object.keys(cats).map(t => '<span><i style="background:' + mapColor(t) + '"></i>' + esc(shortName(t)) + ' ' + cats[t] + '</span>').join('') + '<span class="ms-auto fw-bold">' + pts.length + ' on the map' + (nogps ? ' · ' + nogps + ' without GPS' : '') + '</span>';
  $('#mapNote').textContent = MF.total ? (pts.length ? '' : 'None of these records has a GPS location.') : 'No records for these filters.';
  if (!mapInit()) { $('#mapNote').textContent = 'The map could not load. Check the connection.'; return; }
  setTimeout(() => {
    MAP.map.invalidateSize();
    if (pts.length) { const b = L.latLngBounds(pts.map(p => p.ll)); MAP.map.fitBounds(b, { padding: [30, 30], maxZoom: 17 }); }
    mapDraw();
  }, 60);
}
/** Dots, with the close ones grouped into a numbered circle (about 46 px apart on the screen). */
function mapDraw() {
  if (!MAP.map || !MAP.layer) return;
  MAP.layer.clearLayers();
  const G = 46, cells = {};
  MAP.pts.forEach(p => { const pt = MAP.map.latLngToContainerPoint(p.ll), k = Math.floor(pt.x / G) + ':' + Math.floor(pt.y / G); (cells[k] = cells[k] || []).push(p); });
  Object.keys(cells).forEach(k => {
    const list = cells[k];
    if (list.length === 1 || MAP.map.getZoom() >= 18) {
      list.forEach(p => {
        const m = L.circleMarker(p.ll, { radius: 7, color: '#fff', weight: 2, fillColor: mapColor(p.r.type), fillOpacity: 1 }).addTo(MAP.layer);
        m.bindPopup(mapPopup(p.r), { maxWidth: 260 });
      });
    } else {
      const lat = list.reduce((t, p) => t + p.ll[0], 0) / list.length, lon = list.reduce((t, p) => t + p.ll[1], 0) / list.length, sz = list.length > 99 ? 44 : list.length > 9 ? 38 : 32;
      const m = L.marker([lat, lon], { icon: L.divIcon({ className: 'map-cl', html: '<div style="width:' + sz + 'px;height:' + sz + 'px;line-height:' + (sz - 6) + 'px">' + list.length + '</div>', iconSize: [sz, sz] }) }).addTo(MAP.layer);
      m.on('click', () => MAP.map.fitBounds(L.latLngBounds(list.map(p => p.ll)), { padding: [40, 40], maxZoom: 19 }));
    }
  });
}
function mapPopup(r) {
  const ll = locLatLon(r), qt = r.fields && r.fields['QR Type'];
  return '<div class="map-pop"><b>' + esc(r.merchant || r.mid || '—') + '</b><div class="small text-muted">' + esc(shortName(r.type)) + (r.sub ? ' · ' + esc(r.sub) : '') + ' · ' + esc(r.activity) + (qt ? ' · <b>' + esc(qt) + '</b>' : '') + '</div>' +
    '<div class="small">' + esc([r.mid ? midLabelFor(r.type, r.mid) + ' ' + r.mid : '', r.tid ? 'TID ' + r.tid : ''].filter(Boolean).join(' · ')) + '</div>' +
    '<div class="small text-muted">' + esc(r.user) + (r.branch ? ' · ' + esc(r.branch) : '') + ' · ' + esc(fmtD(r.date || r.ts)) + '</div>' +
    '<div class="small mt-1"><a target="_blank" rel="noopener" href="https://www.google.com/maps?q=' + ll[0] + ',' + ll[1] + '">Open in Google Maps ↗</a> · <a href="#" class="map-rec" data-s="' + esc(r.stamp) + '">View record</a></div></div>';
}
document.addEventListener('click', e => {
  const a = e.target.closest('.map-rec'); if (!a) return; e.preventDefault();
  const st = a.dataset.s; if ($('#mapCard').classList.contains('map-full')) mapFullSet(false);
  if (document.body.classList.contains('desk') && !$('#pane-map').classList.contains('hidden')) { switchTab('records'); setTimeout(() => { const i2 = shown().findIndex(r => r.stamp === st || (r._devs || []).some(d => d.stamp === st)), t2 = i2 >= 0 ? $('#recBody .rec-row[data-i="' + i2 + '"]') : null; if (t2) { t2.click(); t2.scrollIntoView({ behavior: 'smooth', block: 'center' }); } else toast('Record ' + st + ' is not in the Records list. Change the Records period or filters to see it.', 'info'); }, 900); return; }
  const i = shown().findIndex(r => r.stamp === st || (r._devs || []).some(d => d.stamp === st)), tr = i >= 0 ? $('#recBody .rec-row[data-i="' + i + '"]') : null;
  if (!tr) { toast('Record ' + st + ' is not in the Records list. Change the Records period or filters to see it.', 'info'); return; }
  if (tr) { setTimeout(() => { tr.click(); tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80); }
});

/* ============================ Background sending of photos (save first, Telegram afterwards) ============================ */
const QDB = { db: null };
function qOpen() {
  if (QDB.db) return Promise.resolve(QDB.db);
  return new Promise((ok, no) => {
    try {
      const rq = indexedDB.open('hub-send-queue', 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('jobs', { keyPath: 'id' }); rq.result.createObjectStore('blobs', { keyPath: 'id' }); };
      rq.onsuccess = () => { QDB.db = rq.result; ok(QDB.db); };
      rq.onerror = () => no(rq.error);
    } catch (e) { no(e); }
  });
}
const qTx = (mode, fn) => qOpen().then(db => new Promise((ok, no) => { const tx = db.transaction(['jobs', 'blobs'], mode), st = tx.objectStore('jobs'); let out; try { out = fn(st, tx.objectStore('blobs')); } catch (e) { no(e); return; } tx.oncomplete = () => ok(out && out.result !== undefined ? out.result : out); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error); }));
/* Submit progress: a thin bar at the top + a small pill with the % (save = first 40%, photos to Telegram = the rest). Stage based, not byte based. */
const PG = { pct: 0, cap: 0, ids: null, total: 0, done: 0, timer: null, hide: null };
function pgEls() {
  let t = $('#pgTop');
  if (!t) {
    t = document.createElement('div'); t.id = 'pgTop'; t.className = 'pg-top hidden'; t.innerHTML = '<i></i>'; document.body.appendChild(t);
    const p = document.createElement('div'); p.id = 'pgPill'; p.className = 'pg-pill hidden'; p.innerHTML = '<div class="pg-h"><span class="pg-l"></span><span class="pg-r"></span></div><div class="pg-steps"><span><i>1</i>Save</span><span><i>2</i>Telegram</span><span><i>3</i>Done</span></div>'; document.body.appendChild(p);
  }
  return [t, $('#pgPill')];
}
function pgPaint(label, right, state) {
  const [t, p] = pgEls();
  $('i', t).style.width = Math.round(PG.pct) + '%';
  $('.pg-l', p).textContent = label + ' ' + Math.round(PG.pct) + '%'; $('.pg-r', p).textContent = right || '';
  const stage = state === 'ok' ? 3 : state === 'bad' ? 1 : PG.pct >= 40 ? 2 : 1;      // 1 saving the record, 2 sending the photos to Telegram, 3 done
  $$('.pg-steps span', p).forEach((s, i) => { s.className = i + 1 < stage || stage === 3 ? 'done' : i + 1 === stage ? (state === 'warn' ? 'warn' : state === 'bad' ? 'bad' : 'act') : ''; $('i', s).textContent = i + 1 < stage || stage === 3 ? '✓' : state === 'warn' && i + 1 === stage ? '!' : String(i + 1); });
  t.className = 'pg-top' + (state ? ' ' + state : ''); p.className = 'pg-pill' + (state ? ' ' + state : '');
}
function pgStart(n) {
  clearTimeout(PG.hide); clearInterval(PG.timer);
  Object.assign(PG, { pct: 2, cap: 36, ids: null, total: 0, done: 0, label: 'Saving…', right: n > 1 ? n + ' merchants' : '' });
  pgPaint(PG.label, PG.right);
  PG.timer = setInterval(() => { PG.pct += (PG.cap - PG.pct) * 0.07; if (PG.pct > PG.cap) PG.pct = PG.cap; pgPaint(PG.label, PG.right, PG.state); }, 250);
}
function pgEnd(label, state, ms) {
  clearInterval(PG.timer); PG.timer = null; PG.ids = null; PG.state = ''; if (state !== 'bad') PG.pct = 100;
  pgPaint(label, '', state); clearTimeout(PG.hide);
  PG.hide = setTimeout(() => { const [t, p] = pgEls(); t.classList.add('hidden'); p.classList.add('hidden'); }, ms || 1400);
}
function pgSaved(stamps) {      // the record is saved; the photos still go to Telegram in the background
  if (!stamps || !stamps.length) { pgEnd('Done', 'ok'); return; }
  PG.ids = new Set(stamps.map(st => S.user.username + '|' + st)); PG.total = stamps.length; PG.done = 0;
  PG.pct = Math.max(PG.pct, 40); PG.label = 'Sending photos…'; PG.right = '1 of ' + PG.total; PG.cap = 40 + 60 * 0.85 / PG.total;
}
function pgJob(ok) {      // one photo job finished (ok) or failed
  if (!PG.ids) return;
  if (!ok) { pgEnd('Saved · photos will retry', 'warn', 3000); return; }
  PG.done++;
  if (PG.done >= PG.total) { pgEnd('Done', 'ok'); return; }
  PG.pct = Math.max(PG.pct, 40 + 60 * PG.done / PG.total); PG.cap = 40 + 60 * (PG.done + 0.85) / PG.total; PG.right = (PG.done + 1) + ' of ' + PG.total;
}
const Q = { jobs: [], busy: false };      // Q.jobs = the waiting jobs without their photos (the photos stay in the database until sent)
async function qAdd(list) {
  try { await qTx('readwrite', (st, bl) => { list.forEach(j => { const { photos, docs, ...meta } = j; st.put(meta); bl.put({ id: j.id, photos, docs }); }); }); }
  catch (e) { toast('Could not keep the photos for sending. Keep the app open until they are sent.', 'warning'); Q.mem = (Q.mem || []).concat(list); }      // no storage: they are sent from memory
  qMeta(); qKick(0);
}
async function qAll() {
  let list = [];
  try { list = await qTx('readonly', st => st.getAll()); } catch (e) {}
  return (list || []).concat(Q.mem || []);
}
async function qDel(id) { Q.mem = (Q.mem || []).filter(j => j.id !== id); try { await qTx('readwrite', (st, bl) => { st.delete(id); bl.delete(id); }); } catch (e) {} }
async function qBlob(j) { if (j.photos) return { photos: j.photos, docs: j.docs || [] }; try { const b = await qTx('readonly', (st, bl) => bl.get(j.id)); return { photos: (b && b.photos) || [], docs: (b && b.docs) || [] }; } catch (e) { return { photos: [], docs: [] }; } }
async function qPut(j) { if ((Q.mem || []).some(x => x.id === j.id)) return; const { photos, docs, ...meta } = j; try { await qTx('readwrite', st => { st.put(meta); }); } catch (e) {} }
const Q_WAIT = [3, 8, 20, 45, 90, 180];      // seconds before the next try
const Q_WARN = 4;      // the staff is told after this many failed tries
async function qMeta() {
  const list = (await qAll()).filter(j => S.user && j.user === S.user.username), el = $('#sendQ');
  if (!el) return;
  const bad = list.filter(j => (j.tries || 0) >= Q_WARN);
  if (!list.length) { show(el, false); return; }
  el.className = 'send-q' + (bad.length ? ' warn' : '');
  el.innerHTML = bad.length
    ? '<i class="bi bi-exclamation-triangle-fill"></i><span><b>' + bad.length + ' record' + (bad.length > 1 ? 's' : '') + ' saved, but the photos are not in Telegram yet.</b> <span class="small">' + esc(bad[0].err || 'No connection') + '</span></span><span class="d-flex flex-column gap-1 flex-none"><button type="button" class="btn btn-sm btn-light" id="sendQNow">Retry now</button><button type="button" class="btn btn-sm btn-outline-light" id="sendQSave"><i class="bi bi-download me-1"></i>Save photos</button></span>'
    : '<span class="spinner-border spinner-border-sm"></span><span>Sending photos to Telegram… ' + list.length + ' left</span>';
  show(el, true);
}
let qTimer;
function qKick(ms) { clearTimeout(qTimer); qTimer = setTimeout(qRun, ms); }
async function qRun() {
  if (Q.busy || !S.token || !S.user) return;
  Q.busy = true;
  try {
    const now = Date.now();
    const list = (await qAll()).filter(j => j.user === S.user.username).sort((a, b) => a.t - b.t);
    let nextAt = 0;
    for (const j of list) {
      if ((j.next || 0) > now) { nextAt = nextAt ? Math.min(nextAt, j.next) : j.next; continue; }
      try {
        const bl = await qBlob(j), r = await api('sendRecordTelegram', S.token, j.stamp, j.n, j.total, bl.photos, bl.docs);
        await qDel(j.id); if (PG.ids && PG.ids.has(j.id)) pgJob(true);
        if (r && r.pdf && r.pdf !== 'ok' && r.pdf !== 'none') toast('Photos sent, but the PDF file was not (' + r.pdf + ').', 'warning');
      } catch (e) {
        if (!S.token) break;      // signed out meanwhile: the job waits for the next sign-in
        if (PG.ids && PG.ids.has(j.id)) pgJob(false);
        j.tries = (j.tries || 0) + 1; j.err = e.message; j.next = Date.now() + Q_WAIT[Math.min(j.tries - 1, Q_WAIT.length - 1)] * 1000;
        if (/was not found/i.test(e.message)) j.next = Date.now() + 600000;
        await qPut(j); if (Q.mem) { const m = Q.mem.find(x => x.id === j.id); if (m) Object.assign(m, j); }
        nextAt = nextAt ? Math.min(nextAt, j.next) : j.next;
        if (e.net) break;      // no connection: stop this round, try again later
      }
      await qMeta();
    }
    await qMeta();
    if (nextAt) qKick(Math.max(1000, nextAt - Date.now()));
  } finally { Q.busy = false; }
}
document.addEventListener('click', async e => {
  if (!e.target.closest('#sendQNow')) return;
  const list = await qAll(); for (const j of list) { j.next = 0; await qPut(j); if (Q.mem) { const m = Q.mem.find(x => x.id === j.id); if (m) m.next = 0; } }
  qKick(0);
});
/** The photos that did not reach Telegram go to the phone: the share sheet (Save to gallery) where the phone has it, else plain downloads. */
document.addEventListener('click', async e => {
  const b = e.target.closest('#sendQSave'); if (!b) return;
  busy(b, true, 'Preparing…');
  try {
    const bad = (await qAll()).filter(j => S.user && j.user === S.user.username && (j.tries || 0) >= Q_WARN), files = [];
    for (const j of bad) { const bl = await qBlob(j); (bl.photos || []).forEach((src, i) => { try { const m = /^data:([^;]+);base64,(.*)$/.exec(src); if (!m) return; const bin = atob(m[2]), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); const ext = (m[1].split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace('quicktime', 'mov'); files.push(new File([u], (j.stamp || 'record') + '-' + (i + 1) + '.' + ext, { type: m[1] })); } catch (er) {} }); }
    if (!files.length) { toast('There are no photos to save.', 'info'); }
    else if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, title: 'Photos not sent to Telegram' }); toast('Choose "Save to gallery" or "Save image".', 'info'); } catch (er) { if (er.name !== 'AbortError') throw er; } }
    else { files.forEach((f, i) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }, i * 400)); toast(files.length + ' photo' + (files.length > 1 ? 's' : '') + ' saved to your phone (Downloads).', 'success'); }
  } catch (ex) { toast('Could not save the photos: ' + ex.message, 'warning'); }
  busy(b, false);
});
window.addEventListener('online', () => qKick(500));
document.addEventListener('visibilitychange', () => { if (!document.hidden) qKick(500); });
setInterval(() => { if (S.token) qKick(0); }, 30000);
window.addEventListener('beforeunload', e => { if (Q.mem && Q.mem.length) { e.preventDefault(); e.returnValue = ''; } });

/* ============================ Records ============================ */
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function range() {
  const p = $('#fPeriod').value, now = new Date();
  if (p === 'today') return { from: ymd(now), to: ymd(now) };
  if (p === 'week') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return { from: ymd(d), to: ymd(now) }; }
  if (p === 'month') return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
  if (p === 'custom') return { from: $('#fFrom').value, to: $('#fTo').value };
  return { from: '', to: '' };
}

let recTimer;
const PERIODS = [{ v: 'today', l: 'Today' }, { v: 'week', l: 'This week' }, { v: 'month', l: 'This month' }, { v: 'all', l: 'All time' }, { v: 'custom', l: 'Custom…' }];
/** A slicer: a row of buttons that drives a hidden input (so the rest of the code just reads the input). */
function slicer(boxId, inputId, options) {
  const box = $('#' + boxId), inp = $('#' + inputId);
  if (!options.some(o => o.v === inp.value)) inp.value = options.length ? options[0].v : '';
  box.innerHTML = options.map(o => '<button type="button" class="chip' + (o.v === inp.value ? ' active' : '') + '" data-v="' + esc(o.v) + '">' + esc(o.l) + '</button>').join('');
}
function bindSlicer(boxId, inputId, after) {
  $('#' + boxId).addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    $('#' + inputId).value = b.dataset.v;
    $$('.chip', $('#' + boxId)).forEach(x => x.classList.toggle('active', x === b));
    if (after) after();
  });
}
function fillTypeSlicer() { slicer('slType', 'fType', [{ v: '', l: 'All' }].concat(TYPES.map(t => ({ v: t, l: shortName(t) })))); }
/** Sub category filter: the sub categories of the chosen category (or of all). */
function fillSubFilter() {
  const ft = $('#fType').value, names = new Set();
  CATALOG.filter(t => !ft || t.name === ft).forEach(t => (t.subs || []).forEach(s => names.add(s.n)));
  const opts = [{ v: '', l: 'All' }].concat(Array.from(names).map(n => ({ v: n, l: n })));
  slicer('slSub', 'fSub', names.size ? opts : [{ v: '', l: 'All' }]);
  show($('#subFilterWrap'), names.size > 0);
}
function fillActivityFilter() {
  const cat = $('#fType').value, fs = $('#fSub').value, set = new Set();
  CATALOG.filter(t => !cat || t.name === cat).forEach(t => t.acts.forEach(a => { if (actInSub(t, a, fs)) set.add(a.n); }));
  slicer('slActivity', 'fActivity', [{ v: '', l: 'All' }].concat(Array.from(set).map(a => ({ v: a, l: a }))));
}
S.branches = []; S.branchOff = new Set();
/** The Staff filter shows only when ONE branch is selected (admin). A supervisor already sees one branch. */
function staffVis() { if (!isWide()) return false; if (!(S.user && S.user.role === 'Admin')) return true; return S.branches.filter(b => !S.branchOff.has(b)).length === 1; }
function paintStaffVis() { show($('#userFilterWrap'), staffVis()); }
function paintBranches() {
  if (!(S.user && S.user.role === 'Admin')) return;
  paintStaffVis();
  $('#slBranch').innerHTML = S.branches.map(b => '<button type="button" class="chip' + (S.branchOff.has(b) ? '' : ' active') + '" data-b="' + esc(b) + '" aria-pressed="' + (!S.branchOff.has(b)) + '">' + esc(b) + '</button>').join('');
}
$('#slBranch').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const c = b.dataset.b;
  if (S.branchOff.has(c)) S.branchOff.delete(c);
  else if (S.branches.filter(x => !S.branchOff.has(x)).length > 1) S.branchOff.add(c);     // keep at least one branch included
  else { toast('Keep at least one branch included.', 'warning'); return; }
  paintBranches(); if (!staffVis() && $('#fUser').value) { $('#fUser').value = ''; slicer('slUser', 'fUser', [{ v: '', l: 'All staff' }]); } loadRecords();
});
async function loadRecords() {
  const r = range(), admin = S.user.role === 'Admin', wide = isWide(), my = S.recSeq = (S.recSeq || 0) + 1;
  $('#recBody').innerHTML = '<tr><td colspan="4" class="empty"><span class="spinner-border spinner-border-sm"></span></td></tr>';
  try {
    const f = { user: $('#fUser').value, type: $('#fType').value, sub: $('#fSub').value, activity: $('#fActivity').value, status: $('#fStatus').value, qrType: $('#fQrType').value, result: $('#fRes').value, from: r.from, to: r.to };
    if (admin && S.branchOff.size) f.branches = S.branches.filter(b => !S.branchOff.has(b));
    const data = await api('getRecords', S.token, f);
    if (my !== S.recSeq) return;      // a newer filter was tapped meanwhile
    S.rows = data.rows;
    S.pending = data.pending || 0; paintPending(); paintStatus(data); paintQrType(data); paintResult(data);
    if (wide) slicer('slUser', 'fUser', [{ v: '', l: 'All staff' }].concat(data.users.map(u => ({ v: u, l: u }))));
    if (admin) {
      S.branches = data.branches || []; S.branchOff = new Set(Array.from(S.branchOff).filter(b => S.branches.includes(b))); paintBranches();
    }
    S.byUserCat = data.byUserCat || {}; S.agg = data.agg || []; S.period = data.period || { from: '', to: '' };
    drawChart();
    renderRows();
  } catch (e) { toast(e.message, 'danger'); }
}
const STATUS_OPTS = [{ v: '', l: 'All' }, { v: 'Pending', l: 'Pending' }, { v: 'Returned', l: 'Returned' }, { v: 'Approved', l: 'Approved' }, { v: 'Rejected', l: 'Rejected' }, { v: 'Closed', l: 'Closed' }, { v: 'None', l: 'No review' }];
function paintStatus(data) {
  const any = (CATALOG || []).some(t => t.acts.some(a => a.review)) || (data && data.rows.some(r => r.review && r.review.status)) || $('#fStatus').value;
  show($('#statusWrap'), !!any);
  if (any) slicer('slStatus', 'fStatus', STATUS_OPTS);
}
bindSlicer('slStatus', 'fStatus', () => loadRecords());
function paintQrType(data) {      // New / Replacement buttons (only when the records have a QR type)
  const qc = (data && data.qrCounts) || {}, names = Object.keys(qc).sort(), cur = $('#fQrType').value;
  show($('#qrTypeWrap'), names.length > 0 || !!cur);
  if (!names.length && !cur) return;
  if (cur && names.indexOf(cur) < 0) names.push(cur);
  const all = names.reduce((t, n) => t + (qc[n] || 0), 0);
  slicer('slQrType', 'fQrType', [{ v: '', l: 'All (' + all + ')' }].concat(names.map(n => ({ v: n, l: n + ' (' + (qc[n] || 0) + ')' }))));
}
bindSlicer('slQrType', 'fQrType', () => loadRecords());
function paintResult(data) {      // Successful / Unsuccessful buttons and the Results card (only when some record has a result)
  const st = (data && data.resStats) || { ok: 0, fail: 0, reasons: {}, byBranch: {} }, tot = st.ok + st.fail, cur = $('#fRes').value;
  show($('#resWrap'), tot > 0 || !!cur); show($('#resCard'), tot > 0);
  if (tot > 0 || cur) slicer('slRes', 'fRes', [{ v: '', l: 'All (' + tot + ')' }, { v: 'ok', l: '✅ Successful (' + st.ok + ')' }, { v: 'fail', l: '❌ Unsuccessful (' + st.fail + ')' }]);
  if (!tot) return;
  const rate = Math.round(st.ok / tot * 100), rs = Object.keys(st.reasons).map(k => [k, st.reasons[k]]).sort((a, b) => b[1] - a[1]).slice(0, 5), mx = rs.length ? rs[0][1] : 1;
  const br = isWide() ? Object.keys(st.byBranch).map(k => [k, st.byBranch[k]]).filter(x => x[1].ok + x[1].fail > 0).sort((a, b) => (b[1].ok / (b[1].ok + b[1].fail)) - (a[1].ok / (a[1].ok + a[1].fail))) : [];
  const bar = (n, w, t, cls) => '<div class="res-bar"><span class="rb-n">' + esc(n) + '</span><div class="rb-t"><i class="' + (cls || '') + '" style="width:' + w + '%"></i></div><b>' + esc(String(t)) + '</b></div>';
  $('#resBody').innerHTML = '<div class="kpi-row mb-3"><div class="kpi"><div class="k-l">Success rate</div><div class="k-v">' + rate + '%</div><div class="k-s">' + st.ok + ' of ' + tot + '</div></div><div class="kpi"><div class="k-l">Unsuccessful</div><div class="k-v">' + st.fail + '</div><div class="k-s">in this period</div></div></div>' +
    (rs.length ? '<div class="form-label mb-1">Top unsuccessful reasons</div>' + rs.map(x => bar(x[0], Math.round(x[1] / mx * 100), x[1], 'bad')).join('') : '') +
    (br.length > 1 ? '<div class="form-label mt-3 mb-1">Success rate by branch</div>' + br.map(x => { const t = x[1].ok + x[1].fail, p = Math.round(x[1].ok / t * 100); return bar(x[0], p, p + '%'); }).join('') : '');
}
bindSlicer('slRes', 'fRes', () => loadRecords());
function paintPending() {
  const n = S.pending || 0, b = $('#rvBadge'); b.textContent = n; show(b, n > 0);
  const db = $('#dnBadge'); if (db) { db.textContent = n; show(db, n > 0); }
}
const stPill = st => st ? '<span class="st-pill ' + (st === 'Pending' ? 'st-p' : st === 'Approved' ? 'st-a' : st === 'Closed' ? 'st-c' : 'st-r') + '">' + esc(st) + '</span>' : '';
/* ---- Review queue (admin) ---- */
const reviewModal = new bootstrap.Modal($('#reviewModal'));
S.rvStatus = 'Pending'; S.rvRows = [];
async function loadReview() {
  $('#rvList').innerHTML = '<div class="text-center py-3"><span class="spinner-border spinner-border-sm"></span></div>';
  try {
    const d = await api('getReviewQueue', S.token, S.rvStatus);
    S.rvRows = d.rows; S.pending = d.counts.Pending; paintPending();
    $('#rvChips').innerHTML = ['Pending', 'Returned', 'Approved', 'Rejected', 'Closed', 'All'].map(x => '<button type="button" class="chip' + (x === S.rvStatus ? ' active' : '') + '" data-v="' + x + '">' + x + (x !== 'All' ? ' <b>' + d.counts[x] + '</b>' : '') + '</button>').join('');
    $('#rvList').innerHTML = d.rows.length ? d.rows.map(r => rvItem(r)).join('') : '<div class="empty"><i class="bi bi-inbox"></i>Nothing here</div>';
  } catch (e) { $('#rvList').innerHTML = ''; toast(e.message, 'danger'); }
}
function rvItem(r) {
  const rv = r.review || {}, bits = [['Merchant', r.merchant], [midLabelFor(r.type, r.mid), r.mid], ['TID', r.tid], ['SIM', r.sim], ['POS Standee', r.standee], ['Staff', r.user + (r.branch && r.branch !== '(none)' ? ' · ' + r.branch : '')], ['Photos', r.photos]].concat(Object.keys(r.fields || {}).map(k => [k, r.fields[k]])).filter(x => x[1] !== '' && x[1] != null);
  return '<div class="rv-item" data-stamp="' + esc(r.stamp) + '"><div class="d-flex justify-content-between gap-2"><b>' + esc(r.merchant || r.mid || r.stamp) + '</b>' + stPill(rv.status) + '</div>' +
    '<div class="small text-muted">' + esc(r.type + (r.sub ? ' · ' + r.sub : '') + ' · ' + r.activity + ' · ' + fmtTs(r.ts)) + '</div>' +
    '<div class="rd-grid mt-2">' + bits.map(x => '<div class="rd-i"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>' +
    (r.tgLink ? '<div class="mt-2"><a class="btn btn-soft btn-sm" href="' + esc(r.tgLink) + '" target="_blank" rel="noopener"><i class="bi bi-images me-1"></i>Photos</a></div>' : '') +
    (rv.status !== 'Pending' && (rv.by || rv.note) ? '<div class="small text-muted mt-2">' + esc(rv.status + ' by ' + rv.by + (rv.time ? ' · ' + rv.time : '')) + '</div>' : '') +
    ((rv.status === 'Returned' || rv.status === 'Rejected' || rv.status === 'Closed') && rv.note ? '<div class="rv-note">' + (rv.status === 'Rejected' ? '<b>Reason:</b> ' : '') + esc(rv.note) + '</div>' : '') +
    (rv.status === 'Pending' ? '<div class="mt-2 rv-act"><div class="d-flex flex-wrap gap-2"><button type="button" class="btn btn-success btn-sm rv-ok"><i class="bi bi-check-lg me-1"></i>Approve</button><button type="button" class="btn btn-outline-warning btn-sm rv-ret"><i class="bi bi-arrow-return-left me-1"></i>Return…</button><button type="button" class="btn btn-outline-danger btn-sm rv-rej"><i class="bi bi-x-octagon me-1"></i>Reject…</button></div>' +
      '<div class="hidden rv-note-box mt-2"><textarea class="form-control form-control-sm rv-note-in" rows="2" maxlength="300"></textarea><button type="button" class="btn btn-danger btn-sm mt-2 rv-send">Send back</button></div></div>' : '') + '</div>';
}
$('#reviewBtn').addEventListener('click', () => { S.rvStatus = 'Pending'; reviewModal.show(); loadReview(); });
$('#rvChips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.rvStatus = b.dataset.v; loadReview(); });
$('#rvList').addEventListener('click', async e => {
  const item = e.target.closest('.rv-item'); if (!item) return;
  const stamp = item.dataset.stamp;
  const user = (S.rvRows.find(x => x.stamp === stamp) || {}).user || 'the staff member';
  const mode = m => { item.dataset.mode = m; const t = $('.rv-note-in', item); t.placeholder = m === 'reject' ? 'Reason for rejecting this record (the staff member will see it). A rejected record cannot be resubmitted.' : 'What should ' + user + ' fix?'; $('.rv-send', item).textContent = m === 'reject' ? 'Reject record' : 'Send back'; show($('.rv-note-box', item), true); t.focus(); };
  if (e.target.closest('.rv-ret')) { mode('return'); return; }
  if (e.target.closest('.rv-rej')) { mode('reject'); return; }
  const ok = e.target.closest('.rv-ok'), send = e.target.closest('.rv-send'), rej = send && item.dataset.mode === 'reject';
  if (!ok && !send) return;
  const btn = ok || send, note = send ? $('.rv-note-in', item).value.trim() : '';
  if (send && !note) { toast(rej ? 'Write the reason for rejecting.' : 'Write what the staff member should fix.', 'warning'); return; }
  busy(btn, true, 'Saving…');
  try {
    const r = await api('reviewRecord', S.token, stamp, ok ? 'approve' : rej ? 'reject' : 'return', note);
    toast((ok ? 'Approved' : rej ? 'Rejected' : 'Returned') + '. Telegram: ' + r.telegram, r.telegram === 'updated' ? 'success' : 'warning');
    loadReview(); loadSummary();
    if (!$('#pane-records').classList.contains('hidden')) loadRecords();
  } catch (ex) { toast(ex.message, 'danger'); busy(btn, false); }
});
function filtered() {
  const q = $('#fSearch').value.trim().toLowerCase();
  if (!q) return S.rows;
  return S.rows.filter(r => [r.stamp, r.type, r.activity, r.tid, r.user, r.business, r.merchant, r.mid, r.remarks, r.phone, r.tag, r.serial, r.oldSn, r.newSn, r.btype, r.ptype, r.commune, r.zone, r.province, r.sub, r.group, r.extra].join(' ').toLowerCase().includes(q));
}
/** The list of records the person sees: the other devices of a record sit inside the first record's row, not as rows of their own. */
function shown() {
  const flat = filtered(), all = S.rows || [], lead = {};
  all.forEach(r => { r._devs = null; lead[r.stamp] = r; });
  all.forEach(r => { const m = r.fields && r.fields['Main record']; if (m && lead[m]) (lead[m]._devs = lead[m]._devs || []).push(r); });
  const seen = {}, out = [];
  flat.forEach(r => { const m = r.fields && r.fields['Main record'], h = m && lead[m] ? lead[m] : r; if (!seen[h.stamp]) { seen[h.stamp] = 1; out.push(h); } });
  return out;
}
function locLink(t) {
  const m = /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(t || ''));
  return m ? '<a href="https://maps.google.com/?q=' + m[1] + ',' + m[2] + '" target="_blank" rel="noopener"><i class="bi bi-geo-alt"></i></a>' : '';
}
/** The less important details of a record, shown when its row is opened (empty ones are left out). */
function recDetail(r) {
  const it = [['Time', fmtTs(r.ts)], ['Stamp', r.stamp], ['Photos', r.photos || ''], ['Business', r.business], ['Business type', r.btype], ['Hours', r.hours], ['Group', r.group], ['Product type', r.ptype], ['Province', r.province], ['District', r.commune], ['Zone', r.zone],
    ['Phone', r.phone], ['Tag', r.tag], ['Serial No', r.serial], ['Old S/N', r.oldSn], ['New S/N', r.newSn], ['Remarks', r.remarks]]
    .concat(r.review && r.review.status ? [['Review', r.review.status + (r.review.by ? ' · ' + r.review.by : '') + (r.review.time ? ' · ' + r.review.time : '')], ['Review note', r.review.note]] : []);
  const fl = r.fields && Object.keys(r.fields).length ? Object.keys(r.fields).map(k => [k, r.fields[k]]) : (r.extra ? [['Fields', r.extra]] : []);
  const cells = it.concat(fl).filter(x => x[1] !== '' && x[1] != null).map(x => '<div class="rd-i"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>');
  { const f = r.fields || {}; if (f['Road km']) cells.push('<div class="rd-i"><span>Distance</span><b>📍 ' + (f['Km est'] ? '~' : '') + esc(f['Road km']) + ' km' + (+f['Distance bonus'] > 0 ? ' · +' + esc(f['Distance bonus']) + ' distance points' : '') + '</b></div>'); }
  const loc = locLink(r.loc); if (loc) cells.push('<div class="rd-i"><span>Location</span><b>' + loc + ' ' + esc(String(r.loc).split(' | ')[0].replace(/,?\s*-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, '')) + '</b></div>');
  const dv = (r._devs || []).length ? '<div class="dev-list mt-2"><div class="form-label mb-1">Devices (' + (r._devs.length + 1) + ')</div>' + [r].concat(r._devs).map((d, k) => '<div class="dev-li"><b>' + (k + 1) + '</b><span>' + esc([d.merchant, d.mid ? midLabelFor(d.type, d.mid) + ' ' + d.mid : '', d.tid ? 'TID ' + d.tid : '', d.serial ? 'S/N ' + d.serial : ''].filter(Boolean).join(' · ') || '—') + '</span></div>').join('') + '</div>' : '';
  return cells.length ? '<div class="rd-grid">' + cells.join('') + '</div>' + dv : '<div class="text-muted small">No more details.</div>' + dv;
}
const resPill = r => { const v = r.fields && r.fields['Result']; return v === 'Unsuccessful' ? ' <span class="pill res-bad">❌ Unsuccessful</span>' : v === 'Successful' ? ' <span class="pill res-good">✅ Successful</span>' : ''; };
function renderRows() {
  const rows = shown();
  if (document.body.classList.contains('desk')) { /* the map has its own tab */ } else if (mapOpen()) { if (!MF.loaded) mfLoad(true); } else mapToggleSet(false);      // the map has its own filters: it loads once, then only when its own filters change
  $('#recCount').textContent = rows.length;
  $('#recBody').innerHTML = rows.length ? rows.map((r, i) =>
    '<tr class="rec-row" data-i="' + i + '"><td class="text-nowrap"><div class="fw-semibold">' + esc(fmtD(r.date || r.ts)) + '</div><div class="rec-sub">' + esc(r.stamp) + (r.archived ? ' <span class="pill">Archived</span>' : '') + (r._devs ? ' <span class="pill">' + (r._devs.length + 1) + ' devices</span>' : '') + '</div></td>' +
    '<td><span class="pill">' + esc(shortName(r.type)) + '</span>' + (r.sub ? ' <span class="rec-sub">' + esc(r.sub) + '</span>' : '') + '<div class="fw-semibold">' + esc(r.activity) + (r.fields && r.fields['QR Type'] ? ' <span class="pill">' + esc(r.fields['QR Type']) + '</span>' : '') + resPill(r) + (r.review && r.review.status ? ' ' + stPill(r.review.status) : '') + '</div></td>' +
    '<td><div class="fw-semibold">' + esc(r.merchant) + '</div><div class="rec-sub">' + esc([r.mid ? midLabelFor(r.type, r.mid) + ' ' + r.mid : '', r.tid ? 'TID ' + r.tid : ''].filter(Boolean).join(' · ')) + '</div></td>' +
    '<td><span class="pill">' + esc(r.user) + '</span></td>' +
    '</tr>' +
    '<tr class="rec-detail hidden"><td colspan="4">' + recDetail(r) + '</td></tr>'
  ).join('') : '<tr><td colspan="4"><div class="empty"><i class="bi bi-inbox"></i>No records for this filter</div></td></tr>';
}
$('#recBody').addEventListener('click', e => {      // tap a row: its details open under it
  if (e.target.closest('a')) return;
  const tr = e.target.closest('.rec-row'); if (!tr) return;
  const d = tr.nextElementSibling, open = d.classList.contains('hidden');
  $$('#recBody .rec-row.open').forEach(o => { if (o !== tr) { o.classList.remove('open'); o.nextElementSibling.classList.add('hidden'); } });      // only one record open at a time
  d.classList.toggle('hidden', !open); tr.classList.toggle('open', open);
});
/* ---- Team today / 7-day trend / staff drill-down (admin, supervisor: read-only) ---- */
S.teamBranch = ''; S.teamRange = '7';
const RANGES = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['mtd', 'Month to date'], ['lastmonth', 'Last month']];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayLbl = d => { const t = new Date(d + 'T00:00:00'); return DOW[t.getDay()] + ' ' + d.slice(8); };
const pctTxt = (a, b) => b ? (a >= b ? '+' : '') + Math.round((a - b) / b * 100) + '%' : (a ? 'new' : '–');
async function loadTeam(light) {
  const on = isWide(); show($('#teamCard'), on); show($('#trendCard'), on); if (!on) return;
  S.teamCache = S.teamCache || {};
  const key = (S.teamBranch || '') + '|' + S.teamRange, hit = S.teamCache[key];
  try {
    if (hit && light) { paintTeam(hit.d); if (Date.now() - hit.t < 60000) { renderConsole(); return; } }      // a chip tap shows what was loaded before at once, then refreshes it quietly
    const d = await api('getTeam', S.token, { branch: S.teamBranch, range: S.teamRange });
    S.teamCache[key] = { d: d, t: Date.now() };
    if (light && !S.teamPre) { S.teamPre = true; setTimeout(teamPrefetch, 50); }      // first chip tap: the other ranges load quietly one by one, so the next taps are instant
    if (key === (S.teamBranch || '') + '|' + S.teamRange) paintTeam(d);      // the chip may have changed while this was loading
  } catch (e) { if (!hit) { show($('#teamCard'), false); show($('#trendCard'), false); } }
  if (light) renderConsole(); else { dashAlerts(); loadAttention(); }      // a chip tap only redraws the team numbers
}
async function teamPrefetch() {
  for (const r of RANGES) { const key = (S.teamBranch || '') + '|' + r[0]; if (S.teamCache[key]) continue; try { const d = await api('getTeam', S.token, { branch: S.teamBranch, range: r[0] }); S.teamCache[key] = { d: d, t: Date.now() }; } catch (e) { break; } }
}
function paintTeam(d) {
    const rl = (RANGES.find(r => r[0] === d.range) || RANGES[0])[1];
    $('#trTitle').textContent = rl; $('#trRange').innerHTML = RANGES.map(r => '<button type="button" class="chip' + (d.range === r[0] ? ' active' : '') + '" data-v="' + r[0] + '">' + r[1] + '</button>').join('');
    S.teamData = d; $('#teamDate').textContent = fmtD(d.today);
    const bs = d.branches || []; show($('#teamBranch'), bs.length > 1);
    $('#teamBranch').innerHTML = [''].concat(bs).map(b => '<button type="button" class="chip' + (S.teamBranch === b ? ' active' : '') + '" data-v="' + esc(b) + '">' + (esc(b) || 'All') + '</button>').join('');
    $('#teamKpi').innerHTML = '<div><b>' + d.total + '</b><span>Records today</span></div><div><b>' + d.active + ' / ' + d.staff.length + '</b><span>Staff with a record</span></div><div><b>' + (d.staff.length - d.active) + '</b><span>No record yet</span></div>';
    const none = d.staff.filter(m => !m.today).map(m => m.username);
    $('#teamNone').innerHTML = none.length ? '<span class="text-muted">No record yet:</span> <b style="color:#b45309">' + none.map(esc).join(', ') + '</b>' : (d.staff.length ? '<span class="up fw-semibold">Everyone has a record today.</span>' : '');
    const showBr = isAdminOrMulti(d), tx = Math.max(1, ...d.staff.map(m => m.today));
    $('#teamList').innerHTML = d.staff.length ? d.staff.map(m => '<div class="tm-row' + (m.today ? '' : ' none') + '" data-u="' + esc(m.username) + '"><div class="nm"><b>' + esc(m.username) + '</b>' + (showBr && m.branch ? ' <span class="small text-muted">· ' + esc(m.branch) + '</span>' : '') + '<div class="small when ' + (m.today ? 'text-muted' : '') + '">' + (m.today ? 'last record ' + esc((m.last.match(/(\d{2}:\d{2})/) || [])[1] || '') : 'no record yet') + ' · ' + rl.toLowerCase() + ': ' + m.week + '</div><div class="tr-bar tm-bar" style="width:' + Math.max(m.today ? 4 : 0, Math.round(m.today / tx * 100)) + '%"></div></div><span class="n">' + m.today + '</span><i class="bi bi-chevron-right text-muted"></i></div>').join('') : '<div class="small text-muted">No staff in your team yet.</div>';
    const mx = Math.max(1, ...d.days.map(x => Math.max(x.n, x.prev)));
    $('#trendSum').innerHTML = esc(fmtD(d.from)) + ' – ' + esc(fmtD(d.to)) + ': <b>' + d.week + '</b> · the period before <b>' + d.prevWeek + '</b> · <b class="' + (d.week >= d.prevWeek ? 'up' : 'dn') + '">' + pctTxt(d.week, d.prevWeek) + '</b>';
    const sx = Math.max(1, ...d.staff.map(m => m.week)), byRange = d.staff.slice().sort((a, b) => b.week - a.week || (a.username < b.username ? -1 : 1));
    $('#trStaffTitle').textContent = 'Staff · ' + rl.toLowerCase();
    $('#trStaff').innerHTML = byRange.length ? byRange.map(m => '<div class="tm-row" data-u="' + esc(m.username) + '"><div class="nm"><div class="d-flex justify-content-between small"><b>' + esc(m.username) + '</b><b>' + m.week + '</b></div><div class="tr-bar" style="width:' + Math.max(m.week ? 3 : 0, Math.round(m.week / sx * 100)) + '%"></div></div><i class="bi bi-chevron-right text-muted"></i></div>').join('') : '<div class="small text-muted">No staff in your team yet.</div>';
    const nd = d.days.length, lbl = x => nd <= 8 ? DOW[new Date(x.date + 'T00:00:00').getDay()] : (nd <= 16 || +x.date.slice(8) % 5 === 1 ? String(+x.date.slice(8)) : '');
    $('#trendBars').innerHTML = '<div class="tc"><div class="tc-cols' + (nd > 12 ? ' dense' : '') + '">' + d.days.map((x, i) => '<div class="tc-c' + (x.date === d.today ? ' now' : '') + '" title="' + esc(dayLbl(x.date)) + ': ' + x.n + ' (before: ' + x.prev + ')"><span class="tc-v">' + (nd > 16 ? '' : x.n) + '</span><div class="tc-b"><u class="p" style="height:' + Math.round(x.prev / mx * 100) + '%"></u><u style="height:' + Math.max(x.n ? 3 : 0, Math.round(x.n / mx * 100)) + '%"></u></div></div>').join('') + '</div><div class="tc-l">' + d.days.map(x => '<div>' + lbl(x) + '</div>').join('') + '</div></div>';
}
const isAdminOrMulti = d => S.user.role === 'Admin' || /,/.test(S.user.branch || '');
$('#teamBranch').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.teamBranch = b.dataset.v; S.teamPre = false; $$('.chip', $('#teamBranch')).forEach(x => x.classList.toggle('active', x === b)); loadTeam(true); });
const teamModal = new bootstrap.Modal($('#teamModal'));
$('#trRange').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.teamRange = b.dataset.v; $$('.chip', $('#trRange')).forEach(x => x.classList.toggle('active', x === b)); loadTeam(true); });
async function openTeamStaff(e) {
  const row = e.target.closest('.tm-row'); if (!row) return;
  try {
    const d = await api('getTeamStaff', S.token, row.dataset.u);
    $('#tmName').textContent = d.username + (d.branch ? ' · ' + d.branch : '');
    $('#tmKpi').innerHTML = '<div><b>' + d.today + '</b><span>Today</span></div><div><b>' + d.week + '</b><span>Last 7 days</span></div>';
    $('#tmActs').innerHTML = d.byActivity.length ? d.byActivity.map(a => '<div class="d-flex justify-content-between small py-1"><span><span class="pill">' + esc(shortName(a.type)) + '</span> ' + esc(a.activity) + '</span><b>' + a.n + '</b></div>').join('') : '<div class="small text-muted">Nothing in the last 7 days.</div>';
    $('#tmRecs').innerHTML = d.latest.length ? d.latest.map(r => '<div class="py-1 border-top small"><div><b>' + esc(r.merchant || '—') + '</b>' + (r.mid ? ' <span class="text-muted">MID ' + esc(r.mid) + '</span>' : '') + '</div><div class="text-muted"><span class="pill">' + esc(shortName(r.type)) + '</span> ' + esc(r.activity) + ' · ' + esc(fmtTs(r.ts)) + (r.photos ? ' · ' + r.photos + ' photos' : '') + '</div></div>').join('') : '<div class="small text-muted">No records yet.</div>';
    S.tmUser = d.username; teamModal.show();
  } catch (ex) { toast(ex.message, 'danger'); }
}
$('#teamList').addEventListener('click', openTeamStaff); $('#trStaff').addEventListener('click', openTeamStaff);
$('#tmAll').addEventListener('click', () => { teamModal.hide(); $('#fUser').value = S.tmUser; $('#fPeriod').value = 'all'; slicer('slPeriod', 'fPeriod', PERIODS); loadRecords(); setTimeout(() => $('#recBody').scrollIntoView({ behavior: 'smooth' }), 300); });
/* ---- Desktop console: KPI strip and Needs attention (admin, supervisor) ---- */
async function loadAttention() {
  if (!isWide()) return;
  try { S.attn = await api('getAttention', S.token); } catch (e) { S.attn = null; }
  renderConsole();
}
function renderConsole() {
  const on = isWide(); show($('#kpiCard'), on); show($('#attnCard'), on); if (!on) return;
  const m = S.chartModel || { total: 0, days: 0 }, t = S.teamData, a = S.attn, rv = !!(a && a.reviews);
  const dl = (x, y, unit) => { if (!y) return x ? '<span class="up">new</span>' : '<span class="text-muted">–</span>'; const p = Math.round((x - y) / y * 100); return '<span class="' + (p >= 0 ? 'up' : 'dn') + '">' + (p >= 0 ? '▲ ' : '▼ ') + Math.abs(p) + '% ' + unit + '</span>'; };
  const rl = t ? (RANGES.find(r => r[0] === t.range) || RANGES[0])[1].toLowerCase() : '';
  const spark = t && t.days && t.days.length > 1 ? (() => { const v = t.days.map(x => x.n), mx = Math.max(1, ...v); return '<svg class="spark" width="70" height="26" viewBox="0 0 70 26" aria-hidden="true"><polyline fill="none" stroke="#4f46e5" stroke-width="2" stroke-linejoin="round" points="' + v.map((n, i) => (i / (v.length - 1) * 70).toFixed(1) + ',' + (23 - n / mx * 20).toFixed(1)).join(' ') + '"/></svg>'; })() : '';
  const tiles = [
    ['Records', m.total.toLocaleString(), t ? dl(t.week, t.prevWeek, 'vs before (' + rl + ')') : '<span class="text-muted">in this period</span>', spark],
    ['Per day', m.days ? (m.total / m.days).toFixed(1) : '0', '<span class="text-muted">average in this period</span>', spark],
    ['Staff with records today', t ? t.active + ' / ' + t.staff.length : '–', t ? '<span class="' + (t.staff.length - t.active ? 'wa' : 'up') + '">' + (t.staff.length - t.active ? (t.staff.length - t.active) + ' not yet today' : 'everyone') + '</span>' : ''],
    rv ? ['Pending review', a.pending, '<span class="' + (a.pendingOld ? 'wa' : 'up') + '">' + (a.pendingOld ? a.pendingOld + ' older than 2 days' : 'none waiting long') + '</span>'] : ['Records today', t ? t.total : '–', '<span class="text-muted">all staff in view</span>'],
    ['Wrong QR scans today', S.qcWrong == null ? '–' : S.qcWrong, '<span class="' + (S.qcWrong ? 'dn' : 'up') + '">' + (S.qcWrong ? 'check the live view' : 'all correct') + '</span>']];
  $('#kxGrid').innerHTML = tiles.map((x, i) => '<div class="kx' + (i === 3 && rv && a.pending ? ' kx-w' : '') + '">' + (x[3] || '') + '<div class="kx-l">' + esc(x[0]) + '</div><div class="kx-v">' + esc(String(x[1])) + '</div><div class="kx-s">' + x[2] + '</div></div>').join('');
  const lines = [];
  if (rv) { lines.push(['#e11d48', 'Pending review > 2 days', a.pendingOld, 'review']); lines.push(['#f59e0b', 'Returned, not fixed', a.returned, 'review']); }
  if (a) lines.push(['#f59e0b', 'Low stock items', a.lowStock, 'stock', (a.lowList || []).join('\n')]);
  lines.push(['#6366f1', 'Repeated merchants', S.rpN || 0, 'rp']); lines.push(['#e11d48', 'Wrong QR scans today', S.qcWrong || 0, 'qc']);
  $('#attnList').innerHTML = lines.map(l => '<div class="at-row' + (l[2] ? '' : ' ok') + '" data-go="' + l[3] + '"' + (l[4] ? ' title="' + esc(l[4]) + '"' : '') + '><span class="at-d" style="background:' + (l[2] ? l[0] : '#9ca3af') + '"></span><span class="nm">' + esc(l[1]) + '</span><b>' + l[2] + '</b></div>').join('');
  const n = lines.filter(l => l[2]).length; $('#attnN').textContent = n ? n + ' need a look' : 'all clear';
}
$('#attnList').addEventListener('click', e => {
  const r = e.target.closest('.at-row'); if (!r) return; const g = r.dataset.go;
  if (g === 'review') $('#reviewBtn').click(); else if (g === 'stock') { const b = $('#navStock'); if (b) b.click(); } else if (g === 'rp') $('#rpAll').click(); else if (g === 'qc') $('#qcAll').click();
});
/* ---- Dashboard: summary tiles + one chart. Admin picks the grouping (activities / sub categories / categories) and the view (totals / by staff). ---- */
// Colour by category for totals; by position for the by-staff series (first four are the validated slots; the rest are extras).
const SLOT_LIGHT = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#8a5cd0', '#d6458a', '#14a3b8', '#7a8190', '#a3b21a', '#c0392b', '#34495e', '#e67ebf'];
const SLOT_DARK = ['#3987e5', '#d95926', '#199e70', '#c98500', '#9b73dd', '#e0579a', '#25b4c9', '#8d94a3', '#b4c32b', '#d4493a', '#5d7a96', '#ee8fcb'];
const catColor = (t, dark) => (dark ? SLOT_DARK : SLOT_LIGHT)[Math.max(0, TYPES.indexOf(t)) % 12];
const slotColor = (i, dark) => (dark ? SLOT_DARK : SLOT_LIGHT)[i % 12];
const fmtD = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '-' + MON[+m[2] - 1] + '-' + m[1] : ''; };
/** 26-Oct-2026 05:58:12 from the stored 2026-10-26 05:58:12 */
const fmtTs = s => { const d = fmtD(s), t = /(\d{2}:\d{2}(?::\d{2})?)\s*$/.exec(String(s || '')); return d + (t ? ' ' + t[1] : ''); };
const GROUPS = [{ v: 'act', l: 'Activities' }, { v: 'sub', l: 'Sub categories' }, { v: 'cat', l: 'Categories' }, { v: 'cs', l: 'Cat + Sub' }, { v: 'grp', l: 'Report groups' }];
const VIEWS = [{ v: 'total', l: 'Totals' }, { v: 'staff', l: 'By staff' }];
const ZEROS = [{ v: '0', l: 'With records' }, { v: '1', l: 'All, incl. zero' }];
S.group = 'act'; S.view = 'total'; S.zero = false; S.agg = []; S.period = { from: '', to: '' };
/** Name of the stand-alone group of a category that has sub categories ("General", or "Other" when a sub category already has that name). */
const standName = t => ((t && t.subs) || []).some(s => /^general$/i.test(s.n)) ? 'Other' : 'General';
const itemOf = (a, g) => g === 'grp' ? (() => { const n = a.grp !== undefined ? a.grp : grpOf(a.type, a.sub, a.activity); return { key: 'g|' + n, type: '', label: n }; })()
  : g === 'cs' ? (a.sub ? { key: a.type + '|' + a.sub, type: a.type, label: shortName(a.type) + ' · ' + a.sub } : { key: a.type + '|', type: a.type, label: shortName(a.type) + (((typeDef(a.type) || {}).subs || []).length ? ' · ' + standName(typeDef(a.type)) : '') })
  : g === 'cat' ? { key: a.type, type: a.type, label: shortName(a.type) }
  : g === 'sub' ? (a.sub ? { key: a.type + '|' + a.sub, type: a.type, label: shortName(a.type) + ' · ' + a.sub } : null)
  : { key: a.type + '|' + a.activity, type: a.type, label: shortName(a.type) + ' · ' + a.activity };
/** Every item the admin has set up for this grouping (so zero ones show too), limited by the category / activity filters. */
function catalogItems(g) {
  const ft = $('#fType').value, fa = $('#fActivity').value, fs = $('#fSub').value, out = [];
  CATALOG.filter(t => !ft || t.name === ft).forEach(t => {
    if (g === 'grp') { /* filled below */ }
    else if (g === 'cat') out.push(itemOf({ type: t.name }, g));
    else if (g === 'cs') { (t.subs || []).filter(s => !fs || s.n === fs).forEach(s => out.push(itemOf({ type: t.name, sub: s.n }, g))); if (!fs || fs === SUB_NONE) out.push(itemOf({ type: t.name }, g)); }
    else if (g === 'sub') (t.subs || []).filter(s => !fs || s.n === fs).forEach(s => out.push(itemOf({ type: t.name, sub: s.n }, g)));
    else t.acts.filter(a => (!fa || a.n === fa) && actInSub(t, a, fs)).forEach(a => out.push(itemOf({ type: t.name, activity: a.n }, g)));
  });
  if (g === 'grp') grpNames().forEach(n => out.push(itemOf({ grp: n }, g)));
  return out;
}
function dashModel() {
  const admin = isWide(), g = S.group, view = admin ? S.view : 'total', agg = S.agg || [];
  const items = new Map(), per = new Map();         // item key -> { label, type, total }, staff -> { item key -> count }
  catalogItems(g).forEach(i => items.set(i.key, Object.assign({ total: 0 }, i)));
  let total = 0, skipped = 0;
  agg.forEach(a => {
    const it = itemOf(a, g); if (!it) { skipped += a.count; return; }
    if (!items.has(it.key)) items.set(it.key, Object.assign({ total: 0 }, it));
    items.get(it.key).total += a.count; total += a.count;
    if (!per.has(a.user)) per.set(a.user, {}); const m = per.get(a.user); m[it.key] = (m[it.key] || 0) + a.count;
  });
  const list = Array.from(items.entries()).map(([key, v]) => Object.assign({ key }, v));
  const staff = Array.from(per.keys()).sort((x, y) => sumOf(per.get(y)) - sumOf(per.get(x)) || x.localeCompare(y));
  const top = list.slice().sort((x, y) => y.total - x.total)[0];
  const days = S.period.from && S.period.to ? Math.round((new Date(S.period.to) - new Date(S.period.from)) / 864e5) + 1 : 0;
  const base = { g, view, total, skipped, staffN: new Set(agg.map(a => a.user)).size, top: top && top.total ? top : null, days };
  if (view === 'staff' && staff.length) {
    const used = S.zero ? list : list.filter(i => i.total > 0);
    return Object.assign(base, { labels: staff, legend: true, datasets: used.map((i, n) => ({ label: i.label, color: slotColor(n), data: staff.map(s => per.get(s)[i.key] || 0) })) });
  }
  const shown = S.zero ? list : list.filter(i => i.total > 0);      // only columns with a value, unless "All, incl. zero" is chosen
  return Object.assign(base, { labels: shown.map(i => i.label), legend: false, datasets: [{ label: 'Records', colors: shown.map(i => i.type), data: shown.map(i => i.total) }] });
}
const sumOf = o => Object.keys(o).reduce((n, k) => n + o[k], 0);
function buildChart(canvas, m, o) {
  const dark = !!o.dark, ink = dark ? '#eceefd' : '#1e1b4b', muted = dark ? '#9aa0c0' : '#6b7280';
  const grid = dark ? '#2a2d4d' : '#e5e7eb', surface = o.exporting ? '#ffffff' : (dark ? '#181a31' : '#ffffff');
  const valueLabels = { id: 'valueLabels', afterDatasetsDraw(chart) {       // counts above the columns (also covers the low-contrast colours)
    const c = chart.ctx; c.save(); c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.font = '600 ' + (o.exporting ? 14 : 11) + 'px -apple-system, "Segoe UI", Roboto, sans-serif';
    chart.data.datasets.forEach((ds, di) => chart.getDatasetMeta(di).data.forEach((bar, i) => { if (ds.data[i]) c.fillText(String(ds.data[i]), bar.x, bar.y - 3); }));
    c.restore(); } };
  const background = { id: 'bg', beforeDraw(chart) {
    if (!o.exporting) return;
    const c = chart.ctx; c.save(); c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#ffffff'; c.fillRect(0, 0, chart.width, chart.height); c.restore(); } };
  return new Chart(canvas, {
    type: 'bar',
    data: { labels: m.labels, datasets: m.datasets.map(d => ({
      label: d.label, backgroundColor: d.colors ? d.colors.map(t => catColor(t, dark)) : d.color, borderColor: surface, borderWidth: 2,
      borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 34, data: d.data })) },
    options: {
      responsive: !o.exporting, maintainAspectRatio: false, devicePixelRatio: o.exporting ? 2 : undefined,
      animation: o.exporting ? false : { duration: 250 },
      layout: { padding: { top: 20, bottom: o.footer ? 26 : 0 } },
      plugins: {
        legend: { display: m.legend, position: 'top', labels: { color: ink, usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, boxHeight: 10 } },
        title: { display: !!o.title, text: o.title || '', color: ink, align: 'start', font: { size: 16, weight: '600' }, padding: { bottom: 10 } }
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, color: muted }, grid: { color: grid } },
        x: { ticks: { color: muted, autoSkip: false, maxRotation: 60, minRotation: m.labels.length > 6 ? 40 : 0 }, grid: { display: false } }
      }
    },
    plugins: [valueLabels, background, { id: 'who', afterDraw(chart) {       // who the picture is about, under the graph
      if (!o.footer) return; const c = chart.ctx; c.save(); c.fillStyle = muted; c.textAlign = 'left'; c.textBaseline = 'bottom';
      c.font = '600 14px -apple-system, "Segoe UI", Roboto, sans-serif'; c.fillText(o.footer, 8, chart.height - 6); c.restore(); } }]
  });
}
/** Desktop dashboard: ranked horizontal bars (name, bar, number, share). By staff: one stacked bar per person. */
function rankHtml(m) {
  const dark = isDark(), pct = (v, t) => t ? Math.round(v / t * 100) + '%' : '–';
  if (!(m.labels || []).length) return '<div class="small text-muted py-3">No records in this period.</div>';
  if (m.view === 'staff' && m.datasets.length) {
    const rows = m.labels.map((s, i) => ({ s, segs: m.datasets.map(d => ({ l: d.label, c: d.color, v: d.data[i] })).filter(x => x.v) })).map(r => Object.assign(r, { t: r.segs.reduce((n, x) => n + x.v, 0) })).sort((x, y) => y.t - x.t), mx = Math.max(1, rows[0].t);
    return '<div class="rk-lg">' + m.datasets.map(d => '<span><i style="background:' + d.color + '"></i>' + esc(d.label) + '</span>').join('') + '</div><div class="rk-list">' + rows.map(r => '<div class="rk-r"><span class="rk-n" title="' + esc(r.s) + '">' + esc(r.s) + '</span><span class="rk-bar" style="width:' + Math.max(3, r.t / mx * 100) + '%">' + r.segs.map(x => '<u title="' + esc(x.l) + ': ' + x.v + '" style="flex:' + x.v + ';background:' + x.c + '"></u>').join('') + '</span><em>' + r.t + '</em></div>').join('') + '</div>';
  }
  const d = m.datasets[0], rows = m.labels.map((l, i) => ({ l, v: d.data[i], c: catColor(d.colors[i], dark) })).sort((x, y) => y.v - x.v), mx = Math.max(1, rows[0].v), tot = rows.reduce((n, r) => n + r.v, 0);
  return '<div class="rk-list">' + rows.map((r, i) => '<div class="rk-r"><span class="rk-n" title="' + esc(r.l) + '">' + esc(r.l) + '</span><span class="rk-bar" style="width:' + Math.max(r.v ? 2 : 0, r.v / mx * 100) + '%"><u style="flex:1;background:' + r.c + (i ? ';opacity:.78' : '') + '"></u></span><em>' + r.v + ' <small>' + pct(r.v, tot) + '</small></em></div>').join('') + '</div>';
}
function paintDashControls() {
  const admin = isWide();
  show($('#dashCtl'), true); show($('#viewWrap'), !!admin);
  $('#slGroup').innerHTML = GROUPS.map(o => '<button type="button" class="chip' + (o.v === S.group ? ' active' : '') + '" data-v="' + o.v + '">' + o.l + '</button>').join('');
  $('#slView').innerHTML = VIEWS.map(o => '<button type="button" class="chip' + (o.v === S.view ? ' active' : '') + '" data-v="' + o.v + '">' + o.l + '</button>').join('');
  $('#slZero').innerHTML = ZEROS.map(o => '<button type="button" class="chip' + ((o.v === '1') === S.zero ? ' active' : '') + '" data-v="' + o.v + '">' + o.l + '</button>').join('');
}
$('#slZero').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.zero = b.dataset.v === '1'; drawChart(); } });
$('#slGroup').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.group = b.dataset.v; drawChart(); } });
$('#slView').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.view = b.dataset.v; drawChart(); } });
/** Who the graph is about: the staff member (their own screen) or the staff / branches the admin is looking at. */
function whoText() {
  const admin = isWide();
  if (!admin) return 'Staff: ' + S.user.username + (S.user.staffId ? ' (' + S.user.staffId + ')' : '') + (S.user.branch ? ' · Branch ' + S.user.branch : '');
  const br = S.branchOff.size ? S.branches.filter(b => !S.branchOff.has(b)).join(', ') : 'all branches';
  return 'Staff: ' + ($('#fUser').value || 'All staff') + ' · Branch: ' + br;
}
function drawChart() {
  if (typeof Chart === 'undefined') { ensureLib('chart').then(drawChart, () => {}); return; }
  try { gbRender(); } catch (e) { console.error(e); }
  try { mrRender(); } catch (e) { console.error(e); }
  const m = S.chartModel = dashModel(), admin = isWide();
  show($('#chartCard'), (S.agg || []).length > 0);
  $('#chartTitleTxt').textContent = admin ? 'Dashboard' : 'My dashboard';
  paintDashControls();
  $('#chartWho').textContent = whoText();
  $('#periodTxt').textContent = S.period.from ? 'Records from ' + fmtD(S.period.from) + ' to ' + fmtD(S.period.to) + (m.days ? ' · ' + m.days + ' day' + (m.days > 1 ? 's' : '') : '') : '';
  const tiles = [['Records', m.total, 'in this period'], admin ? ['Staff', m.staffN, 'with records'] : ['Days', m.days, 'in this period'],
    ['Top ' + ({ act: 'activity', sub: 'sub category', cat: 'category', cs: 'category + sub', grp: 'report group' }[m.g]), m.top ? m.top.total : 0, m.top ? m.top.label : '—'], ['Per day', m.days ? (m.total / m.days).toFixed(1) : '0', 'average']];
  $('#kpiRow').innerHTML = tiles.map(t => '<div class="kpi"><div class="k-l">' + esc(t[0]) + '</div><div class="k-v">' + esc(String(t[1])) + '</div><div class="k-s">' + esc(t[2]) + '</div></div>').join('');
  try { renderConsole(); } catch (e) {}
  const note = $('#chartNote'); show(note, m.skipped > 0);
  if (m.skipped) note.textContent = m.skipped + ' record' + (m.skipped > 1 ? 's' : '') + ' without a sub category are not in this chart.';
  if (S.chart) { S.chart.destroy(); S.chart = null; }
  const rk = $('#chartRank'), wrap = $('#chartInner').parentNode;
  show(wrap, !admin); show(rk, !!admin);      // desktop: ranked horizontal bars; phone: the column chart
  if (admin) { rk.innerHTML = rankHtml(m); return; }
  if (!(S.agg || []).length) return;
  $('#chartInner').style.minWidth = Math.max(0, m.labels.length * (m.datasets.length > 1 ? m.datasets.length * 30 : 44) + 80) + 'px';   // scrolls sideways with many items
  S.chart = buildChart($('#chart'), m, { dark: isDark() });
}
/* ---- Group by card: records of the chosen period grouped as a tree (branch / staff / category / sub category / activity / QR type) ---- */
const GB_DIMS = [['branch', 'Branch'], ['user', 'Staff'], ['grp', 'Report group'], ['type', 'Category'], ['sub', 'Sub category'], ['activity', 'Activity'], ['qr', 'QR type']];
const GB_NONE = { branch: '(no branch)', sub: '(no sub category)', qr: '(no QR type)' };
const gbGet = () => { try { const l = JSON.parse(localStorage.getItem('it_gb') || 'null'); if (Array.isArray(l)) return l.filter(k => GB_DIMS.some(d => d[0] === k)); } catch (e) {} return ['branch', 'user', 'type']; };
S.gb = gbGet();
const gbPut = () => { try { localStorage.setItem('it_gb', JSON.stringify(S.gb)); } catch (e) {} };
function gbAvail() {
  const agg = S.agg || [];
  return GB_DIMS.filter(d => d[0] === 'branch' ? isAdminOrMulti() : d[0] === 'qr' ? agg.some(a => a.qr) : d[0] === 'user' ? isWide() : true);
}
function gbRender() {
  const card = $('#gbCard'), agg = S.agg || [], on = isWide() && agg.length > 0; show(card, on); if (!on) return;
  const av = gbAvail().map(d => d[0]), dims = S.gb.filter(k => av.includes(k)), total = agg.reduce((s, a) => s + a.count, 0);
  $('#gbPeriod').textContent = (S.period.from ? 'Follows the period filter · ' + fmtD(S.period.from) + ' to ' + fmtD(S.period.to) + ' · ' : '') + nfmt(total) + ' record' + (total === 1 ? '' : 's');
  $('#gbDims').innerHTML = gbAvail().map(d => { const i = dims.indexOf(d[0]); return '<button type="button" class="chip' + (i >= 0 ? ' active' : '') + '" data-k="' + d[0] + '">' + (i >= 0 ? '<b class="gb-n">' + (i + 1) + '</b> ' : '') + d[1] + '</button>'; }).join('');
  const label = (a, k) => k === 'grp' ? grpOf(a.type, a.sub, a.activity) : String(a[k] || '') || GB_NONE[k] || '(none)';
  const build = (items, lvl) => {
    if (lvl >= dims.length) return '';
    const k = dims[lvl], m = new Map();
    items.forEach(a => { const l = label(a, k); const g = m.get(l) || { l, n: 0, items: [] }; g.n += a.count; g.items.push(a); m.set(l, g); });
    return Array.from(m.values()).sort((a, b) => b.n - a.n || (a.l < b.l ? -1 : 1)).map(g => {
      const kids = build(g.items, lvl + 1), pct = total ? Math.round(g.n / total * 100) : 0;
      const row = '<span class="gb-l">' + esc(g.l) + '</span><span class="gb-bar"><i style="width:' + Math.max(g.n ? 2 : 0, pct) + '%"></i></span><b class="gb-c">' + nfmt(g.n) + '</b><span class="gb-p">' + pct + '%</span>';
      return kids ? '<details class="gb-node gb-l' + lvl + '"' + (lvl === 0 ? ' open' : '') + '><summary class="gb-row">' + row + '</summary><div class="gb-kids">' + kids + '</div></details>' : '<div class="gb-node gb-leaf gb-l' + lvl + '"><div class="gb-row">' + row + '</div></div>';
    }).join('');
  };
  $('#gbTree').innerHTML = '<div class="gb-row gb-total"><span class="gb-l">All records</span><span class="gb-bar"></span><b class="gb-c">' + nfmt(total) + '</b><span class="gb-p">100%</span></div>' + build(agg, 0);
}
$('#gbDims').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return; const k = b.dataset.k;
  S.gb = S.gb.includes(k) ? S.gb.filter(x => x !== k) : S.gb.concat(k); gbPut(); gbRender();
});
$('#gbReset').onclick = () => { S.gb = ['branch', 'user', 'type']; gbPut(); gbRender(); };
/* ---- Stock requests (Admin Lite asks, admin answers; the stock itself is never changed) ---- */
S.sr = { items: [], all: [], branches: [], requests: [], draft: [], sel: {}, openItems: false };
async function loadStockReq() {
  const card = $('#srCard'); if (!S.user || !['Admin', 'Supervisor'].includes(S.user.role)) { show(card, false); return; }
  try { const r = await api('getStockReq', S.token); Object.assign(S.sr, { items: r.items || [], all: r.all || [], branches: r.branches || [], requests: r.requests || [] }); show(card, true); srPaint(); } catch (e) { show(card, false); }
}
const srIsAdmin = () => S.user && S.user.role === 'Admin';
const srStat = x => x.status === 'Received' ? '<span class="rv-badge" style="background:#d7f5e0;color:#157a3a">Received</span>' : '<span class="rv-badge" style="background:#fff4d6;color:#b45309">Requested</span>';
function srPaint() {
  const R = S.sr, adm = srIsAdmin();
  show($('#srNewBtn'), !adm); show($('#srAdminBox'), adm); show($('#srCopyBar'), adm && R.requests.length > 0);
  if (adm) $('#srItemsChips').innerHTML = R.all.length ? R.all.map(n => '<button type="button" class="chip' + (R.items.includes(n) ? ' active' : '') + '" data-n="' + esc(n) + '">' + esc(n) + '</button>').join('') : '<span class="small text-muted">Add stock items first (Stock settings).</span>';
  $('#srForm').innerHTML = R.draft.length || R.formOpen ? srFormHtml() : ''; show($('#srForm'), !!(R.draft.length || R.formOpen));
  $('#srList').innerHTML = R.requests.length ? R.requests.map(x => '<div class="sr-r" data-id="' + esc(x.id) + '" style="border:1px solid var(--line,#0002);border-radius:12px;padding:10px;margin-bottom:8px">' +
    '<div class="d-flex justify-content-between align-items-start gap-2"><div>' + (adm ? '<input type="checkbox" class="sr-pick me-2"' + (R.sel[x.id] ? ' checked' : '') + '>' : '') + '<b>' + esc(x.id) + '</b> · ' + esc(x.branch) + ' · ' + esc(x.by) + '<div class="small text-muted">' + esc(x.date) + ' ' + esc(x.time) + '</div></div>' + srStat(x) + '</div>' +
    '<div class="mt-1">' + x.items.map((i, k) => { const g = x.actual && x.actual[k] ? x.actual[k][1] : null, d = g === null ? 0 : g - i[1]; return '<div class="d-flex justify-content-between"><span>' + esc(i[0]) + '</span><b>' + esc(i[1]) + (g === null ? '' : ' <span style="color:' + (d === 0 ? '#157a3a' : '#b45309') + '">→ got ' + g + (d ? ' (' + (d > 0 ? '+' : '−') + Math.abs(d) + ')' : ' ✓') + '</span>') + '</b></div>'; }).join('') + '</div>' + (x.actual && x.actual.length ? '<div class="small text-muted">Received quantity by ' + esc(x.actualBy) + ' · ' + esc(x.actualAt) + '</div>' : '') +
    (x.note ? '<div class="small text-muted mt-1">📝 ' + esc(x.note) + '</div>' : '') +
    (x.reply ? '<div class="small mt-1" style="background:var(--bg);border-radius:8px;padding:6px 8px">↩ <b>' + esc(x.repliedBy || 'Admin') + ':</b> ' + esc(x.reply) + '</div>' : '') +
    '<div class="d-flex gap-2 mt-2 flex-wrap"><button type="button" class="btn btn-' + (x.actual && x.actual.length ? 'soft' : 'primary') + ' btn-sm sr-got"><i class="bi bi-box-arrow-in-down me-1"></i>' + (x.actual && x.actual.length ? 'Edit received qty' : 'Enter received qty') + '</button></div><div class="sr-gotbox hidden mt-2">' + x.items.map((i, k) => '<div class="d-flex align-items-center gap-2 mb-1" data-k="' + k + '"><span class="flex-grow-1">' + esc(i[0]) + ' <span class="small text-muted">(asked ' + esc(i[1]) + ')</span></span><input class="form-control form-control-sm sr-gq" type="number" inputmode="numeric" min="0" max="99999" style="max-width:90px" value="' + (x.actual && x.actual[k] ? x.actual[k][1] : i[1]) + '"></div>').join('') + '<button type="button" class="btn btn-primary btn-sm sr-gsave">Save received</button></div>' +
    (x.canEdit ? '<div class="d-flex gap-2 mt-2 flex-wrap"><button type="button" class="btn btn-soft btn-sm sr-edit"><i class="bi bi-pencil me-1"></i>Edit</button><button type="button" class="btn btn-sm btn-outline-danger sr-del"><i class="bi bi-trash me-1"></i>Delete</button></div>' : '') +
    (adm ? '<div class="d-flex gap-2 mt-2 flex-wrap">' + (x.status === 'Received' ? '' : '<button type="button" class="btn btn-sm btn-success sr-recv"><i class="bi bi-check2-circle me-1"></i>Received</button>') + '<button type="button" class="btn btn-soft btn-sm sr-rep"><i class="bi bi-chat-left-text me-1"></i>Reply</button></div><div class="sr-repbox hidden mt-2"><div class="d-flex gap-2"><input class="form-control form-control-sm" maxlength="300" placeholder="Reply to the group…"><button type="button" class="btn btn-primary btn-sm sr-send">Send</button></div></div>' : '') + '</div>').join('') : '<div class="small text-muted">No requests yet.</div>';
}
function srFormHtml() {
  const R = S.sr, avail = R.items.concat(R.draft.map(d => d.name).filter(n => n && !R.items.includes(n)));
  if (!avail.length) return '<div class="small text-muted">The admin has not chosen which items can be requested yet.</div>';
  return '<div class="fw-bold mb-2">' + (R.editId ? 'Edit request ' + esc(R.editId) : 'New stock request' + (R.branches.length ? ' · ' + esc(R.branches[0]) : '')) + '</div>' +
    R.draft.map((d, i) => '<div class="d-flex align-items-center gap-2 mb-2" data-i="' + i + '"><select class="form-select form-select-sm sr-it">' + avail.filter(n => n === d.name || !R.draft.some(o => o.name === n)).map(n => '<option' + (n === d.name ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select><input class="form-control form-control-sm sr-q" type="number" inputmode="numeric" min="1" max="99999" style="max-width:90px" value="' + (d.qty || '') + '" placeholder="Qty"><button type="button" class="btn btn-sm btn-outline-danger border-0 sr-x" aria-label="Remove">✕</button></div>').join('') +
    (R.draft.length < avail.length ? '<button type="button" class="chip mb-2" id="srAdd">+ Add item</button>' : '<div class="small text-muted mb-2">All requestable items are in the list.</div>') + '<input class="form-control form-control-sm mb-2" id="srNote" maxlength="200" placeholder="Note (optional)" value="' + esc(R.note || '') + '"><div class="d-flex gap-2"><button type="button" class="btn btn-primary btn-sm" id="srSend">' + (R.editId ? 'Save changes' : 'Send request') + '</button><button type="button" class="btn btn-soft btn-sm" id="srCancel">Cancel</button></div>';
}
$('#srNewBtn').addEventListener('click', () => { const R = S.sr; R.editId = ''; R.formOpen = true; R.draft = [{ name: R.items[0] || '', qty: '' }]; R.note = ''; srPaint(); });
$('#srCard').addEventListener('click', async e => {
  const R = S.sr, t = e.target;
  if (t.closest('#srItemsChips .chip')) { const n = t.closest('.chip').dataset.n; R.items = R.items.includes(n) ? R.items.filter(x => x !== n) : R.items.concat(n); srPaint(); return; }
  if (t.closest('#srItemsSave')) { const b = $('#srItemsSave'); busy(b, true, 'Saving…'); try { R.items = await api('saveStockReqItems', S.token, R.items); toast('Requestable items saved.', 'success'); srPaint(); } catch (er) { toast(er.message || 'Could not save.', 'danger'); } busy(b, false); return; }
  if (t.closest('#srAdd')) { R.note = $('#srNote').value; const nx = R.items.find(n => !R.draft.some(d => d.name === n)); if (nx) R.draft.push({ name: nx, qty: '' }); srPaint(); return; }
  if (t.closest('.sr-x')) { R.note = $('#srNote').value; R.draft.splice(+t.closest('[data-i]').dataset.i, 1); if (!R.draft.length) R.formOpen = false; srPaint(); return; }
  if (t.closest('#srCancel')) { R.draft = []; R.formOpen = false; R.editId = ''; srPaint(); return; }
  if (t.closest('#srSend')) {
    const b = $('#srSend'), items = R.draft.map(d => ({ name: d.name, qty: Math.floor(+d.qty) })).filter(d => d.name && d.qty >= 1);
    if (!items.length) { toast('Add at least one item with a quantity.', 'warning'); return; }
    busy(b, true, R.editId ? 'Saving…' : 'Sending…');
    if (R.editId) { try { await api('editStockReq', S.token, R.editId, { items, note: $('#srNote').value }); toast('Request ' + R.editId + ' updated.', 'success'); R.draft = []; R.formOpen = false; R.editId = ''; await loadStockReq(); } catch (er) { toast(er.message || 'Could not save.', 'danger'); busy(b, false); } return; }
    try { const r = await api('submitStockReq', S.token, { branch: R.branches[0] || '', items, note: $('#srNote').value }); R.draft = []; R.formOpen = false; toast('Request ' + r.id + ' sent' + (r.tg ? ' to the group.' : '.'), 'success'); await loadStockReq(); } catch (er) { toast(er.message || 'Could not send.', 'danger'); busy(b, false); }
    return;
  }
  const row = t.closest('.sr-r'); if (!row) return; const id = row.dataset.id;
  if (t.closest('.sr-edit')) { const x = R.requests.find(q => q.id === id); if (!x) return; R.editId = id; R.formOpen = true; R.draft = x.items.map(i => ({ name: i[0], qty: i[1] })); R.note = x.note || ''; srPaint(); const f = $('#srForm'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (t.closest('.sr-del')) { if (!confirm('Delete request ' + id + '? This also posts a note in the Telegram group.')) return; const b = t.closest('.sr-del'); busy(b, true, '…'); try { await api('deleteStockReq', S.token, id); toast(id + ' deleted.', 'success'); await loadStockReq(); } catch (er) { toast(er.message || 'Could not delete.', 'danger'); busy(b, false); } return; }
  if (t.closest('.sr-got')) { $('.sr-gotbox', row).classList.toggle('hidden'); return; }
  if (t.closest('.sr-gsave')) {
    const b = t.closest('.sr-gsave'), x = R.requests.find(q => q.id === id), list = $$('.sr-gotbox [data-k]', row).map(r => ({ name: x.items[+r.dataset.k][0], qty: $('.sr-gq', r).value }));
    if (list.some(l => l.qty === '' || +l.qty < 0)) { toast('Enter the quantity received for every item.', 'warning'); return; }
    busy(b, true, 'Saving…'); try { await api('confirmStockReq', S.token, id, list); toast('Received quantity saved.', 'success'); await loadStockReq(); } catch (er) { toast(er.message || 'Could not save.', 'danger'); busy(b, false); } return;
  }
  if (t.closest('.sr-rep')) { $('.sr-repbox', row).classList.toggle('hidden'); return; }
  if (t.closest('.sr-send')) { const b = t.closest('.sr-send'), v = $('.sr-repbox input', row).value.trim(); if (!v) return; busy(b, true, '…'); try { await api('replyStockReq', S.token, id, v); toast('Reply sent.', 'success'); await loadStockReq(); } catch (er) { toast(er.message || 'Could not send.', 'danger'); busy(b, false); } return; }
  if (t.closest('.sr-recv')) { const b = t.closest('.sr-recv'); busy(b, true, '…'); try { await api('receiveStockReq', S.token, id); toast(id + ' marked Received.', 'success'); await loadStockReq(); } catch (er) { toast(er.message || 'Could not save.', 'danger'); busy(b, false); } return; }
});
$('#srCard').addEventListener('input', e => {
  const R = S.sr, t = e.target, i = t.closest('[data-i]');
  if (t.classList.contains('sr-q') && i) R.draft[+i.dataset.i].qty = t.value;
  else if (t.id === 'srNote') R.note = t.value;
});
$('#srCard').addEventListener('change', e => {
  const R = S.sr, t = e.target, i = t.closest('[data-i]');
  if (t.classList.contains('sr-it') && i) { R.draft[+i.dataset.i].name = t.value; srPaint(); }
  else if (t.classList.contains('sr-pick')) R.sel[t.closest('.sr-r').dataset.id] = t.checked;
});
$('#srSelOpen').addEventListener('click', () => { S.sr.requests.forEach(x => { S.sr.sel[x.id] = x.status !== 'Received'; }); srPaint(); });
$('#srCopy').addEventListener('click', async () => {
  const R = S.sr, ids = R.requests.filter(x => R.sel[x.id]);
  if (!ids.length) { toast('Tick the requests to copy first.', 'warning'); return; }
  const lines = ['Branch Code\tItems description\tQTY']; ids.slice().reverse().forEach(x => x.items.forEach(i => lines.push(x.branch + '\t' + i[0] + '\t' + i[1])));
  toast((await copyText(lines.join('\n'))) ? 'Copied ' + (lines.length - 1) + ' row(s). Paste into Excel.' : 'Could not copy.', 'success');
});
/* ---- Branch locations (admin) + road distance report ---- */
async function loadBranchLocs() {
  const card = $('#brCard'); show(card, !!(S.user && S.user.role === 'Admin')); if (!S.user || S.user.role !== 'Admin') return;
  try {
    const r = await api('getBranchLocs', S.token); S.brLocs = r.locs || {};
    $('#brList').innerHTML = r.branches.length ? r.branches.map(b => { const l = S.brLocs[b.toUpperCase()]; return '<div class="d-flex align-items-center gap-2 mb-2" data-b="' + esc(b) + '"><b style="min-width:70px">' + esc(b) + '</b><input class="form-control form-control-sm br-in" placeholder="11.5564, 104.9282" value="' + (l ? l[0] + ', ' + l[1] : '') + '"><button type="button" class="btn btn-soft btn-sm flex-none br-here"><i class="bi bi-geo-alt-fill me-1"></i>Here</button></div>'; }).join('') : '<div class="small text-muted">No branches yet. Give staff a branch first.</div>';
  } catch (e) {}
}
$('#brList').addEventListener('click', e => {
  const b = e.target.closest('.br-here'); if (!b) return; const inp = $('.br-in', b.closest('[data-b]'));
  if (!navigator.geolocation) { toast('This device cannot share its location.', 'warning'); return; }
  navigator.geolocation.getCurrentPosition(p => { inp.value = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6); }, () => toast('Could not get the location. Allow location, or paste the coordinates.', 'warning'), { enableHighAccuracy: true, timeout: 15000 });
});
$('#brSave').addEventListener('click', async () => {
  const o = {}; let bad = '';
  $$('#brList [data-b]').forEach(row => { const v = $('.br-in', row).value.trim(); if (!v) return; const m = /^(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(v); if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) bad = bad || row.dataset.b; else o[row.dataset.b] = [+m[1], +m[2]]; });
  if (bad) { toast('Check the coordinates of ' + bad + ': use "latitude, longitude".', 'danger'); return; }
  const btn = $('#brSave'); busy(btn, true, 'Saving…');
  try { await api('saveBranchLocs', S.token, o); toast('Branch locations saved.', 'success'); loadBranchLocs(); } catch (e) { toast(e.message || 'Could not save.', 'danger'); }
  busy(btn, false);
});
const farGet = () => { const v = +localStorage.getItem('it_far'); return v > 0 ? v : 30; };
/** Distance part of the management report: from the records of the period that have a road distance. */
function mrDistRender() {
  const box = $('#mrDist'); if (!box) return;
  const rows = (S.rows || []).filter(r => r.fields && r.fields['Road km'] && !r.fields['Main record']), far = farGet();
  const withLoc = (S.rows || []).filter(r => !(r.fields && r.fields['Main record'])).length;
  let html = '<div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2"><div class="fw-bold"><i class="bi bi-signpost-2 me-1"></i>Distance from branch</div><div class="d-flex align-items-center gap-2"><span class="small text-muted">Far over</span><input class="form-control form-control-sm" id="mrFar" type="number" min="1" style="max-width:76px" value="' + far + '"><span class="small text-muted">km</span><button type="button" class="btn btn-soft btn-sm" id="mrCalc"><i class="bi bi-arrow-repeat me-1"></i>Calculate road distances</button></div></div>';
  if (!rows.length) html += '<div class="small text-muted">No road distance yet for this period (' + nfmt(withLoc) + ' records). Set the branch locations in the Staff tab, then tap Calculate.</div>';
  else {
    const km = r => +r.fields['Road km'] || 0, tot = rows.reduce((s, r) => s + km(r), 0), mx = rows.reduce((m, r) => Math.max(m, km(r)), 0), nf = rows.filter(r => km(r) > far).length, est = rows.filter(r => r.fields['Km est']).length;
    html += '<div class="kpi-row mb-2"><div class="kpi"><div class="k-l">Average</div><div class="k-v">' + (tot / rows.length).toFixed(1) + ' km</div><div class="k-s">' + nfmt(rows.length) + ' of ' + nfmt(withLoc) + ' records</div></div><div class="kpi"><div class="k-l">Longest</div><div class="k-v">' + mx.toFixed(1) + ' km</div><div class="k-s"> </div></div><div class="kpi"><div class="k-l">Far (over ' + far + ' km)</div><div class="k-v">' + nfmt(nf) + '</div><div class="k-s">records</div></div><div class="kpi"><div class="k-l">Total</div><div class="k-v">' + nfmt(Math.round(tot)) + ' km</div><div class="k-s">' + (est ? est + ' estimated (~)' : 'by road') + '</div></div></div>';
    const q = new Map(); rows.forEach(r => { const k = (r.branch && r.branch !== '(none)' ? r.branch + ' · ' : '') + r.user, o = q.get(k) || { n: 0, s: 0, f: 0 }; o.n++; o.s += km(r); if (km(r) > far) o.f++; q.set(k, o); });
    html += '<table class="table table-sm mb-0"><thead><tr><th>Branch / Staff</th><th class="text-end">Records</th><th class="text-end">Average km</th><th class="text-end">Total km</th><th class="text-end">Far</th></tr></thead><tbody>' + Array.from(q.entries()).sort((x, y) => y[1].s - x[1].s).slice(0, 30).map(([k, o]) => '<tr><td>' + esc(k) + '</td><td class="text-end">' + o.n + '</td><td class="text-end">' + (o.s / o.n).toFixed(1) + '</td><td class="text-end">' + Math.round(o.s) + '</td><td class="text-end">' + o.f + '</td></tr>').join('') + '</tbody></table>';
  }
  box.innerHTML = html;
}
document.addEventListener('change', e => { if (e.target && e.target.id === 'mrFar') { localStorage.setItem('it_far', String(Math.max(1, +e.target.value || 30))); mrDistRender(); } });
document.addEventListener('click', async e => {
  const b = e.target.closest('#mrCalc'); if (!b) return;
  busy(b, true, 'Measuring…'); let done = 0, noLoc = 0, guard = 0;
  try {
    for (;;) {
      const r = await api('calcDistance', S.token, { from: S.period.from || '', to: S.period.to || '' });
      done += r.done.length; noLoc = r.noLoc; toast('Measured ' + done + ' record(s)' + (r.left ? ', ' + r.left + ' more…' : '') + '.', 'info');
      if (!r.left || !r.done.length || ++guard > 30) break;
    }
    toast('Done: ' + done + ' record(s) measured' + (noLoc ? '. ' + noLoc + ' skipped (no GPS location or the branch has no location)' : '') + '.', 'success');
    await loadRecords();
  } catch (er) { toast(er.message || 'Could not measure.', 'danger'); }
  busy(b, false);
});
/* ---- Management report: records grouped by the Report group of each activity / sub category, with flexible export ---- */
/** The report group of a record: its sub category's group if it has one, else its activity's group, else "Other". */
function grpOf(type, sub, act) {
  const t = typeDef(type), s = t && sub ? (t.subs || []).find(x => x.n === sub) : null, a = t ? t.acts.find(x => x.n === act) : null;
  return (s && s.grp) || (a && a.grp) || 'Other';
}
/** Group names in the admin's catalog order, "Other" last. */
function grpNames() {
  const out = [];
  CATALOG.forEach(t => { (t.acts || []).forEach(a => { if (a.grp && !out.includes(a.grp)) out.push(a.grp); }); (t.subs || []).forEach(s => { if (s.grp && !out.includes(s.grp)) out.push(s.grp); }); });
  return out;
}
const grpRank = n => { const l = grpNames(), i = l.indexOf(n); return i < 0 ? 1e6 : i; };
function mrModel() {
  const m = new Map(); let total = 0;
  (S.agg || []).forEach(a => {
    const g = grpOf(a.type, a.sub, a.activity), e = m.get(g) || { g, n: 0, rows: [] };
    e.n += a.count; total += a.count; e.rows.push(a); m.set(g, e);
  });
  const list = Array.from(m.values()).sort((x, y) => grpRank(x.g) - grpRank(y.g) || (x.g < y.g ? -1 : 1));
  list.forEach(e => {
    const am = new Map(); e.rows.forEach(a => { const k = a.type + '|' + (a.sub || '') + '|' + a.activity; const o = am.get(k) || { type: a.type, sub: a.sub || '', activity: a.activity, n: 0 }; o.n += a.count; am.set(k, o); });
    e.acts = Array.from(am.values()).map(o => ({ label: o.activity, meta: shortName(o.type) + (o.sub ? ' · ' + o.sub : ''), n: o.n })).sort((x, y) => y.n - x.n || (x.label < y.label ? -1 : 1));
  });
  return { list, total };
}
/* ---- Reused photos (admin): follows the period filter ---- */
S.pr = S.pr || { key: '', rows: [], staff: '' };
async function prLoad() {
  const card = $('#prCard'); if (!card) return;
  if (!(S.user && S.user.role === 'Admin')) { show(card, false); return; }
  const f = S.period.from || '', t = S.period.to || '', key = f + '|' + t;
  if (S.pr.key !== key) {
    S.pr.key = key;
    try { const r = await api('getPhotoReuse', S.token, { from: f, to: t }); S.pr.rows = r.rows || []; S.pr.alert = r.alert || {}; $('#prChat').value = S.pr.alert.chat || ''; $('#prTopic').value = S.pr.alert.topic || ''; }
    catch (e) { S.pr.key = ''; show(card, false); return; }
  }
  prPaint();
}
function prPaint() {
  const card = $('#prCard'), rows = S.pr.rows || []; show(card, true);
  if (!rows.length) { $('#prSub').textContent = 'No reused photos in this period.'; $('#prStaff').innerHTML = ''; $('#prList').innerHTML = ''; return; }
  const cnt = new Map(); rows.forEach(r => cnt.set(r.staff, (cnt.get(r.staff) || 0) + 1));
  $('#prSub').textContent = rows.length + ' record' + (rows.length === 1 ? '' : 's') + ' with a photo used before' + (S.period.from ? ' · ' + fmtD(S.period.from) + ' to ' + fmtD(S.period.to) : '');
  $('#prStaff').innerHTML = '<button type="button" class="chip' + (S.pr.staff ? '' : ' active') + '" data-s="">All</button>' + Array.from(cnt.entries()).sort((a, b) => b[1] - a[1]).map(e => '<button type="button" class="chip' + (S.pr.staff === e[0] ? ' active' : '') + '" data-s="' + esc(e[0]) + '">' + esc(e[0]) + ' · ' + e[1] + '</button>').join('');
  $('#prList').innerHTML = rows.filter(r => !S.pr.staff || r.staff === S.pr.staff).map(r => '<div class="mr-l d-block' + (r.same ? ' text-muted' : '') + '" style="border-bottom:1px solid var(--bs-border-color,#eee);padding:6px 0"><div class="d-flex justify-content-between gap-2"><b>' + esc(r.merchant || '-') + '</b><span class="small text-muted nw">' + esc(fmtD(r.date)) + '</span></div><div class="small">' + esc(r.staff) + (r.branch ? ' · ' + esc(r.branch) : '') + ' · ' + esc(r.activity) + ' · ' + r.n + ' photo' + (r.n > 1 ? 's' : '') + '</div><div class="small text-muted">Same as ' + esc(r.oMerchant || '-') + ' · ' + esc(r.oStaff) + ' · ' + esc(fmtD(r.oDate)) + (r.same ? ' · same merchant' : '') + '</div></div>').join('');
}
$('#prSave').addEventListener('click', async e => { const b = e.currentTarget; busy(b, true, 'Saving…'); try { await api('savePhotoAlert', S.token, $('#prChat').value.trim(), $('#prTopic').value.trim()); toast('Saved. Reused-photo alerts go to this chat only.', 'success'); } catch (er) { toast(er.message || 'Could not save.', 'danger'); } busy(b, false); });
$('#prStaff').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.pr.staff = b.dataset.s; prPaint(); });
function mrRender() {
  const card = $('#mrCard'), on = isWide() && (S.agg || []).length > 0; show(card, on); if (!on) return;
  prLoad();
  const m = mrModel();
  $('#mrPeriod').textContent = (S.period.from ? 'Follows the period filter · ' + fmtD(S.period.from) + ' to ' + fmtD(S.period.to) + ' · ' : '') + nfmt(m.total) + ' record' + (m.total === 1 ? '' : 's');
  const by = (rows, k, empty) => { const q = new Map(); rows.forEach(a => { const l = String(a[k] || '') || empty; q.set(l, (q.get(l) || 0) + a.count); }); return Array.from(q.entries()).sort((x, y) => y[1] - x[1]).slice(0, 12); };
  const sect = (t, l) => l.length ? '<div class="mr-h">' + t + '</div>' + l.map(x => '<div class="mr-l"><span>' + esc(x[0]) + '</span><b>' + nfmt(x[1]) + '</b></div>').join('') : '';
  $('#mrCards').innerHTML = m.list.map(e => {
    const pct = m.total ? Math.round(e.n / m.total * 100) : 0;
    return '<details class="mr-c"><summary><div class="mr-t">' + esc(e.g) + '</div><div class="mr-n">' + nfmt(e.n) + ' <span class="small text-muted fw-normal">' + pct + '%</span></div><div class="mr-bar"><i style="width:' + Math.max(e.n ? 2 : 0, pct) + '%"></i></div>' +
      e.acts.map(o => '<div class="mr-l"><span>' + esc(o.label) + '<small class="d-block text-muted" style="font-size:.72rem;line-height:1.15">' + esc(o.meta) + '</small></span><b>' + nfmt(o.n) + '</b></div>').join('') + '</summary>' +
      sect('BY SUB CATEGORY', by(e.rows.filter(a => a.sub), 'sub', '')) + (isAdminOrMulti() ? sect('BY BRANCH', by(e.rows, 'branch', '(no branch)')) : '') + sect('BY STAFF', by(e.rows, 'user', '(none)')) + '</details>';
  }).join('');
  try { mrDistRender(); } catch (e) { console.error(e); }
}
/* --- export --- */
const MR_DEF_COLS = ['Report Group', 'Installed/Action Date', 'Category', 'Sub Category', 'Activity', 'Merchant Name', 'MID', 'TID', 'Staff'];
const MR_FMT = [['csv', 'CSV'], ['xlsx', 'Excel'], ['pdf', 'PDF']];
const mrTplGet = () => { try { const l = JSON.parse(localStorage.getItem('it_mrt_tpl') || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const mrTplPut = l => { try { localStorage.setItem('it_mrt_tpl', JSON.stringify(l.slice(0, 12))); } catch (e) {} };
S.mr = { groups: null, layout: 'sum', split: 'none', cols: MR_DEF_COLS.slice(), fmt: 'xlsx' };
const mrAllCols = () => [['Report Group', r => grpOf(r.type, r.sub, r.activity)]].concat(exportCols());
function mrPaint() {
  const m = mrModel(), names = m.list.map(e => e.g), R = S.mr;
  if (!R.groups) R.groups = names.slice(); R.groups = R.groups.filter(g => names.includes(g));
  const chip = (k, v, on, l) => '<button type="button" class="chip' + (on ? ' active' : '') + '" data-k="' + k + '" data-v="' + esc(v) + '">' + esc(l) + '</button>';
  $('#mrScope').textContent = 'Uses the period and filters of this page: ' + nfmt(m.total) + ' record' + (m.total === 1 ? '' : 's') + ' in ' + names.length + ' group' + (names.length === 1 ? '' : 's') + '.';
  $('#mrGroups').innerHTML = names.map(g => chip('g', g, R.groups.includes(g), g + ' (' + nfmt(m.list.find(e => e.g === g).n) + ')')).join('');
  $('#mrLayout').innerHTML = chip('l', 'sum', R.layout === 'sum', 'Summary per group') + chip('l', 'rec', R.layout === 'rec', 'Every record');
  $('#mrSplit').innerHTML = [['none', 'Nothing'], ['branch', 'Branch'], ['user', 'Staff']].map(x => chip('s', x[0], R.split === x[0], x[1])).join('');
  show($('#mrSplitW'), R.layout === 'sum'); show($('#mrColsW'), R.layout === 'rec');
  $('#mrCols').innerHTML = mrAllCols().map(c => chip('c', c[0], R.cols.includes(c[0]), c[0])).join('');
  $('#mrFmt').innerHTML = MR_FMT.map(x => chip('f', x[0], R.fmt === x[0], x[1])).join('');
  const tp = mrTplGet();
  $('#mrTpls').innerHTML = tp.length ? tp.map((t, i) => '<span class="chip" style="gap:6px"><span data-tpl="' + i + '" style="cursor:pointer">' + esc(t.name) + '</span><b data-tdel="' + i + '" style="cursor:pointer" title="Delete">×</b></span>').join('') : '<span class="small text-muted">None saved yet.</span>';
}
const mrModal = new bootstrap.Modal($('#mrModal'));
$('#mrExport').onclick = () => { S.mr.groups = null; mrPaint(); mrModal.show(); };
$('#mrModal').addEventListener('click', e => {
  const R = S.mr, t = e.target.closest('[data-tpl]'), d = e.target.closest('[data-tdel]');
  if (d) { const l = mrTplGet(); l.splice(+d.dataset.tdel, 1); mrTplPut(l); mrPaint(); return; }
  if (t) { const x = mrTplGet()[+t.dataset.tpl]; if (x) { R.groups = x.groups && x.groups.length ? x.groups : null; R.layout = x.layout === 'rec' ? 'rec' : 'sum'; R.split = ['branch', 'user'].includes(x.split) ? x.split : 'none'; R.cols = Array.isArray(x.cols) && x.cols.length ? x.cols : MR_DEF_COLS.slice(); R.fmt = MR_FMT.some(f => f[0] === x.fmt) ? x.fmt : 'xlsx'; mrPaint(); } return; }
  const b = e.target.closest('.chip[data-k]'); if (!b) return; const k = b.dataset.k, v = b.dataset.v;
  if (k === 'g') R.groups = R.groups.includes(v) ? R.groups.filter(x => x !== v) : R.groups.concat(v);
  else if (k === 'l') R.layout = v; else if (k === 's') R.split = v; else if (k === 'f') R.fmt = v;
  else if (k === 'c') R.cols = R.cols.includes(v) ? R.cols.filter(x => x !== v) : mrAllCols().map(c => c[0]).filter(n => n === v || R.cols.includes(n));
  mrPaint();
});
$('#mrTplSave').onclick = () => {
  const name = $('#mrTplName').value.trim().slice(0, 30); if (!name) { toast('Type a template name first.', 'warning'); return; }
  const R = S.mr, l = mrTplGet().filter(t => t.name !== name); l.unshift({ name, groups: R.groups, layout: R.layout, split: R.split, cols: R.cols, fmt: R.fmt });
  mrTplPut(l); $('#mrTplName').value = ''; mrPaint(); toast('Template saved.', 'success');
};
/** The sheets of the export: [{ name, rows, num: [column indexes that are numbers] }]. */
function mrSheets() {
  const R = S.mr, m = mrModel(), gs = m.list.filter(e => R.groups.includes(e.g));
  if (R.layout === 'rec') {
    const all = mrAllCols(), use = R.cols.map(n => all.find(c => c[0] === n)).filter(Boolean);
    if (!use.length) throw new Error('Pick at least one column.');
    return gs.map(e => ({ name: e.g, num: [], rows: [use.map(c => c[0])].concat(filtered().filter(r => grpOf(r.type, r.sub, r.activity) === e.g).map(r => use.map(c => c[1](r)))) })).filter(s => s.rows.length > 1);
  }
  const sp = R.split, head = ['Report Group', 'Activity'].concat(sp === 'branch' ? ['Branch'] : sp === 'user' ? ['Staff'] : [], ['Records', '% of group']), rows = [head];
  gs.forEach(e => {
    const q = new Map(); e.rows.forEach(a => { const k = a.activity + '\u0001' + (sp === 'none' ? '' : (a[sp] || (sp === 'branch' ? '(no branch)' : '(none)'))); q.set(k, (q.get(k) || 0) + a.count); });
    Array.from(q.entries()).sort((x, y) => y[1] - x[1]).forEach(([k, n]) => { const p = k.split('\u0001'); rows.push([e.g, p[0]].concat(sp === 'none' ? [] : [p[1]], [n, e.n ? Math.round(n / e.n * 1000) / 10 + '%' : ''])); });
    rows.push([e.g + ' total', ''].concat(sp === 'none' ? [] : [''], [e.n, '100%']));
  });
  if (rows.length < 2) return [];
  const tot = gs.reduce((s, e) => s + e.n, 0); rows.push(['All groups', ''].concat(sp === 'none' ? [] : [''], [tot, '']));
  return [{ name: 'Summary', num: [head.length - 2], rows }];
}
/* a small .xlsx writer: stored (uncompressed) zip, inline strings */
const CRC_T = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cd = []; let off = 0;
  files.forEach(f => {
    const nm = enc.encode(f.name), d = enc.encode(f.data), crc = crc32(d), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cd.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + d.length;
  });
  const cdLen = cd.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdLen, true); e.setUint32(16, off, true);
  return new Blob(parts.concat(cd, [new Uint8Array(e.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xe = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const colL = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
function xlsxBlob(sheets) {
  const names = []; sheets = sheets.map(s => { let n = s.name.replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Sheet'; while (names.some(x => x.toLowerCase() === n.toLowerCase())) n = n.slice(0, 28) + '~' + names.length; names.push(n); return Object.assign({}, s, { name: n }); });
  const ws = s => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="' + (s.rows[0].length) + '" width="22" customWidth="1"/></cols><sheetData>' +
    s.rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => { const ref = colL(ci) + (ri + 1), isN = ri > 0 && (s.num || []).includes(ci) && v !== '' && !isNaN(v); return isN ? '<c r="' + ref + '"><v>' + Number(v) + '</v></c>' : '<c r="' + ref + '" t="inlineStr"' + (ri === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xe(v) + '</t></is></c>'; }).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + xe(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' }
  ].concat(sheets.map((s, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: ws(s) })));
  return zipStore(files);
}
function mrDownload(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
$('#mrGo').onclick = () => {
  const R = S.mr;
  try {
    if (!R.groups.length) { toast('Pick at least one group.', 'warning'); return; }
    const sheets = mrSheets(); if (!sheets.length) { toast('Nothing to export for these groups.', 'warning'); return; }
    const base = 'report_' + ymd(new Date());
    if (R.fmt === 'xlsx') mrDownload(xlsxBlob(sheets), base + '.xlsx');
    else if (R.fmt === 'csv') {
      const cell = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
      const lines = []; sheets.forEach((s, i) => { s.rows.forEach((r, ri) => { if (i && !ri && R.layout === 'rec') return; lines.push(r.map(cell).join(',')); }); });
      if (R.layout === 'rec') lines.unshift(lines.shift());      // one header, every group's records below it
      mrDownload(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), base + '.csv');
    } else {
      const per = S.period.from ? fmtD(S.period.from) + ' to ' + fmtD(S.period.to) : '';
      const html = '<!doctype html><html><head><meta charset="utf-8"><title>Management report</title><style>body{font:12px Arial,sans-serif;margin:18px;color:#111}h1{font-size:18px;margin:0}h2{font-size:14px;margin:18px 0 6px}p{margin:2px 0 10px;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;font-size:11px}th{background:#eee}tr{page-break-inside:avoid}</style></head><body><h1>Management report</h1><p>' + esc(per) + (per ? ' · ' : '') + esc(whoText()) + '</p>' +
        sheets.map(s => (R.layout === 'rec' ? '<h2>' + esc(s.name) + '</h2>' : '') + '<table><thead><tr>' + s.rows[0].map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' + s.rows.slice(1).map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>').join('') + '</body></html>';
      const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; document.body.appendChild(fr);
      fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
      setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { toast('Could not open the print view.', 'danger'); } setTimeout(() => fr.remove(), 60000); }, 300);
      toast('Choose "Save as PDF" in the print window.', 'success'); mrModal.hide(); return;
    }
    toast('Report exported.', 'success'); mrModal.hide();
  } catch (e) { toast(e.message || 'Could not export.', 'danger'); }
};
function chartTitle() {
  const m = S.chartModel, admin = isWide();
  const what = { act: 'activity', sub: 'sub category', cat: 'category', cs: 'category and sub category', grp: 'report group' }[m.g];
  const parts = [];
  if (S.period.from) parts.push(fmtD(S.period.from) + ' to ' + fmtD(S.period.to));
  if (admin && S.branchOff.size) parts.push('branches: ' + S.branches.filter(b => !S.branchOff.has(b)).join(', '));
  if ($('#fType').value) parts.push($('#fType').value);
  if ($('#fSub').value) parts.push($('#fSub').value === SUB_NONE ? 'no sub category' : $('#fSub').value);
  if ($('#fActivity').value) parts.push($('#fActivity').value);
  return (admin ? 'Records by ' : 'My records by ') + what + (m.view === 'staff' ? ' and staff' : '') + ' — ' + parts.join(' · ');
}
async function saveChartPng() {
  const m = S.chartModel;
  if (!m || !m.total) { toast('Nothing to save.', 'warning'); return; }
  const btn = $('#chartSaveBtn'); busy(btn, true, 'Saving…');
  try {
    const cv = document.createElement('canvas');          // always light, with a white background, so it reads anywhere
    cv.width = Math.max(900, m.labels.length * (m.datasets.length > 1 ? m.datasets.length * 40 : 56) + 140); cv.height = 560;
    const ch = buildChart(cv, m, { dark: false, exporting: true, title: chartTitle(), footer: whoText() });
    await new Promise(res => requestAnimationFrame(res));
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    ch.destroy();
    const name = 'dashboard_' + ymd(new Date()) + '.png';
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {      // phones: share sheet -> "Save Image"
      try { await navigator.share({ files: [file], title: 'Dashboard' }); busy(btn, false); return; }
      catch (e) { if (e && e.name === 'AbortError') { busy(btn, false); return; } }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast('Picture saved.', 'success');
  } catch (e) { toast('Could not save the picture.', 'danger'); }
  busy(btn, false);
}
$('#chartSaveBtn').addEventListener('click', saveChartPng);

['#fFrom', '#fTo'].forEach(x => $(x).addEventListener('change', loadRecords));
slicer('slPeriod', 'fPeriod', PERIODS); fillTypeSlicer(); fillSubFilter(); fillActivityFilter();
bindSlicer('slUser', 'fUser', loadRecords);
bindSlicer('slPeriod', 'fPeriod', () => { const c = $('#fPeriod').value === 'custom'; show($('#fCustomWrap'), c); if (!c) loadRecords(); });
bindSlicer('slType', 'fType', () => { fillSubFilter(); fillActivityFilter(); loadRecords(); });
bindSlicer('slSub', 'fSub', () => { fillActivityFilter(); loadRecords(); });
bindSlicer('slActivity', 'fActivity', loadRecords);
$('#fSearch').addEventListener('input', () => { clearTimeout(recTimer); recTimer = setTimeout(renderRows, 150); });

/** Header + rows of the records currently shown (same for CSV and Copy). */
const EXPORT_COLS = [      // the same order as the sheet's columns
  ['Stamp', r => r.stamp], ['Timestamp', r => fmtTs(r.ts)], ['Staff', r => r.user], ['Category', r => r.type], ['Sub Category', r => r.sub], ['Activity', r => r.activity],
  ['Installed/Action Date', r => fmtD(r.date || r.ts)], ['Merchant Name', r => r.merchant], ['Business Name', r => r.business], ['Business Type', r => r.btype], ['Product Type', r => r.ptype],
  ['MID', r => r.mid], ['TID', r => r.tid], ['Phone', r => r.phone], ['Tag', r => r.tag], ['Location', r => r.loc], ['Province', r => r.province], ['District', r => r.commune], ['Zone/Area', r => r.zone],
  ['Business Hours', r => r.hours], ['Group Name', r => r.group], ['Serial No', r => r.serial], ['Old S/N', r => r.oldSn], ['New S/N', r => r.newSn],
  ['Photos', r => r.photos], ['Remarks', r => r.remarks], ['SIM', r => r.sim], ['POS Standee', r => r.standee]
];
/** The export columns plus one column per added field (the same names as the sheet's headers). */
const exportCols = () => { const seen = [], names = []; filtered().forEach(r => Object.keys(r.fields || {}).forEach(k => { if (!seen.includes(k.toLowerCase())) { seen.push(k.toLowerCase()); names.push(k); } })); return EXPORT_COLS.concat(names.map(n => [n, r => (r.fields || {})[n] || ''])); };
/** The important columns for a KPI update, in this order. */
const KPI_COLS = ['Category', 'Sub Category', 'Activity', 'MID', 'Merchant Name', 'Installed/Action Date'];
/** Position of a record's category + activity in the admin's list (unknown ones go last). */
function activityRank(r) {
  let n = 0;
  for (const t of CATALOG) {
    if (t.name === r.type) { const i = t.acts.findIndex(a => a.n === r.activity); return n + (i < 0 ? t.acts.length : i); }
    n += t.acts.length + 1;
  }
  return 1e6;
}
/** KPI rows: the important columns only, in the admin's category / activity order, then by date and time within each activity. */
function kpiTable() {
  const use = KPI_COLS.map(n => EXPORT_COLS.find(c => c[0] === n));
  const rows = filtered().slice().sort((a, b) => (activityRank(a) - activityRank(b)) || String(a.date || a.ts).localeCompare(String(b.date || b.ts)) || a.ts.localeCompare(b.ts));
  return [use.map(c => c[0])].concat(rows.map(r => use.map(c => c[1](r))));
}
/** Header + rows of the records currently shown (same for CSV and Copy). cols = column names to keep (default: all). */
function exportTable(cols) {
  const all = exportCols(), use = cols ? cols.map(n => all.find(c => c[0] === n)).filter(Boolean) : all;
  return [use.map(c => c[0])].concat(filtered().map(r => use.map(c => c[1](r))));
}
$('#csvBtn').addEventListener('click', () => {
  const lines = exportTable();
  if (lines.length < 2) { toast('Nothing to export.', 'warning'); return; }
  const cell = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const csv = '﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'activities_' + ymd(new Date()) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
});
/** Copy: tab-separated, so it pastes straight into Google Sheets / Excel as columns. */
async function copyText(text) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) {}
  const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove(); return ok;
}
async function copyReport(cols, what, table) {
  const lines = table || exportTable(cols);
  if (lines.length < 2) { toast('Nothing to copy.', 'warning'); return; }
  const cell = v => { v = String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim(); return /^[=+\-@]/.test(v) ? "'" + v : v; };
  const ok = await copyText(lines.map(l => l.map(cell).join('\t')).join('\n'));
  toast(ok ? 'Copied ' + (lines.length - 1) + ' record(s)' + (what ? ' (' + what + ')' : '') + '. Paste into Google Sheets or Excel.' : 'Could not copy. Use the CSV button instead.', ok ? 'success' : 'warning');
}
/** KPI as a text table for a Telegram message: aligned columns inside a ``` block (monospace), split in parts that fit the 4096-character limit. */
function kpiTelegramParts(table) {
  const heads = ['Category', 'Sub', 'Activity', 'MID', 'Merchant', 'Date'], cap = [30, 30, 30, 30, 30, 11];
  const len = s => Array.from(s).length, clean = (v, n) => { const a = Array.from(String(v == null ? '' : v).replace(/[`\t\r\n]+/g, ' ').trim()); return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
  const rows = table.slice(1).map(r => r.map((v, i) => clean(v, cap[i])));
  const w = heads.map((hd, i) => Math.max(len(hd), ...rows.map(r => len(r[i]))));
  const pad = (s, n) => s + ' '.repeat(Math.max(0, n - len(s)));
  const line = r => r.map((v, i) => pad(v, w[i])).join(' | ').replace(/\s+$/, '');
  const head = [line(heads), w.map(n => '-'.repeat(n)).join('-+-')];
  const parts = []; let cur = [];
  const used = () => cur.length ? head.concat(cur).join('\n').length : 0;
  rows.forEach(r => { const l = line(r); if (cur.length && used() + l.length + 1 > 3600) { parts.push(cur); cur = []; } cur.push(l); });
  if (cur.length) parts.push(cur);
  const per = S.period.from ? fmtD(S.period.from) + ' to ' + fmtD(S.period.to) : '';
  return parts.map((p, i) => 'KPI' + (per ? ' ' + per : '') + ' · ' + rows.length + ' record' + (rows.length > 1 ? 's' : '') + (parts.length > 1 ? ' · part ' + (i + 1) + '/' + parts.length : '') + '\n```\n' + head.concat(p).join('\n') + '\n```');
}

/* ============================ Users (admin) ============================ */
const userModal = new bootstrap.Modal($('#userModal'));

/** "Android 14 · Chrome 130 · SM-A546E": what the sign-in log shows (the model only when the browser shares it). */
async function deviceInfo() {
  try {
    const ua = navigator.userAgent || '', d = navigator.userAgentData; let model = '', pv = '';
    if (d && d.getHighEntropyValues) { try { const h = await d.getHighEntropyValues(['model', 'platformVersion']); model = h.model || ''; pv = String(h.platformVersion || '').split('.')[0]; } catch (e) {} }
    let os = /Android\s([\d.]+)/.exec(ua); os = os ? 'Android ' + os[1].split('.')[0] : /iPhone|iPad/.test(ua) ? (/iPad/.test(ua) ? 'iPad' : 'iPhone') + ' iOS ' + ((/OS (\d+)/.exec(ua) || [])[1] || '') : /Windows/.test(ua) ? 'Windows' + (pv ? (+pv >= 13 ? ' 11' : ' 10') : '') : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    const br = /Edg\/(\d+)/.exec(ua) ? 'Edge ' + RegExp.$1 : /OPR\/(\d+)/.exec(ua) ? 'Opera ' + RegExp.$1 : /SamsungBrowser\/(\d+)/.exec(ua) ? 'Samsung Browser ' + RegExp.$1 : /(?:Chrome|CriOS)\/(\d+)/.exec(ua) ? 'Chrome ' + RegExp.$1 : /Firefox\/(\d+)/.exec(ua) ? 'Firefox ' + RegExp.$1 : /Version\/(\d+).*Safari/.exec(ua) ? 'Safari ' + RegExp.$1 : '';
    const app = (($('#appVer') || {}).textContent || '').trim();
    return [os, br, model, app ? 'app ' + app : ''].filter(Boolean).join(' · ').slice(0, 150);
  } catch (e) { return ''; }
}
/* ---- Sign-in log (admin only) ---- */
S.signLog = []; S.signF = 'all';
async function loadSignLog() {
  const card = $('#signCard'); show(card, !!(S.user && S.user.role === 'Admin')); if (!S.user || S.user.role !== 'Admin') return;
  $('#signList').innerHTML = '<div class="empty"><span class="spinner-border spinner-border-sm"></span></div>';
  api('getActiveNow', S.token).then(l => { $('#signActive').innerHTML = '<div class="form-label mb-1">Active now <span class="pill">' + l.length + '</span></div>' + (l.length ? '<div class="chips">' + l.map(x => '<span class="chip" style="cursor:default" title="' + esc(x.role + (x.branch ? ' · ' + x.branch : '')) + '"><i class="bi bi-circle-fill text-success me-1" style="font-size:.5rem"></i>' + esc(x.name) + (x.secs > 60 ? ' <span class="text-muted">· ' + Math.round(x.secs / 60) + ' min</span>' : '') + '</span>').join('') + '</div>' : '<div class="small text-muted">No one else is using the app right now.</div>'); }).catch(() => {});
  try { S.signLog = await api('getSignInLog', S.token); renderSignLog(); } catch (e) { $('#signList').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; }
}
function renderSignLog() {
  const q = ($('#signQ').value || '').trim().toLowerCase(), today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const rows = S.signLog.filter(r => (S.signF === 'all' || (S.signF === 'today' ? r.time.slice(0, 10) === today : r.event === S.signF)) && (!q || (r.name + ' ' + r.id + ' ' + r.dev + ' ' + r.detail).toLowerCase().includes(q))).slice(0, 200);
  $('#signList').innerHTML = rows.map(r => '<div class="rv-item"><div class="d-flex justify-content-between align-items-center gap-2"><b>' + esc(r.name || r.id || '?') + (r.name && r.id ? ' <span class="pill">' + esc(r.id) + '</span>' : '') + '</b><span class="badge ' + (r.event === 'Failed' ? 'text-bg-danger' : 'text-bg-success') + '">' + esc(r.event) + '</span></div><div class="small text-muted">' + esc(r.time) + '</div><div class="small">' + esc(r.dev || 'Unknown device') + (r.detail ? ' · ' + esc(r.detail) : '') + '</div></div>').join('') || '<div class="empty">Nothing found</div>';
}
$('#signQ').addEventListener('input', renderSignLog);
$('#signReload').addEventListener('click', loadSignLog);
$('#signChips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.signF = b.dataset.f; $$('#signChips .chip').forEach(x => x.classList.toggle('active', x === b)); renderSignLog(); });
async function loadUsers() {
  $('#userList').innerHTML = '<div class="empty"><span class="spinner-border spinner-border-sm"></span></div>';
  loadTelegram(); loadSignLog(); loadBranchLocs();
  api('getAccessCfg', S.token).then(c => { S.acc = c; renderAccCfg(); if (S.users) renderUsers(S.users); }).catch(() => {});
  try { renderUsers(await api('listUsers', S.token)); } catch (e) { toast(e.message, 'danger'); }
}
/** Access control: switch + number of days; deactivated people and the ones close to it show in the list. */
function renderAccCfg() {
  const c = S.acc || { on: false, days: 30 };
  $('#accCfg').innerHTML = '<div class="d-flex align-items-center gap-2 flex-wrap p-2" style="border:1px solid var(--line,#e3e6f2);border-radius:12px"><div class="form-check form-switch m-0"><input class="form-check-input" type="checkbox" role="switch" id="accOn"' + (c.on ? ' checked' : '') + '><label class="form-check-label small fw-semibold" for="accOn">Auto-deactivate after</label></div><input type="number" min="7" max="365" class="form-control form-control-sm" id="accDays" style="width:72px" value="' + c.days + '"><span class="small">days without a sign-in</span><span class="small text-muted w-100">Staff and supervisors only; admins are never deactivated. Checked once a day at a sign-in. Activating a person restarts the days.</span></div>';
}
async function accSave() {
  const on = $('#accOn').checked, days = +$('#accDays').value;
  try { const r = await api('saveAccessCfg', S.token, { on, days }); S.acc = { on: r.on, days: r.days }; renderAccCfg(); toast(r.deactivated && r.deactivated.length ? r.deactivated.length + ' deactivated: ' + r.deactivated.join(', ') : 'Access control saved.', 'success'); renderUsers(await api('listUsers', S.token)); }
  catch (e) { toast(e.message, 'danger'); }
}
$('#accCfg').addEventListener('change', accSave);
function accRow(u, i) {
  if (S.user && u.username.toLowerCase() === S.user.username.toLowerCase()) return '';      // nobody deactivates their own account
  const off = u.status === 'Inactive', c = S.acc || {}, today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  let left = null; if (!off && c.on && u.role !== 'Admin' && u.lastLogin) left = c.days - Math.round((Date.parse(today) - Date.parse(u.lastLogin)) / 864e5);
  const tag = off ? '<span class="pill" style="background:#fde8e8;color:#b42318">Inactive</span>' : left != null && left <= 10 ? '<span class="pill" style="background:#fff3e0;color:#c26a00">' + Math.max(0, left) + ' day' + (left === 1 ? '' : 's') + ' left</span>' : '';
  return (tag ? '<span class="me-1">' + tag + '</span>' : '') + '<button class="btn btn-sm ' + (off ? 'btn-primary' : 'btn-soft') + '" data-st="' + i + '" title="' + (off ? 'Activate' : 'Deactivate') + '">' + (off ? 'Activate' : 'Deactivate') + '</button>';
}
function renderUsers(list) {
  S.users = list;
  $('#userList').innerHTML = list.map((u, i) =>
    '<div class="user-row"><div class="avatar">' + esc(u.username.charAt(0).toUpperCase()) + '</div>' +
    '<div class="flex-grow-1"><div class="fw-semibold">' + esc(u.username) + (u.staffId ? ' <span class="pill">' + esc(u.staffId) + '</span>' : ' <span class="pill" style="background:#fde8e8;color:#b42318">no Staff ID</span>') + (u.branch ? ' <span class="pill">' + esc(u.branch) + '</span>' : '') + '</div>' +
    '<small class="text-muted">' + esc(roleName(u.role)) + (u.lastLogin ? ' · Last login ' + esc(fmtD(u.lastLogin)) : ' · Never signed in') + (u.groupId ? ' · Group ' + esc(u.groupId) : '') + (u.topicId ? ' · Topic ' + esc(u.topicId) : '') + (u.maxEdits != null || u.editDays != null ? ' · Edits ' + (u.maxEdits != null ? (u.maxEdits === 0 ? 'off' : u.maxEdits + '×') : 'default') + (u.editDays != null ? ', ' + u.editDays + ' day' + (u.editDays === 1 ? '' : 's') : '') : '') + '</small></div>' +
    accRow(u, i) +
    '<button class="btn btn-soft btn-sm" data-edit="' + i + '"><i class="bi bi-pencil"></i></button>' +
    '<button class="btn btn-outline-danger btn-sm border-0" data-del="' + i + '"><i class="bi bi-trash3"></i></button></div>'
  ).join('') || '<div class="empty">No users</div>';
}
$('#userList').addEventListener('click', async e => {
  const st = e.target.closest('[data-st]');
  if (st) { const u = S.users[+st.dataset.st], to = u.status === 'Inactive' ? 'Active' : 'Inactive'; if (to === 'Inactive' && !confirm('Deactivate "' + u.username + '"? They are signed out at once and cannot sign in until you activate them.')) return; try { renderUsers(await api('setUserStatus', S.token, u.username, to)); toast(u.username + (to === 'Active' ? ' activated.' : ' deactivated.'), 'success'); } catch (ex) { toast(ex.message, 'danger'); } return; }
  const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (ed) openUser(S.users[+ed.dataset.edit]);
  if (del) {
    const u = S.users[+del.dataset.del];
    if (!confirm('Delete staff "' + u.username + '"?')) return;
    try { renderUsers(await api('deleteUser', S.token, u.username)); toast('Staff deleted', 'success'); }
    catch (ex) { toast(ex.message, 'danger'); }
  }
});
function openUser(u) {
  show($('#userError'), false);
  $('#userModalTitle').textContent = u ? 'Edit staff' : 'Add staff';
  $('#uOriginal').value = u ? u.username : '';
  $('#uName').value = u ? u.username : ''; $('#uStaffId').value = u ? (u.staffId || '') : ''; $('#uBranch').value = u ? (u.branch || '') : '';
  $('#uPin').value = '';
  $('#uPinHint').textContent = u ? '(leave blank to keep current)' : '(4–12 digits)';
  $('#uRole').value = u ? u.role : 'User';
  $('#uTopic').value = u ? u.topicId : '';
  $('#uGroup').value = u ? (u.groupId || '') : ''; $('#uTg').value = u ? (u.tgUser || '') : '';
  $('#uMaxEdits').value = u && u.maxEdits != null ? u.maxEdits : ''; $('#uEditDays').value = u && u.editDays != null ? u.editDays : '';
  { const cu = !!(u && u.tabsSet); S.uTabs = { custom: cu, set: new Set(cu ? u.tabsSet.split(',') : tabDefaults($('#uRole').value)) }; paintUTabs(); }
  userModal.show();
}
$('#addUserBtn').addEventListener('click', () => openUser(null));
$('#userForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#userSaveBtn'), err = $('#userError');
  show(err, false); busy(btn, true, 'Saving…');
  try {
    const list = await api('saveUser', S.token, {
      original: $('#uOriginal').value, username: $('#uName').value, staffId: $('#uStaffId').value.trim(), branch: $('#uBranch').value.trim(), pin: $('#uPin').value,
      role: $('#uRole').value, tabsSet: $('#uRole').value !== 'Admin' && S.uTabs.custom ? ['new'].concat(Array.from(S.uTabs.set).filter(k => k !== 'new')).join(',') : '', topicId: $('#uTopic').value, groupId: $('#uGroup').value.trim(), tgUser: $('#uTg').value.trim(), maxEdits: $('#uMaxEdits').value.trim(), editDays: $('#uEditDays').value.trim()
    });
    renderUsers(list); userModal.hide(); toast('Staff saved', 'success');
  } catch (ex) { err.textContent = ex.message; show(err, true); }
  busy(btn, false);
});


/* ============================ Telegram settings (admin) ============================ */
function tgMsg(text, ok) {
  const el = $('#tgMsg'); el.textContent = text; el.className = 'small mb-3 ' + (ok ? 'text-success' : 'text-danger');
}
function renderTg(st) {
  $('#tgStatus').textContent = st.configured ? 'Connected' : 'Not configured';
  $('#tgTokenHint').textContent = st.tokenHint ? 'Saved: ' + st.tokenHint + ' (leave blank to keep)' : 'Not saved yet.';
  $('#tgChat').value = st.chatId || '';
  $('#tgToken').value = '';
}
async function loadTelegram() {
  try { renderTg(await api('getTelegramStatus', S.token)); } catch (e) { $('#tgStatus').textContent = 'Error'; }
}
$('#tgForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#tgSave'); busy(btn, true, 'Saving…');
  try {
    renderTg(await api('saveTelegramConfig', S.token, { botToken: $('#tgToken').value, chatId: $('#tgChat').value }));
    tgMsg('Saved. Tap "Send test" to check it.', true);
  } catch (ex) { tgMsg(ex.message, false); }
  busy(btn, false);
});
$('#tgTest').addEventListener('click', async () => {
  const btn = $('#tgTest'); busy(btn, true, 'Sending…');
  try { await api('sendTelegramTest', S.token); tgMsg('Test message sent. Check your Telegram group.', true); }
  catch (ex) { tgMsg(ex.message, false); }
  busy(btn, false);
});

/* ============================ Telegram alert message (admin) ============================ */
let tplDefault = '';
function tplNote(text, ok) { const m = $('#tplMsg'); m.textContent = text; m.className = 'small mt-2 ' + (ok ? 'text-success' : 'text-danger'); }
async function tplPreview() {
  try { $('#tplPreview').innerHTML = await api('previewTelegramTemplate', S.token, $('#tplText').value); show($('#tplMsg'), false); }
  catch (e) { tplNote(e.message, false); }
}
async function loadTemplate() {
  try {
    const t = await api('getTelegramTemplate', S.token);
    S.tgPlaceholders = t.placeholders; S.tgFieldLabels = t.fieldLabels || {}; tplDefault = t.defaultTemplate; $('#tplText').value = t.template;
    $('#tplStatus').textContent = t.isDefault ? 'Default' : 'Custom';
    $('#tplChips').innerHTML = t.placeholders.map(k => '<button type="button" class="chip" data-k="' + esc(k) + '"' + (S.tgFieldLabels[k] ? ' title="Field: ' + esc(S.tgFieldLabels[k]) + '"' : '') + '>{' + esc(k) + '}</button>').join('');
    tplPreview(); loadLabels(); loadIdFormat(); loadCc(); loadQk();
  } catch (e) { tplNote(e.message, false); }
}
$('#tplChips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const ta = $('#tplText'), at = ta.selectionStart == null ? ta.value.length : ta.selectionStart, txt = '{' + b.dataset.k + '}';
  ta.value = ta.value.slice(0, at) + txt + ta.value.slice(ta.selectionEnd == null ? at : ta.selectionEnd);
  ta.focus(); ta.selectionStart = ta.selectionEnd = at + txt.length; tplPreview();
});
let tplTimer; $('#tplText').addEventListener('input', () => { clearTimeout(tplTimer); tplTimer = setTimeout(tplPreview, 400); });
$('#tplPreviewBtn').addEventListener('click', tplPreview);
async function tplSaveWith(text, okMsg) {
  const btn = $('#tplSave'); busy(btn, true, 'Saving…');
  try { const t = await api('saveTelegramTemplate', S.token, text); $('#tplText').value = t.template; $('#tplStatus').textContent = t.isDefault ? 'Default' : 'Custom'; tplNote(okMsg, true); tplPreview(); }
  catch (e) { tplNote(e.message, false); }
  busy(btn, false);
}
$('#tplSave').addEventListener('click', () => tplSaveWith($('#tplText').value, 'Saved. New alerts use this layout.'));
$('#tplReset').addEventListener('click', () => tplSaveWith('', 'Back to the default layout.'));
$('#tplSend').addEventListener('click', async () => {
  const btn = $('#tplSend'); busy(btn, true, 'Sending…');
  try { await api('sendTelegramSample', S.token); tplNote('Sample sent to the group (using the saved layout).', true); }
  catch (e) { tplNote(e.message, false); }
  busy(btn, false);
});

/* ============================ Edit rules (admin) ============================ */
function paintRules() { const g = S.gRules || { enabled: true, max: 3, days: 1 }; $('#ruleOn').checked = !!g.enabled; $('#ruleMax').value = g.max; $('#ruleDays').value = g.days; }
$('#ruleSave').addEventListener('click', async () => {
  const btn = $('#ruleSave'), msg = $('#ruleMsg'); busy(btn, true, 'Saving…'); msg.textContent = '';
  try {
    S.gRules = await api('saveEditRules', S.token, { enabled: $('#ruleOn').checked, max: +$('#ruleMax').value, days: +$('#ruleDays').value });
    paintRules(); msg.className = 'small text-success'; msg.textContent = 'Saved.'; loadLast();
  } catch (e) { msg.className = 'small text-danger'; msg.textContent = e.message; }
  busy(btn, false);
});

/* ============================ Categories editor (admin) ============================ */
const catModal = new bootstrap.Modal($('#catModal'));
let catDraft = [], catSeq = 0;
/** Layout of a field on the form: 'h' (in a row) or 'v' (one under the other). Tick boxes were always listed one per line; the rest were in a row. */
const cfDir = f => f.dir === 'v' || f.dir === 'h' ? f.dir : (f.kind === 'check' ? 'v' : 'h');
/** "Icon per value" boxes of a field: Yes / No for a toggle, each listed value for a drop-down / option / tick-box field. */
const vicHtml = f => { const keys = f.kind === 'toggle' ? ['Yes', 'No'] : (f.opts || []); return keys.length ? '<span class="small text-muted">Telegram icon per value</span><div class="vic-row">' + keys.map(k => '<label class="vic-i"><input class="form-control form-control-sm cf-vic ic-in" maxlength="4" data-v="' + esc(k) + '" placeholder="–" value="' + esc((f.vic || {})[k] || '') + '"><span>' + esc(k) + '</span></label>').join('') + '</div>' : ''; };
const CF_KINDS = [['text', 'Text'], ['number', 'Number'], ['phone', 'Phone'], ['serial', 'S/N (scan)'], ['date', 'Date'], ['select', 'Drop-down'], ['radio', 'Option buttons'], ['check', 'Check boxes'], ['spin', 'Spin number'], ['toggle', 'Toggle (Yes / No)'], ['scan', 'Document scanner'], ['info', 'Info label (not saved)']];
/** One row per box: Off / Optional / Must (red). */
function fieldRows(a) {
  return '<details class="mt-2 a-fields"><summary class="small fw-semibold" style="cursor:pointer">Boxes to fill <span class="text-muted fw-normal">(' + FIELD_KEYS.filter(k => lvl(a, k) > 0).map(k => FIELD_NAMES[k] + (lvl(a, k) === 2 ? '*' : '')).join(', ') + ')</span></summary>' +
    FIELD_KEYS.map(k => '<div class="fl-row" data-k="' + k + '"><span>' + FIELD_NAMES[k] + '</span><span class="fl-seg">' +
      (YN_KEYS.includes(k) ? [[0, 'Off'], [1, 'Show toggle']] : [[0, 'Off'], [1, 'Optional'], [2, 'Must']]).map(p => '<button type="button" class="a-lv' + (lvl(a, k) === p[0] ? ' active' : '') + '" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + '</span></div>').join('') + '</details>';
}
/** Box rules of a sub category: each box can Follow the activity, or be forced Off / Optional / Must while this sub category is used. */
function subRules(s, si) {
  const n = Object.keys(s.f || {}).length + (s.minPh ? 1 : 0);
  return '<details class="mb-2 ms-2 s-rules" data-sr="' + si + '"><summary class="small text-muted" style="cursor:pointer">Box rules for ' + esc(s.n) + ' <span class="s-count">(' + (n ? n + ' rule' + (n > 1 ? 's' : '') : 'follow each activity') + ')</span></summary>' +
    '<div class="small text-muted mb-1">Pick Must, Optional or Off to override the activity while this sub category is used. Follow keeps the activity\'s own setting.</div>' +
    FIELD_KEYS.map(k => '<div class="fl-row" data-k="' + k + '"><span>' + FIELD_NAMES[k] + '</span><span class="fl-seg">' +
      (YN_KEYS.includes(k) ? [['', 'Follow'], [0, 'Off'], [1, 'Show toggle']] : [['', 'Follow'], [0, 'Off'], [1, 'Optional'], [2, 'Must']]).map(p => '<button type="button" class="s-lv' + (((s.f || {})[k] === undefined ? '' : (s.f || {})[k]) === p[0] ? ' active' : '') + '" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + '</span></div>').join('') +
    '<div class="d-flex align-items-center gap-2 mt-2"><span class="small">Minimum photos / videos</span><input type="number" min="0" max="' + MAX_PHOTOS + '" class="form-control form-control-sm s-minph" style="max-width:80px" value="' + (s.minPh || 0) + '"><span class="small text-muted">0 = follow the activity</span></div></details>';
}
function renderCatSummary() {
  $('#catSummary').innerHTML = CATALOG.map(t => '<div class="mb-1"><b>' + esc(t.name) + '</b> <span class="text-muted">(' + esc(t.code) + ')</span>: ' + t.acts.map(a => esc(a.n) + (a.custom && a.custom.length ? ' <span class="text-muted">(+' + a.custom.length + ')</span>' : '')).join(', ') + '</div>').join('');
}
/* ---- Categories & activities editor: three columns (categories | activities | the selected activity), like the desktop design ---- */
let catSel = { ti: 0, ai: 0, view: 'act' };
const ceFieldRows = a => FIELD_KEYS.map(k => '<div class="fl-row" data-k="' + k + '"><span>' + FIELD_NAMES[k] + '</span><span class="fl-seg">' +
  (YN_KEYS.includes(k) ? [[0, 'Off'], [1, 'Show toggle']] : [[0, 'Off'], [1, 'Optional'], [2, 'Must']]).map(p => '<button type="button" class="a-lv' + (lvl(a, k) === p[0] ? ' active' : '') + (lvl(a, k) === p[0] && p[0] === 2 ? ' must' : '') + '" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + '</span></div>').join('');
const ceOrder = (t, a) => {
  const list = ordList(a, t);
  return '<div class="ce-lab">ORDER OF THE BOXES ON THE FORM <span class="fw-normal text-muted">(what staff see, top to bottom' + (a.ord ? '' : ' · built-in order') + ')</span></div>' +
    '<div class="ce-ord">' + list.map((x, i) => '<div class="ce-ord-row"><span class="ce-ord-n">' + (i + 1) + '</span><span class="flex-grow-1">' + esc(x.n) + '</span>' +
      '<button type="button" class="btn btn-soft btn-sm ord-up" data-k="' + esc(x.k) + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move up"><i class="bi bi-arrow-up"></i></button>' +
      '<button type="button" class="btn btn-soft btn-sm ord-dn" data-k="' + esc(x.k) + '"' + (i === list.length - 1 ? ' disabled' : '') + ' aria-label="Move down"><i class="bi bi-arrow-down"></i></button></div>').join('') + '</div>' +
    (a.ord ? '<button type="button" class="btn btn-soft btn-sm ord-reset mt-2">Back to the built-in order</button>' : '');
};
const ceHead = (titleHtml) => '<div class="ce-head">' + titleHtml + '<div class="ce-btns"><button type="button" class="btn btn-soft ce-cancel">Cancel</button><button type="button" class="btn btn-brand ce-save">Save changes</button></div></div>';
function ceCatPanel(t, ti) {
  return '<div class="ce-pane" data-ti="' + ti + '">' + ceHead('<div class="ce-title"><b>Category settings</b></div>') +
    '<div class="d-flex gap-2 mb-3"><input class="form-control c-name" maxlength="30" placeholder="Category name" value="' + esc(t.name) + '">' +
    '<input class="form-control c-code" maxlength="8" placeholder="Code" style="max-width:110px" value="' + esc(t.code) + '">' +
    '<button type="button" class="btn btn-outline-danger c-del" aria-label="Remove category"><i class="bi bi-trash3"></i></button></div>' +
    '<div class="ce-lab">TAB SYMBOL</div><div class="chips mb-3 c-icons">' + CAT_ICONS.map(n => '<button type="button" class="chip c-icon' + (t.icon === n ? ' active' : '') + '" data-i="' + n + '" aria-label="' + n + '" style="padding:6px 10px"><i class="bi bi-' + n + '"></i></button>').join('') + '</div>' +
    '<div class="ce-lab">SUB CATEGORIES <span class="fw-normal text-muted">(the code joins the record ID, e.g. QR + I)</span></div>' +
    (t.subs || []).map((s, si) => '<div class="d-flex gap-1 mb-1" data-si="' + si + '"><input class="form-control form-control-sm s-name" maxlength="40" placeholder="Sub category" value="' + esc(s.n) + '"><input class="form-control form-control-sm s-code" maxlength="4" placeholder="Code" style="max-width:76px" value="' + esc(s.code) + '"><input class="form-control form-control-sm s-grp" maxlength="30" list="grpList" placeholder="Report group" title="Report group of this sub category. Empty = the activity\'s group." style="max-width:130px" value="' + esc(s.grp || '') + '"><button type="button" class="btn btn-sm btn-outline-danger border-0 s-del" aria-label="Remove sub category"><i class="bi bi-x"></i></button></div>' + (s.n ? subRules(s, si) : '')).join('') +
    '<button type="button" class="btn btn-soft btn-sm s-add mb-3"><i class="bi bi-plus-lg me-1"></i>Sub category</button>' +
    '</div>';
}
/** Admin: the boxes of an Unsuccessful record, one row per box the activity shows (Same as normal / Optional / Must / Off). */
function resBoxRows(a) {
  const b = a.res.b || {}, lab = l => l === 2 ? 'Must' : l === 1 ? 'Optional' : 'Off';
  const row = (k, name, normal, opts) => {
    const cur = k === 'photo' ? (a.res.ph ? 's' : b.photo === 0 ? '0' : '1') : (b[k] === undefined ? 's' : String(b[k]));
    return '<div class="ce-rb"><span class="n">' + esc(name) + '<span class="was">normal: ' + lab(normal) + '</span></span><span>' + opts.map(([v, t]) => '<button type="button" class="chip a-resb' + (cur === v ? ' active' : '') + '" data-k="' + esc(k) + '" data-v="' + v + '">' + t + '</button>').join('') + '</span></div>';
  };
  const std = k => k === 'merchant' || k === 'mid' ? [['s', 'Same'], ['1', 'Optional'], ['2', 'Must']] : k === 'photo' ? [['s', 'Same'], ['1', 'Optional'], ['0', 'Off']] : ['sim', 'standee'].includes(k) ? [['s', 'Same'], ['0', 'Off']] : [['s', 'Same'], ['1', 'Optional'], ['2', 'Must'], ['0', 'Off']];
  const core = FIELD_KEYS.filter(k => !['serial', 'oldSn', 'newSn'].includes(k) && lvl(a, k) > 0).map(k => row(k, FIELD_NAMES[k], lvl(a, k), std(k)));
  const cus = (a.custom || []).filter(f => f.kind !== 'info' && f.kind !== 'serial' && f.id).map(f => row(f.id, f.label || 'Extra field', f.req ? 2 : 1, f.kind === 'toggle' ? [['s', 'Same'], ['0', 'Off']] : [['s', 'Same'], ['1', 'Optional'], ['2', 'Must'], ['0', 'Off']]));
  return '<div class="ce-lab mt-2">BOXES WHEN UNSUCCESSFUL <span class="fw-normal text-muted">(Same = as a normal record)</span></div>' + core.concat(cus).join('');
}
const RES_DEFAULT = ['Merchant refused', 'Merchant not available / closed', 'Merchant not ready', 'Wrong address / cannot find', 'Merchant already has a terminal', 'Equipment or network problem'];
const cfLv = f => f.off ? 0 : f.req ? 2 : 1;      // an extra field: Off / Optional / Must
/** The recommended Telegram message of an activity: only the lines that fit what the activity does (its boxes, returned items, items given, stock, devices, QR counts, result, review). The stamp is the last line. */
function recTg(t, a) {
  const hasF = !!a.f, on = k => hasF ? lvl(a, k) > 0 : ['merchant', 'mid', 'tid', 'remarks', 'location'].includes(k);
  const ret = a.ret && a.ret.items && a.ret.items.length, isQr = /^qr$/i.test(t.name || ''), L = [];
  L.push('🛠 <b>{title}</b>{batch}');
  if (a.review) L.push('{review}');
  if ((t.subs || []).length) L.push('🗂 Sub category: {sub}');
  if (on('business')) L.push('🏪 Business: {business}');
  if (on('merchant')) L.push('🧾 Merchant: {merchant}');
  if (on('mid')) L.push('🆔 {midlabel}: {mid}');
  if (on('btype')) L.push('🏢 Business type: {btype}');
  if (on('ptype')) L.push('📦 Product type: {ptype}');
  if (on('hours')) L.push('🕘 Business hours: {hours}');
  if (on('group')) L.push('👥 Group: {group}');
  if (on('zone')) L.push('🧭 Zone/Area: {zone}');
  if (on('province')) L.push('🏙 Province: {province}');
  if (on('tid')) L.push('🔢 TID: {tid}');
  if (on('sim')) L.push('📶 SIM: {sim}');
  if (on('standee')) L.push('🪧 POS standee: {standee}');
  if (on('serial')) L.push('🔑 Serial No: {serial}');
  if (on('oldSn')) L.push('🔁 Old S/N: {oldsn}');
  if (on('newSn')) L.push('🆕 New S/N: {newsn}');
  if (isQr) { L.push('🧩 QR given: {qr_given}'); L.push('✅ QR scanned: {qr_scanned}'); L.push('⚠️ QR wrong scans: {qr_wrong}'); }
  if (on('phone')) L.push('📞 Phone: {phone}');
  if (on('tag')) L.push('🏷 Tag: {tag}');
  if (on('remarks')) L.push('📝 Remarks: {remarks}');
  if (a.stock || on('items') || ret) L.push('📦 Stock: {stock}');
  L.push('{extra}');      // the added fields, Result / Reason, returned items, items given
  if (on('location')) L.push('{location}');
  if (on('commune')) L.push('🏘 District: {district}');
  L.push('👤 {by_label}: {user}'); L.push('📅 {date_label}: {date}'); L.push('🕒 Submitted: {submitted}'); L.push('🔖 Stamp: {stamp}');
  return L.join('\n');
}
/** Points: this activity also earns points for other activities (every successful record). */
function ceBonus(t, a, ai) {
  if (a.review) return '';      // an activity that needs review has no bonus at all
  const opts = b => catDraft.map((c, ci) => (c.acts || []).map((x, xi) => c === t && xi === ai || !c.name || !x.n ? '' : '<option value="' + ci + ':' + xi + '"' + (b && !b.free && b.t === c.name && b.a === x.n ? ' selected' : '') + '>' + esc(c.name + ' · ' + x.n) + '</option>').join('')).join('');
  return '<div class="ce-bn mt-2"><div class="small text-muted">Also earns points for other activities <span class="fw-normal">(every successful record, e.g. Print QR +2)</span></div>' + (a.bonus || []).map((b, bi) => '<div class="d-flex gap-1 mb-1 align-items-center" data-bi="' + bi + '"><select class="form-select form-select-sm a-bn-sel"><option value="">Choose…</option>' + opts(b) + '<option value="free"' + (b.free ? ' selected' : '') + '>✎ Type a name (no activity needed)</option></select>' + (b.free ? '<input class="form-control form-control-sm a-bn-name" maxlength="80" placeholder="Name, e.g. Print QR" value="' + esc(b.a || '') + '">' : '') + '<input class="form-control form-control-sm a-bn-pt" style="max-width:76px" type="number" min="0" max="10000" step="0.5" value="' + (b.pt || '') + '" placeholder="pts"><button type="button" class="btn btn-sm btn-outline-danger a-bn-del" aria-label="Remove">✕</button></div>').join('') + ((a.bonus || []).length < 5 ? '<button type="button" class="chip a-bn-add">+ Add activity</button>' : '') + '</div>';
}
/** Admin: point changes with an effective date. */
function ceSched(a) {
  const l = a.ptSched || [], today = ymd(new Date()), now = ptOn(a, 'pt', today), nowF = ptOn(a, 'ptFail', today), nowO = ptOn(a, 'ptOther', today), cur = l.filter(x => x.d <= today).pop();
  const inp = (c, v, ph) => '<input class="form-control form-control-sm ' + c + '" type="number" min="0" max="10000" step="0.5" placeholder="' + ph + '" value="' + (v || '') + '" style="max-width:84px">';
  return '<div class="ce-sched mt-2"><div class="small text-muted">Point changes with an effective date <span class="fw-normal">(from that day on, new records earn these points)</span></div>' +
    '<div class="small mb-1"><span class="chip active" style="cursor:default">Now' + (cur ? ' · effective ' + esc(fmtD(cur.d)) : ' · the points above') + ': ' + now + (a.res && a.res.on ? ' / fail ' + nowF : '') + (a.review ? ' / other ' + nowO : '') + '</span></div>' +
    l.map((x, i) => '<div class="d-flex flex-wrap align-items-center gap-1 mb-1" data-pi="' + i + '"><input type="date" class="form-control form-control-sm a-sd" value="' + esc(x.d) + '" style="max-width:150px">' + inp('a-sp', x.pt, 'Success') + (a.res && a.res.on ? inp('a-spf', x.ptFail, 'Failed') : '') + (a.review ? inp('a-spo', x.ptOther, 'Other') : '') + '<button type="button" class="btn btn-sm btn-outline-danger border-0 a-sdel" aria-label="Remove change"><i class="bi bi-x"></i></button></div>').join('') +
    '<button type="button" class="btn btn-soft btn-sm a-sadd"><i class="bi bi-plus-lg me-1"></i>Schedule a change</button></div>';
}
/** Admin: extra points when the activity location is far from the staff's branch (road distance). */
function ceDist(a) {
  const d = a.dist || { on: false, steps: [] };
  return '<div class="ce-dist mt-2"><div class="ce-sw a-dtog' + (d.on ? ' on' : '') + '" role="switch" tabindex="0"><span class="sw"></span>Distance points <span class="fw-normal text-muted">(extra points for far locations, road distance from the staff\'s branch)</span></div>' +
    (d.on ? '<div class="small text-muted mt-1">The highest step reached counts (steps are not added together). Branch locations are set in the Staff tab.</div>' +
      (d.steps || []).map((x, i) => '<div class="d-flex align-items-center flex-wrap gap-1 mb-1 mt-1" data-di="' + i + '"><span class="small">Farther than</span><input class="form-control form-control-sm a-dk" type="number" min="0" step="0.5" value="' + (x.km || '') + '" style="max-width:84px"><span class="small">km → +</span><input class="form-control form-control-sm a-dp" type="number" min="0" step="0.5" value="' + (x.pt || '') + '" style="max-width:84px"><span class="small">points</span><button type="button" class="btn btn-sm btn-outline-danger border-0 a-ddel" aria-label="Remove step"><i class="bi bi-x"></i></button></div>').join('') +
      ((d.steps || []).length < 6 ? '<button type="button" class="btn btn-soft btn-sm a-dadd"><i class="bi bi-plus-lg me-1"></i>Add distance step</button>' : '') : '') + '</div>';
}
function ceActPanel(t, ti, a, ai) {
  const nm = '<div class="ce-title"><input class="a-name ce-name" maxlength="40" placeholder="Activity name" value="' + esc(a.n) + '"><span class="ce-sub">· ' + esc(t.name) + ' · code</span><input class="a-code ce-code" maxlength="4" placeholder="–" title="Optional code added to the record ID" value="' + esc(a.code || '') + '"></div>';
  return '<div class="ce-pane" data-ti="' + ti + '"><div data-ai="' + ai + '" class="ce-act">' + ceHead(nm) +
    '<div class="chips"><button type="button" class="chip a-flag' + (a.inst ? ' active' : '') + '" data-f="inst">Installed wording</button><button type="button" class="chip a-flag' + (a.noScan ? '' : ' active') + '" data-f="noScan" title="Default On. Off: the Scan QR button (live camera) is hidden for this activity.">Scan QR button</button><button type="button" class="chip a-flag' + (a.noUp ? '' : ' active') + '" data-f="noUp" title="Default On. Off: the Upload QR button (take a picture or choose one) is hidden for this activity.">Upload QR button</button><button type="button" class="chip a-flag' + (a.pdf ? ' active' : '') + '" data-f="pdf" title="Also send this activity\'s photos to Telegram as one PDF file named Picture of [merchant]_[category] (videos are not included)">PDF of photos to Telegram</button><button type="button" class="chip a-flag' + (a.review ? ' active' : '') + '" data-f="review" title="Records of this activity stay Pending until the admin approves them or returns them to the staff member with a note">Needs admin review</button><button type="button" class="chip a-flag' + (a.tkChk === true ? ' active' : '') + '" data-f="tkChk" title="Default Off. On: before saving, the app checks for an open task of this merchant and offers to complete it, and task owners are alerted when someone else submits it.">Check open tasks</button><button type="button" class="chip a-flag' + (qcEff(t.name, a, '') ? ' active' : '') + '" data-f="qrchk" title="Staff enter how many QR materials they gave the merchant and must scan every one. A QR of another MID is refused and the admin is told.">Scan every QR</button><button type="button" class="chip a-flag' + (a.res && a.res.on ? ' active' : '') + '" data-f="resOn" title="Default Off. On: staff can mark a record Unsuccessful and choose a reason (the list below).">Track result</button><button type="button" class="chip a-flag' + (a.vt && a.vt.on ? ' active' : '') + '" data-f="vtOn" title="Default Off. On: staff choose a visit type (for example On site or Remote) and each type can earn different points.">Visit type</button><button type="button" class="chip a-flag' + (a.ret && a.ret.on ? ' active' : '') + '" data-f="retOn" title="Default Off. On: the form lists the returned items you set for this activity; each is 1 / N/a / Damaged / Lost, and linked ones reach Stock.">Returned items</button><button type="button" class="chip a-flag' + (a.dev ? ' active' : '') + '" data-f="dev" title="Default Off. On: staff can add more devices (POS / SB) of the same merchant in one submit; each has its own name, MID, TID and S/N, and one Telegram message lists them all.">Multiple devices</button></div>' +
    (a.ret && a.ret.on ? '<div class="ce-dev small"><div class="ce-lab">RETURNED ITEMS <span class="fw-normal text-muted">(staff choose 1 / N/a / Damaged / Lost for each)</span></div>' +
      (a.ret.items || []).map((x, k) => '<div class="d-flex align-items-center gap-1 py-1 border-bottom" data-rk="' + k + '"><span class="flex-grow-1 text-truncate">' + esc(x.n) + (stkKind(x.n) ? '' : ' <span class="badge text-bg-secondary fw-normal" title="Not an item of the Stock list: it is only recorded">record only</span>') + '</span><select class="form-select form-select-sm a-retdf flex-none" style="width:auto" title="Starts on this value on the form">' + [['1', 'Default: 1'], ['n', 'Default: N/A'], ['d', 'Default: Damaged'], ['l', 'Default: Lost']].map(o => '<option value="' + o[0] + '"' + (o[0] === (x.df || '1') ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select><span class="fl-seg flex-none">' + [[0, 'Record only'], [1, 'Stock']].map(p => '<button type="button" class="a-rets' + ((x.s ? 1 : 0) === p[0] ? ' active' : '') + '" data-v="1" data-s="' + p[0] + '">' + p[1] + '</button>').join('') + '</span><button type="button" class="btn btn-sm btn-outline-danger border-0 a-retdel" data-k="' + k + '" aria-label="Remove"><i class="bi bi-x"></i></button></div>').join('') +
      '<div class="small text-muted fw-bold mt-2">ADD FROM STOCK <span class="fw-normal">(S/N items are found by the TID on the form; the user types nothing)</span></div><div class="chips mb-2">' + (((S.stockItems || []).filter(x => !(a.ret.items || []).some(y => y.n.toLowerCase() === x.name.toLowerCase())).map(x => '<button type="button" class="chip a-retpick" data-n="' + esc(x.name) + '">+ ' + esc(x.name) + (x.kind === 'serial' ? ' (S/N)' : '') + '</button>').join('')) || '<span class="text-muted">None left</span>') + '</div>' +
      '<div class="small text-muted fw-bold mt-1">OR TYPE A PART NAME <span class="fw-normal">(record only, e.g. Screen, Paper cover)</span></div><div class="input-group input-group-sm"><input class="form-control a-retin" maxlength="40" placeholder="e.g. Screen, Paper cover, Charging Dock"><button type="button" class="btn btn-soft a-retadd">Add</button></div>' +
      '<button type="button" class="btn btn-soft btn-sm mt-2 a-retall"><i class="bi bi-files me-1"></i>Copy this list to all POS and Sound Box activities</button>' +
      '<div class="text-muted mt-2">Stock items: 1 and Damaged wait for you in Stock; Lost is only logged and stock changes only if you decide. N/a does nothing. Record only items are just saved on the record. Parts you type here (screen, cover...) are only recorded and never added to the stock.</div></div>' : '') +
    (a.vt && a.vt.on ? '<div class="ce-dev small"><div class="ce-lab">VISIT TYPES AND POINTS <span class="fw-normal text-muted">(blank points = the activity\'s normal points)</span></div><div class="d-flex align-items-center gap-2 mb-2"><span class="text-muted">Box name (form and Telegram)</span><input class="form-control form-control-sm a-vtname" maxlength="30" placeholder="Visit type" value="' + esc(a.vt.name || '') + '"></div>' + (a.vt.o || []).map((x, k) => '<div class="row g-2 align-items-end mb-1" data-vk="' + k + '"><div class="col-5"><div class="text-muted">Name</div><input class="form-control form-control-sm a-vtn" maxlength="30" value="' + esc(x.n) + '"></div><div class="col-3"><div class="text-muted">Successful</div><input class="form-control form-control-sm a-vtp" type="number" min="0" step="0.5" value="' + (x.p || '') + '"></div><div class="col-3"><div class="text-muted">Unsuccessful</div><input class="form-control form-control-sm a-vtf" type="number" min="0" step="0.5" value="' + (x.pf || '') + '"></div><div class="col-1">' + ((a.vt.o || []).length > 2 ? '<button type="button" class="btn btn-sm btn-outline-danger border-0 a-vtdel" aria-label="Remove"><i class="bi bi-x-lg"></i></button>' : '') + '</div></div>').join('') + ((a.vt.o || []).length < 4 ? '<button type="button" class="btn btn-soft btn-sm mt-1 a-vtadd"><i class="bi bi-plus-lg me-1"></i>Add visit type</button>' : '') + '</div>' : '') +
    '<div class="ce-pts"><div class="ce-lab">POINTS <span class="fw-normal text-muted">(for the Points tab; blank or 0 = no points)</span></div><div class="row g-2"><div class="col-6"><div class="small text-muted">Per successful action</div><input class="form-control form-control-sm a-pt" type="number" min="0" max="10000" step="0.5" value="' + (a.pt || '') + '"></div>' + (a.res && a.res.on ? '<div class="col-6"><div class="small text-muted">Per unsuccessful action</div><input class="form-control form-control-sm a-ptf" type="number" min="0" max="10000" step="0.5" value="' + (a.ptFail || '') + '"></div>' : '') + '</div>' + (a.review ? '<div class="row g-2 mt-0"><div class="col-12"><div class="small text-muted">Needs review: the record earns <b>no points while Pending</b>. Approved = the points above.<br>Other points (Rejected, or closed by the staff)</div><input class="form-control form-control-sm a-pto" type="number" min="0" max="10000" step="0.5" value="' + (a.ptOther || '') + '"></div></div>' : '') + ceBonus(t, a, ai) + ceSched(a) + ceDist(a) + '<div class="small text-muted mt-1">A change applies to new records only; records already saved keep the points they earned.</div>' +
      '<div class="d-flex align-items-center gap-2 mt-2"><button type="button" class="chip a-bulk' + (a.bulk ? ' active' : '') + '">Bulk KPI log</button><span class="small text-muted">' + (a.bulk ? 'On: hidden from the New tab. Staff log it from the Points tab (one merchant per line).' : 'Off: normal activity on the New tab.') + '</span></div></div>' +
    (a.dev ? '<div class="ce-dev small"><div class="ce-lab">MULTIPLE DEVICES</div><div class="d-flex align-items-center gap-2 mb-2"><span>Most devices in one submit</span><input class="form-control form-control-sm a-devmax" type="number" min="2" max="10" style="width:80px" value="' + (a.devMax || 10) + '"></div><div class="small text-muted fw-bold">POINTS WHEN MORE THAN ONE DEVICE</div><span class="fl-seg mb-1">' + [['', 'Main point × devices'], ['fixed', 'One point for the whole activity']].map(p => '<button type="button" class="a-devpts' + ((a.devPts || '') === p[0] ? ' active' : '') + '" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + '</span>' + (a.devPts === 'fixed' ? '<div class="d-flex align-items-center gap-2"><span>Points for the whole activity</span><input class="form-control form-control-sm a-ptm" type="number" min="0" max="10000" step="0.5" style="width:90px" value="' + (a.ptMulti || '') + '"></div>' : '') + '<div class="text-muted mt-1">One device always earns the activity\'s normal point.</div><div class="small text-muted fw-bold mt-2">FIELDS: SHARED WITH DEVICE 1, OR EACH DEVICE HAS ITS OWN</div>' + DEV_KEYS.filter(k => devAvail(a, k)).map(k => '<div class="d-flex align-items-center justify-content-between py-1 border-bottom"><span>' + esc(FIELD_NAMES[k] || DEV_NAMES[k]) + '</span><span class="fl-seg">' + [[0, 'Shared'], [1, 'Each']].map(p => '<button type="button" class="a-de' + ((devDe(a).includes(k) ? 1 : 0) === p[0] ? ' active' : '') + '" data-k="' + k + '" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + '</span></div>').join('') + '<div class="text-muted mt-1">Photos, location, date and all other boxes are always shared.</div></div>' : '') +
    (a.res && a.res.on ? '<div class="ce-res"><div class="ce-lab">UNSUCCESSFUL REASONS <span class="fw-normal text-muted">(one per line; staff choose one)</span></div><textarea class="form-control form-control-sm a-resr" rows="5" maxlength="1500">' + esc((a.res.r || []).join('\n')) + '</textarea><div class="chips mt-2"><button type="button" class="chip a-res-o' + (a.res.o !== false ? ' active' : '') + '">Allow “Other” with a note</button></div>' + resBoxRows(a) + '<div class="small text-muted mt-1">Serial number and stock boxes are always skipped, and no stock is taken, when a record is Unsuccessful.</div></div>' : '') +
    ((t.subs || []).length ? '<div class="mt-2"><div class="small">Appears under <span class="text-muted">(tap to add or remove; the box rules of each sub category apply there)</span></div><div class="chips mt-1 a-subs">' + t.subs.filter(s => s.n).map(s => ({ n: s.n, name: s.n })).map(o => '<button type="button" class="chip a-subchip' + (actSubs(a).includes(o.n) ? ' active' : '') + '" data-s="' + esc(o.n) + '">' + esc(o.name) + '</button>').join('') + '</div></div>' : '') +
    '<div class="ce-lab">BOXES TO FILL</div><div class="a-fields ce-boxes">' + ceFieldRows(a) + '</div>' +
    '<div class="ce-lab">SCAN ONLY <span class="fw-normal text-muted">(on by default: cannot be typed, filled by scanning or uploading the QR; the TID is filled from the MID)</span></div><div class="chips mb-2">' + [['merchant', 'Merchant name'], ['mid', 'MID']].map(p => '<button type="button" class="chip a-lk' + (lkOf(a).includes(p[0]) ? ' active' : '') + '" data-k="' + p[0] + '">' + p[1] + '</button>').join('') + '</div>' +
    '<div class="ce-trio"><div><div class="ce-lab">STOCK</div><select class="form-select a-stock"><option value="">Not used</option><option value="out"' + (a.stock && a.stock.mode === 'out' ? ' selected' : '') + '>Take out of stock (deploy / install)</option><option value="both"' + (a.stock && a.stock.mode === 'both' ? ' selected' : '') + '>Replace: new one out + old one back</option><option value="return"' + (a.stock && a.stock.mode === 'return' ? ' selected' : '') + '>Take back (return / terminate / removal)</option></select></div>' +
      '<div><div class="ce-lab">PHOTO QUALITY</div><select class="form-select a-pq"><option value="">Standard</option><option value="high"' + (a.pq === 'high' ? ' selected' : '') + '>High</option><option value="max"' + (a.pq === 'max' ? ' selected' : '') + '>Max</option></select></div>' +
      '<div><div class="ce-lab">REPORT GROUP</div><input class="form-control a-grp" maxlength="30" list="grpList" placeholder="e.g. Installation" title="Management report group (one only). Empty = Other." value="' + esc(a.grp || '') + '"></div>' +
      '<div><div class="ce-lab">MINIMUM PHOTOS / VIDEOS</div><input type="number" min="0" max="' + MAX_PHOTOS + '" class="form-control a-minph" value="' + (a.minPh || 0) + '" title="0 = 2 when Photos is Must"></div></div>' +
    (a.stock ? '' : '<div class="ce-sw a-flag' + (a.autoStock ? ' on' : '') + '" data-f="autoStock" role="switch" tabindex="0" title="Stock is chosen from the activity name: Install, Deploy, Replace, Return, Removal, Liability. Off = no stock check at all (faster)."><span class="sw"></span>Use stock (by activity name)</div>') +
    (a.stock ? '<div class="mt-1"><div class="small text-muted">Item type</div><div class="chips mt-1">' + [['', 'With S/N + no S/N'], ['serial', 'With S/N only'], ['qty', 'No S/N only']].map(k => '<button type="button" class="chip a-stk-kind' + ((a.stock.kind || '') === k[0] ? ' active' : '') + '" data-k="' + k[0] + '">' + k[1] + '</button>').join('') + '</div><div class="small text-muted mt-2">Items this activity uses <span class="fw-normal">(none ticked = every item of that type)</span></div><div class="chips mt-1">' + ((S.stockItems || []).filter(it => !a.stock.kind || a.stock.kind === it.kind).length ? S.stockItems.filter(it => !a.stock.kind || a.stock.kind === it.kind).map(it => '<button type="button" class="chip a-stk-item' + ((a.stock.items || []).some(n => n.toLowerCase() === it.name.toLowerCase()) ? ' active' : '') + '" data-n="' + esc(it.name) + '">' + esc(it.name) + '</button>').join('') : '<span class="small text-muted">Add stock items in the Stock tab first.</span>') + '</div></div>' : '') +
    '<div class="ce-lab">EXTRA FIELDS <span class="fw-normal text-muted">(each field name becomes a column in the sheet)</span></div>' +
    (a.custom || []).map((f, ci) =>
          '<div class="d-flex gap-1 mb-1 align-items-center" data-ci="' + ci + '"><input class="form-control form-control-sm cf-label" maxlength="30" placeholder="' + (f.kind === 'info' ? 'Title (optional)' : 'Field name') + '" value="' + esc(f.label) + '">' +
          '<select class="form-select form-select-sm cf-kind" style="max-width:112px">' + CF_KINDS.map(k => '<option value="' + k[0] + '"' + (f.kind === k[0] ? ' selected' : '') + '>' + k[1] + '</option>').join('') + '</select>' +
          (f.kind === 'info' ? '' : '<input class="form-control form-control-sm cf-ic ic-in" maxlength="4" placeholder="🔹" title="Icon in Telegram" value="' + esc(f.ic || '') + '">') +
          (f.kind === 'info' ? '' : '<span class="fl-seg flex-none">' + (f.kind === 'toggle' ? [[0, 'Off'], [1, 'On']] : [[0, 'Off'], [1, 'Optional'], [2, 'Must']]).map(p => '<button type="button" class="cf-lv' + (cfLv(f) === p[0] ? ' active' : '') + '" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + '</span>') +
          '<button type="button" class="btn btn-sm btn-outline-danger border-0 cf-del" aria-label="Remove field"><i class="bi bi-x"></i></button></div>' +
          (f.kind === 'info' ? '<textarea class="form-control form-control-sm cf-text mb-2" rows="3" maxlength="600" data-ci="' + ci + '" placeholder="Text shown on the form for this activity (nothing is saved)">' + esc(f.text || '') + '</textarea>' : '') +
          (['select', 'check', 'radio', 'toggle'].includes(f.kind) ? '<div class="cf-vics mb-2" data-ci="' + ci + '">' + vicHtml(f) + '</div>' : '') +
          (f.kind === 'select' || f.kind === 'radio' ? '<button type="button" class="chip cf-oth mb-2' + (f.other ? ' active' : '') + '" data-ci="' + ci + '" title="Staff can pick Other and type their own value">Allow Other (staff type a value)</button> ' : '') + (f.kind === 'select' || f.kind === 'check' || f.kind === 'radio' ? '<input class="form-control form-control-sm cf-opts mb-2" data-ci="' + ci + '" placeholder="Values, separated by commas (e.g. Small, Medium, Large)" value="' + esc((f.opts || []).join(', ')) + '">' : '') +
          (['spin', 'check', 'radio'].includes(f.kind) ? '<div class="d-flex gap-1 mb-1 align-items-center small text-muted" data-ci="' + ci + '">Layout <button type="button" class="chip cf-dir' + (cfDir(f) === 'h' ? ' active' : '') + '" data-d="h">Horizontal</button><button type="button" class="chip cf-dir' + (cfDir(f) === 'v' ? ' active' : '') + '" data-d="v">Vertical</button></div>' : '') +
          (f.kind === 'spin' ? '<div class="d-flex gap-1 mb-2 align-items-center small text-muted" data-ci="' + ci + '">Min <input class="form-control form-control-sm cf-min" type="number" style="max-width:80px" value="' + (f.min == null ? 0 : f.min) + '"> Max <input class="form-control form-control-sm cf-max" type="number" style="max-width:80px" value="' + (f.max == null ? 100 : f.max) + '"> Step <input class="form-control form-control-sm cf-step" type="number" min="0" step="any" style="max-width:70px" value="' + (f.step || 1) + '"></div>' : '') + cfAlsoHtml(ti, ai, ci, f)).join('') +
        
    '<button type="button" class="btn btn-soft btn-sm cf-add mt-1"><i class="bi bi-plus-lg me-1"></i>Field</button>' + cfShareHtml(ti, ai) +
    '<div class="ce-two"><div>' + '<details class="mt-2 a-tgbox"' + (a.tg ? ' open' : '') + '><summary class="small fw-semibold" style="cursor:pointer">Telegram message <span class="text-muted fw-normal">(' + (a.tg ? 'own message' : 'standard message') + ')</span></summary>' +
          '<textarea class="form-control form-control-sm a-tg mt-2" rows="6" spellcheck="false" placeholder="Leave empty to use the standard message (Telegram message box below). Example:&#10;🛠 <b>{title}</b>&#10;🧾 {merchant} · MID {mid}">' + esc(a.tg || '') + '</textarea>' +
          '<div class="chips mt-2 a-tgchips">' + (S.tgPlaceholders || []).map(k => '<button type="button" class="chip a-tgk" data-k="' + esc(k) + '"' + ((S.tgFieldLabels || {})[k] ? ' title="Field: ' + esc(S.tgFieldLabels[k]) + '"' : '') + '>{' + esc(k) + '}</button>').join('') + '</div>' +
          '<div class="d-flex gap-2 mt-2"><button type="button" class="btn btn-brand btn-sm a-tgrec">✨ Use recommended</button><button type="button" class="btn btn-soft btn-sm a-tgprev">Preview</button><button type="button" class="btn btn-soft btn-sm a-tgclear">Use standard</button></div>' +
          '<div class="small mt-2 a-tgout hidden" style="white-space:pre-wrap"></div></details>' +
          '<details class="mt-2"' + (a.tgChat || a.tgTopic ? ' open' : '') + '><summary class="small fw-semibold" style="cursor:pointer">Telegram group / topic <span class="text-muted fw-normal">(' + (a.tgChat || a.tgTopic ? 'own chat' : 'staff member\'s chat') + ')</span></summary>' +
          '<div class="row g-2 mt-1"><div class="col-7"><div class="small text-muted">Group ID</div><input class="form-control form-control-sm a-tgchat" inputmode="text" maxlength="30" placeholder="-1001234567890" value="' + esc(a.tgChat || '') + '"></div><div class="col-5"><div class="small text-muted">Topic ID</div><input class="form-control form-control-sm a-tgtopic" inputmode="numeric" maxlength="20" placeholder="45" value="' + esc(a.tgTopic || '') + '"></div></div>' +
          '<div class="small text-muted mt-1">Messages, photos and PDFs of this activity go here. Blank = the staff member\'s group and topic, else the default group. A Group ID alone sends without a topic; a Topic ID alone uses the staff member\'s group.</div></details>' + '</div><div><div class="ce-lab">TELEGRAM MESSAGE · LIVE PREVIEW</div><div class="ce-prev" data-prev="1">…</div><div class="small text-muted mt-1">' + (a.tg ? 'This activity has its own message.' : 'Standard message (set in Telegram).') + '</div></div></div>' +
    ceOrder(t, a) +
    '<div class="mt-3 pt-2 border-top"><button type="button" class="btn btn-outline-danger btn-sm a-del"><i class="bi bi-trash3 me-1"></i>Remove this activity</button></div>' +
    '</div></div>';
}
let cePrevTimer = 0;
function cePreview() {
  clearTimeout(cePrevTimer);
  cePrevTimer = setTimeout(() => {
    const box = $('#catList .ce-prev'); if (!box) return;
    const t = catDraft[catSel.ti], a = t && t.acts[catSel.ai]; if (!a) return;
    const txt = (a.tg || '').trim() || $('#tplText').value || '';
    if (!txt.trim()) { box.textContent = 'Open the Telegram section once to load the standard message.'; return; }
    api('previewTelegramTemplate', S.token, txt).then(r => { box.innerHTML = r; }).catch(ex => { box.textContent = ex.message; });
  }, 350);
}
/** Extra fields already defined in OTHER activities (by name). Switching one on copies it here; both then write to the same sheet column (the column is found by the field name). */
const cfOpen = new Set();
function cfPool(ti, ai) {
  const m = {};
  catDraft.forEach((t2, i) => t2.acts.forEach((a2, j) => {
    if (i === ti && j === ai) return;
    (a2.custom || []).forEach(f => { const k = String(f.label || '').trim().toLowerCase(); if (!k || f.kind === 'info') return; (m[k] = m[k] || { f, where: [] }).where.push(t2.name + ' / ' + a2.n); });
  }));
  return m;
}
/** Under each extra field: switch it on for other activities (default Off). On = the same field is added there; both write to one sheet column (found by the field name). Off = removed from that activity again. */
const cfAlsoOpen = new Set();
function cfAlsoHtml(ti, ai, ci, f) {
  const key = String(f.label || '').trim().toLowerCase(); if (!key || f.kind === 'info') return '';
  const id = ti + '|' + ai + '|' + ci; let on = 0, rows = '';
  catDraft.forEach((t2, i) => {
    const items = t2.acts.map((a2, j) => {
      if (i === ti && j === ai) return '';
      const has = (a2.custom || []).some(x => x.kind !== 'info' && String(x.label || '').trim().toLowerCase() === key); if (has) on++;
      return '<div class="cf-also-row"><span>' + esc(a2.n || 'New activity') + '</span><div class="ce-sw cf-also' + (has ? ' on' : '') + '" data-t2="' + i + '" data-a2="' + j + '" role="switch" aria-checked="' + has + '" tabindex="0"><span class="sw"></span></div></div>';
    }).join('');
    if (items) rows += '<div class="cf-also-cat">' + esc(t2.name || 'New category') + '</div>' + items;
  });
  if (!rows) return '';
  return '<details class="cf-also-box mb-2" data-cfi="' + ci + '" data-k="' + id + '"' + (cfAlsoOpen.has(id) ? ' open' : '') + '><summary class="small fw-semibold">Also use in other activities' + (on ? ' <span class="pill">' + on + ' on</span>' : '') + ' <span class="text-muted fw-normal">(same sheet column, default Off)</span></summary>' + rows + '</details>';
}
function cfShareHtml(ti, ai) {
  const a = catDraft[ti].acts[ai], pool = cfPool(ti, ai), keys = Object.keys(pool).sort(), mine = (a.custom || []).map(f => String(f.label || '').trim().toLowerCase());
  return '<details class="mt-2 cf-share" data-k="' + ti + '|' + ai + '"' + (cfOpen.has(ti + '|' + ai) ? ' open' : '') + '><summary class="small fw-semibold" style="cursor:pointer">Use a field from other activities <span class="text-muted fw-normal">(shares its sheet column, nothing new is created)</span></summary>' +
    (keys.length ? '<div class="mt-2">' + keys.map(k => { const p = pool[k], on = mine.includes(k); return '<div class="cf-use-row"><button type="button" class="chip cf-use' + (on ? ' active' : '') + '" data-k="' + esc(k) + '">' + (on ? 'On' : 'Off') + '</button><span class="cf-use-n"><b>' + esc(p.f.label) + '</b> <span class="text-muted">' + esc((CF_KINDS.find(x => x[0] === p.f.kind) || [0, p.f.kind])[1]) + '</span><div class="small text-muted">' + esc(p.where.slice(0, 3).join(', ') + (p.where.length > 3 ? ' +' + (p.where.length - 3) : '')) + '</div></span></div>'; }).join('') + '</div>' : '<div class="small text-muted mt-2">No extra fields in other activities yet.</div>') + '</details>';
}
function renderCatEditor() {
  { const dl = $('#grpList'); if (dl) { const gs = []; (catDraft || []).forEach(t => { (t.acts || []).forEach(x => x.grp && !gs.includes(x.grp) && gs.push(x.grp)); (t.subs || []).forEach(x => x.grp && !gs.includes(x.grp) && gs.push(x.grp)); }); dl.innerHTML = gs.map(g => '<option value="' + esc(g) + '">').join(''); } }
  if (catSel.ti >= catDraft.length) catSel.ti = Math.max(0, catDraft.length - 1);
  const t = catDraft[catSel.ti];
  if (t && catSel.ai >= t.acts.length) catSel.ai = Math.max(0, t.acts.length - 1);
  if (t && !t.acts.length) catSel.view = 'cat';
  const col1 = '<div class="ce-col"><div class="ce-h">Categories</div>' + catDraft.map((c, ci) => '<button type="button" class="ce-it ce-cat' + (ci === catSel.ti ? ' on' : '') + '" data-cti="' + ci + '"><span>' + esc(c.name || 'New category') + '</span><em>' + ((c.subs || []).length ? c.subs.length + ' subs' : c.acts.length + ' acts') + '</em>' + ceMv('cat', ci, catDraft.length) + '</button>').join('') + '<button type="button" class="btn ce-add ce-addcat">+ Category</button></div>';
  const col2 = t ? '<div class="ce-col"><div class="ce-h">' + esc(t.name || 'New category') + ' · activities</div><button type="button" class="ce-it ce-catset' + (catSel.view === 'cat' ? ' on' : '') + '"><span><i class="bi bi-gear me-1"></i>Category settings</span><em>' + (t.subs || []).length + ' subs</em></button>' +
    t.acts.map((x, xi) => '<button type="button" class="ce-it ce-actb' + (catSel.view === 'act' && xi === catSel.ai ? ' on' : '') + '" data-cai="' + xi + '"><span>' + esc(x.n || 'New activity') + '</span>' + ceMv('act', xi, t.acts.length) + '</button>').join('') + '<button type="button" class="btn ce-add ce-addact">+ Activity</button></div>' : '<div class="ce-col"></div>';
  const col3 = !t ? '<div class="ce-col ce-main text-muted">Add a category to begin.</div>' : '<div class="ce-col ce-main">' + (catSel.view === 'cat' ? ceCatPanel(t, catSel.ti) : ceActPanel(t, catSel.ti, t.acts[catSel.ai], catSel.ai)) + '</div>';
  $('#catList').innerHTML = '<div class="ce-grid">' + col1 + col2 + col3 + '</div>';
  if (catSel.view === 'act') cePreview();
}
$('#catEditBtn').addEventListener('click', () => {
  catDraft = JSON.parse(JSON.stringify(CATALOG)); catSel = { ti: 0, ai: 0, view: 'act' }; show($('#catError'), false); renderCatEditor(); catModal.show();
});
$('#catAdd').addEventListener('click', () => { catDraft.push({ name: '', code: '', subs: [], acts: [normAct({}, { n: '' })] }); catSel = { ti: catDraft.length - 1, ai: 0, view: 'cat' }; renderCatEditor(); });
$('#catList').addEventListener('input', e => {
  const box = e.target.closest('[data-ti]'); if (!box) return; const t = catDraft[+box.dataset.ti];
  if (e.target.classList.contains('c-name')) t.name = e.target.value;
  else if (e.target.classList.contains('c-code')) t.code = e.target.value.toUpperCase();
  else if (e.target.classList.contains('a-name')) t.acts[+e.target.closest('[data-ai]').dataset.ai].n = e.target.value;
  else if (e.target.classList.contains('a-tgchat')) t.acts[+e.target.closest('[data-ai]').dataset.ai].tgChat = e.target.value.trim();
  else if (e.target.classList.contains('a-tgtopic')) t.acts[+e.target.closest('[data-ai]').dataset.ai].tgTopic = e.target.value.trim();
  else if (e.target.classList.contains('a-tg')) { t.acts[+e.target.closest('[data-ai]').dataset.ai].tg = e.target.value; cePreview(); }
  else if (e.target.classList.contains('a-vtn') || e.target.classList.contains('a-vtp') || e.target.classList.contains('a-vtf')) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai], x = a.vt.o[+e.target.closest('[data-vk]').dataset.vk], c = e.target.classList; if (c.contains('a-vtn')) x.n = e.target.value; else { const v = Math.round(+e.target.value * 100) / 100, k = c.contains('a-vtp') ? 'p' : 'pf'; if (v > 0) x[k] = Math.min(10000, v); else delete x[k]; } }
  else if (e.target.classList.contains('a-vtname')) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai]; if (e.target.value.trim()) a.vt.name = e.target.value; else delete a.vt.name; }
  else if (e.target.classList.contains('a-devmax')) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai], v = Math.floor(+e.target.value); if (v >= 2 && v <= 10) a.devMax = v; }
  else if (e.target.classList.contains('a-ptm')) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai], v = Math.round(+e.target.value * 100) / 100; if (v > 0) a.ptMulti = Math.min(10000, v); else delete a.ptMulti; }
  else if (e.target.classList.contains('a-bn-name')) { const x = t.acts[+e.target.closest('[data-ai]').dataset.ai], b = x.bonus[+e.target.closest('[data-bi]').dataset.bi]; b.a = e.target.value.replace(/[|<>]/g, ' ').slice(0, 80); }
  else if (e.target.classList.contains('a-bn-pt')) { const x = t.acts[+e.target.closest('[data-ai]').dataset.ai], b = x.bonus[+e.target.closest('[data-bi]').dataset.bi], v = Math.round(+e.target.value * 100) / 100; b.pt = v > 0 ? Math.min(10000, v) : 0; }
  else if (e.target.closest('[data-di]') && /\ba-(dk|dp)\b/.test(e.target.className)) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai], x = a.dist.steps[+e.target.closest('[data-di]').dataset.di], v = Math.round(+e.target.value * 100) / 100; x[/\ba-dk\b/.test(e.target.className) ? 'km' : 'pt'] = v > 0 ? v : 0; }
  else if (e.target.closest('[data-pi]') && /\ba-(sd|sp|spf|spo)\b/.test(e.target.className)) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai], x = a.ptSched[+e.target.closest('[data-pi]').dataset.pi], c = e.target.className, v = Math.round(+e.target.value * 100) / 100; if (/\ba-sd\b/.test(c)) x.d = e.target.value; else x[/\ba-spf\b/.test(c) ? 'ptFail' : /\ba-spo\b/.test(c) ? 'ptOther' : 'pt'] = v > 0 ? Math.min(10000, v) : 0; }
  else if (e.target.classList.contains('a-pt') || e.target.classList.contains('a-ptf') || e.target.classList.contains('a-pto')) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai], k = e.target.classList.contains('a-pt') ? 'pt' : e.target.classList.contains('a-pto') ? 'ptOther' : 'ptFail', v = Math.round(+e.target.value * 100) / 100; if (v > 0) a[k] = Math.min(10000, v); else delete a[k]; }
  else if (e.target.classList.contains('a-resr')) { const a = t.acts[+e.target.closest('[data-ai]').dataset.ai]; if (a.res) a.res.r = e.target.value.split('\n').map(x => x.trim()).filter(Boolean); }
  else if (e.target.classList.contains('a-code')) t.acts[+e.target.closest('[data-ai]').dataset.ai].code = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  else if (e.target.classList.contains('s-name')) { const s = t.subs[+e.target.closest('[data-si]').dataset.si], old = s.n; s.n = e.target.value; t.acts.forEach(a => { if (a.subs) a.subs = a.subs.map(x => x === old ? s.n : x); }); }
  else if (e.target.classList.contains('a-retdf')) { const x = t.acts[+e.target.closest('[data-ai]').dataset.ai].ret.items[+e.target.closest('[data-rk]').dataset.rk]; if (e.target.value === '1') delete x.df; else x.df = e.target.value; }
  else if (e.target.classList.contains('a-grp')) { const g = e.target.value.replace(/[|<>]/g, ' ').slice(0, 30); const x = t.acts[+e.target.closest('[data-ai]').dataset.ai]; if (g.trim()) x.grp = g.trim(); else delete x.grp; }
  else if (e.target.classList.contains('s-grp')) { const x = t.subs[+e.target.closest('[data-si]').dataset.si], g = e.target.value.replace(/[|<>]/g, ' ').slice(0, 30); if (g.trim()) x.grp = g.trim(); else delete x.grp; }
  else if (e.target.classList.contains('s-code')) t.subs[+e.target.closest('[data-si]').dataset.si].code = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  else if (/\bcf-(min|max|step)\b/.test(e.target.className)) { const f = t.acts[+e.target.closest('[data-ai]').dataset.ai].custom[+e.target.closest('[data-ci]').dataset.ci]; f[/cf-(min|max|step)/.exec(e.target.className)[1]] = e.target.value === '' ? '' : +e.target.value; }
  else if (e.target.classList.contains('cf-text')) t.acts[+e.target.closest('[data-ai]').dataset.ai].custom[+e.target.dataset.ci].text = e.target.value;
  else if (e.target.classList.contains('cf-ic')) { const f = t.acts[+e.target.closest('[data-ai]').dataset.ai].custom[+e.target.closest('[data-ci]').dataset.ci]; if (e.target.value.trim()) f.ic = e.target.value.trim(); else delete f.ic; }
  else if (e.target.classList.contains('cf-vic')) { const f = t.acts[+e.target.closest('[data-ai]').dataset.ai].custom[+e.target.closest('.cf-vics').dataset.ci]; f.vic = f.vic || {}; if (e.target.value.trim()) f.vic[e.target.dataset.v] = e.target.value.trim(); else delete f.vic[e.target.dataset.v]; if (!Object.keys(f.vic).length) delete f.vic; }
  else if (e.target.classList.contains('cf-opts')) { const f = t.acts[+e.target.closest('[data-ai]').dataset.ai].custom[+e.target.dataset.ci]; f.opts = e.target.value.split(',').map(x => x.trim()).filter(Boolean); if (f.vic) Object.keys(f.vic).forEach(k => { if (!f.opts.includes(k)) delete f.vic[k]; }); const bx = $('.cf-vics[data-ci="' + e.target.dataset.ci + '"]', e.target.closest('[data-ai]')); if (bx) bx.innerHTML = vicHtml(f); }
  else if (e.target.classList.contains('cf-label')) t.acts[+e.target.closest('[data-ai]').dataset.ai].custom[+e.target.closest('[data-ci]').dataset.ci].label = e.target.value;
});
$('#catList').addEventListener('change', e => {
  if (e.target.classList.contains('a-bn-sel')) { const x = catDraft[+e.target.closest('[data-ti]').dataset.ti].acts[+e.target.closest('[data-ai]').dataset.ai], b = x.bonus[+e.target.closest('[data-bi]').dataset.bi], v = e.target.value; if (v === 'free') { b.free = true; b.t = catDraft[+e.target.closest('[data-ti]').dataset.ti].name; b.a = ''; renderCatEditor(); return; } delete b.free; if (!v) { b.t = ''; b.a = ''; } else { const [ci, xi] = v.split(':').map(Number), c = catDraft[ci], y = c && c.acts[xi]; if (c && y) { b.t = c.name; b.a = y.n; } } return; }
  if (e.target.classList.contains('a-stock')) { const a = catDraft[+e.target.closest('[data-ti]').dataset.ti].acts[+e.target.closest('[data-ai]').dataset.ai]; if (e.target.value) a.stock = { mode: e.target.value, kind: (a.stock && a.stock.kind) || '', items: (a.stock && a.stock.items) || [] }; else delete a.stock; renderCatEditor(); return; }
  if (e.target.classList.contains('a-pq')) { const a = catDraft[+e.target.closest('[data-ti]').dataset.ti].acts[+e.target.closest('[data-ai]').dataset.ai]; if (e.target.value) a.pq = e.target.value; else delete a.pq; return; }
  if (e.target.classList.contains('a-minph')) { const a = catDraft[+e.target.closest('[data-ti]').dataset.ti].acts[+e.target.closest('[data-ai]').dataset.ai]; const v = Math.max(0, Math.min(MAX_PHOTOS, Math.floor(+e.target.value) || 0)); a.minPh = v; if (v && !a.f.photo) a.f.photo = 1; renderCatEditor(); return; }
  if (e.target.classList.contains('s-minph')) { const sr = e.target.closest('[data-sr]'), s = catDraft[+e.target.closest('[data-ti]').dataset.ti].subs[+sr.dataset.sr]; const v = Math.max(0, Math.min(MAX_PHOTOS, Math.floor(+e.target.value) || 0)); if (v) s.minPh = v; else delete s.minPh; e.target.value = v; const n = Object.keys(s.f || {}).length + (s.minPh ? 1 : 0); $('.s-count', sr).textContent = '(' + (n ? n + ' rule' + (n > 1 ? 's' : '') : 'follow each activity') + ')'; return; }
  if (e.target.classList.contains('cf-kind')) { const f = catDraft[+e.target.closest('[data-ti]').dataset.ti].acts[+e.target.closest('[data-ai]').dataset.ai].custom[+e.target.closest('[data-ci]').dataset.ci]; f.kind = e.target.value; if (f.kind === 'toggle') f.req = false; if (f.kind === 'spin') { if (f.min == null) f.min = 0; if (f.max == null) f.max = 100; if (!f.step) f.step = 1; } renderCatEditor(); }
});
$('#catList').addEventListener('click', e => {
  const box = e.target.closest('[data-ti]'); if (!box) return; const ti = +box.dataset.ti, t = catDraft[ti];
  const ab = e.target.closest('[data-ai]'), ai = ab ? +ab.dataset.ai : -1;
  if (e.target.closest('.c-del')) { catDraft.splice(ti, 1); catSel.view = 'act'; catSel.ai = 0; renderCatEditor(); }
  else if (e.target.closest('.a-tgk')) { const ta = $('.a-tg', ab), k = '{' + e.target.closest('.a-tgk').dataset.k + '}', p = ta.selectionStart == null ? ta.value.length : ta.selectionStart; ta.value = ta.value.slice(0, p) + k + ta.value.slice(ta.selectionEnd == null ? p : ta.selectionEnd); t.acts[ai].tg = ta.value; ta.focus(); ta.selectionStart = ta.selectionEnd = p + k.length; }
  else if (e.target.closest('.a-tgclear')) { t.acts[ai].tg = ''; renderCatEditor(); }
  else if (e.target.closest('.a-tgrec')) { const x = t.acts[ai]; if (x.tg && x.tg.trim() && !window.confirm('Replace this activity\'s own message with the recommended one?')) return; x.tg = recTg(t, x); renderCatEditor(); const d = $('[data-ai="' + ai + '"] .a-tgbox'); if (d) d.open = true; toast('Recommended message added. Edit it if you like, then save.', 'success'); }
  else if (e.target.closest('.a-tgprev')) {
    const out = $('.a-tgout', ab), txt = $('.a-tg', ab).value.trim();
    if (!txt) { out.textContent = 'This activity uses the standard message.'; show(out, true); return; }
    api('previewTelegramTemplate', S.token, txt).then(r => { out.innerHTML = r; show(out, true); }).catch(ex => { out.textContent = ex.message; show(out, true); });
  }
  else if (e.target.closest('.a-subchip')) {
    const a = t.acts[ai], cur = (a.subs || []).filter(Boolean), v = e.target.closest('.a-subchip').dataset.s, at = cur.indexOf(v);
    if (at >= 0) { if (cur.length === 1) { toast('An activity must appear under at least one sub category.', 'warning'); return; } cur.splice(at, 1); } else cur.push(v);
    a.subs = (t.subs || []).map(x => x.n).filter(x => x && cur.includes(x));
    allocSubs(t);
    $$('[data-ai]', e.target.closest('[data-ti]')).forEach(ab => { const aa = t.acts[+ab.dataset.ai]; $$('.a-subchip', ab).forEach(c => c.classList.toggle('active', actSubs(aa).includes(c.dataset.s))); });
  }
  else if (e.target.closest('.s-lv')) {
    const sr = e.target.closest('[data-sr]'), s = t.subs[+sr.dataset.sr], row = e.target.closest('.fl-row'), v = e.target.closest('.s-lv').dataset.v;
    s.f = s.f || {}; if (v === '') delete s.f[row.dataset.k]; else s.f[row.dataset.k] = +v;
    if (!Object.keys(s.f).length) delete s.f;
    $$('.s-lv', row).forEach(b => b.classList.toggle('active', b.dataset.v === v));
    const n = Object.keys(s.f || {}).length + (s.minPh ? 1 : 0); $('.s-count', sr).textContent = '(' + (n ? n + ' rule' + (n > 1 ? 's' : '') : 'follow each activity') + ')';
  }
  else if (e.target.closest('.c-icon')) { t.icon = e.target.closest('.c-icon').dataset.i; renderCatEditor(); }
  else if (e.target.closest('.s-add')) { t.subs = t.subs || []; if (t.subs.length >= 12) { toast('At most 12 sub categories.', 'warning'); return; } t.subs.push({ n: '', code: '' }); renderCatEditor(); }
  else if (e.target.closest('.s-del')) { const gone = t.subs.splice(+e.target.closest('[data-si]').dataset.si, 1)[0]; t.acts.forEach(a => { if (gone && a.subs) { a.subs = a.subs.filter(x => x !== gone.n); if (!a.subs.length) delete a.subs; } }); renderCatEditor(); }
  else if (e.target.closest('.c-addact')) { { const na = normAct({}, { n: '' }); na.f.photo = 2; t.acts.push(na); } renderCatEditor(); }
  else if (e.target.closest('.a-dtog')) { const x = t.acts[ai]; if (x.dist && x.dist.on) x.dist.on = false; else x.dist = { on: true, steps: (x.dist && x.dist.steps && x.dist.steps.length) ? x.dist.steps : [{ km: 20, pt: 1 }] }; renderCatEditor(); }
  else if (e.target.closest('.a-dadd')) { const x = t.acts[ai]; x.dist.steps.push({ km: 0, pt: 0 }); renderCatEditor(); }
  else if (e.target.closest('.a-ddel')) { const x = t.acts[ai]; x.dist.steps.splice(+e.target.closest('[data-di]').dataset.di, 1); renderCatEditor(); }
  else if (e.target.closest('.a-sadd')) { const x = t.acts[ai]; x.ptSched = x.ptSched || []; const d = new Date(); d.setDate(d.getDate() + 1); x.ptSched.push({ d: ymd(d), pt: x.pt || 0, ptFail: x.ptFail || 0, ptOther: x.ptOther || 0 }); renderCatEditor(); }
  else if (e.target.closest('.a-sdel')) { const x = t.acts[ai]; x.ptSched.splice(+e.target.closest('[data-pi]').dataset.pi, 1); if (!x.ptSched.length) delete x.ptSched; renderCatEditor(); }
  else if (e.target.closest('.a-bn-add')) { const x = t.acts[ai]; x.bonus = x.bonus || []; x.bonus.push({ t: '', a: '', pt: 0 }); renderCatEditor(); }
  else if (e.target.closest('.a-bn-del')) { const x = t.acts[ai]; x.bonus.splice(+e.target.closest('[data-bi]').dataset.bi, 1); if (!x.bonus.length) delete x.bonus; renderCatEditor(); }
  else if (e.target.closest('.a-del')) { t.acts.splice(ai, 1); catSel.view = 'act'; renderCatEditor(); }
  else if (e.target.closest('.a-stk-kind')) { const a = t.acts[ai]; a.stock.kind = e.target.closest('.a-stk-kind').dataset.k; const keep = (S.stockItems || []).filter(it => !a.stock.kind || a.stock.kind === it.kind).map(it => it.name.toLowerCase()); a.stock.items = (a.stock.items || []).filter(n => keep.includes(n.toLowerCase())); renderCatEditor(); }
  else if (e.target.closest('.a-stk-item')) { const b = e.target.closest('.a-stk-item'), a = t.acts[ai], n = b.dataset.n, l = a.stock.items || []; a.stock.items = l.some(x => x.toLowerCase() === n.toLowerCase()) ? l.filter(x => x.toLowerCase() !== n.toLowerCase()) : l.concat(n); b.classList.toggle('active'); }
  else if (e.target.closest('.a-lk')) { const b = e.target.closest('.a-lk'), a = t.acts[ai], l = lkOf(a); a.lk = l.includes(b.dataset.k) ? l.filter(x => x !== b.dataset.k) : l.concat(b.dataset.k); renderCatEditor(); }
  else if (e.target.closest('.a-res-o')) { const r = t.acts[ai].res; r.o = r.o === false; renderCatEditor(); }
  else if (e.target.closest('.a-res-ph')) { const r = t.acts[ai].res; r.ph = !r.ph; renderCatEditor(); }
  else if (e.target.closest('.a-resb')) {
    const bt = e.target.closest('.a-resb'), r = t.acts[ai].res, k = bt.dataset.k, v = bt.dataset.v; r.b = r.b || {};
    if (k === 'photo') { if (v === 's') { r.ph = true; delete r.b.photo; } else { r.ph = false; r.b.photo = +v; } }
    else if (v === 's') delete r.b[k]; else r.b[k] = +v;
    renderCatEditor();
  }
  else if (e.target.closest('.a-flag') && e.target.closest('.a-flag').dataset.f === 'resOn') { const a = t.acts[ai], r = a.res || {}; a.res = { on: !r.on, r: (r.r && r.r.length) ? r.r : RES_DEFAULT.slice(), o: r.o !== false, ph: r.ph === true }; renderCatEditor(); }
  else if (e.target.closest('.a-flag') && e.target.closest('.a-flag').dataset.f === 'retOn') { const a = t.acts[ai]; a.ret = a.ret && a.ret.on ? Object.assign({}, a.ret, { on: false }) : { on: true, items: (a.ret && a.ret.items) || [] }; renderCatEditor(); }
  else if (e.target.closest('.a-rets')) { const k = +e.target.closest('[data-rk]').dataset.rk, x = t.acts[ai].ret.items[k], on = e.target.closest('.a-rets').dataset.s === '1'; if (on && !stkKind(x.n)) { toast('"' + x.n + '" is not an item in Stock. Add it in Stock first.', 'warning'); return; } x.s = on; renderCatEditor(); }
  else if (e.target.closest('.a-retpick')) { const a = t.acts[ai]; a.ret.items = (a.ret.items || []).concat({ n: e.target.closest('.a-retpick').dataset.n, s: true }); renderCatEditor(); }
  else if (e.target.closest('.a-retall')) {
    const src = t.acts[ai]; let n = 0;
    catDraft.forEach(ty => { if (/pos|sound\s?box|\bsb\b/i.test(ty.name || '')) ty.acts.forEach(x => { if (x !== src) { x.ret = JSON.parse(JSON.stringify(src.ret)); n++; } }); });
    toast('Copied to ' + n + ' other activit' + (n === 1 ? 'y' : 'ies') + '. Save the catalog to keep it.', 'success'); renderCatEditor();
  }
  else if (e.target.closest('.a-retdel')) { t.acts[ai].ret.items.splice(+e.target.closest('.a-retdel').dataset.k, 1); renderCatEditor(); }
  else if (e.target.closest('.a-retclean')) { const a = t.acts[ai]; a.ret.items = (a.ret.items || []).filter(x => stkKind(x.n)); renderCatEditor(); }
  else if (e.target.closest('.a-retadd')) { const a = t.acts[ai], nm = retClean([$('.a-retin', e.target.closest('[data-ai]')).value])[0]; if (nm && !(a.ret.items || []).some(y => y.n.toLowerCase() === nm.toLowerCase())) { const si = (S.stockItems || []).find(z => String(z.name).toLowerCase() === nm.toLowerCase()); a.ret.items = (a.ret.items || []).concat({ n: si ? si.name : nm, s: !!si }); } renderCatEditor(); }
  else if (e.target.closest('.a-flag') && e.target.closest('.a-flag').dataset.f === 'vtOn') { const a = t.acts[ai]; a.vt = a.vt && a.vt.on ? Object.assign({}, a.vt, { on: false }) : { on: true, o: (a.vt && a.vt.o && a.vt.o.length >= 2) ? a.vt.o : [{ n: 'On site' }, { n: 'Remote' }] }; renderCatEditor(); }
  else if (e.target.closest('.a-vtadd')) { const a = t.acts[ai]; a.vt.o.push({ n: 'Visit type ' + (a.vt.o.length + 1) }); renderCatEditor(); }
  else if (e.target.closest('.a-vtdel')) { t.acts[ai].vt.o.splice(+e.target.closest('[data-vk]').dataset.vk, 1); renderCatEditor(); }
  else if (e.target.closest('.a-de')) { const a = t.acts[ai], b = e.target.closest('.a-de'), cur = devDe(a).slice(); a.de = b.dataset.v === '1' ? cur.filter(k => k !== b.dataset.k).concat(b.dataset.k) : cur.filter(k => k !== b.dataset.k); renderCatEditor(); }
  else if (e.target.closest('.a-bulk')) { const a = t.acts[ai]; if (a.bulk) delete a.bulk; else a.bulk = true; renderCatEditor(); }
  else if (e.target.closest('.a-devpts')) { const a = t.acts[ai]; a.devPts = e.target.closest('.a-devpts').dataset.v || ''; renderCatEditor(); }
  else if (e.target.closest('.a-flag')) { const f = e.target.closest('.a-flag').dataset.f; if (f === 'qrchk') t.acts[ai].qrchk = !qcEff(t.name, t.acts[ai], ''); else t.acts[ai][f] = !t.acts[ai][f]; renderCatEditor(); }
  else if (e.target.closest('.a-lv')) {
    const row = e.target.closest('.fl-row'), a = t.acts[ai]; a.f[row.dataset.k] = +e.target.closest('.a-lv').dataset.v; if (row.dataset.k === 'photo' && !a.f.photo) { a.minPh = 0; const mi = $('.a-minph', ab); if (mi) mi.value = 0; }
    $$('.a-lv', row).forEach(b => b.classList.toggle('active', +b.dataset.v === a.f[row.dataset.k]));
    $$('.a-lv', row).forEach(b => b.classList.toggle('must', b.classList.contains('active') && +b.dataset.v === 2));
    { const sm = $('summary span', e.target.closest('.a-fields')); if (sm) sm.textContent = '(' + FIELD_KEYS.filter(k => lvl(a, k) > 0).map(k => FIELD_NAMES[k] + (lvl(a, k) === 2 ? '*' : '')).join(', ') + ')'; }
  }
  else if (e.target.closest('.cf-dir')) { const f = t.acts[ai].custom[+e.target.closest('[data-ci]').dataset.ci]; f.dir = e.target.closest('.cf-dir').dataset.d; renderCatEditor(); }
  else if (e.target.closest('.cf-add')) { const a = t.acts[ai]; a.custom = a.custom || []; if (a.custom.length >= 20) { toast('At most 20 fields per activity.', 'warning'); return; } a.custom.push({ id: 'f' + (++catSeq).toString(36) + Math.random().toString(36).slice(2, 6), label: '', kind: 'text', req: false }); renderCatEditor(); }
  else if (e.target.closest('.cf-also')) {
    const sw = e.target.closest('.cf-also'), det = sw.closest('.cf-also-box'), f = t.acts[ai].custom[+det.dataset.cfi]; if (!f) return;
    const key = String(f.label || '').trim().toLowerCase(), a2 = catDraft[+sw.dataset.t2].acts[+sw.dataset.a2]; a2.custom = a2.custom || [];
    cfAlsoOpen.add(det.dataset.k);
    const at = a2.custom.findIndex(x => x.kind !== 'info' && String(x.label || '').trim().toLowerCase() === key);
    if (at >= 0) a2.custom.splice(at, 1);
    else {
      if (a2.custom.length >= 20) { toast('At most 20 fields per activity.', 'warning'); return; }
      const c = JSON.parse(JSON.stringify(f)); c.id = 'f' + (++catSeq).toString(36) + Math.random().toString(36).slice(2, 6); c.req = false; a2.custom.push(c);
    }
    renderCatEditor();
  }
  else if (e.target.closest('.cf-use')) {
    const a = t.acts[ai], k = e.target.closest('.cf-use').dataset.k; a.custom = a.custom || [];
    const at = a.custom.findIndex(f => String(f.label || '').trim().toLowerCase() === k);
    cfOpen.add(ti + '|' + ai);
    if (at >= 0) a.custom.splice(at, 1);
    else {
      if (a.custom.length >= 20) { toast('At most 20 fields per activity.', 'warning'); return; }
      const src = cfPool(ti, ai)[k]; if (!src) return;
      const c = JSON.parse(JSON.stringify(src.f)); c.id = 'f' + (++catSeq).toString(36) + Math.random().toString(36).slice(2, 6); c.req = false; a.custom.push(c);
    }
    renderCatEditor();
  }
  else if (e.target.closest('.cf-del')) { t.acts[ai].custom.splice(+e.target.closest('[data-ci]').dataset.ci, 1); renderCatEditor(); }
  else if (e.target.closest('.cf-oth')) { const f = t.acts[ai].custom[+e.target.closest('.cf-oth').dataset.ci]; if (f.other) delete f.other; else f.other = true; renderCatEditor(); }
  else if (e.target.closest('.cf-lv')) { const b = e.target.closest('.cf-lv'), f = t.acts[ai].custom[+b.closest('[data-ci]').dataset.ci], v = +b.dataset.v; if (v === 0) f.off = true; else delete f.off; f.req = v === 2 && f.kind !== 'toggle'; $$('.cf-lv', b.parentNode).forEach(x => x.classList.toggle('active', x === b)); }
});
/* column buttons, header buttons and the order of the boxes */
$('#catList').addEventListener('input', e => {
  if (e.target.classList.contains('c-name')) { const b = $('#catList .ce-cat.on span'), h = $('#catList .ce-h:not(:first-child), #catList .ce-col + .ce-col .ce-h'); if (b) b.textContent = e.target.value || 'New category'; if (h) h.textContent = (e.target.value || 'New category') + ' · activities'; }
  else if (e.target.classList.contains('a-name')) { const b = $('#catList .ce-actb.on span'); if (b) b.textContent = e.target.value || 'New activity'; }
});
/** Up / down arrows on a category or an activity (the order here is the order staff see). */
const ceMv = (kind, i, n) => '<span class="ce-mvs"><span class="ce-mv' + (i === 0 ? ' off' : '') + '" data-k="' + kind + '" data-i="' + i + '" data-d="-1" role="button" aria-label="Move up"><i class="bi bi-chevron-up"></i></span><span class="ce-mv' + (i === n - 1 ? ' off' : '') + '" data-k="' + kind + '" data-i="' + i + '" data-d="1" role="button" aria-label="Move down"><i class="bi bi-chevron-down"></i></span></span>';
$('#catList').addEventListener('click', e => {
  const mv = e.target.closest('.ce-mv');
  if (mv) {
    if (mv.classList.contains('off')) return;
    const list = mv.dataset.k === 'cat' ? catDraft : (catDraft[catSel.ti] || {}).acts, i = +mv.dataset.i, j = i + +mv.dataset.d;
    if (!list || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    if (mv.dataset.k === 'cat') { if (catSel.ti === i) catSel.ti = j; else if (catSel.ti === j) catSel.ti = i; }
    else { if (catSel.ai === i) catSel.ai = j; else if (catSel.ai === j) catSel.ai = i; }
    renderCatEditor(); return;
  }
  const t = catDraft[catSel.ti];
  const cat = e.target.closest('.ce-cat'), act = e.target.closest('.ce-actb');
  if (cat) { catSel = { ti: +cat.dataset.cti, ai: 0, view: catDraft[+cat.dataset.cti].acts.length ? 'act' : 'cat' }; renderCatEditor(); }
  else if (act) { catSel.ai = +act.dataset.cai; catSel.view = 'act'; renderCatEditor(); }
  else if (e.target.closest('.ce-catset')) { catSel.view = 'cat'; renderCatEditor(); }
  else if (e.target.closest('.ce-addcat')) $('#catAdd').click();
  else if (e.target.closest('.ce-addact')) { if (!t) return; const na = normAct({}, { n: '' }); na.f.photo = 2; t.acts.push(na); catSel = { ti: catSel.ti, ai: t.acts.length - 1, view: 'act' }; renderCatEditor(); const nm = $('#catList .a-name'); if (nm) nm.focus(); }
  else if (e.target.closest('.ce-cancel')) catModal.hide();
  else if (e.target.closest('.ce-save')) $('#catSave').click();
  else if (e.target.closest('.ord-up, .ord-dn')) {
    const b = e.target.closest('.ord-up, .ord-dn'), a = t && t.acts[catSel.ai]; if (!a) return;
    const list = ordList(a, t).map(x => x.k), i = list.indexOf(b.dataset.k), j = b.classList.contains('ord-up') ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]]; a.ord = list; renderCatEditor();
  }
  else if (e.target.closest('.ord-reset')) { const a = t && t.acts[catSel.ai]; if (a) { delete a.ord; renderCatEditor(); } }
});
$('#catList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('a-gvin')) { e.preventDefault(); const b = e.target.closest('[data-ai]'); if (b) $('.a-gvadd', b).click(); } if (e.key === 'Enter' && e.target.classList.contains('a-retin')) { e.preventDefault(); const b = e.target.closest('[data-ai]'); if (b) $('.a-retadd', b).click(); } if ((e.key === ' ' || e.key === 'Enter') && e.target.classList && e.target.classList.contains('ce-sw')) { e.preventDefault(); e.target.click(); } });
$('#recAll').addEventListener('click', async () => {
  const btn = $('#recAll'), msg = $('#recMsg'), draft = JSON.parse(JSON.stringify(CATALOG)); let todo = 0, kept = 0;
  draft.forEach(t => (t.acts || []).forEach(x => { if (x.tg && x.tg.trim()) kept++; else todo++; }));
  if (!todo) { msg.textContent = 'Every activity already has its own message.'; msg.className = 'small text-muted'; return; }
  if (!window.confirm(todo + ' activities will get a recommended message.' + (kept ? '\n' + kept + ' already have their own message (kept).' : '') + '\n\nContinue?')) return;
  busy(btn, true, 'Saving…');
  try {
    draft.forEach(t => (t.acts || []).forEach(x => { if (!(x.tg && x.tg.trim())) x.tg = recTg(t, x); }));
    const out = await api('saveCatalog', S.token, draft);
    setCatalog(out); setType(curType); S.cards.forEach(applyType); renderCatSummary();
    msg.textContent = todo + ' activities now have a recommended message. You can edit each one in Categories & activities.'; msg.className = 'small text-success';
  } catch (ex) { msg.textContent = ex.message; msg.className = 'small text-danger'; }
  busy(btn, false);
});
$('#catSave').addEventListener('click', async () => {
  const btn = $('#catSave'), err = $('#catError'); show(err, false); busy(btn, true, 'Saving…');
  try {
    const out = await api('saveCatalog', S.token, catDraft);
    setCatalog(out); setType(curType); S.cards.forEach(applyType); renderCatSummary(); catModal.hide(); toast('Categories saved.', 'success'); if (typeof loadTemplate === 'function') loadTemplate();      // new fields get their Telegram placeholders right away
  } catch (ex) { err.textContent = ex.message; show(err, true); }
  busy(btn, false);
});

/* ============================ Record ID format (admin) ============================ */
const idNote = (m, ok) => { const el = $('#idMsg'); el.textContent = m; el.className = 'small ' + (ok ? 'text-success' : 'text-danger'); };
let idTimer = 0;
async function loadIdFormat() {
  try {
    const r = await api('getIdFormat', S.token);
    $('#idFmt').value = r.format; $('#idStatus').textContent = r.isDefault ? 'Default' : 'Custom'; $('#idSample').textContent = r.sample; S.idDefault = r.defaultFormat;
    $('#idChips').innerHTML = r.tokens.map(k => k === 'SEQ' ? '<button type="button" class="chip" data-k="SEQ3">{SEQ3}</button>' : '<button type="button" class="chip" data-k="' + k + '">{' + k + '}</button>').join('') + '<button type="button" class="chip" data-k="-">-</button><button type="button" class="chip" data-k="/">/</button>';
    idNote('', true);
  } catch (e) { idNote(e.message, false); }
}
$('#idChips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return; const ta = $('#idFmt'), k = b.dataset.k.length > 1 ? '{' + b.dataset.k + '}' : b.dataset.k, p = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
  ta.value = ta.value.slice(0, p) + k + ta.value.slice(ta.selectionEnd == null ? p : ta.selectionEnd); ta.focus(); ta.dispatchEvent(new Event('input'));
});
$('#idFmt').addEventListener('input', () => {
  clearTimeout(idTimer);
  idTimer = setTimeout(async () => { try { const r = await api('previewIdFormat', S.token, $('#idFmt').value); $('#idSample').textContent = r.sample; idNote('', true); } catch (e) { $('#idSample').textContent = '—'; idNote(e.message, false); } }, 400);
});
$('#idSave').addEventListener('click', async () => {
  const b = $('#idSave'); busy(b, true, 'Saving…');
  try { const r = await api('saveIdFormat', S.token, $('#idFmt').value); $('#idFmt').value = r.format; $('#idStatus').textContent = r.isDefault ? 'Default' : 'Custom'; $('#idSample').textContent = r.sample; idNote('Saved. New records use this ID.', true); }
  catch (e) { idNote(e.message, false); }
  busy(b, false);
});
$('#idReset').addEventListener('click', () => { $('#idFmt').value = S.idDefault || '{CODE}-{YYYYMMDD}-{SEQ3}'; $('#idFmt').dispatchEvent(new Event('input')); });

/* ============================ Merchant history lookup (everyone) ============================ */
const lkModal = new bootstrap.Modal($('#lkModal'));
$('#lkBtn').addEventListener('click', () => { lkModal.show(); setTimeout(() => $('#mhQ').focus(), 400); });
$('#mhScan').addEventListener('click', () => { S.qcCard = null; S.scanTarget = null; S.snInput = null; S.mhScan = true; scanMode(false); lkModal.hide(); setTimeout(() => scanModal.show(), 350); });
$('#scanModal').addEventListener('hidden.bs.modal', () => { if (S.mhScan) { S.mhScan = false; setTimeout(() => lkModal.show(), 250); } });      // the scanner was closed without a QR: back to the lookup
$('#mhGo').addEventListener('click', () => mhRun($('#mhQ').value));
$('#mhQ').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); mhRun($('#mhQ').value); } });
async function mhRun(q) {
  const out = $('#mhOut'); q = String(q || '').trim();
  if (q.length < 3) { out.innerHTML = '<div class="small text-danger">Type or scan at least 3 characters.</div>'; return; }
  out.innerHTML = '<div class="small text-muted">Looking up…</div>';
  try {
    const d = await api('lookupMid', S.token, q);
    if (!d.count) { out.innerHTML = '<div class="small"><b>No record found</b> for “' + esc(d.q) + '”.</div>'; return; }
    const st = { Pending: 'pill-warn', Approved: 'pill-ok', Returned: 'pill-bad', Rejected: 'pill-bad' };
    out.innerHTML = '<div class="lk-sum"><b>' + esc(d.merchants.join(' · ') || d.q) + '</b><div class="small text-muted">' + esc(d.mids.join(' · ')) + '</div><div class="small mt-1"><b>' + d.count + '</b> record' + (d.count > 1 ? 's' : '') + ' · ' + esc(fmtD(d.first)) + ' → ' + esc(fmtD(d.last)) + (d.count > 100 ? ' · showing the latest 100' : '') + (d.by === 'name' ? ' · found by name' : '') + '</div></div>' +
      d.rows.map(r => '<div class="lk-row"><div class="d-flex justify-content-between gap-2"><b>' + esc(shortName(r.type)) + (r.sub ? ' · ' + esc(r.sub) : '') + ' · ' + esc(r.activity) + '</b><span class="small text-muted text-nowrap">' + esc(fmtD(r.date)) + '</span></div>' +
        '<div class="small text-muted">' + esc(r.user) + (r.branch ? ' · ' + esc(r.branch) : '') + (d.by === 'name' ? ' · ' + esc(r.merchant) + ' ' + esc(r.midLabel) + ' ' + esc(r.mid) : '') + ' · <span class="font-monospace">' + esc(r.stamp) + '</span></div>' +
        (r.remarks ? '<div class="small">' + esc(r.remarks) + '</div>' : '') +
        '<div class="small mt-1">' + (r.status ? '<span class="pill ' + (st[r.status] || '') + '">' + esc(r.status) + '</span> ' : '') + (r.archived ? '<span class="pill">Archived</span> ' : '') + (r.photos ? '<span class="text-muted">' + r.photos + ' photo' + (r.photos > 1 ? 's' : '') + '</span> ' : '') + (r.link ? '<a href="' + esc(r.link) + '" target="_blank" rel="noopener">Open in Telegram</a>' : '') + '</div></div>').join('');
  } catch (e) { out.innerHTML = '<div class="small text-danger">' + esc(e.message) + '</div>'; }
}

/* ============================ CC on Telegram alerts (admin) ============================ */
const ccNote = (m, ok) => { const el = $('#ccMsg'); el.textContent = m; el.className = 'small ' + (ok ? 'text-success' : 'text-danger'); };
function ccPaint(d) {
  $('#ccOn').checked = d.on; $('#ccLabel').value = d.label; $('#ccStatus').textContent = d.on ? 'On' : 'Off';
  const chip = (u, role) => '<button type="button" class="chip cc-p' + (u.skip ? '' : ' active') + '" data-u="' + esc(u.name) + '" title="' + (u.tg ? 'Mentioned as ' + esc(u.tg) : 'No Telegram username yet: this person cannot be mentioned') + '">' + esc(u.name) + (role === 'sup' && u.branch ? ' · ' + esc(u.branch) : '') + (u.tg ? '' : ' ⚠') + '</button>';
  $('#ccAdmins').innerHTML = d.adminList.length ? d.adminList.map(u => chip(u, 'adm')).join('') : '<span class="small text-muted">No admin accounts.</span>';
  $('#ccSups').innerHTML = d.supList.length ? d.supList.map(u => chip(u, 'sup')).join('') : '<span class="small text-muted">No Admin Lite accounts.</span>';
  $('#ccPrev').innerHTML = d.preview.length ? d.preview.map(b => '<div><b>' + esc(b.branch) + '</b>: ' + (b.people.length ? b.people.map(p => p.tg ? esc(p.tg) : '<span class="text-muted">' + esc(p.name) + ' (no username)</span>').join(' ') : '<span class="text-muted">nobody</span>') + '</div>').join('') : '<span class="text-muted">No staff with a branch code yet.</span>';
}
async function loadCc() { try { ccPaint(await api('getCcConfig', S.token)); ccNote('', true); } catch (e) { ccNote(e.message, false); } }
$('#ccAdmins').addEventListener('click', e => { const b = e.target.closest('.cc-p'); if (b) b.classList.toggle('active'); });
$('#ccSups').addEventListener('click', e => { const b = e.target.closest('.cc-p'); if (b) b.classList.toggle('active'); });
$('#ccSave').addEventListener('click', async () => {
  const b = $('#ccSave'); busy(b, true, 'Saving…');
  try {
    const skip = $$('#ccAdmins .cc-p, #ccSups .cc-p').filter(x => !x.classList.contains('active')).map(x => x.dataset.u);
    ccPaint(await api('saveCcConfig', S.token, { on: $('#ccOn').checked, label: $('#ccLabel').value.trim(), admins: true, sups: true, skip }));
    ccNote('Saved. New alerts use it.', true);
  } catch (e) { ccNote(e.message, false); }
  busy(b, false);
});

/* ============================ QR Installation type (New / Replacement) ============================ */
function qkPaint(d) { $('#qkOn').checked = d.on; $('#qkDays').value = d.days; $('#qkSkip').value = d.skip || ''; $('#qkGrow').checked = !!d.grow; $('#qkSince').value = d.since || ''; show($('#qkSinceWrap'), !!d.grow); $('#qkToday').textContent = d.grow ? 'Limit today: ' + d.effDays + ' days (' + d.days + ' + ' + (d.effDays - d.days) + ' day' + (d.effDays - d.days === 1 ? '' : 's') + ' since ' + d.since + '). Counts every day, also at the weekend.' : ''; $('#qkNew').value = d.newLabel; $('#qkRep').value = d.repLabel; $('#qkStatus').textContent = d.on ? 'On' : 'Off'; }
function qkNote(t, ok) { const m = $('#qkMsg'); m.textContent = t; m.className = 'small ' + (ok ? 'text-success' : 'text-danger'); }
async function loadQk() { try { qkPaint(await api('getQrKindConfig', S.token)); qkNote('', true); } catch (e) { qkNote(e.message, false); } }
$('#qkGrow').addEventListener('change', () => { show($('#qkSinceWrap'), $('#qkGrow').checked); if ($('#qkGrow').checked && !$('#qkSince').value) $('#qkSince').value = ymd(new Date()); });
$('#qkSave').addEventListener('click', async () => {
  const b = $('#qkSave'); busy(b, true, 'Saving…');
  try {
    qkPaint(await api('saveQrKindConfig', S.token, { on: $('#qkOn').checked, days: Number($('#qkDays').value) || 0, skip: $('#qkSkip').value.trim(), grow: $('#qkGrow').checked, since: $('#qkSince').value, newLabel: $('#qkNew').value.trim(), repLabel: $('#qkRep').value.trim() }));
    qkNote('Saved. New records use it.', true);
  } catch (e) { qkNote(e.message, false); }
  busy(b, false);
});

/* ============================ Photo stamp settings ============================ */
const stampModal = new bootstrap.Modal($('#stampModal'));
let stDraft = null;
function previewMap() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#ece8df'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#fff'; x.fillRect(0, 110, 256, 22); x.fillRect(120, 0, 18, 256);
  x.fillStyle = '#cfe3c6'; x.fillRect(10, 150, 90, 80);
  x.fillStyle = '#ea4335'; x.beginPath(); x.arc(128, 112, 20, Math.PI * 0.8, Math.PI * 0.2, false); x.lineTo(128, 150); x.closePath(); x.fill();
  x.fillStyle = '#7b1a10'; x.beginPath(); x.arc(128, 112, 7, 0, 7); x.fill();
  return c;
}
async function drawStampPreview() {
  const cv = $('#stampPrev'), x = cv.getContext('2d'), w = cv.width, hh = cv.height, c = stDraft;
  const g = x.createLinearGradient(0, 0, w, hh); g.addColorStop(0, '#8a97a8'); g.addColorStop(1, '#3a4658');
  x.fillStyle = g; x.fillRect(0, 0, w, hh);
  let logo = null;
  if (c.logo) {
    if (c.logoData) { logo = await new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = c.logoData; }); }
    else { const lc = document.createElement('canvas'); lc.width = 200; lc.height = 80; const lx = lc.getContext('2d'); lx.fillStyle = '#9aa5b4'; lx.font = '700 40px sans-serif'; lx.textAlign = 'center'; lx.textBaseline = 'middle'; lx.fillText('LOGO', 100, 42); logo = lc; }
  }
  const lat = 13.36813, lon = 103.838707;
  drawStamp(x, w, hh, {
    title: c.title && c.titleText ? c.titleText : '', user: c.user ? (S.user ? S.user.username : 'Sok Dara') : '', time: c.time,
    coords: c.coords ? coordText({ lat, lon }) : '',
    addr: c.addr ? '7PQ8+2X, Ring Road, Siem Reap, Cambodia' : '',
    compass: c.compass ? { deg: hdg.v != null ? hdg.v : 325 } : null, compassScale: c.compassScale, opCompass: c.opCompass, opText: c.opText, opMap: c.opMap, opLogo: c.opLogo, fontColor: c.fontColor,
    map: c.map ? previewMap() : null, logo, fontScale: c.fontScale, mapScale: c.mapScale, logoScale: c.logoScale
  }, Date.now());
}
function readStampForm() {
  $$('.st-opt').forEach(el => { stDraft[el.dataset.k] = el.checked; });
  $$('.st-size').forEach(el => { stDraft[el.dataset.k] = +el.value; });
  $('#stFontVal').textContent = stDraft.fontScale + '%'; $('#stMapVal').textContent = stDraft.mapScale + '%'; $('#stZoomVal').textContent = stDraft.mapZoom; $('#stLogoVal').textContent = stDraft.logoScale + '%';
  stDraft.titleText = $('#stTitle').value.trim().slice(0, 40);
  $$('.st-pct').forEach(el => { const v = $('#' + el.id + 'Val'); if (v) v.textContent = stDraft[el.dataset.k] + '%'; });
  $$('.st-col').forEach(el => el.classList.toggle('on', el.dataset.c.toLowerCase() === String(stDraft.fontColor).toLowerCase()));
  $('#stColor').value = /^#[0-9a-f]{6}$/i.test(stDraft.fontColor) ? stDraft.fontColor : '#ffffff';
}
function openStampSettings() {
  stDraft = Object.assign({}, stampCfg);
  $$('.st-opt').forEach(el => { el.checked = !!stDraft[el.dataset.k]; });
  $('#stTitle').value = stDraft.titleText;
  $$('.st-size').forEach(el => { el.value = stDraft[el.dataset.k]; });
  $('#stFontVal').textContent = stDraft.fontScale + '%'; $('#stMapVal').textContent = stDraft.mapScale + '%'; $('#stZoomVal').textContent = stDraft.mapZoom; $('#stLogoVal').textContent = stDraft.logoScale + '%';
  $('#stLogoNote').textContent = stDraft.logoData ? 'Your logo is set.' : 'No logo chosen yet. Pick an image (PNG with a transparent background works best).';
  drawStampPreview(); stampModal.show();
}
$$('.st-opt').forEach(el => el.addEventListener('change', () => { readStampForm(); drawStampPreview(); }));
$$('.st-size').forEach(el => el.addEventListener('input', () => { readStampForm(); drawStampPreview(); }));
$$('.st-col').forEach(b => b.addEventListener('click', () => { stDraft.fontColor = b.dataset.c; readStampForm(); drawStampPreview(); }));
$('#stColor').addEventListener('input', e => { stDraft.fontColor = e.target.value; readStampForm(); drawStampPreview(); });
$('#stCompass').addEventListener('change', e => { if (e.target.checked) startCompass(); });
$('#stTitle').addEventListener('input', () => { readStampForm(); drawStampPreview(); });
/** Cuts empty margins off a logo (transparent edges, or white edges when the picture has no transparency) so it fills its box. */
function trimLogo(c) {
  try {
    const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
    let hasAlpha = false; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { hasAlpha = true; break; }
    const empty = i => hasAlpha ? d[i + 3] < 12 : (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245);
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!empty((y * w + x) * 4)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1)) return c;
    const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
    o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
    return o;
  } catch (e) { return c; }
}
$('#stLogoFile').addEventListener('change', e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => {
    const r = Math.min(1, 400 / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    stDraft.logoData = trimLogo(c).toDataURL('image/png'); stDraft.logo = true; $('#stLogo').checked = true;
    $('#stLogoNote').textContent = 'Logo ready. Press Save to keep it.'; drawStampPreview();
  };
  im.onerror = () => { URL.revokeObjectURL(url); toast('That image could not be read.', 'warning'); };
  im.src = url;
});
$('#stLogoClear').addEventListener('click', () => { stDraft.logoData = ''; $('#stLogoNote').textContent = 'Logo removed. Press Save to keep this.'; drawStampPreview(); });
$('#stSave').addEventListener('click', () => {
  readStampForm(); stampCfg = Object.assign({}, STAMP_DEF, stDraft); saveStampCfg();
  const { logoData, ...pub } = stampCfg;
  api('saveStampConfig', S.token, pub, logoData || '').then(() => toast('Photo stamp saved for all staff.', 'success'), e => toast('Saved on this phone only: ' + e.message, 'danger'));
  stampModal.hide(); if (stampCfg.compass) startCompass();
  if (geo.pos) { loadMap(geo.pos); try { geo.mapLookup.then(paintLoc); } catch (e) {} }   // new zoom: redraw the map picture
  if (stampOn && needGeo()) refreshGeo(10000);
});


/* ============================ Stock tab (admin + supervisor) ============================ */
S.st = { period: 'month', branch: '', item: '', user: '', status: 'In stock', data: null };
const stFrom = () => { const n = new Date(); return S.st.period === 'month' ? ymd(new Date(n.getFullYear(), n.getMonth(), 1)) : S.st.period === '30' ? ymd(new Date(n.getTime() - 29 * 864e5)) : ''; };
const stBars = (rows, cls) => { const mx = Math.max(1, ...rows.map(r => r.n)); return rows.length ? rows.map(r => '<div class="small d-flex justify-content-between"><span class="text-truncate">' + esc(r.name) + '</span><b>' + r.n + '</b></div><div class="stk-bar ' + (cls || '') + ' mb-1" style="width:' + Math.max(2, Math.round(r.n / mx * 100)) + '%"></div>').join('') : '<div class="small text-muted">No data</div>'; };
const stPillOf = st => '<span class="st-pill ' + (st === 'In stock' || st === 'Reserved' ? 'st-i' : st === 'Used' ? 'st-u' : st === 'Faulty' ? 'st-f' : 'st-h') + '">' + esc(st) + '</span>';
async function loadStock(light) {
  const admin = S.user.role === 'Admin', my = S.st.seq = (S.st.seq || 0) + 1;
  if (!admin && !S.st.init) { S.st.init = true; S.st.branch = String(S.user.branch || '').toUpperCase().split(/[\s,;]+/).filter(Boolean)[0] || ''; }      // a supervisor starts on their own branch and may look at the others
  show($('#stBranchWrap'), admin); show($('#stItemsCard'), admin); ['#stInCard', '#stResvCard'].forEach(id => show($(id), admin));      // Admin Lite: view only, own branch only
  try {
    $('#pane-stock').classList.add('is-loading');
    const d = await api('getStockDash', S.token, { from: stFrom(), branch: S.st.branch, item: S.st.item });
    if (my !== S.st.seq) return;      // a newer chip was tapped meanwhile: this answer is old
    S.st.data = d;
    S.st.mine = String(d.branch || '').toUpperCase();
    { const other = !admin && S.st.branch !== S.st.mine; $('#stViewNote').innerHTML = other ? '<i class="bi bi-eye me-1"></i>You are looking at ' + (S.st.branch ? 'branch <b>' + esc(S.st.branch) + '</b>' : '<b>all branches</b>') + '. You can only use or change the stock of your own branch (<b>' + esc(S.st.mine) + '</b>).' : ''; show($('#stViewNote'), other); }
    S.stockItems = d.items;
    $('#stPeriod').innerHTML = [['month', 'This month'], ['30', 'Last 30 days'], ['all', 'All time']].map(p => '<button type="button" class="chip' + (S.st.period === p[0] ? ' active' : '') + '" data-v="' + p[0] + '">' + p[1] + '</button>').join('');
    $('#stBranch').innerHTML = [''].concat(d.branches).map(b => '<button type="button" class="chip' + (S.st.branch === b ? ' active' : '') + '" data-v="' + esc(b) + '">' + (b || 'All') + '</button>').join('');
    $('#stItem').innerHTML = [''].concat(d.items.map(i => i.name)).map(b => '<button type="button" class="chip' + (S.st.item === b ? ' active' : '') + '" data-v="' + esc(b) + '">' + (esc(b) || 'All') + '</button>').join('');
    const t = d.totals, p = d.period;
    $('#stKpi').innerHTML = [['In stock now', t.remaining], ['Stock in (input)', p.stockIn], ['Used', p.out], ['Merchant liability', (d.liab || {}).total || 0], ['Reserved', t.reserved], ['To decide', t.pending], ['Returned to stock (decided)', p.back], ['Faulty', t.faulty], ['Sent to HO', t.ho], ['Low items', t.low]].map(k => '<div class="kpi-s"' + (k[0] === 'Low items' && k[1] ? ' style="background:#fffbeb;border-color:#fcd34d"' : '') + '><b>' + k[1] + '</b><span>' + k[0] + '</span></div>').join('');
    const mx = Math.max(1, ...d.stock.map(r => r.remaining));
    $('#stRemain').innerHTML = d.stock.length ? d.stock.map(r => '<div class="d-flex justify-content-between small"><span>' + esc(r.item) + ' <span class="text-muted">· ' + esc(r.branch) + (r.kind === 'qty' ? ' · qty' : '') + '</span>' + (r.isLow ? ' <span class="st-pill st-h">Low</span>' : '') + '</span><span><b>' + r.remaining + '</b>' + (r.kind === 'qty' && r.reserved ? ' <span class="text-muted">· reserved ' + r.reserved + '</span>' : '') + (r.faulty ? ' <span class="text-muted">· faulty ' + r.faulty + '</span>' : '') + (r.ho ? ' <span class="text-muted">· HO ' + r.ho + '</span>' : '') + (r.oldest > 30 ? ' <span class="text-muted">· oldest ' + r.oldest + 'd</span>' : '') + '</span></div><div class="stk-bar ' + (r.isLow ? 'o' : '') + ' mb-2" style="width:' + Math.max(2, Math.round(Math.max(0, r.remaining) / mx * 100)) + '%"></div>').join('') : '<div class="small text-muted">No stock yet. Add items below, then stock in.</div>';
    const wm = Math.max(1, ...d.weeks.map(w => Math.max(w.inn, w.ret || 0, w.out)));
    $('#stWeeks').innerHTML = d.weeks.length ? d.weeks.map(w => '<div class="small d-flex justify-content-between"><span>Week of ' + esc(fmtD(w.week)) + '</span><span>input <b>' + w.inn + '</b> · returned <b>' + (w.ret || 0) + '</b> · used <b>' + w.out + '</b></span></div><div class="stk-bar mb-1" style="width:' + Math.max(2, Math.round(w.inn / wm * 100)) + '%"></div><div class="stk-bar mb-1" style="background:#f59e0b;width:' + Math.max(2, Math.round((w.ret || 0) / wm * 100)) + '%"></div><div class="stk-bar g mb-2" style="width:' + Math.max(2, Math.round(w.out / wm * 100)) + '%"></div>').join('') + '<div class="small text-muted"><span style="color:#4f46e5">■</span> stock in (input) &nbsp;<span style="color:#f59e0b">■</span> returned to stock (decided) &nbsp;<span style="color:#1baf7a">■</span> used</div>' : '<div class="small text-muted">No movements in this period.</div>';
    $('#stInSplit').innerHTML = (d.inSplit || []).length ? '<div class="small">' + d.inSplit.map(x => '<div class="d-flex justify-content-between py-1 border-top"><span>' + esc(x.item) + ' <span class="text-muted">· ' + esc(x.branch) + '</span></span><span>input <b>' + x.inn + '</b> · returned <b>' + x.back + '</b></span></div>').join('') + '</div>' : '<div class="small text-muted">No stock in or returns in this period.</div>';
    const lb = d.liab || { total: 0, byMerchant: [], byItem: [] }; show($('#stLiabWrap'), lb.total > 0); $('#stLiabMer').innerHTML = stBars(lb.byMerchant, 'o'); $('#stLiabItem').innerHTML = stBars(lb.byItem);
    $('#stByBranch').innerHTML = stBars(d.byBranch); $('#stByStaff').innerHTML = stBars(d.byStaff, 'g'); $('#stByMer').innerHTML = stBars(d.byMerchant, 'o'); $('#stByItem').innerHTML = stBars(d.byItem);
    $('#stRecent').innerHTML = d.recent.length ? d.recent.map(l => '<div class="py-1 border-top"><b>' + esc(l.action === 'Stock in' ? 'Stock in (input)' : l.action === 'Return - in stock' ? 'Returned to stock (decided)' : l.action) + '</b> · ' + esc(l.item) + (l.sn ? ' ' + esc(l.sn) : ' ×' + l.qty) + ' <span class="text-muted">· ' + esc(l.branch) + ' · ' + esc(l.by) + (l.merchant ? ' · ' + esc(l.merchant) : '') + (l.reason ? ' · ' + esc(l.reason) : '') + ' · ' + esc(fmtTs(l.ts)) + '</span></div>').join('') : '<div class="text-muted">Nothing yet</div>';
    const rq = $('#rqItem').value; $('#rqItem').innerHTML = d.items.filter(i => i.kind === 'qty').map(i => '<option>' + esc(i.name) + '</option>').join(''); if (rq) $('#rqItem').value = rq;
    show($('#rqBranchWrap'), admin);
    $('#rqList').innerHTML = (d.resQty || []).length ? d.resQty.map(r => '<div class="d-flex justify-content-between align-items-center py-1 border-top" data-item="' + esc(r.item) + '" data-branch="' + esc(r.branch) + '" data-tid="' + esc(r.tid) + '"><div class="min-w-0"><b>' + esc(r.item) + ' × 1</b> <span class="st-pill st-i">Reserved</span><div class="text-muted text-truncate">TID ' + esc(r.tid) + (r.merchant ? ' · ' + esc(r.merchant) : '') + ' · ' + esc(r.branch) + ' · ' + esc(r.by) + ' · ' + esc(fmtD(r.ts)) + (r.note ? ' · ' + esc(r.note) : '') + '</div></div>' + (S.user.role === 'Admin' || String(r.branch).toUpperCase() === S.st.mine ? '<button type="button" class="btn btn-soft btn-sm flex-none rq-rel">Release</button>' : '') + '</div>').join('') : '<div class="text-muted">Nothing reserved.</div>';
    const opts = d.items.map(i => '<option value="' + esc(i.name) + '">' + esc(i.name) + (i.kind === 'qty' ? ' (qty)' : '') + '</option>').join('');
    $('#siItemList').innerHTML = d.items.map(i => '<option value="' + esc(i.name) + '">' + (i.kind === 'qty' ? 'quantity' : 'serial numbers') + '</option>').join('');
    $('#aqItem').innerHTML = d.items.filter(i => i.kind === 'qty').map(i => '<option>' + esc(i.name) + '</option>').join('');
    show($('#siBranchWrap'), admin); siKind(); paintStatusChips(); loadSnRows(); if (!light) loadPending();
    if (admin) paintItems();
  } catch (e) { toast(e.message, 'danger'); }
  if (my === S.st.seq) $('#pane-stock').classList.remove('is-loading');
}
bindSlicer('stPeriod', 'fPeriodX', () => {});
for (const [box, key] of [['stPeriod', 'period'], ['stBranch', 'branch'], ['stItem', 'item']]) $('#' + box).addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.st[key] = b.dataset.v; $$('.chip', $('#' + box)).forEach(x => x.classList.toggle('active', x === b)); loadStock(true); });
/* ---- returns waiting for a decision (admin / supervisor) ---- */
async function loadPending() {
  if (!S.user || S.user.role !== 'Admin') { show($('#stPendCard'), false); return; }
  try {
    const d = await api('getStockPending', S.token), lost = d.lost || [], n = d.sns.length + d.qty.reduce((a, q) => a + q.n, 0) + lost.length;
    $('#stPendN').textContent = n; show($('#stPendCard'), n > 0);
    const opts = '<div class="d-flex flex-wrap gap-2 mt-2 pd-act"><button type="button" class="btn btn-success btn-sm pd-in">In stock</button><button type="button" class="btn btn-outline-danger btn-sm pd-fa">Faulty…</button><button type="button" class="btn btn-outline-secondary btn-sm pd-ho">Send to HO</button></div><div class="hidden pd-why mt-2"><input class="form-control form-control-sm pd-reason" maxlength="100" placeholder="Reason it is faulty"><button type="button" class="btn btn-danger btn-sm mt-2 pd-fa-ok">Mark faulty</button></div>';
    const pk = {}, pko = [];      // one package per merchant + record ID: every returned item of that record is decided together
    d.sns.forEach(x => { const k = (x.merchant || '') + '\u0001' + (x.rec || x.sn); if (!pk[k]) { pk[k] = { merchant: x.merchant, mid: x.mid, rec: x.rec, by: x.by, date: x.date, notes: [], lines: [] }; pko.push(k); } pk[k].lines.push({ sn: x.sn, t: '<b>' + esc(x.sn) + '</b> · ' + esc(x.item) + ' <span class="text-muted">' + esc(x.branch) + '</span>' }); if (x.note) pk[k].notes.push(x.note); });
    d.qty.forEach(q => { const k = (q.merchant || '') + '\u0001' + (q.rec || q.item + q.branch); if (!pk[k]) { pk[k] = { merchant: q.merchant, mid: q.mid, rec: q.rec, by: q.by, date: '', notes: [], lines: [] }; pko.push(k); } pk[k].lines.push({ item: q.item, branch: q.branch, rec: q.rec || '', qty: q.n, t: '<b>' + esc(q.item) + '</b> × ' + q.n + ' <span class="text-muted">' + esc(q.branch) + '</span>' }); if (q.note) pk[k].notes.push(q.note); });
    $('#stPend').innerHTML = pko.map(k => { const g = pk[k]; return '<div class="rv-item pd-pack" data-lines="' + esc(JSON.stringify(g.lines.map(l => ({ sn: l.sn, item: l.item, branch: l.branch, rec: l.rec, qty: l.qty })))) + '"><div class="d-flex justify-content-between gap-2"><b>' + esc(g.merchant || 'Package') + '</b><span class="small text-muted">' + g.lines.length + ' item' + (g.lines.length > 1 ? 's' : '') + '</span></div>' +
        '<div class="small text-muted">' + esc([g.mid ? 'MID ' + g.mid : '', g.rec ? 'Record ' + g.rec : '', g.by ? 'by ' + g.by : '', g.date ? fmtD(g.date) : ''].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="small mt-1">' + g.lines.map((l, i) => '<label class="d-flex align-items-center gap-2 py-1 m-0" style="font-weight:400"><input type="checkbox" class="form-check-input pd-sin m-0" data-i="' + i + '"' + (l.sn ? ' checked' : '') + '><span class="flex-grow-1">' + l.t + '</span></label>').join('') + '<div class="text-muted" style="font-size:11px">Tick = added to the stock when you press In stock (S/N items). Not ticked = only recorded, not added to the stock.</div></div>' + (g.notes.length ? '<div class="rv-note">' + esc(g.notes.filter((x, i, a) => a.indexOf(x) === i).join(' · ')) + '</div>' : '') + opts + '</div>'; }).join('') +
      lost.map(x => '<div class="rv-item" data-lrec="' + esc(x.rec) + '" data-litem="' + esc(x.item) + '" data-lsn="' + esc(x.sn || '') + '"><div class="d-flex justify-content-between gap-2"><b>' + esc(x.item) + (x.sn ? ' ' + esc(x.sn) : ' ×' + x.n) + '</b><span class="badge text-bg-secondary">Lost</span></div><div class="small text-muted">' + esc([x.by, x.merchant, x.mid ? 'MID ' + x.mid : '', x.date ? fmtD(x.date) : ''].filter(Boolean).join(' · ')) + '</div><div class="d-flex flex-wrap gap-2 mt-2"><button type="button" class="btn btn-success btn-sm pd-found">Found: back in stock</button><button type="button" class="btn btn-outline-secondary btn-sm pd-lost">Confirm lost</button></div></div>').join('');
  } catch (e) { show($('#stPendCard'), false); }
}
$('#stPend').addEventListener('click', async e => {
  const it = e.target.closest('.rv-item'); if (!it) return;
  if (it.dataset.lrec !== undefined) {      // a lost item: found = back in stock; confirm = stock stays as it is
    const found = !!e.target.closest('.pd-found'); if (!found && !e.target.closest('.pd-lost')) return;
    busy(e.target.closest('button'), true, 'Saving…');
    try { await api('stockLostDecide', S.token, { rec: it.dataset.lrec, item: it.dataset.litem, sn: it.dataset.lsn || '', decision: found ? 'found' : 'confirm' }); toast(found ? 'Returned to stock.' : 'Confirmed lost.', 'success'); loadStock(); } catch (ex) { toast(ex.message, 'danger'); busy(e.target.closest('button'), false); }
    return;
  }
  if (e.target.closest('.pd-fa')) { show($('.pd-why', it), true); $('.pd-reason', it).focus(); return; }
  const dec = e.target.closest('.pd-in') ? 'in' : e.target.closest('.pd-ho') ? 'ho' : e.target.closest('.pd-fa-ok') ? 'faulty' : ''; if (!dec) return;
  const reason = dec === 'faulty' ? $('.pd-reason', it).value.trim() : '';
  if (dec === 'faulty' && !reason) { toast('Write the reason it is faulty.', 'warning'); return; }
  let lines = []; try { lines = JSON.parse(it.dataset.lines || '[]'); } catch (x) {}
  busy(e.target.closest('button'), true, 'Saving…');
  try {
    const tick = $$('.pd-sin', it).map(c => c.checked);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], stk = dec !== 'in' || tick[i];      // In stock: only the ticked lines go into the stock; the others are cleared and recorded only
      if (!stk && l.sn) continue;      // a serial item that is not ticked stays in the list
      await api('stockDecide', S.token, l.sn ? { decision: dec, reason, sn: l.sn } : { decision: stk ? dec : 'drop', reason, item: l.item, branch: l.branch, qty: l.qty, rec: l.rec });
    }
    toast('Saved', 'success'); loadStock();
  } catch (ex) { toast(ex.message, 'danger'); busy(e.target.closest('button'), false); loadStock(); }
});
$('#rqSave').addEventListener('click', async () => {
  const btn = $('#rqSave'), msg = $('#rqMsg'); msg.textContent = '';
  if (!$('#rqTid').value.trim()) { msg.className = 'small mt-2 text-danger'; msg.textContent = 'Enter the TID.'; $('#rqTid').focus(); return; }
  busy(btn, true, 'Saving…');
  try {
    await api('stockReserveQty', S.token, { item: $('#rqItem').value, branch: $('#rqBranch').value.trim(), tid: $('#rqTid').value.trim(), merchant: $('#rqMer').value.trim(), note: $('#rqNote').value.trim() });
    msg.className = 'small mt-2 text-success'; msg.textContent = 'Reserved 1 ' + $('#rqItem').value + ' for TID ' + $('#rqTid').value.trim().toUpperCase() + '.'; $('#rqTid').value = ''; $('#rqMer').value = ''; $('#rqNote').value = ''; loadStock();
  } catch (ex) { msg.className = 'small mt-2 text-danger'; msg.textContent = ex.message; }
  busy(btn, false);
});
$('#rqList').addEventListener('click', async e => {
  const b = e.target.closest('.rq-rel'); if (!b) return; const row = b.closest('[data-tid]');
  busy(b, true, '…');
  try { await api('stockReleaseQty', S.token, { item: row.dataset.item, branch: row.dataset.branch, tid: row.dataset.tid }); toast('Released: back in stock.', 'success'); loadStock(); } catch (ex) { toast(ex.message, 'danger'); busy(b, false); }
});
S.siNew = '';
const siFind = () => (S.stockItems || []).find(i => i.name.toLowerCase() === $('#siItem').value.trim().toLowerCase());
function siKind() {
  const it = siFind(), nm = $('#siItem').value.trim(), isNew = !!nm && !it && S.user.role === 'Admin';
  show($('#siKindWrap'), isNew); $$('#siKindWrap .chip').forEach(b => b.classList.toggle('active', b.dataset.k === S.siNew));
  const q = it ? it.kind === 'qty' : (isNew && S.siNew === 'qty'); show($('#siSnWrap'), !q); show($('#siQtyWrap'), !!q); const sim = !!(it && it.sim && !q); show($('#siSimWrap'), sim); show($('#siScan'), !sim);      // one Scan S/N button only: the SIM field has its own
  $('#siSnHint').textContent = sim ? '(one line each: S/N, SIM number, Company)' : '(one per line, or paste from Excel: S/N, Company)';
}
$('#siItem').addEventListener('input', siKind); $('#siItem').addEventListener('change', siKind);
$('#siKindWrap').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.siNew = b.dataset.k; siKind(); });
$('#siScan').addEventListener('click', () => openSnScan($('#siSns')));
$('#siSimScan').addEventListener('click', () => openSnScan($('#siSimSn')));
$('#siSimAdd').addEventListener('click', () => {
  const sn = $('#siSimSn').value.trim().toUpperCase().replace(/\s+/g, ''), no = $('#siSimNo').value.replace(/[^0-9]/g, '');
  if (!sn) { toast('Scan or type the SIM S/N.', 'warning'); $('#siSimSn').focus(); return; }
  if (no.length < 6 || no.length > 15) { toast('The SIM number needs 6 to 15 digits.', 'warning'); $('#siSimNo').focus(); return; }
  const lines = $('#siSns').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  if (lines.some(l => l.split(/[,;\t]/)[0].trim().toUpperCase() === sn)) { toast(sn + ' is already in the list.', 'warning'); return; }
  if (lines.some(l => l.split(/[,;\t]/).slice(1).join('').replace(/[^0-9]/g, '') === no)) { toast('SIM number ' + no + ' is already in the list.', 'warning'); return; }
  $('#siSns').value = lines.concat(sn + ', ' + no).join('\n'); $('#siSimSn').value = ''; $('#siSimNo').value = ''; $('#siSimSn').focus();
});
$('#siSave').addEventListener('click', async () => {
  const btn = $('#siSave'), msg = $('#siMsg'), it = siFind(), nm = $('#siItem').value.trim();
  if (!nm) { toast('Type or choose the item.', 'warning'); return; }
  if (!it && S.user.role === 'Admin' && !S.siNew) { toast('New item: choose Serial numbers or Quantity.', 'warning'); return; }
  busy(btn, true, 'Saving…');
  try {
    const r = await api('stockIn', S.token, { item: it ? it.name : nm, newKind: it ? '' : S.siNew, branch: $('#siBranch').value.trim(), batch: $('#siBatch').value.trim(), company: $('#siCompany').value.trim(), sns: $('#siSns').value, qty: $('#siQty').value });
    msg.className = 'small mt-2 text-success'; msg.textContent = 'Added ' + r.added + (r.skipped.length ? '. Skipped (already listed): ' + r.skipped.join(', ') : '.');
    $('#siSns').value = ''; $('#siQty').value = ''; S.siNew = ''; loadStock();
  } catch (e) { msg.className = 'small mt-2 text-danger'; msg.textContent = e.message; }
  busy(btn, false);
});
$('#aqSave').addEventListener('click', async () => {
  try { await api('stockAdjustQty', S.token, $('#aqItem').value, $('#siBranch').value.trim(), +$('#aqNum').value, $('#aqWhy').value.trim()); toast('Saved', 'success'); $('#aqNum').value = ''; $('#aqWhy').value = ''; loadStock(); } catch (e) { toast(e.message, 'danger'); }
});
/* S/N lookup: scan or type an S/N (or a SIM number) and see where it is and what happened to it */
async function snLookup() {
  const q = $('#lkQ').value.trim(), out = $('#lkRes'); if (!q) { toast('Scan or type the serial number.', 'warning'); return; }
  const btn = $('#lkGo'); busy(btn, true, '…');
  try {
    const d = await api('stockLookup', S.token, q);
    if (!d.found) { out.innerHTML = '<div class="small text-danger">' + (d.many && d.many.length ? 'More than one match. Type more digits:<br>' + d.many.map(m => '<b>' + esc(m.sn) + '</b> · ' + esc(m.item) + ' · ' + esc(m.status)).join('<br>') : (d.records && d.records.length ? 'Not in the stock list, but used on these records:' : 'Not found in stock or in any record.')) + '</div>' + (d.records || []).map(r => '<div class="small py-1 border-top"><b>' + esc(r.merchant) + '</b> · ' + esc(r.as) + '<div class="text-muted">' + esc([r.type, r.activity, r.mid ? 'MID ' + r.mid : '', r.tid ? 'TID ' + r.tid : '', r.user, fmtD(r.date), r.stamp].filter(Boolean).join(' · ')) + '</div></div>').join(''); }
    else {
      const r = d.row, line = (k, v) => v ? '<div class="d-flex justify-content-between gap-2 py-1 border-top"><span class="text-muted">' + k + '</span><span class="text-end">' + esc(v) + '</span></div>' : '';
      out.innerHTML = '<div class="d-flex justify-content-between align-items-start gap-2 mb-1"><div><div class="fw-bold" style="font-size:1.05rem">' + esc(r.sn) + '</div><div class="small text-muted">' + esc(r.item) + (r.company ? ' · ' + esc(r.company) : '') + '</div></div>' + stPillOf(r.status) + '</div><div class="small">' +
        line('SIM number', r.simNo) + line('Branch', r.branch) + line('Merchant', r.merchant) + line('MID', r.mid) + line('TID', r.tid) + line('Used by', r.usedBy) + line('Used date', r.usedDate ? fmtD(r.usedDate) : '') + line('Record', r.rec) + line('Paired with', r.pair) + line('Note', r.reason) + line('Stock in', (r.inDate ? fmtD(r.inDate) : '') + (r.inBy ? ' · ' + r.inBy : '')) + line('Batch / PO', r.batch) + '</div>' +
        '<div class="form-label mt-3 mb-1">History</div>' + (d.history.length ? d.history.map(h => '<div class="small py-1 border-top"><b>' + esc(h.action) + '</b> · ' + esc(String(h.ts).slice(0, 16)) + '<div class="text-muted">' + esc([h.branch, h.by, h.merchant, h.mid ? 'MID ' + h.mid : '', h.rec, h.note].filter(Boolean).join(' · ')) + '</div></div>').join('') : '<div class="small text-muted">No movements yet.</div>');
    }
  } catch (e) { out.innerHTML = '<div class="small text-danger">' + esc(e.message) + '</div>'; }
  busy(btn, false);
}
$('#lkGo').addEventListener('click', snLookup);
$('#lkQ').addEventListener('keydown', e => { S.lkScan = false; if (e.key === 'Enter') { e.preventDefault(); snLookup(); } });
$('#lkScan').addEventListener('click', () => { S.lkScan = true; openSnScan($('#lkQ')); });
$('#lkQ').addEventListener('input', () => { if (S.lkScan) { S.lkScan = false; snLookup(); } });      // a scan looks up at once
/* S/N list */
const SN_STATUS = ['In stock', 'Reserved', 'Used', 'To decide', 'Faulty', 'Sent to HO', 'All'];
function paintStatusChips() { $('#snStatus').innerHTML = SN_STATUS.map(x => '<button type="button" class="chip' + (S.st.status === x ? ' active' : '') + '" data-v="' + x + '">' + x + '</button>').join(''); }
$('#snStatus').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.st.status = b.dataset.v; paintStatusChips(); loadSnRows(); });
let snFindT = null; $('#snFind').addEventListener('input', () => { clearTimeout(snFindT); snFindT = setTimeout(loadSnRows, 300); });
async function loadSnRows() {
  try {
    const d = await api('getStockSNs', S.token, { status: S.st.status, q: $('#snFind').value.trim(), item: S.st.item, branch: S.st.branch });
    $('#snRows').innerHTML = d.rows.length ? d.rows.map(r => '<div class="sn-row" data-sn="' + esc(r.sn) + '" data-st="' + esc(r.status) + '" style="cursor:default"><div class="min-w-0"><b>' + esc(r.sn) + '</b> ' + stPillOf(r.status) + '<div class="small text-muted text-truncate">' + esc(r.item) + (r.simNo ? ' · 📶 ' + esc(r.simNo) : '') + (r.company ? ' · ' + esc(r.company) : '') + ' · ' + esc(r.branch) + (r.merchant ? ' · ' + esc(r.merchant) + (r.mid ? ' (MID ' + esc(r.mid) + ')' : '') : '') + (r.tid ? ' · TID ' + esc(r.tid) : '') + (r.usedBy ? ' · ' + esc(r.usedBy) : '') + (r.usedDate ? ' · ' + esc(fmtD(r.usedDate)) : '') + (r.pair ? ' · paired with ' + esc(r.pair) : '') + (r.reason ? ' · ' + esc(r.reason) : '') + (r.rec ? ' · ' + esc(r.rec) : '') + '</div></div>' + (S.user.role === 'Admin' ? '<button type="button" class="btn btn-soft btn-sm flex-none sn-adj">' + (r.status === 'Reserved' ? 'Release' : 'Change') + '</button>' : '') + '</div>').join('') + (d.total > d.rows.length ? '<div class="small text-muted">Showing ' + d.rows.length + ' of ' + d.total + '. Search to narrow down.</div>' : '') : '<div class="small text-muted">No serial numbers here.</div>';
  } catch (e) { toast(e.message, 'danger'); }
}
const adjModal = new bootstrap.Modal($('#adjModal')); S.adj = { sn: '', status: 'In stock' };
$('#snRows').addEventListener('click', e => {
  const b = e.target.closest('.sn-adj'); if (!b) return; const row = b.closest('[data-sn]');
  S.adj = { sn: row.dataset.sn, status: row.dataset.st === 'Reserved' ? 'In stock' : 'In stock', cur: row.dataset.st };
  $('#adjSn').textContent = S.adj.sn; $('#adjWhy').value = ''; $('#adjMer').value = ''; $('#adjMid').value = ''; $('#adjTid').value = ''; paintAdj(); adjModal.show();
});
function paintAdj() {
  const list = ['In stock', 'Faulty', 'Sent to HO'].concat(S.adj.cur === 'In stock' ? ['Reserved'] : []);
  $('#adjChips').innerHTML = list.map(x => '<button type="button" class="chip' + (S.adj.status === x ? ' active' : '') + '" data-v="' + x + '">' + (x === 'Reserved' ? 'Keep as reserved' : x) + '</button>').join('');
  const r = S.adj.status === 'Reserved'; show($('#adjResWrap'), r); $('#adjWhy').placeholder = r ? 'Note (optional)' : 'Reason (needed for Faulty)';
}
$('#adjChips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.adj.status = b.dataset.v; paintAdj(); });
/* scan the merchant's KHQR to fill the name and MID of a reservation */
$('#adjScan').addEventListener('click', () => {
  S.snInput = null; S.scanTarget = { el: $('#adjResWrap') }; S.scanReturn = adjModal; scanMode(false);
  adjModal.hide(); setTimeout(() => scanModal.show(), 350);
});
$('#adjSave').addEventListener('click', async () => {
  try {
    if (S.adj.status === 'Reserved') {
      const mer = $('#adjMer').value.trim(), mid = $('#adjMid').value.trim(), tid = $('#adjTid').value.trim();
      if (!tid) { toast('Enter the TID.', 'warning'); $('#adjTid').focus(); return; }
      await api('stockReserve', S.token, { sns: S.adj.sn, merchant: mer, mid: mid, tid: tid, note: $('#adjWhy').value.trim() });
    } else await api('stockAdjust', S.token, S.adj.sn, S.adj.status, $('#adjWhy').value.trim());
    adjModal.hide(); toast('Saved', 'success'); loadStock();
  } catch (e) { toast(e.message, 'danger'); }
});
/* items + alert (admin) */
S.itDraft = [];
function paintItems() {
  if (!S.itDirty) S.itDraft = (S.stockItems || []).map(i => Object.assign({}, i));
  $('#itList').innerHTML = S.itDraft.length ? S.itDraft.map((i, n) => '<div class="d-flex align-items-center gap-2 mb-1" data-n="' + n + '"><span class="flex-grow-1 text-truncate">' + esc(i.name) + ' <span class="small text-muted">' + (i.kind === 'qty' ? 'quantity' : 'with S/N') + '</span></span><span class="small">Low at</span><input type="number" min="0" class="form-control form-control-sm it-low" style="max-width:80px" value="' + i.low + '">' + (i.kind === 'qty' ? '<span class="fl-seg flex-none"><button type="button" class="it-one' + (i.one ? ' active' : '') + '" data-v="1">Always 1</button><button type="button" class="it-spin' + (i.one ? '' : ' active') + '" data-v="1">Spin</button></span>' + (i.one ? '' : '<span class="small">Step</span><input type="number" min="1" max="1000" class="form-control form-control-sm it-step" style="max-width:64px" value="' + (i.step || 1) + '"><span class="small">Max</span><input type="number" min="1" max="9999" class="form-control form-control-sm it-max" style="max-width:76px" value="' + (i.max || 9999) + '">') : !/sim/i.test(i.name) ? '' : '<label class="small d-flex align-items-center gap-1 mb-0 flex-none" title="Each S/N of this item is stocked in together with a SIM number"><input type="checkbox" class="form-check-input mt-0 it-sim"' + (i.sim ? ' checked' : '') + '>SIM no.</label>') + '<button type="button" class="btn btn-sm btn-outline-danger border-0 it-del"><i class="bi bi-x-lg"></i></button></div>').join('') : '<div class="small text-muted">No items yet.</div>';
  if (S.stockAlert) { $('#alChat').value = S.stockAlert.chat || ''; $('#alTopic').value = S.stockAlert.topic || ''; }
}
$('#itList').addEventListener('input', e => { const it = S.itDraft[+(e.target.closest('[data-n]') || { dataset: {} }).dataset.n]; if (it && e.target.classList.contains('it-step')) { it.step = Math.min(1000, Math.max(1, Math.floor(+e.target.value) || 1)); S.itDirty = true; } else if (it && e.target.classList.contains('it-max')) { it.max = Math.min(9999, Math.max(1, Math.floor(+e.target.value) || 9999)); S.itDirty = true; } if (e.target.classList.contains('it-low')) { S.itDraft[+e.target.closest('[data-n]').dataset.n].low = Math.max(0, Math.floor(+e.target.value) || 0); S.itDirty = true; } });
$('#itList').addEventListener('change', e => { if (e.target.classList.contains('it-sim')) { S.itDraft[+e.target.closest('[data-n]').dataset.n].sim = e.target.checked; S.itDirty = true; } });
$('#itList').addEventListener('click', e => { const o1 = e.target.closest('.it-one, .it-spin'); if (o1) { S.itDraft[+o1.closest('[data-n]').dataset.n].one = o1.classList.contains('it-one'); S.itDirty = true; paintItems(); return; } const b = e.target.closest('.it-del'); if (!b) return; S.itDraft.splice(+b.closest('[data-n]').dataset.n, 1); S.itDirty = true; paintItems(); });
$('#itAdd').addEventListener('click', () => { const n = $('#itName').value.trim().replace(/\s+/g, ' '); if (!n) return; if (S.itDraft.some(i => i.name.toLowerCase() === n.toLowerCase())) { toast('That item is already listed.', 'warning'); return; } S.itDraft.push({ name: n, kind: $('#itKind').value, low: 0, sim: false, one: false, step: 1, max: 9999 }); S.itDirty = true; $('#itName').value = ''; paintItems(); });
$('#itSave').addEventListener('click', async () => {
  try { const r = await api('saveStockItems', S.token, S.itDraft, { chat: $('#alChat').value.trim(), topic: $('#alTopic').value.trim() }); S.stockItems = r.items; S.stockAlert = r.alert; S.itDirty = false; toast('Stock items saved.', 'success'); loadStock(); } catch (e) { toast(e.message, 'danger'); }
});

/* ============================ Last record + edit ============================ */
S.rules = { enabled: true, max: 3, days: 1 };
const ruleText = () => 'edit up to ' + S.rules.max + (S.rules.max === 1 ? ' time' : ' times') + (S.rules.days === 1 ? ', same day only' : ', within ' + S.rules.days + ' days');
async function loadLast() {
  if (!S.today) { try { const c = JSON.parse(store.get('it_td_' + S.user.username) || 'null'); if (c && c.rules) { S.rules = c.rules; S.today = c.today || []; renderLast(); } } catch (e) {} }
  const [rules, today] = await Promise.all([api('getMyEditRules', S.token).catch(() => S.rules), api('getTodayRecords', S.token).catch(() => [])]);      // both at once
  if (rules) S.rules = rules; S.today = today || [];
  renderLast(); try { store.set('it_td_' + S.user.username, JSON.stringify({ rules: S.rules, today: S.today })); } catch (e) {}
}
function devsOfToday(r) { return (S.today || []).filter(x => x.fields && x.fields['Main record'] === r.stamp).sort((a, b) => (parseInt(String(a.stamp).split('-').pop(), 10) || 0) - (parseInt(String(b.stamp).split('-').pop(), 10) || 0)); }
function renderLast() {
  const list = (S.today || []).filter(r => !(r.fields && r.fields['Main record'] && (S.today || []).some(x => x.stamp === r.fields['Main record'])));      // other devices are inside their first record
  show($('#lastCard'), list.length > 0);
  $('#todayTitle').innerHTML = (S.rules.days === 1 ? "Today's records" : 'Recent records') + ' <span class="text-muted">· ' + ruleText() + '</span>';
  $('#todayList').innerHTML = list.map(r => {
    const rvs = r.review && r.review.status, canEdit = rvs === 'Returned' || (rvs !== 'Pending' && rvs !== 'Rejected' && rvs !== 'Closed' && S.rules.enabled && r.editsLeft > 0);
    return '<div class="d-flex align-items-center gap-2 py-1 border-top" data-stamp="' + esc(r.stamp) + '"><div class="flex-grow-1 min-w-0">' +
    '<div class="fw-semibold small text-truncate">' + esc(r.type + (r.activity && r.activity !== r.type ? ' · ' + r.activity : '') + ' — ' + (r.merchant || r.mid || r.stamp)) + (devsOfToday(r).length ? ' <span class="pill">' + (devsOfToday(r).length + 1) + ' devices</span>' : '') + '</div>' +
    '<div class="small text-muted text-truncate">' + esc(r.stamp) + ' · ' + (rvs ? (rvs === 'Pending' ? 'waiting for the admin' : rvs === 'Returned' ? 'returned: fix and resubmit, or close it' : rvs === 'Rejected' ? 'rejected' : rvs === 'Closed' ? 'closed' : 'approved') : '') + (!rvs || rvs === 'Approved' ? (rvs ? ' · ' : '') + (r.editsLeft > 0 && S.rules.enabled ? r.editsLeft + ' of ' + S.rules.max + ' edits left' : (S.rules.enabled ? 'edit limit reached' : 'editing closed')) : '') + '</div>' +
    (rvs === 'Returned' && r.review.note ? '<div class="rv-note"><b>Admin note:</b> ' + esc(r.review.note) + '</div>' : '') + (rvs === 'Rejected' ? '<div class="rv-note"><b>Rejected' + (r.review.by ? ' by ' + esc(r.review.by) : '') + (r.review.note ? ':</b> ' + esc(r.review.note) : '</b>') + '</div>' : '') + '</div>' +
    (rvs ? '<span class="flex-none">' + stPill(rvs) + '</span>' : '') +
    '<button class="btn ' + (rvs === 'Returned' ? 'btn-primary' : 'btn-soft') + ' btn-sm flex-none t-edit" type="button"' + (canEdit ? '' : ' disabled') + '><i class="bi bi-pencil me-1"></i>' + (rvs === 'Returned' ? 'Fix' : devsOfToday(r).length ? 'Edit all' : 'Edit') + '</button>' + (rvs === 'Returned' ? '<button class="btn btn-outline-secondary btn-sm flex-none t-close" type="button" title="Close this record without fixing it"><i class="bi bi-lock me-1"></i>Close</button>' : '') + '</div>';
  }).join('');
}
$('#todayList').addEventListener('click', async e => {
  const cb = e.target.closest('.t-close');
  if (cb) {
    const stamp = cb.closest('[data-stamp]').dataset.stamp, why = window.prompt('Close this record without fixing it?\nOptional: write why (the admin will see it). Tap Cancel to keep it open.', '');
    if (why === null) return;
    busy(cb, true, 'Closing…');
    try { const r = await api('closeMyRecord', S.token, stamp, why.trim()); toast('Record closed. Telegram: ' + r.telegram, r.telegram === 'updated' ? 'success' : 'warning'); loadLast(); } catch (ex) { toast(ex.message, 'danger'); busy(cb, false); }
    return;
  }
  const b = e.target.closest('.t-edit'); if (!b) return;
  const r = (S.today || []).find(x => x.stamp === b.closest('[data-stamp]').dataset.stamp);
  if (r) { S.last = r; openEdit(); }
});
const editModal = new bootstrap.Modal($('#editModal'));
function updateEditDateLabel() {
  const t = $('#eType').value || (S.last ? S.last.type : curType), a = $('#eAct').value, d = effDef(t, a, $('#eSub').value || '');
  $('#eDateLbl').textContent = dateLabel(a, t).replace('Installed / action date', 'Date');
  applyLevels($('#editModal'), d); renderCustom($('#eCustom'), d); applyOrderEdit(d);
}
/** Sub categories of a category in the edit form (hidden when the category has none). */
function eFillSubs(t, cur) {
  const td = typeDef(t), subs = (td && td.subs) || [];
  show($('#eSubWrap'), subs.length > 0);
  $('#eSub').innerHTML = (subs.some(s => s.n === cur) ? '' : '<option value="">Select…</option>') + subs.map(s => '<option value="' + esc(s.n) + '">' + esc(s.n) + '</option>').join('');
  $('#eSub').value = subs.some(s => s.n === cur) ? cur : '';
}
/** Activities of the chosen category / sub category. */
function eFillActs(cur) {
  const t = $('#eType').value, td = typeDef(t), sub = $('#eSub').value || '';
  const list = td ? (isLinked(td) && sub ? td.acts.filter(a => actSubs(a).includes(sub)).map(a => a.n) : td.acts.map(a => a.n)) : [];
  $('#eAct').innerHTML = '<option value="">Select activity…</option>' + list.map(a => '<option>' + esc(a) + '</option>').join('');
  $('#eAct').value = list.includes(cur) ? cur : (list.length === 1 ? list[0] : '');
}
$('#eType').addEventListener('change', () => { window._eType = $('#eType').value; eFillSubs($('#eType').value, ''); eFillActs(''); refreshMidLabel($('#eMid'), window._eType); updateEditDateLabel(); });
$('#eSub').addEventListener('change', () => { eFillActs($('#eAct').value); updateEditDateLabel(); });
async function eAddPhotos(files, fromCamera) {
  const room = MAX_PHOTOS - S.ePh.length;
  if (room <= 0) { toast('Photo limit reached (' + MAX_PHOTOS + ').', 'warning'); return; }
  files = files.slice(0, room);
  const prog = $('#ePrg'), bar = $('.progress-bar', prog), doStamp = !!(fromCamera && stampOn);
  show(prog, true); prog.style.display = 'flex'; bar.style.width = '5%';
  const pq = PQ[((effDef($('#eType').value, $('#eAct').value, $('#eSub').value || '') || {}).pq) || ''] || PQ[''];
  const sd = doStamp ? await stampData() : null;
  for (let i = 0; i < files.length; i++) {
    try {
      const f = files[i];
      if (isVideoFile(f)) {
        if (S.ePh.filter(isVideoSrc).length >= MAX_VIDEOS) { toast('At most ' + MAX_VIDEOS + ' videos.', 'warning'); continue; }
        if (f.size > MAX_VIDEO_MB * 1048576) { toast('Video is ' + Math.round(f.size / 1048576) + ' MB; the limit is ' + MAX_VIDEO_MB + ' MB.', 'warning'); continue; }
        S.ePh.push(await readVideo(f));
      } else S.ePh.push(await compress(f, Object.assign({ stamp: doStamp, data: sd }, pq)));
    } catch (e) { toast('Skipped an unreadable file.', 'warning'); }
    bar.style.width = Math.round(((i + 1) / files.length) * 100) + '%';
  }
  setTimeout(() => { prog.style.display = 'none'; }, 350);
  ePhPaint();
}
function ePhPaint() {
  renderPhotos({ el: $('#ePhWrap'), photos: S.ePh });
  show($('#ePhClear'), S.ePh.length > 0);
  $('#ePhHint').innerHTML = S.ePh.length ? '<b>' + S.ePh.length + ' new</b> photo(s) will replace <b>all</b> the old ones.' : 'Keep the current photos, or choose new ones: they replace <b>all</b> the old ones. They are sent to Telegram in a new message and the old pictures there are deleted.';
}
$('#ePhGrid').addEventListener('click', () => setTimeout(ePhPaint, 0));
$('#eCam').onclick = () => $('#eCamFile').click(); $('#ePick').onclick = () => $('#ePickFile').click();
$('#eCamFile').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await eAddPhotos(fs, true); };
$('#ePickFile').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await eAddPhotos(fs, false); };
$('#ePhClear').onclick = () => { S.ePh = []; ePhPaint(); };
function openEdit() {
  const r = S.last; if (!r) return;
  show($('#eError'), false);
  $('#eCat').textContent = r.type;
  $('#eStamp').value = r.stamp; $('#eStampTxt').textContent = r.stamp + (r.review && r.review.status === 'Returned' ? ' · fix and resubmit' : ' · edit ' + ((r.edits || 0) + 1) + ' of ' + S.rules.max);
  S.ePh = []; renderPhotos({ el: $('#ePhWrap'), photos: S.ePh }); show($('#ePhClear'), false);
  $('#ePhNow').textContent = r.photos > 0 ? '· ' + r.photos + ' now' : '';
  $('#eType').innerHTML = TYPES.map(t => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join(''); $('#eType').value = r.type;
  eFillSubs(r.type, r.sub || ''); eFillActs(r.activity);
  { const od = effDef(r.type, r.activity, r.sub || ''), lock = !!(od && od.stock); $('#eType').disabled = lock; $('#eAct').disabled = lock; show($('#eLockTxt'), lock); }
  $('#eDate').value = r.date || r.ts.slice(0, 10); $('#eDate').max = ymd(new Date());
  $('#eName').value = r.merchant; $('#eMid').value = r.mid; window._eType = r.type; refreshMidLabel($('#eMid'), r.type); $('#eTid').value = r.tid;
  YN_KEYS.forEach(k => { const el = $('#e' + k[0].toUpperCase() + k.slice(1)); el.checked = /^yes$/i.test(r[k] || ''); syncYn(el); });
  $('#eBiz').value = r.business; $('#eRem').value = r.remarks;
  $('#bizTypeList').innerHTML = BIZ_TYPES.map(t => '<option value="' + esc(t) + '">').join('');
  const hm = /(\d{2}:\d{2}) ?- ?(\d{2}:\d{2})/.exec(r.hours || ''); $('#eOpen').value = hm ? hm[1] : ''; $('#eClose').value = hm ? hm[2] : '';
  $('#prodTypeList').innerHTML = TYPES.map(t => '<option value="' + esc(t) + '">').join(''); $('#eProd').value = r.ptype || ''; $('#eCommune').value = r.commune || ''; $('#eZone').value = r.zone || ''; $('#eProvince').value = r.province || '';
  $('#eBType').value = r.btype || ''; $('#eGroup').value = r.group || '';
  { const d0 = effDef(r.type, r.activity, r.sub || ''); renderCustom($('#eCustom'), d0); applyOrderEdit(d0); const mp = {}; String(r.extra || '').split(' | ').forEach(x => { const i = x.indexOf(': '); if (i > 0) mp[x.slice(0, i)] = x.slice(i + 2); }); ((d0 && d0.custom) || []).forEach(f => { const el = $('[data-fid="' + f.id + '"]', $('#eCustom')); if (el && mp[f.label] != null) setCustomVal(el, mp[f.label]); }); }
  $('#ePhone').value = r.phone || ''; $('#eTag').value = r.tag || ''; $('#eSerial').value = r.serial || ''; $('#eOldSn').value = r.oldSn || ''; $('#eNewSn').value = r.newSn || '';
  updateEditDateLabel();
  paintEditDevs(r);
  editModal.show();
}
const DEV_EF = [['merchant', 'Terminal name'], ['mid', 'MID'], ['tid', 'TID'], ['serial', 'Serial number'], ['oldSn', 'Old S/N'], ['newSn', 'New S/N']];
function paintEditDevs(r) {      // a record with other devices: they are edited here, together with the first one, and saved together
  const ds = devsOfToday(r), box = $('#eDevs'); show(box, ds.length > 0); box.innerHTML = '';
  if (!ds.length) return;
  const fs = DEV_EF.filter(f => [r].concat(ds).some(d => d[f[0]]));
  box.innerHTML = '<div class="form-label mt-1">Other devices <span class="small text-muted fw-normal">· saved together with this record, Telegram updates once</span></div>' + ds.map((d, i) => '<div class="dev-row" data-dst="' + esc(d.stamp) + '"><b class="small d-block mb-1">Device ' + (i + 2) + ' <span class="text-muted fw-normal">· ' + esc(d.stamp) + '</span></b>' + fs.map(f => '<div class="mb-2"><label class="form-label mb-1">' + f[1] + '</label><input class="form-control" data-df="' + f[0] + '" maxlength="120" autocomplete="off" value="' + esc(d[f[0]] || '') + '"></div>').join('') + '</div>').join('');
}
$('#eAct').addEventListener('change', updateEditDateLabel);
$('#editForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#eSave'), err = $('#eError');
  show(err, false); busy(btn, true, 'Saving…');
  try {
    if (S.ePh.reduce((t, p) => t + p.length, 0) > 32e6) throw new Error('The new photos and videos are too big to send together. Remove a video or some photos.');
    { const m = midLenMsg(effDef($('#eType').value, $('#eAct').value, $('#eSub').value), $('#eMid').value.trim()); if (m) throw new Error(m[0].toUpperCase() + m.slice(1)); }
    { const mv = $('#eMid').value.trim(), pf = midPrefix(window._eType); if (mv && mv !== NOQR && pf && mv[0] !== pf) throw new Error('The MID of ' + window._eType + ' must start with ' + pf + '.'); }
    { const rows = $$('#eDevs .dev-row'); if (rows.length) await api('updateDevices', S.token, { stamp: $('#eStamp').value, devs: rows.map(x => Object.assign({ stamp: x.dataset.dst }, Object.fromEntries($$('[data-df]', x).map(i => [i.dataset.df, i.value.trim()])))) }); }      // the other devices first, then the first record (that one updates Telegram)
    const r = await api('updateRecord', S.token, {
      stamp: $('#eStamp').value, type: $('#eType').value, sub: $('#eSub').value, photos: S.ePh.length ? S.ePh : undefined, activity: $('#eAct').value, date: $('#eDate').value, merchant: $('#eName').value.trim(),
      mid: $('#eMid').value.trim(), tid: $('#eTid').value.trim(), sim: $('#eSim').checked, standee: $('#eStandee').checked, business: $('#eBiz').value.trim(), remarks: $('#eRem').value.trim(),
      extra: Object.fromEntries($$('#eCustom [data-fid]').map(i => [i.dataset.fid, customVal(i)])), btype: $('#eBType').value.trim(), group: $('#eGroup').value.trim(), hours: $('#eOpen').value && $('#eClose').value ? $('#eOpen').value + ' - ' + $('#eClose').value : '',
      ptype: $('#eProd').value.trim(), commune: $('#eCommune').value.trim(), zone: $('#eZone').value.trim(), province: $('#eProvince').value.trim(), serial: $('#eSerial').value.trim(), phone: $('#ePhone').value.trim(), tag: $('#eTag').value.trim(), oldSn: $('#eOldSn').value.trim(), newSn: $('#eNewSn').value.trim()
    });
    const oldStamp = $('#eStamp').value;
    S.today = (S.today || []).map(x => x.stamp === oldStamp ? r.record : x); renderLast(); { const hadDevs = $$('#eDevs .dev-row').length; editModal.hide(); if (hadDevs) loadLast(); }
    toast('Saved' + (r.record.stamp !== oldStamp ? ' (new ID ' + r.record.stamp + ')' : '') + '. Telegram: ' + r.telegram, /^(updated|photos replaced)/.test(r.telegram) && !/NOT|failed/.test(r.telegram) ? 'success' : 'warning');
    loadSummary();
    if (!$('#pane-records').classList.contains('hidden')) loadRecords();
  } catch (ex) { err.textContent = ex.message; show(err, true); }
  busy(btn, false);
});

/* ============================ Install as app (PWA) ============================ */
let deferredPrompt = null;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function refreshInstallUI() {
  const can = !isStandalone();
  show($('#installBtn'), can); show($('#installLink'), can);
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; refreshInstallUI(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; refreshInstallUI(); toast('App installed on your home screen', 'success'); });
async function doInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch (e) {}
    deferredPrompt = null; refreshInstallUI();
    return;
  }
  show($('#installIOS'), isIOS); show($('#installOther'), !isIOS);
  new bootstrap.Modal($('#installModal')).show();
}
$('#installBtn').addEventListener('click', doInstall);
$('#installLink').addEventListener('click', doInstall);
refreshInstallUI();
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ============================ Boot ============================ */
applyTheme();
(async function init() {
  const t = store.get('it_token');
  if (!t) { showLogin(); return; }
  try {
    const r = await api('checkSession', t);
    S.token = t; S.user = r.user; showApp();
  } catch (e) { showLogin(); }
})();

/* ============================ QR Installation scan check ============================ */
/** Same rule as the server: a QR category (name contains QR) and an activity whose name contains "install". */
const qcRule = (t, a) => /qr/i.test(t || '') && /install/i.test(a || '');
/** On for an activity: the admin's switch (category editor) when set, else the built-in rule. */
const qcEff = (t, d) => !!d && (d.qrchk === true || (d.qrchk !== false && qcRule(t, d.n)));
const qcOn = card => { const a = $('.f-act', card.el).value; return !!a && qcEff(curType, actDef(curType, a), S.sub || ''); };
const qcNorm = v => String(v || '').trim().toUpperCase();
const qcFresh = () => ({ sid: '', given: 0, scans: [], wrong: 0, expMid: '', expName: '' });
function qcWire(card) {
  const el = card.el;
  $('.qc-minus', el).onclick = () => { const q = card.qc; if (q.given > Math.max(1, q.scans.length)) { q.given--; qcPaint(card); } else if (q.given > 0 && q.scans.length === 0) { q.given = 0; qcPaint(card); } };
  $('.qc-plus', el).onclick = () => { const q = card.qc; if (q.given < 30) { q.given++; qcPaint(card); } };
  $('.qc-scan', el).onclick = () => {
    const q = card.qc;
    if (!(q.given >= 1)) { toast('First set how many QR materials you gave the merchant.', 'warning'); return; }
    if (q.scans.length >= q.given) { toast('All ' + q.given + ' QR are scanned.', 'success'); return; }
    S.scanTarget = null; S.snInput = null; S.qcCard = card; scanMode(false);
    $('#scanTitle').textContent = 'Scan QR ' + (q.scans.length + 1) + ' of ' + q.given;
    scanModal.show();
  };
  $('.qc-reset', el).onclick = () => { if (confirm('Clear the scanned QRs of this merchant and start again?')) { card.qc = qcFresh(); qcPaint(card); } };
}
/** Shows the block when the activity needs it, hides (and clears) it otherwise. */
function qcSync(card) {
  const on = qcOn(card);
  show($('.qc-wrap', card.el), on);
  if (!on && card.qc && (card.qc.given || card.qc.scans.length)) card.qc = qcFresh();
  qcPaint(card);
}
function qcPaint(card) {
  if (!card.qc) card.qc = qcFresh();
  const q = card.qc, el = card.el, n = q.scans.length;
  $('.qc-n', el).textContent = q.given || '–';
  $('.qc-bar .progress-bar', el).style.width = (q.given ? Math.round(100 * n / q.given) : 0) + '%';
  $('.qc-bar .progress-bar', el).classList.toggle('bg-success', q.given > 0 && n >= q.given);
  $('.qc-sum', el).innerHTML = !q.given ? 'Set the quantity, then scan every QR.' : (n >= q.given ? '<b class="text-success">All ' + q.given + ' scanned.</b> You can submit.' : '<b>' + n + ' / ' + q.given + '</b> scanned' + (q.expMid ? ' · MID ' + esc(q.expMid) : '')) + (q.wrong ? ' · <span class="text-danger">' + q.wrong + ' wrong scan' + (q.wrong > 1 ? 's' : '') + '</span>' : '');
  const rows = [];
  for (let i = 0; i < q.given; i++) { const s = q.scans[i]; rows.push(s ? '<div class="qc-row ok"><i class="bi bi-check-circle-fill"></i><span>QR ' + (i + 1) + '</span><b>' + esc(s.mid) + '</b></div>' : '<div class="qc-row"><i class="bi bi-circle"></i><span>QR ' + (i + 1) + '</span><b>' + (i === n ? 'next to scan' : 'waiting') + '</b></div>'); }
  $('.qc-list', el).innerHTML = rows.join('');
  $('.qc-scan', el).innerHTML = n >= q.given && q.given ? '<i class="bi bi-check2-all me-1"></i>All scanned' : '<i class="bi bi-qr-code-scan me-1"></i>Scan QR ' + (n + 1) + (q.given ? ' of ' + q.given : '');
  $('.qc-scan', el).classList.toggle('btn-success', q.given > 0 && n >= q.given); $('.qc-scan', el).classList.toggle('btn-primary', !(q.given > 0 && n >= q.given));
  show($('.qc-reset', el), n > 0 || q.wrong > 0);
}
function qcLog(card, ok, mid, name) {
  const q = card.qc;
  api('qrScanLog', S.token, { sid: q.sid, ok, given: q.given, expMid: q.expMid, expName: q.expName, mid, name }).catch(() => {});     // live for the admin; a lost call does not stop the staff
}
function qcScanned(card, text) {
  const q = card.qc, r = parseKHQR(text);
  const mid = r ? (r.mid || '').trim() : '';
  if (!r || !mid) { toast('That QR has no MID. Scan the merchant’s KHQR sticker.', 'warning'); return; }
  if (!q.sid) q.sid = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const typed = $('.f-mid', card.el).value.trim(), exp = q.expMid || (typed && typed !== NOQR && !$('[data-fk="mid"]', card.el).classList.contains('hidden') ? typed : '');
  if (exp && qcNorm(exp) !== qcNorm(mid)) {      // a different merchant's QR: not counted, the admin is told
    q.wrong++; if (!q.expMid) { q.expMid = exp; q.expName = $('.f-name', card.el).value.trim(); }
    try { navigator.vibrate && navigator.vibrate([250, 100, 250, 100, 250]); } catch (e) {}
    $('#qaExp').textContent = q.expMid; $('#qaExpN').textContent = q.expName || ''; $('#qaGot').textContent = mid; $('#qaGotN').textContent = r.name || '';
    qcLog(card, false, mid, r.name || '');
    qcPaint(card); setTimeout(() => bootstrap.Modal.getOrCreateInstance($('#qcAlert')).show(), 300);
    return;
  }
  if (!q.expMid) { q.expMid = mid; q.expName = r.name || ''; setQRFields(card, r.name, mid, r.tid); }
  q.scans.push({ mid, name: r.name || '' });
  qcLog(card, true, mid, r.name || '');
  toast('QR ' + q.scans.length + ' of ' + q.given + ' scanned' + (q.scans.length >= q.given ? ' – all done' : ''), 'success');
  qcPaint(card);
}

/* ---- admin: live view ---- */
S.qcRange = 'today'; S.qcBranch = ''; S.qcFilter = 'all'; S.qcData = null; S.qcTimer = null;
const qcModal = new bootstrap.Modal($('#qcLive'));
$('#qcLiveBtn').addEventListener('click', () => { qcModal.show(); });
$('#qcLive').addEventListener('shown.bs.modal', () => { qcLoad(); clearInterval(S.qcTimer); S.qcTimer = setInterval(qcLoad, 10000); });
$('#qcLive').addEventListener('hidden.bs.modal', () => { clearInterval(S.qcTimer); S.qcTimer = null; });
async function qcLoad() {
  try { S.qcData = await api('getQrLive', S.token, { range: S.qcRange, branch: S.qcBranch }); qcRender(); } catch (e) { $('#qlNone').textContent = e.message; }
}
function qcRender() {
  const d = S.qcData; if (!d) return;
  $('#qlTime').textContent = d.now;
  const k = d.kpi, card = (n, l, c) => '<div class="kp ' + (c || '') + '"><b>' + n + '</b><span>' + l + '</span></div>';
  $('#qlKpi').innerHTML = card(k.total, 'QR installations') + card(k.done, 'Complete') + card(k.scanning, 'Scanning now') + card(k.wrong, 'Wrong-MID scans', k.wrong ? 'bad' : '') + card(k.stopped, 'Stopped before submit', k.stopped ? 'warn' : '');
  $('#qlRange').innerHTML = [['today', 'Today'], ['hour', 'Last hour']].map(r => '<button type="button" class="chip' + (S.qcRange === r[0] ? ' active' : '') + '" data-v="' + r[0] + '">' + r[1] + '</button>').join('');
  const bs = d.branches || []; show($('#qlBranch'), bs.length > 1);
  $('#qlBranch').innerHTML = ['', ...bs].map(b => '<button type="button" class="chip' + (S.qcBranch === b ? ' active' : '') + '" data-v="' + esc(b) + '">' + (b || 'All branches') + '</button>').join('');
  const ss = d.sessions;
  const stt = { done: ['Complete', 'success'], scanning: ['Scanning…', 'primary'], stopped: ['Stopped', 'warning'] };
  $('#qlRows').innerHTML = ss.map(s => '<tr class="qc-bad"><td>' + esc(s.name) + '<div class="small text-muted">' + esc(s.branch) + ' · ' + esc(s.last.slice(11, 16)) + '</div></td><td class="font-monospace">' + (s.record ? esc(s.record) : '<span class="text-muted small">not saved yet</span>') + '</td><td><b class="font-monospace">' + esc(s.mid || '—') + '</b><div class="small">' + esc(s.merchant || '') + '</div></td><td class="text-end">' + s.given + '</td><td class="text-end">' + s.ok + '</td><td class="text-end text-danger fw-bold">' + s.wrong + '</td><td class="text-danger">' + s.wrongs.map(w => '<b class="font-monospace">' + esc(w.mid) + '</b><div class="small">' + esc(w.name || '') + '</div>').join('') + '</td><td><span class="badge text-bg-' + stt[s.status][1] + '">' + stt[s.status][0] + '</span></td></tr>').join('');
  $('#qlNone').textContent = ss.length ? '' : 'No wrong scans in this view. All good.';
  $('#qlFeed').innerHTML = d.feed.map(f => '<div class="qc-feed bad"><span class="t">' + esc(f.t.slice(11, 19)) + '</span><span class="w"><b>' + esc(f.name) + '</b> scanned <b>' + esc(f.mid) + '</b> ' + esc(f.scanName) + ' · expected <b>' + esc(f.expMid) + '</b> ' + esc(f.expName) + '</span></div>').join('') || '<div class="small text-muted">No wrong scans. All good.</div>';
}
$('#qlRange').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.qcRange = b.dataset.v; qcLoad(); } });
$('#qlBranch').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.qcBranch = b.dataset.v; qcLoad(); } });

/* ============================ Repeated (redundant) records ============================ */
S.rp = { days: 7, same: 'act', branch: '', type: '' };
const rpModal = new bootstrap.Modal($('#rpModal'));
$('#rpBtn').addEventListener('click', () => { rpModal.show(); });
$('#rpModal').addEventListener('shown.bs.modal', () => rpLoad());
async function rpLoad() {
  try { S.rpData = await api('getRepeats', S.token, S.rp); rpRender(); } catch (e) { $('#rpNone').textContent = e.message; }
}
function rpRender() {
  const d = S.rpData; if (!d) return;
  const ch = (items, cur) => items.map(([v, l]) => '<button type="button" class="chip' + (String(cur) === String(v) ? ' active' : '') + '" data-v="' + esc(v) + '">' + esc(l) + '</button>').join('');
  $('#rpDays').innerHTML = ch([[1, 'Today'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']], d.days);
  $('#rpRange').textContent = fmtD(d.from) + ' – ' + fmtD(d.to);
  $('#rpSame').innerHTML = ch([['act', 'Same activity'], ['any', 'Any activity']], d.same);
  const bs = d.branches || []; show($('#rpBranch'), bs.length > 1); $('#rpBranch').innerHTML = ch([['', 'All branches'], ...bs.map(b => [b, b])], S.rp.branch);
  show($('#rpType'), TYPES.length > 1); $('#rpType').innerHTML = ch([['', 'All categories'], ...TYPES.map(t => [t, shortName(t)])], S.rp.type);
  const k = d.kpi, card = (n, l, c) => '<div class="kp ' + (c || '') + '"><b>' + n + '</b><span>' + l + '</span></div>';
  $('#rpKpi').innerHTML = card(k.groups, 'Merchants repeated', k.groups ? 'warn' : '') + card(k.extra, 'Extra records') + card(k.staff, 'By different staff', k.staff ? 'bad' : '');
  $('#rpRows').innerHTML = d.groups.map(g => '<tr><td><b>' + esc(g.merchant || g.id) + '</b><div class="small text-muted font-monospace">' + esc(g.id) + '</div></td><td>' + esc(shortName(g.type)) + (g.activity ? ' · ' + esc(g.activity) : '') + '</td><td class="text-end fw-bold ' + (g.users > 1 ? 'text-danger' : '') + '">' + g.count + '</td><td class="small">' +
    g.recs.map(r => esc(fmtD(r.date)) + ' · ' + esc(r.user) + (g.activity ? '' : ' · ' + esc(r.activity)) + ' · <span class="font-monospace">' + esc(r.stamp) + '</span>').join('<br>') + '</td></tr>').join('');
  $('#rpNone').textContent = d.groups.length ? '' : 'No repeated records in this period.';
}
$('#rpDays').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.rp.days = +b.dataset.v; $('#rpCustom').value = ''; rpLoad(); } });
$('#rpCustom').addEventListener('change', e => { const v = Math.floor(+e.target.value); if (v >= 1) { S.rp.days = Math.min(365, v); rpLoad(); } });
$('#rpSame').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.rp.same = b.dataset.v; rpLoad(); } });
$('#rpBranch').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.rp.branch = b.dataset.v; rpLoad(); } });
$('#rpType').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.rp.type = b.dataset.v; rpLoad(); } });

/* ---- the two watch-lists on the dashboard: repeated merchants and wrong QR scans (admin / supervisor) ---- */
async function dashAlerts() {
  const on = isWide(); show($('#rpCard'), on); show($('#qcCard'), on); if (!on) return;
  api('getRepeats', S.token, S.rp).then(d => {
    S.rpData = d;
    $('#rpDash').innerHTML = [[1, 'Today'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']].map(([v, l]) => '<button type="button" class="chip' + (d.days === v ? ' active' : '') + '" data-v="' + v + '">' + l + '</button>').join('');
    const k = d.kpi; S.rpN = k.groups; renderConsole();
    $('#rpSum').innerHTML = k.groups ? '<b style="color:#b45309">' + k.groups + '</b> merchant' + (k.groups > 1 ? 's' : '') + ' repeated · <b>' + k.extra + '</b> extra record' + (k.extra > 1 ? 's' : '') + (k.staff ? ' · <b style="color:#dc2626">' + k.staff + '</b> by different staff' : '') : '<span class="up fw-semibold">No repeated records</span> <span class="text-muted">in ' + (d.days === 1 ? 'today' : 'the last ' + d.days + ' days') + '</span>';
    $('#rpTop').innerHTML = d.groups.slice(0, 5).map(g => '<div class="tm-row"><div class="nm"><b>' + esc(g.merchant || g.id) + '</b><div class="small text-muted">' + esc(shortName(g.type)) + (g.activity ? ' · ' + esc(g.activity) : ' · any activity') + ' · ' + esc(g.users > 1 ? 'different staff' : (g.recs[0] || {}).user || '') + '</div></div><span class="n">× ' + g.count + '</span></div>').join('');
  }).catch(e => { $('#rpSum').textContent = e.message; $('#rpTop').innerHTML = ''; });
  api('getQrLive', S.token, { range: 'today' }).then(d => {
    const w = d.kpi.wrong, ss = d.sessions || []; S.qcWrong = w; renderConsole();
    $('#qcSum').innerHTML = w ? '<b style="color:#dc2626">' + w + '</b> wrong scan' + (w > 1 ? 's' : '') + ' in <b>' + ss.length + '</b> installation' + (ss.length > 1 ? 's' : '') + ' · ' + d.kpi.total + ' QR installation' + (d.kpi.total > 1 ? 's' : '') + ' scanned today' : '<span class="up fw-semibold">No wrong scans today</span> <span class="text-muted">· ' + d.kpi.total + ' QR installation' + (d.kpi.total === 1 ? '' : 's') + ' scanned</span>';
    $('#qcTop').innerHTML = ss.slice(0, 5).map(s => '<div class="tm-row"><div class="nm"><b>' + esc(s.name) + '</b>' + (s.branch ? ' <span class="text-muted">· ' + esc(s.branch) + '</span>' : '') + '<div class="small text-muted">' + esc(s.merchant || '') + ' ' + esc(s.mid || '') + (s.wrongs[0] ? ' → scanned ' + esc(s.wrongs[0].mid) : '') + '</div></div><span class="n" style="color:#dc2626">' + s.wrong + '</span></div>').join('');
  }).catch(e => { $('#qcSum').textContent = e.message; $('#qcTop').innerHTML = ''; });
}
$('#rpDash').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { S.rp.days = +b.dataset.v; dashAlerts(); } });
$('#rpAll').addEventListener('click', () => $('#rpBtn').click());
$('#qcAll').addEventListener('click', () => $('#qcLiveBtn').click());

/* ============================ Telegram icons and titles (admin) ============================ */
const EMOJIS = '✅ ❌ ⚠️ ❗ ✔️ 🔹 🔸 🟢 🔴 🟡 🔵 ⭐ 💡 🔥 📌 📍 📞 📱 🏪 🏬 🧾 🆔 🪪 🔢 🔗 📶 🪧 🔑 🔁 🆕 🏷 📝 📦 🕘 ⏰ 👥 👤 🧭 🏢 🏠 🏘 📅 🔖 🕒 🛠 🔧 🗂 📋 💰 💳 🖨 🔋 🔌 📷 🚚 🎁 🔝 🅰️ 🅱️'.split(' ');
const emojiPal = document.createElement('div'); emojiPal.id = 'emojiPal'; emojiPal.className = 'hidden';
emojiPal.innerHTML = EMOJIS.map(x => '<button type="button">' + x + '</button>').join('') + '<button type="button" class="clr">Clear</button>';
document.body.appendChild(emojiPal);
let emojiTarget = null;
document.addEventListener('focusin', e => {
  const i = e.target.closest && e.target.closest('.ic-in'); if (!i) return;
  emojiTarget = i; const r = i.getBoundingClientRect(), w = Math.min(320, window.innerWidth - 16);
  emojiPal.style.width = w + 'px'; emojiPal.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
  emojiPal.style.top = Math.min(r.bottom + 4, window.innerHeight - 190) + 'px'; show(emojiPal, true);
});
document.addEventListener('mousedown', e => { if (!e.target.closest('#emojiPal') && !e.target.closest('.ic-in')) { show(emojiPal, false); emojiTarget = null; } });
emojiPal.addEventListener('mousedown', e => e.preventDefault());
emojiPal.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !emojiTarget) return;
  emojiTarget.value = b.classList.contains('clr') ? '' : b.textContent;
  emojiTarget.dispatchEvent(new Event('input', { bubbles: true })); emojiTarget.dispatchEvent(new Event('change', { bubbles: true }));
  show(emojiPal, false);
});

async function loadLabels() {
  try {
    const r = await api('getTgLabels', S.token);
    const MK = [['', 'Mask: Off'], ['l2', 'Last 2'], ['l3', 'Last 3'], ['l4', 'Last 4'], ['l5', 'Last 5'], ['l6', 'Last 6'], ['f2', 'First 2'], ['f3', 'First 3'], ['f4', 'First 4'], ['fl2', 'First 2 + Last 2'], ['fl3', 'First 3 + Last 3'], ['xc', 'Custom…']];
    const cx = m => /^x\d{1,2}-\d{1,2}$/.test(m || '') ? m.slice(1).split('-') : null;
    const cp = (k, on, m) => { const c = cx(m), sel = c ? 'xc' : (m || ''); return '<button type="button" class="chip lbl-c' + (on ? ' active' : '') + '" title="Telegram copies the value when it is tapped">Copy</button><select class="form-select form-select-sm lbl-m' + (m ? ' on' : '') + '" style="width:auto;max-width:150px" title="Hide part of the value in the Telegram message: one * for each hidden character">' + MK.map(o => '<option value="' + o[0] + '"' + (o[0] === sel ? ' selected' : '') + '>' + (o[0] ? 'Mask: ' : '') + o[1] + '</option>').join('') + '</select><span class="lbl-x' + (c ? '' : ' hidden') + ' d-inline-flex align-items-center gap-1 small">first<input type="number" min="0" max="9" class="form-control form-control-sm lbl-xf" style="width:54px" value="' + (c ? c[0] : 3) + '">last<input type="number" min="0" max="9" class="form-control form-control-sm lbl-xl" style="width:54px" value="' + (c ? c[1] : 2) + '"></span>'; };
    $('#lblList').innerHTML = r.lines.map(l => '<div class="lbl-row" data-k="' + esc(l.key) + '"><input class="form-control form-control-sm lbl-i ic-in" maxlength="4" value="' + esc(l.icon) + '" data-def="' + esc(l.defIcon) + '">' +
      (l.iconOnly ? '<span class="small flex-grow-1">' + esc(l.label) + '</span>' : '<input class="form-control form-control-sm lbl-l flex-grow-1" maxlength="30" value="' + esc(l.label) + '" data-def="' + esc(l.defLabel) + '">') + (l.canCopy ? cp(l.key, l.copy, l.mask) : '') + '</div>').join('') +
      ((r.fields || []).length ? '<div class="small fw-semibold mt-3 mb-1">Added fields <span class="text-muted fw-normal">(tap to copy, or hide part of the value as ***)</span></div>' + r.fields.map(f => '<div class="lbl-row lbl-fld" data-k="' + esc(f.key) + '"><span class="small flex-grow-1">' + esc(f.label) + '</span>' + cp(f.key, f.copy, f.mask) + '</div>').join('') : '');
  } catch (e) { $('#lblMsg').textContent = e.message; show($('#lblMsg'), true); }
}
$('#lblList').addEventListener('click', e => { const b = e.target.closest('.lbl-c'); if (b) b.classList.toggle('active'); });
$('#lblList').addEventListener('change', e => { if (e.target.classList.contains('lbl-m')) { const x = $('.lbl-x', e.target.closest('.lbl-row')); if (x) x.classList.toggle('hidden', e.target.value !== 'xc'); } });
$('#lblSave').addEventListener('click', async () => {
  const map = {}; $$('#lblList .lbl-row').forEach(r => { const i = $('.lbl-i', r), l = $('.lbl-l', r), c = $('.lbl-c', r), mm = $('.lbl-m', r); map[r.dataset.k] = { i: i ? i.value.trim() : '', l: l ? l.value.trim() : '', c: !!(c && c.classList.contains('active')), m: mm ? (mm.value === 'xc' ? 'x' + Math.min(9, Math.max(0, parseInt($('.lbl-xf', r).value, 10) || 0)) + '-' + Math.min(9, Math.max(0, parseInt($('.lbl-xl', r).value, 10) || 0)) : mm.value) : '' }; });
  busy($('#lblSave'), true, 'Saving…');
  try { await api('saveTgLabels', S.token, map); toast('Telegram icons, titles, copy and mask saved.', 'success'); await loadLabels(); tplPreview(); } catch (e) { toast(e.message, 'danger'); }
  busy($('#lblSave'), false);
});
$('#lblReset').addEventListener('click', async () => {
  if (!confirm('Go back to the built-in icons and titles?')) return;
  try { await api('saveTgLabels', S.token, {}); toast('Back to the built-in icons and titles.', 'success'); await loadLabels(); tplPreview(); } catch (e) { toast(e.message, 'danger'); }
});


/* ============================ Bulk KPI log (Points tab) ============================ */
const bkModal = new bootstrap.Modal($('#bkModal'));
const bkTypes = () => (CATALOG || []).filter(t => t.acts.some(a => a.bulk));
function bkBtn() { show($('#ptBulkBtn'), bkTypes().length > 0); }
function bkParse(txt) {
  return String(txt || '').split(/\r?\n/).filter(l => l.trim()).map(l => { const c = (l.indexOf('\t') >= 0 ? l.split('\t') : l.split(/[;,]/)).map(x => x.trim()); return { mid: (c[0] || '').replace(/\s+/g, ''), merchant: c.slice(1).join(' ').trim() }; });
}
function bkActs() { const t = typeDef($('#bkType').value); return t ? t.acts.filter(a => a.bulk) : []; }
function bkPaint() {
  const n = bkParse($('#bkText').value).length, a = bkActs().find(x => x.n === $('#bkAct').value), pt = a ? ptOn(a, 'pt') : 0;
  $('#bkCount').textContent = n ? n + (n === 1 ? ' line' : ' lines') + (n > 100 ? ' (max 100)' : '') : '';
  $('#bkPts').textContent = n && pt ? n + ' × ' + pt + ' = ' + Math.round(n * pt * 100) / 100 + ' pts' : (n ? 'This activity has no points set.' : '');
}
function bkFillActs() { $('#bkAct').innerHTML = bkActs().map(a => '<option value="' + esc(a.n) + '">' + esc(a.n) + '</option>').join(''); bkPaint(); }
function bkOpen() {
  const ts = bkTypes(); if (!ts.length) return;
  $('#bkType').innerHTML = ts.map(t => '<option value="' + esc(t.name) + '">' + esc(t.name) + '</option>').join('');
  const wide = S.user && (S.user.role === 'Admin' || S.user.role === 'Supervisor'), st = (S.pt.data && S.pt.data.staff) || [];
  show($('#bkStaffWrap'), wide);
  if (wide) $('#bkStaff').innerHTML = st.map(x => '<option value="' + esc(x.user) + '"' + (x.user === S.user.username ? ' selected' : '') + '>' + esc(x.user) + (x.branch && x.branch !== '(none)' ? ' · ' + esc(x.branch) : '') + '</option>').join('');
  const d = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); $('#bkDate').max = d; if (!$('#bkDate').value) $('#bkDate').value = d;
  $('#bkMsg').textContent = ''; bkFillActs(); bkModal.show();
}
$('#ptBulkBtn').addEventListener('click', bkOpen);
$('#bkType').addEventListener('change', bkFillActs); $('#bkAct').addEventListener('change', bkPaint); $('#bkText').addEventListener('input', bkPaint);
$('#bkSave').addEventListener('click', async () => {
  const msg = $('#bkMsg'), btn = $('#bkSave'); msg.className = 'small mt-2 text-danger'; msg.textContent = '';
  const rows = bkParse($('#bkText').value);
  if (!rows.length) { msg.textContent = 'Add at least one line.'; return; }
  if (rows.length > 100) { msg.textContent = 'At most 100 lines at a time.'; return; }
  busy(btn, true, 'Saving…');
  try {
    const r = await api('logBulkKpi', S.token, { staff: $('#bkStaffWrap').classList.contains('hidden') ? '' : $('#bkStaff').value, type: $('#bkType').value, activity: $('#bkAct').value, date: $('#bkDate').value, rows });
    if (r.errors && r.errors.length) msg.innerHTML = '<b>Nothing was saved. Please fix:</b><br>' + r.errors.map(esc).join('<br>');
    else { bkModal.hide(); toast(r.saved + ' logged' + (r.points ? ' · ' + r.points + ' pts' : '') + '.', 'success'); $('#bkText').value = ''; try { loadPoints(); loadSummary(); } catch (e) {} }
  } catch (e) { msg.textContent = e.message; }
  busy(btn, false);
});

/* ============================ Desktop mode (admin + supervisor, wide screens) ============================ */
const DESK_MIN = 1100;
S.deskKey = 'records';
const DESK_TITLES = { points: 'Points', new: 'New record', records: 'Records & dashboard', review: 'Records & dashboard', stock: 'Stock', tasks: 'Tasks', map: 'Merchant map', staff: 'Staff', cats: 'Categories & activities', tg: 'Telegram', cols: 'Sheet columns', arch: 'Archive & backup', audit: 'Audit log', rules: 'Edit rules & record ID' };
const deskItems = () => {
  const admin = S.user && S.user.role === 'Admin';
  return [['WORK'], ['new', 'bi-plus-circle', 'New record'], ['records', 'bi-table', 'Records & dashboard'], ['map', 'bi-map', 'Merchant map'], admin && ['review', 'bi-patch-check', 'Review queue'], ['tasks', 'bi-check2-square', 'Tasks'], ['points', 'bi-trophy', 'Points'], ['stock', 'bi-box-seam', 'Stock'], admin && ['staff', 'bi-people', 'Staff'],
    ['TOOLS'], ['lookup', 'bi-search', 'Merchant history'], ['qr', 'bi-qr-code-scan', 'Live QR check'], ['repeats', 'bi-files', 'Repeated records'], ['stamp', 'bi-geo-alt', 'Stamp settings'],
    admin && ['SETUP'], admin && ['cats', 'bi-diagram-3', 'Categories & activities'], admin && ['cols', 'bi-layout-three-columns', 'Sheet columns'], admin && ['arch', 'bi-archive', 'Archive & backup'], admin && ['audit', 'bi-journal-text', 'Audit log'], admin && ['tg', 'bi-send', 'Telegram'], admin && ['rules', 'bi-pencil-square', 'Edit rules & record ID']].filter(Boolean).filter(it => !['records', 'tasks', 'stock', 'points'].includes(it[0]) || canTab(it[0]));
};
let deskBuilt = false;
function deskBuild() {
  if (!S.user || deskBuilt) return; deskBuilt = true;
  const sec = { catCard: 'cats', rulesCard: 'rules', idCard: 'rules', qkCard: 'rules', colsCard: 'cols', archCard: 'arch', bkCard: 'arch', auditCard: 'audit', tplCard: 'tg', lblCard: 'tg', ccCard: 'tg', tgCard: 'tg', recTgCard: 'tg' };
  Object.keys(sec).forEach(id => { const el = $('#' + id); if (el) el.dataset.sec = sec[id]; });
  $$('#pane-users > .card-x').forEach(el => { if (!el.dataset.sec) el.dataset.sec = 'staff'; });
  $$('#pane-stock > .card-x').forEach(el => { if (/^\s*(Serial numbers|Returns waiting|Recent movements|Stock items)/i.test(el.textContent)) el.classList.add('span-all'); });
  $('#deskNav').innerHTML = '<div class="dn-brand"><b>MS SR HUB WEB APP</b><span>' + (S.user.role === 'Admin' ? 'Admin console' : 'Admin Lite console') + ' · desktop</span></div>' +
    deskItems().map(it => it.length === 1 ? '<div class="dn-grp">' + it[0] + '</div>' : '<button type="button" class="dn-it" data-k="' + it[0] + '"><i class="bi ' + it[1] + '"></i><span>' + it[2] + '</span>' + (it[0] === 'review' ? '<em class="dn-badge hidden" id="dnBadge">0</em>' : '') + (it[0] === 'tasks' ? '<em class="dn-badge hidden" id="dnTkBadge">0</em>' : '') + '</button>').join('') +
    '<div class="dn-foot"><div class="small">Signed in as <b>' + esc(S.user.username) + '</b> · ' + esc(roleName(S.user.role)) + '</div><div class="d-flex gap-2 mt-2"><button type="button" class="dn-mini" data-k="pin" title="Change my PIN"><i class="bi bi-key"></i></button><button type="button" class="dn-mini" data-k="theme" title="Light / dark mode"><i class="bi bi-moon-stars"></i></button><button type="button" class="dn-mini" data-k="out" title="Sign out"><i class="bi bi-box-arrow-right"></i></button></div></div>';
  $('#deskNav').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) deskGo(b.dataset.k); });
  paintPending();
}
function deskGo(k) {
  if (k === 'pin') return $('#whoBtn').click();
  if (k === 'theme') return $('.theme-toggle').click();
  if (k === 'out') return $('#logoutBtn').click();
  if (k === 'lookup') return $('#lkBtn').click();
  if (k === 'qr') return $('#qcLiveBtn').click();
  if (k === 'repeats') return $('#rpBtn').click();
  if (k === 'stamp') return openStampSettings();
  S.deskKey = k;
  if (k === 'new') switchTab('new');
  else if (k === 'records') switchTab('records');
  else if (k === 'map') switchTab('map');
  else if (k === 'review') { switchTab('records'); S.rvStatus = 'Pending'; reviewModal.show(); loadReview(); }
  else if (k === 'stock') switchTab('stock');
  else if (k === 'tasks') switchTab('tasks');
  else if (k === 'points') switchTab('points');
  else { switchTab('users'); if (k === 'cats') setTimeout(() => $('#catEditBtn').click(), 80); }
}
/** Marks the sidebar item, the page title and (in Setup) which card is shown. */
function deskPaint(name) {
  document.body.dataset.pane = name;
  try { clEnsure(); if ($('#clLock')) clLockPaint(); } catch (e) {}
  if (name === 'new') S.deskKey = 'new'; else if (name === 'map') S.deskKey = 'map'; else if (name === 'records' && S.deskKey !== 'review') S.deskKey = 'records'; else if (name === 'stock') S.deskKey = 'stock'; else if (name === 'tasks') S.deskKey = 'tasks'; else if (name === 'points') S.deskKey = 'points'; else if (name === 'users' && !['staff', 'cats', 'tg', 'rules', 'cols', 'arch', 'audit'].includes(S.deskKey)) S.deskKey = 'staff';
  $('#pane-users').dataset.show = ['staff', 'cats', 'tg', 'rules', 'cols', 'arch', 'audit'].includes(S.deskKey) ? S.deskKey : 'staff';
  document.body.dataset.key = S.deskKey;
  if (S.deskKey === 'audit') loadAudit();
  $('#deskTitle').textContent = DESK_TITLES[S.deskKey] || '';
  $$('#deskNav .dn-it').forEach(b => b.classList.toggle('active', b.dataset.k === S.deskKey));
}
/* ============================ Archive and backup (admin) ============================ */
const nfmt = n => Number(n || 0).toLocaleString();
async function loadArch() {
  if (!(S.user && S.user.role === 'Admin') || !$('#archCard')) return;
  try {
    const d = await api('getArchiveInfo', S.token);
    $('#arMonths').value = d.months;
    $('#arStatus').textContent = nfmt(d.archived) + ' archived';
    $('#arStats').innerHTML = [['In the live sheet', d.live], ['In the archive', d.archived], ['Ready to archive', d.due]].map(x => '<div class="pill py-2 px-3">' + x[0] + ' <b>' + nfmt(x[1]) + '</b></div>').join('');
    $('#arMsg').innerHTML = 'Records dated before <b>' + esc(fmtD(d.cutoff)) + '</b> are archived.' + (d.last ? '<br>Last archive: ' + esc(d.last.time) + ' · ' + nfmt(d.last.moved) + ' moved by ' + esc(d.last.by || '') : '');
    $('#arRun').disabled = !d.due; S.arDue = d.due;
  } catch (e) { $('#arMsg').textContent = e.message; }
  loadBackup();
}
$('#arSave').onclick = async () => {
  const b = $('#arSave'); busy(b, true, 'Saving…');
  try { await api('saveArchiveConfig', S.token, +$('#arMonths').value); toast('Archive age saved.', 'success'); await loadArch(); } catch (e) { toast(e.message, 'danger'); }
  busy(b, false);
};
$('#arRun').onclick = async () => {
  if (!confirm('Archive ' + nfmt(S.arDue) + ' records older than ' + $('#arMonths').value + ' months?\n\nA copy of the live sheet is made first. Archived records become read-only.')) return;
  const b = $('#arRun'); busy(b, true, 'Archiving…');
  try { const r = await api('runArchive', S.token); toast(nfmt(r.moved) + ' records archived.', 'success'); S.rows = []; await loadArch(); }
  catch (e) { toast(e.message, 'danger'); }
  busy(b, false); $('#arRun').disabled = !S.arDue;
};
async function loadBackup() {
  try { paintBackup(await api('getBackupInfo', S.token)); } catch (e) { $('#bkErr').textContent = e.message; show($('#bkErr'), true); }
}
function paintBackup(d) {
  $('#bkStatus').textContent = d.on ? 'On · daily 2:00 AM' : 'Off'; $('#bkOn').checked = !!d.on;
  $('#bkLast').innerHTML = d.last ? (d.last.ok ? '✅ Last backup: <b>' + esc(d.last.time) + '</b> · ' + Math.round((d.last.size || 0) / 1024).toLocaleString() + ' KB' : '⚠️ Last backup failed (' + esc(d.last.time) + '): ' + esc(d.last.error || '')) : 'No backup yet.';
  $('#bkErr').textContent = d.error || ''; show($('#bkErr'), !!d.error);
  show($('#bkFolder'), !!d.folderUrl); if (d.folderUrl) $('#bkFolder').href = d.folderUrl;
  $('#bkList').innerHTML = (d.files || []).length ? '<div class="form-label">Backups in the folder (newest ' + d.keep + ')</div>' + d.files.map(f => '<div class="d-flex justify-content-between py-1 border-top"><a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.name) + '</a><span class="text-muted">' + Math.round(f.size / 1024).toLocaleString() + ' KB</span></div>').join('') : '';
}
$('#bkOn').onchange = async e => {
  try { paintBackup(await api('saveBackupConfig', S.token, { on: e.target.checked })); toast(e.target.checked ? 'Daily backup is on (2:00 AM).' : 'Daily backup is off.', 'success'); }
  catch (x) { toast(x.message, 'danger'); e.target.checked = !e.target.checked; }
};
$('#bkRun').onclick = async () => {
  const b = $('#bkRun'); busy(b, true, 'Backing up…');
  try { paintBackup(await api('runBackupNow', S.token)); toast('Backup done.', 'success'); } catch (e) { toast(e.message, 'danger'); }
  busy(b, false);
};

/* ============================ Sheet columns (admin) ============================ */
S.cols = { list: [], std: [], base: '' };
async function loadCols() {
  if (!(S.user && S.user.role === 'Admin') || !$('#colList')) return;
  try {
    const d = await api('getSheetColumns', S.token);
    S.cols = { list: d.cols.map(c => ({ name: c.name, kind: c.kind })), std: d.def || [], base: d.cols.map(c => c.name).join('\u0001') };
    colsPaint();
  } catch (e) { $('#colsMsg').textContent = e.message; }
}
const COL_KIND = { fixed: '', yn: 'Yes / No', stock: 'Stock', review: 'Review', field: 'Added field' };
function colsPaint() {
  const L = S.cols.list;
  $('#colsN').textContent = L.length;
  $('#colList').innerHTML = L.map((c, i) => '<div class="col-row" draggable="true" data-i="' + i + '"><span class="no">' + (i + 1) + '</span><i class="bi bi-grip-vertical text-muted"></i><span class="cn text-truncate">' + esc(c.name) + '</span><span class="ck">' + esc(COL_KIND[c.kind] || '') + '</span><button type="button" class="mv" data-d="-1" aria-label="Move up"><i class="bi bi-arrow-up"></i></button><button type="button" class="mv" data-d="1" aria-label="Move down"><i class="bi bi-arrow-down"></i></button></div>').join('');
  $('#colsSave').disabled = L.map(c => c.name).join('\u0001') === S.cols.base;
}
const colsMove = (i, j) => { const L = S.cols.list; if (j < 0 || j >= L.length || i === j) return; L.splice(j, 0, L.splice(i, 1)[0]); colsPaint(); };
$('#colList').addEventListener('click', e => { const b = e.target.closest('.mv'); if (!b) return; const i = +b.closest('.col-row').dataset.i; colsMove(i, i + +b.dataset.d); });
let colDrag = -1;
$('#colList').addEventListener('dragstart', e => { const r = e.target.closest('.col-row'); if (!r) return; colDrag = +r.dataset.i; try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(colDrag)); } catch (x) {} });
$('#colList').addEventListener('dragover', e => { const r = e.target.closest('.col-row'); if (!r || colDrag < 0) return; e.preventDefault(); $$('#colList .over').forEach(x => x !== r && x.classList.remove('over')); r.classList.add('over'); });
$('#colList').addEventListener('drop', e => { const r = e.target.closest('.col-row'); if (!r || colDrag < 0) return; e.preventDefault(); const to = +r.dataset.i, from = colDrag; colDrag = -1; colsMove(from, to); });
$('#colList').addEventListener('dragend', () => { colDrag = -1; $$('#colList .over').forEach(x => x.classList.remove('over')); });
$('#colsReload').onclick = loadCols;
$('#colsStd').onclick = () => { const kinds = Object.fromEntries(S.cols.list.map(c => [c.name, c.kind])); const std = S.cols.std.filter(n => n in kinds); S.cols.list = std.concat(S.cols.list.map(c => c.name).filter(n => !std.includes(n))).map(n => ({ name: n, kind: kinds[n] })); colsPaint(); };
$('#colsSave').onclick = async () => {
  if (!confirm('Move the columns of the Installations sheet to this order?\n\nThe data moves with its column. Staff can keep working. The first time, a backup tab is made.')) return;
  const b = $('#colsSave'); busy(b, true, 'Saving…');
  try { const r = await api('saveSheetColumns', S.token, S.cols.list.map(c => c.name)); toast('Sheet columns saved (' + r.moved + ' moved).', 'success'); await loadCols(); }
  catch (e) { toast(e.message, 'danger'); }
  busy(b, false); colsPaint();
};

/* ============================ Admin desktop: move the cards (tidy columns; unlock to drag) ============================ */
const CL_PANES = [];      // No tab has drag-and-drop card moving any more: Records and Stock use a fixed CSS grid, the Setup pages a fixed list
const CL_TOP = ['filterCard', 'kpiCard'], CL_BOT = ['recCard'];      // standard: the filters across the top, the records list across the bottom, the other cards in columns
const clKey = () => 'it_cardlay3_' + (S.user ? S.user.username : '');
const clGet = () => { try { return JSON.parse(localStorage.getItem(clKey()) || '{}') || {}; } catch (e) { return {}; } };
const clPut = o => { try { localStorage.setItem(clKey(), JSON.stringify(o)); } catch (e) {} };
const clLocked = () => { try { return localStorage.getItem('it_cardlock') !== '0'; } catch (e) { return true; } };
const clIsMas = k => k !== 'users';
const clCap = () => Math.max(380, Math.round(window.innerHeight * .7));      // a card taller than this scrolls inside
const clIsCard = c => !!(c && c.classList && c.classList.contains('card-x'));
const clWrapRe = /(^| )cl-(top|col|bot)( |$)/;
const clCards = sel => { const pane = $(sel); return pane ? $$('.card-x', pane).filter(c => c.parentNode === pane || clWrapRe.test(c.parentNode.className || '')) : []; };
const clNat = c => c.classList.contains('cl-tall') ? c.scrollHeight : c.getBoundingClientRect().height;      // the height the content needs
const clZones = pane => ({ top: $(':scope > .cl-top', pane), cols: $$(':scope > .cl-cols > .cl-col', pane), bot: $(':scope > .cl-bot', pane) });
const clKids = z => Array.from(z.children).filter(clIsCard);
let clRO = null;
function clFit(c) {      // a tall card stops at the cap and scrolls inside; a short one is as tall as its content
  const h = clNat(c); if (!h) return;
  const t = h > clCap() + 2; if (t !== c.classList.contains('cl-tall')) c.classList.toggle('cl-tall', t);
}
function clN(k) { const s = clGet()[k]; return s && s.n >= 1 && s.n <= 4 ? s.n : (window.innerWidth >= 1500 ? 3 : 2); }
/** Gives every card its grip, puts the pane in columns, and puts the cards in their places (saved, or the standard ones). */
function clBuild(k, sel) {
  const pane = $(sel); if (!pane) return;
  const cards = clCards(sel).sort((a, b) => (+a.dataset.i0 || 0) - (+b.dataset.i0 || 0)), saved = clGet()[k], n = clN(k);
  if (!$(':scope > .cl-cols', pane)) { const mk = c => { const d = document.createElement('div'); d.className = c; return d; }; pane.append(mk('cl-top'), mk('cl-cols'), mk('cl-bot')); }
  const z0 = clZones(pane), colsEl = $(':scope > .cl-cols', pane);
  colsEl.style.setProperty('--n', n);
  cards.forEach(c => pane.appendChild(c));      // loose for a moment
  while (z0.cols.length < n) { const d = document.createElement('div'); d.className = 'cl-col'; colsEl.appendChild(d); z0.cols.push(d); }
  while (z0.cols.length > n) z0.cols.pop().remove();
  const z = z0, byId = {}, used = {};
  cards.forEach(c => { byId[c.dataset.cid] = c; });
  const put = (el, ids) => (ids || []).forEach(id => { const c = byId[id]; if (c && !used[id]) { el.appendChild(c); used[id] = 1; } });
  if (saved) { put(z.top, saved.top); put(z.bot, saved.bot); (saved.cols || []).forEach((ids, i) => put(z.cols[i % n], ids)); }
  else { put(z.top, CL_TOP); put(z.bot, CL_BOT.concat(k === 'stock' ? cards.filter(c => c.classList.contains('span-all')).map(c => c.dataset.cid) : [])); }
  const sums = () => z.cols.map(e => clKids(e).reduce((s, c) => s + (clNat(c) || 240), 0));
  cards.forEach(c => { if (used[c.dataset.cid]) return; const s = sums(); z.cols[s.indexOf(Math.min.apply(null, s))].appendChild(c); used[c.dataset.cid] = 1; });
  cards.forEach(c => { if (clRO) clRO.observe(c); clFit(c); });
}
function clEnsure() { CL_PANES.forEach(([k, sel]) => { const p = $(sel); if (p && clIsMas(k) && p.classList.contains('mas') && !p.dataset.cl && !p.classList.contains('hidden')) { p.dataset.cl = '1'; clBuild(k, sel); } }); }
function clInit() {
  if (!(S.user && isWide())) return;
  document.body.style.setProperty('--cl-cap', clCap() + 'px');
  if (!clRO && window.ResizeObserver) clRO = new ResizeObserver(es => es.forEach(e => clFit(e.target)));
  CL_PANES.forEach(([k, sel]) => {
    const pane = $(sel); if (!pane) return;
    if (clIsMas(k)) pane.classList.add('mas');
    clCards(sel).forEach((c, i) => {
      if (!c.dataset.cid) { c.dataset.cid = c.id || (k + i); c.dataset.i0 = i; }
      $$('.cl-size', c).forEach(x => x.remove());
      if (!$('.cl-grip', c)) { const g = document.createElement('span'); g.className = 'cl-grip'; g.draggable = true; g.title = 'Drag to move this card'; g.innerHTML = '<i class="bi bi-grip-vertical"></i>'; c.prepend(g); }
    });
  });
  if (!$('#clBar')) {
    const b = document.createElement('div'); b.id = 'clBar';
    b.innerHTML = '<button type="button" class="btn btn-soft btn-sm" id="clLock"></button><button type="button" class="btn btn-soft btn-sm cl-mas" id="clCols" title="How many columns the cards use"></button><button type="button" class="btn btn-soft btn-sm cl-mas" id="clAuto" title="Spread the cards so the columns end at about the same height"><i class="bi bi-distribute-vertical me-1"></i>Auto-arrange</button><button type="button" class="btn btn-soft btn-sm" id="clReset" title="Put the cards back in the standard places"><i class="bi bi-arrow-counterclockwise me-1"></i>Reset layout</button>';
    $('#deskTitle').after(b); $('#clReset').onclick = clReset; $('#clLock').onclick = () => { try { localStorage.setItem('it_cardlock', clLocked() ? '0' : '1'); } catch (e) {} clLockPaint(); };
    $('#clAuto').onclick = clAuto; $('#clCols').onclick = clColsNext;
  }
  clEnsure(); clApply(); clLockPaint();
}
function clTeardown() {      // below the desktop width the cards go back into the plain page
  CL_PANES.forEach(([k, sel]) => {
    const pane = $(sel); if (!pane || !pane.dataset.cl) return;
    clCards(sel).sort((a, b) => (+a.dataset.i0 || 0) - (+b.dataset.i0 || 0)).forEach(c => { pane.appendChild(c); c.classList.remove('cl-tall'); if (clRO) clRO.unobserve(c); });
    $$(':scope > .cl-top, :scope > .cl-cols, :scope > .cl-bot', pane).forEach(x => x.remove());
    delete pane.dataset.cl; pane.classList.remove('mas');
  });
}
function clCur() { const k = document.body.dataset.pane; const p = CL_PANES.find(x => x[0] === k && clIsMas(x[0])); return p || null; }
function clLockPaint() {
  const lk = clLocked(); document.body.classList.toggle('cl-unlocked', !lk);
  $('#clLock').innerHTML = lk ? '<i class="bi bi-lock-fill me-1"></i>Layout locked · Unlock' : '<i class="bi bi-unlock-fill me-1"></i>Unlocked · Lock';
  $('#clLock').classList.toggle('btn-brand', !lk);
  const p = clCur(); $('#clCols').innerHTML = '<i class="bi bi-layout-three-columns me-1"></i>' + (p ? clN(p[0]) : 3) + (p && clN(p[0]) === 1 ? ' column (full width)' : ' columns');
}
/** Users page: the old way, a card swaps places with the card it is dropped on (same section only). */
function clApply() {
  return;      // saved card orders are no longer used
  const lay = clGet(), L = lay.users, pane = $('#pane-users'); if (!pane || !L || !L.order) return;
  L.order.forEach(id => { const c = $('[data-cid="' + id + '"]', pane); if (c && c.parentNode === pane) pane.appendChild(c); });
}
function clSave(k, sel) {
  const lay = clGet(), pane = $(sel);
  if (clIsMas(k)) { const z = clZones(pane), ids = e => clKids(e).map(c => c.dataset.cid); lay[k] = { n: z.cols.length, top: ids(z.top), cols: z.cols.map(ids), bot: ids(z.bot) }; }
  else lay[k] = { order: clCards(sel).map(c => c.dataset.cid) };
  clPut(lay);
}
function clReset() {
  const lay = clGet(); delete lay.records; delete lay.stock; delete lay.users; clPut(lay);
  CL_PANES.forEach(([k, sel]) => {
    const p = $(sel); if (!p) return;
    if (clIsMas(k)) { if (p.dataset.cl) { clBuild(k, sel); } }
    else clCards(sel).sort((a, b) => (+a.dataset.i0 || 0) - (+b.dataset.i0 || 0)).forEach(c => p.appendChild(c));
  });
  clLockPaint(); toast('The cards are back in the standard places.', 'success');
}
function clAuto() {      // the tallest cards first, each into the shortest column, so the columns end at about the same line
  const p = clCur(); if (!p) return; const pane = $(p[1]), z = clZones(pane);
  const cards = [].concat.apply([], z.cols.map(clKids)).sort((a, b) => (clNat(b) || 120) - (clNat(a) || 120)), sums = z.cols.map(() => 0);
  cards.forEach(c => { const i = sums.indexOf(Math.min.apply(null, sums)); z.cols[i].appendChild(c); sums[i] += clNat(c) || 120; });
  clSave(p[0], p[1]); toast('Cards spread by height.', 'success');
}
function clColsNext() {
  const p = clCur(); if (!p) return; const lay = clGet(), n = clN(p[0]) >= 4 ? 1 : clN(p[0]) + 1;
  clSave(p[0], p[1]); const l2 = clGet(); l2[p[0]].n = n; clPut(l2);
  clBuild(p[0], p[1]); clSave(p[0], p[1]); clLockPaint();
}
let clDrag = null, clPh = null;
const clKind = c => (CL_PANES.find(p => c.closest(p[1])) || [])[0];
function clZoneAt(pane, x, y) {
  const z = clZones(pane), inR = el => { const r = el.getBoundingClientRect(); return r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  if (inR(z.top)) return z.top; if (inR(z.bot)) return z.bot;
  const cr = $(':scope > .cl-cols', pane).getBoundingClientRect();
  if (y >= cr.top - 8 && y <= cr.bottom + 8 && x >= cr.left && x <= cr.right) {
    let best = null, bd = 1e9; z.cols.forEach(e => { const r = e.getBoundingClientRect(), d = Math.abs(x - (r.left + r.right) / 2); if (d < bd) { bd = d; best = e; } }); return best;
  }
  return null;
}
document.addEventListener('dragstart', e => {
  const g = e.target.closest && e.target.closest('.cl-grip'); if (!g) return;
  clDrag = g.closest('.card-x'); clDrag.classList.add('cl-drag');
  if (clIsMas(clKind(clDrag))) { clPh = document.createElement('div'); clPh.className = 'cl-ph'; clPh.style.height = Math.min(clDrag.offsetHeight, 120) + 'px'; }
  try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', clDrag.dataset.cid || ''); e.dataTransfer.setDragImage(clDrag, 20, 20); } catch (x) {}
});
document.addEventListener('dragover', e => {
  if (!clDrag) return; const k = clKind(clDrag); if (!k) return;
  if (!clIsMas(k)) {
    const t = e.target.closest && e.target.closest('.card-x'); if (!t || t === clDrag || t.parentNode !== clDrag.parentNode) return;
    e.preventDefault(); $$('.cl-over').forEach(x => x !== t && x.classList.remove('cl-over')); t.classList.add('cl-over'); return;
  }
  const pane = $(CL_PANES.find(p => p[0] === k)[1]), zone = clZoneAt(pane, e.clientX, e.clientY); if (!zone) return;
  e.preventDefault();
  const before = clKids(zone).find(c => c !== clDrag && c.offsetHeight && (r => e.clientY < r.top + r.height / 2)(c.getBoundingClientRect()));      // the slot goes above the first card whose middle is below the pointer
  if (before) { if (before.previousSibling !== clPh) zone.insertBefore(clPh, before); } else if (zone.lastChild !== clPh) zone.appendChild(clPh);
});
document.addEventListener('drop', e => {
  if (!clDrag) return; const k = clKind(clDrag), sel = (CL_PANES.find(p => p[0] === k) || [])[1]; if (!sel) return;
  if (clIsMas(k)) { if (clPh && clPh.parentNode) { e.preventDefault(); clPh.parentNode.insertBefore(clDrag, clPh); clSave(k, sel); [clDrag].forEach(clFit); } return; }
  const t = e.target.closest && e.target.closest('.card-x'); if (!t || t === clDrag || t.parentNode !== clDrag.parentNode) return; e.preventDefault();
  if (t.dataset.sec !== clDrag.dataset.sec) { toast('Drop it on a card of the same page.', 'warning'); return; }
  const ph = document.createElement('span'); clDrag.before(ph); t.before(clDrag); ph.replaceWith(t); clSave(k, sel);
});
document.addEventListener('dragend', () => { $$('.cl-over,.cl-drag').forEach(x => x.classList.remove('cl-over', 'cl-drag')); if (clPh) clPh.remove(); clPh = null; clDrag = null; });

function deskSync() {
  const on = !!(S.user && isWide() && window.innerWidth >= DESK_MIN);
  if (on) { deskBuild(); }
  if (!on) clTeardown();
  { const mc = $('#mapCard'), pm = $('#pane-map'), pr = $('#pane-records'); if (mc && on && mc.parentNode !== pm) pm.appendChild(mc); else if (mc && !on && mc.parentNode === pm) pr.insertBefore(mc, $('#recCard')); }
  document.body.classList.toggle('desk', on);
  if (on) clInit();
  show($('#deskNav'), on);
  if (on) { const pane = ['new', 'records', 'map', 'stock', 'tasks', 'users'].find(t => !$('#pane-' + t).classList.contains('hidden')) || 'records'; deskPaint(pane); }
}
window.addEventListener('resize', deskSync);

/* ============================ Audit log (admin desktop) ============================ */
S.auEv = '';
const AU_EV = [['', 'All'], ['Edited', 'Edited'], ['Resubmitted', 'Resubmitted'], ['Approved', 'Approved'], ['Returned', 'Returned'], ['Rejected', 'Rejected'], ['Closed', 'Closed'], ['Points', 'Points'], ['Created', 'Created'], ['Deleted', 'Deleted'], ['Changed', 'Changed']];
const AU_CLS = { Edited: 'p', Resubmitted: 'p', Approved: 'a', Returned: 'w', Rejected: 'r', Closed: 'n', Points: 'a', Created: 'a', Deleted: 'r', Changed: 'p' };
const AU_ADM = { Points: 1, Created: 1, Deleted: 1, Changed: 1 };      // lines about an admin change: the area is in "type", what changed in "activity"
async function loadAudit() {
  if (!(S.user && S.user.role === 'Admin') || !$('#auditCard')) return;
  $('#auEv').innerHTML = AU_EV.map(e => '<button type="button" class="chip' + (S.auEv === e[0] ? ' active' : '') + '" data-v="' + e[0] + '">' + e[1] + '</button>').join('');
  try {
    const d = await api('getAuditLog', S.token, { event: S.auEv, q: $('#auQ').value.trim() });
    $('#auN').textContent = d.total ? (d.rows.length < d.total ? 'newest ' + d.rows.length + ' of ' + d.total : d.total + ' lines') : '';
    $('#auBody').innerHTML = d.rows.length ? d.rows.map(r => '<tr><td class="nw">' + esc(r.time.slice(0, 16)) + '</td><td class="nw"><b>' + esc(AU_ADM[r.event] ? r.type : r.id) + '</b>' + (r.edit && r.edit !== '0' ? '<div class="small text-muted">edit ' + esc(r.edit) + '</div>' : '') + '</td><td><span class="au-b ' + (AU_CLS[(r.event.match(/^\w+/) || [''])[0]] || 'n') + '">' + esc(r.event) + '</span></td><td class="nw">' + esc(r.by) + '<div class="small text-muted">' + esc(r.role) + '</div></td><td>' + esc(AU_ADM[r.event] ? (r.activity || '—') : (r.merchant || '—')) + (r.mid ? '<div class="small text-muted">' + esc(r.mid) + '</div>' : '') + '<div class="small text-muted">' + esc(AU_ADM[r.event] ? '' : [r.staff, r.branch].filter(Boolean).join(' · ')) + '</div></td><td class="au-ch">' + (r.changes ? esc(r.changes) : '') + (r.note ? '<div class="small text-muted">' + esc(r.note) + '</div>' : '') + '</td></tr>').join('') : '<tr><td colspan="6" class="text-muted small py-3">No lines yet. They appear after the first edit or review decision.</td></tr>';
  } catch (e) { $('#auBody').innerHTML = '<tr><td colspan="6" class="text-danger small py-3">' + esc(e.message) + '</td></tr>'; }
}
$('#auEv').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.auEv = b.dataset.v; $$('.chip', $('#auEv')).forEach(x => x.classList.toggle('active', x === b)); loadAudit(); });
$('#auReload').addEventListener('click', loadAudit);
let auT = 0; $('#auQ').addEventListener('input', () => { clearTimeout(auT); auT = setTimeout(loadAudit, 350); });

/* ---- Filters card (desktop): compact, and it can be minimized to one line ---- */
const FC_KEY = 'it_filtermin';
function fcSummary() {
  const per = (PERIODS.find(p => p.v === $('#fPeriod').value) || {}).l || '', parts = [per];
  if (S.user && S.user.role === 'Admin' && S.branchOff.size) parts.push('Branch ' + S.branches.filter(b => !S.branchOff.has(b)).join(', '));
  [['fUser', ''], ['fType', ''], ['fSub', ''], ['fActivity', ''], ['fStatus', ''], ['fQrType', '']].forEach(x => { const v = $('#' + x[0]).value; if (v && !(x[0] === 'fUser' && !staffVis())) parts.push(v); });
  if ($('#fSearch').value.trim()) parts.push('“' + $('#fSearch').value.trim() + '”');
  $('#fcSum').textContent = parts.filter(Boolean).join(' · ');
}
function fcPaint() {
  let m = false; try { m = localStorage.getItem(FC_KEY) === '1'; } catch (e) {}
  $('#filterCard').classList.toggle('fc-min', m); $('#fcTog').innerHTML = m ? '<i class="bi bi-chevron-down me-1"></i>Show filters' : '<i class="bi bi-chevron-up me-1"></i>Minimize'; fcSummary();
}
$('#fcTog').addEventListener('click', () => { let m = false; try { m = localStorage.getItem(FC_KEY) === '1'; localStorage.setItem(FC_KEY, m ? '0' : '1'); } catch (e) {} fcPaint(); });
$('#filterCard').addEventListener('click', () => setTimeout(fcSummary, 60)); $('#fSearch').addEventListener('input', fcSummary);
fcPaint();

/* ============================ Tasks (assigned by admin / supervisor, completed by staff) ============================ */
S.tk = { status: 'Open', off: 0, d: null, id: '', staff: null, mode: 'one' };
/** Time left to the deadline (5 pm of its day): "2d 03:15", or only "03:15" when it is less than one day. Past the deadline: "Overdue …". */
function tkRem(due) {
  const diff = due - (Date.now() + S.tk.off), over = diff < 0, a = Math.abs(diff), days = Math.floor(a / 864e5), hh = Math.floor(a % 864e5 / 36e5), mm = Math.floor(a % 36e5 / 6e4);
  return { cls: over ? 'bad' : days === 0 ? 'warn' : '', text: (over ? 'Overdue ' : '') + (days ? days + 'd ' : '') + p2(hh) + ':' + p2(mm) };
}
const tkRemHtml = t => t.status === 'Open' && t.dueMs ? '<span class="tk-rem ' + tkRem(t.dueMs).cls + '" data-due="' + t.dueMs + '"><i class="bi bi-clock me-1"></i>' + tkRem(t.dueMs).text + '</span>' : '';
const tkBox = t => '<button type="button" class="tk-ck' + (t.status === 'Done' ? ' on' : '') + '" data-id="' + esc(t.id) + '" aria-label="' + (t.status === 'Done' ? 'Done' : 'Mark done') + '">' + (t.status === 'Done' ? '✓' : '') + '</button>';
const tkDoneTxt = t => t.status === 'Done' ? '✅ ' + esc(t.doneBy === (S.user && S.user.username) ? 'You' : t.doneBy) + ' · ' + esc(fmtD(t.doneAt) + ' ' + (t.doneAt.slice(11, 16) || '')) : '';
const tkTel = c => c ? '<a href="tel:' + esc(c.replace(/[^0-9+]/g, '')) + '">' + esc(c) + '</a>' : '<span class="text-muted">–</span>';
/* tasks linked to an activity: pills, the Start button, and the alert when someone else already submitted it */
const tkLk = t => t.type ? '<div class="mt-1"><span class="tk-lk">' + esc(t.type) + '</span>' + (t.activity ? ' <span class="tk-lk">' + esc(t.activity) + '</span>' : '') + '</div>' : '';
const tkAlert = t => { if (!t.match || t.status !== 'Open') return ''; const m = String(t.match).split(' | '); return '<div class="tk-al"><i class="bi bi-exclamation-triangle-fill me-1"></i>Already submitted by <b>' + esc(m[1] || '') + '</b> · ' + esc(m[0] || '') + ' · ' + esc((m[2] || '').slice(5)) + '</div>'; };
const tkGo = t => t.type && t.activity && t.status === 'Open' && S.user && t.staff === S.user.username ? '<button type="button" class="btn btn-brand btn-sm tk-go mt-2" data-id="' + esc(t.id) + '"><i class="bi bi-play-fill me-1"></i>Start ' + esc(t.activity) + '</button>' : '';
const tkRec = t => t.record && t.status === 'Done' ? '<div class="small mt-1">Record: <b>' + esc(t.record) + '</b></div>' : '';
function tkLinkFill(typeSel, actSel, type, act) {
  const ts = $(typeSel), as = $(actSel);
  ts.innerHTML = '<option value="">— none —</option>' + TYPES.map(t => '<option>' + esc(t) + '</option>').join(''); ts.value = TYPES.includes(type) ? type : '';
  const fill = () => { const td = typeDef(ts.value); as.innerHTML = '<option value="">Choose activity</option>' + ((td && td.acts) || []).map(a => '<option>' + esc(a.n) + '</option>').join(''); as.disabled = !ts.value; };
  fill(); as.value = act || ''; ts.onchange = fill;
}
function tkBanner() {
  const b = $('#taskBanner'), l = S.taskLink; show(b, !!l);
  if (l) b.innerHTML = '<span><i class="bi bi-clipboard-check me-1"></i>From task <b>' + esc(l.merchant) + '</b> · ' + esc(l.activity) + '. Submit to complete it.</span><button type="button" class="btn-close" aria-label="Cancel"></button>';
}
$('#taskBanner').addEventListener('click', e => { if (e.target.closest('.btn-close')) { S.taskLink = null; tkBanner(); } });
function tkStart(id) {
  const t = ((S.tk.d || {}).rows || []).find(r => r.id === id); if (!t) return;
  const td = typeDef(t.type), ad = td && td.acts.find(a => a.n === t.activity);
  if (!ad) { toast('That activity is not available any more. Ask your admin to edit the task.', 'warning'); return; }
  switchTab('new'); setType(t.type);
  if (isLinked(td)) { S.sub = (actSubs(ad).find(Boolean)) || S.sub; fillSubs(); }
  if (!S.cards.length) addMerchant();
  const c = S.cards[0]; fillActivities(c); pickAct(c, t.activity);
  const set = (sel, v) => { const i = $(sel, c.el); if (i && v) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } };
  set('.f-name', t.merchant); set('.f-mid', t.mid); set('.f-tid', t.tid); set('.f-phone', t.contact);
  S.taskLink = { id: t.id, merchant: t.merchant, type: t.type, activity: t.activity }; tkBanner();
  toast('Task opened: add photos and submit.', 'dark');
}
const tkHist = t => (t.mid || t.tid || t.merchant) ? '<button type="button" class="btn btn-soft btn-sm tk-hist mt-2 ms-1" data-id="' + esc(t.id) + '"><i class="bi bi-clock-history me-1"></i>History</button>' : '';
/** Before a record is saved: this merchant (MID / TID) has an open task? The person can ignore it, or take it over and complete it with this record. Resolves { itemIndex: { id, take } } or null (cancelled). */
function tkAsk(found, items) {
  return new Promise(res => {
    let ov = $('#tkAsk'); if (ov) ov.remove();
    ov = document.createElement('div'); ov.id = 'tkAsk'; ov.className = 'pk-ov';
    const pick = {};
    const grp = found.map(g => '<div class="pk-gh">' + (items.length > 1 ? 'Merchant ' + (g.idx + 1) + ' · ' : '') + esc(items[g.idx].merchant || items[g.idx].mid || '') + '</div>' + g.tasks.map(t =>
      '<div class="tka-t"><div class="fw-semibold">' + esc(t.merchant) + ' <span class="tk-lk">' + esc(t.purpose) + '</span>' + (t.type ? ' <span class="tk-lk">' + esc(t.type + (t.activity ? ' · ' + t.activity : '')) + '</span>' : '') + '</div>' +
      '<div class="small text-muted">' + (t.mine ? 'Assigned to you' : 'Assigned to <b>' + esc(t.staff) + '</b>') + ' · deadline ' + esc(fmtD(t.deadline)) + ' 17:00 · ' + esc(t.id) + '</div>' +
      '<div class="chips mt-1" data-i="' + g.idx + '" data-id="' + esc(t.id) + '" data-mine="' + (t.mine ? 1 : 0) + '"><button type="button" class="chip active" data-a="ignore">Ignore</button><button type="button" class="chip" data-a="take">' + (t.mine ? 'Complete it with this record' : 'Assign to me &amp; complete') + '</button></div></div>').join('')).join('');
    ov.innerHTML = '<div class="pk-bg"></div><div class="pk-box"><div class="pk-grab"></div><div class="pk-top"><b>This merchant has an open task</b></div><div class="small text-muted mb-1">Choose what to do with each task, then continue. Ignored tasks stay open.</div><div class="pk-list">' + grp + '</div><div class="d-flex gap-2 mt-2"><button type="button" class="btn btn-soft flex-fill" id="tkaNo">Cancel</button><button type="button" class="btn btn-brand flex-fill" id="tkaGo">Continue</button></div></div>';
    document.body.appendChild(ov);
    const done = v => { ov.remove(); res(v); };
    ov.addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return; const box = b.parentNode, i = box.dataset.i, on = b.dataset.a === 'take';
      $$('.tka-t .chips[data-i="' + i + '"]', ov).forEach(x => $$('.chip', x).forEach(y => y.classList.toggle('active', y.dataset.a === 'ignore')));      // one task per merchant
      $$('.chip', box).forEach(y => y.classList.toggle('active', (y.dataset.a === 'take') === on));
      if (on) pick[i] = { id: box.dataset.id, take: box.dataset.mine !== '1' }; else delete pick[i];
    });
    $('#tkaNo', ov).onclick = () => done(null); $('#tkaGo', ov).onclick = () => done(pick); $('.pk-bg', ov).onclick = () => done(null);
  });
}
async function tkBadge() {
  if (!S.user || S.submitting) return;
  try { const d = await api('getTasks', S.token, { countOnly: 1 }); const n = d.counts.open, al = d.counts.alerts || 0; S.tk.anyOpen = (d.openAll || 0) > 0; S.tk.off = d.nowMs - Date.now(); [$('#tkNavBadge'), $('#dnTkBadge')].forEach(b => { if (b) { b.textContent = n; show(b, n > 0); b.classList.toggle('tk-badge-al', al > 0); } });
    if (al && d.alertLast) {      // another staff already submitted one of my tasks: tell me once
      let seen = ''; try { seen = localStorage.getItem('it_tk_alert') || ''; } catch (e) {}
      if (seen !== d.alertLast) { try { localStorage.setItem('it_tk_alert', d.alertLast); } catch (e) {} const m = d.alertLast.split(' | '); toast('Task alert: ' + (m[2] || 'someone') + ' already submitted ' + (m[0] || 'one of your tasks') + '. Open Tasks to check.', 'warning'); }
    } } catch (e) {}
}
async function tkStaffLoad() {
  if (S.tk.staff || !isWide()) return;
  try { S.tk.staff = await api('getTaskStaff', S.token); } catch (e) { S.tk.staff = []; }
  const opts = S.tk.staff.map(u => '<option value="' + esc(u.name) + '">' + esc(u.name) + (u.branch ? ' · ' + esc(u.branch) : '') + '</option>').join('');
  $('#tkStaffF').innerHTML = '<option value="">All staff</option>' + opts; $('#tkStaff').innerHTML = '<option value="">— choose —</option>' + opts;
}
async function loadTasks() {
  if (!S.user) return; const wide = isWide();
  show($('#tkBtns'), wide); show($('#tkWide'), wide); $('#tkTitle').textContent = wide ? 'Tasks' : 'My tasks';
  if (wide) await tkStaffLoad();
  try {
    if (S.tk.d) tkPaint();      // show what we have at once, then refresh
    const d = await api('getTasks', S.token, {});      // every task of the person's scope once; the chips and filters then work on this list with no waiting
    S.tk.d = d; S.tk.off = d.nowMs - Date.now(); tkPaint();
  } catch (e) { toast(e.message, 'danger'); }
}
function tkPaint() {
  const d = S.tk.d; if (!d) return; const wide = isWide(), c = d.counts, tot = c.open + c.done;
  show($('#tkPtsBtn'), S.user && S.user.role === 'Admin'); tkViewPaint(); if (wide && S.tk.view === 'dash') return;
  $('#tkStatus').innerHTML = [['Open', 'Open ' + c.open], ['Done', 'Done ' + c.done], ['All', 'All ' + tot]].map(x => '<button type="button" class="chip' + (S.tk.status === x[0] ? ' active' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>').join('');
  show($('#tkProg'), !wide); show($('#tkKpi'), wide);
  $('#tkSub').textContent = wide ? '' : c.done + ' of ' + tot + ' done' + (c.overdue ? ' · ' + c.overdue + ' overdue' : '');
  $('#tkProg u').style.width = (tot ? Math.round(c.done / tot * 100) : 0) + '%';
  if (wide) { $('#tkKpi').className = 'card-x'; $('#tkKpi').innerHTML = '<div class="kx-grid">' + [['Open', c.open, c.overdue ? '<span class="dn">' + c.overdue + ' overdue</span>' : '<span class="up">none overdue</span>'], ['Done today', c.doneToday, ''], ['Done in total', c.done, ''], ['Staff with open tasks', c.staffOpen, ''], ['All tasks', tot, '']].map(x => '<div class="kx"><div class="kx-l">' + x[0] + '</div><div class="kx-v">' + x[1] + '</div><div class="kx-s">' + x[2] + '</div></div>').join('') + '</div>'; }
  const pf = $('#tkPurF'), cur = pf.value; pf.innerHTML = '<option value="">All purposes</option>' + (d.purposes || []).map(p => '<option>' + esc(p) + '</option>').join(''); pf.value = (d.purposes || []).includes(cur) ? cur : '';
  const st = S.tk.status, who = wide ? $('#tkStaffF').value : '', q = wide ? $('#tkQ').value.trim().toLowerCase() : '';
  const rows = d.rows.filter(t => (st === 'All' || t.status === st) && (!who || t.staff === who) && (!pf.value || t.purpose === pf.value) && (!q || [t.merchant, t.mid, t.tid, t.contact, t.purpose, t.remark, t.staff, t.id].join(' ').toLowerCase().indexOf(q) >= 0));
  S.tk.shown = rows;
  if (!rows.length) { $('#tkList').innerHTML = '<div class="small text-muted p-3">' + (S.tk.status === 'Open' && !tot ? (wide ? 'No tasks yet. Use New task or Paste from Excel.' : 'No tasks assigned to you.') : S.tk.status === 'Open' ? 'No open tasks. Well done!' : 'Nothing here.') + '</div>'; return; }
  if (wide) {
    $('#tkList').innerHTML = '<div class="tk-scroll"><table class="tk-t"><thead><tr><th></th><th>Merchant</th><th>MID</th><th>TID</th><th>Purpose</th><th>Contact</th><th>Deadline</th><th>Staff</th><th>Remark (by staff)</th><th></th></tr></thead><tbody>' + rows.map(t => '<tr class="' + (t.status === 'Done' ? 'done' : '') + '"><td>' + tkBox(t) + '</td><td><b>' + esc(t.merchant) + '</b><div class="small text-muted">' + esc(t.id) + '</div>' + tkLk(t) + tkAlert(t) + tkRec(t) + tkGo(t) + tkHist(t) + '</td><td>' + esc(t.mid || '–') + '</td><td>' + esc(t.tid || '–') + '</td><td><span class="tk-pp">' + esc(t.purpose) + '</span></td><td>' + tkTel(t.contact) + '</td><td class="nw">' + esc(fmtD(t.deadline)) + ' 17:00<div>' + (t.status === 'Open' ? tkRemHtml(t) : '<span class="small text-muted">' + tkDoneTxt(t) + '</span>') + '</div></td><td>' + esc(t.staff) + (t.branch ? '<div class="small text-muted">' + esc(t.branch) + '</div>' : '') + '</td><td class="tk-rm">' + (t.remark ? esc(t.remark) : '<span class="text-muted">–</span>') + '</td><td class="nw"><button type="button" class="tk-ed" data-id="' + esc(t.id) + '" title="Edit this task"><i class="bi bi-pencil"></i></button><button type="button" class="tk-del" data-id="' + esc(t.id) + '" title="Delete this task"><i class="bi bi-trash3"></i></button></td></tr>').join('') + '</tbody></table></div>';
  } else {
    $('#tkList').innerHTML = rows.map(t => '<div class="tk-it' + (t.status === 'Done' ? ' done' : '') + '">' + tkBox(t) + '<div class="tk-b"><b>' + esc(t.merchant) + '</b><div class="small text-muted">' + (t.mid ? 'MID ' + esc(t.mid) : '') + (t.mid && t.tid ? ' · ' : '') + (t.tid ? 'TID ' + esc(t.tid) : '') + '</div><div class="tk-pr"><span class="tk-pp">' + esc(t.purpose) + '</span> ' + tkRemHtml(t) + '</div>' + tkLk(t) + tkAlert(t) + (t.contact ? '<div class="small mt-1"><i class="bi bi-telephone me-1"></i>' + tkTel(t.contact) + '</div>' : '') + (t.status === 'Done' ? '<div class="small text-muted mt-1">' + tkDoneTxt(t) + (t.remark ? ' · “' + esc(t.remark) + '”' : '') + '</div>' : '<div class="small text-muted mt-1">Deadline ' + esc(fmtD(t.deadline)) + ' 17:00</div>') + tkRec(t) + tkGo(t) + tkHist(t) + '</div></div>').join('');
  }
}

/* ---- Tasks dashboard (admin / supervisor): pending and completed per staff, chips pick what is counted ---- */
S.tk.view = 'list'; S.tk.dash = { st: ['Open', 'Done'], how: ['site', 'remote'], branch: '', staff: '', purpose: '', per: 'all' };
const TK_PER = [['all', 'All dates'], ['today', 'Today'], ['7', 'Last 7 days'], ['month', 'This month']];
function tkToday() { return new Date(Date.now() + S.tk.off + 7 * 36e5).toISOString().slice(0, 10); }
function tkDashRows() {
  const D = S.tk.dash, d = S.tk.d, today = tkToday(), now = Date.now() + S.tk.off;
  const from = D.per === 'today' ? today : D.per === '7' ? new Date(Date.parse(today) - 6 * 864e5).toISOString().slice(0, 10) : D.per === 'month' ? today.slice(0, 8) + '01' : '';
  const rows = (d.rows || []).filter(t => (!from || (t.deadline >= from && t.deadline <= today)) && (!D.branch || t.branch === D.branch) && (!D.staff || t.staff === D.staff) && (!D.purpose || t.purpose === D.purpose));
  const by = {};
  rows.forEach(t => {
    const g = by[t.staff] = by[t.staff] || { staff: t.staff, branch: t.branch || '', pend: 0, over: 0, done: 0, remote: 0 };
    if (t.status === 'Done') { const r = t.how === 'Remote'; if (D.st.includes('Done') && D.how.includes(r ? 'remote' : 'site')) { g.done++; if (r) g.remote++; } }
    else if (D.st.includes('Open')) { g.pend++; if (t.dueMs && t.dueMs < now) g.over++; }
  });
  return Object.keys(by).sort((a, b) => a.localeCompare(b)).map(k => by[k]).filter(g => g.pend + g.done > 0);
}
function tkDashPaint() {
  const d = S.tk.d; if (!d) return; const D = S.tk.dash, all = d.rows || [];
  const chips = (arr, cur, key, label) => arr.map(x => '<button type="button" class="chip' + (cur(x[0]) ? ' active' : '') + '" data-k="' + key + '" data-v="' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join('');
  const branches = [...new Set(all.map(t => t.branch || '').filter(Boolean))].sort(), staffs = [...new Set(all.filter(t => !D.branch || t.branch === D.branch).map(t => t.staff))].sort((a, b) => a.localeCompare(b));
  const rows = tkDashRows(), T = rows.reduce((a, g) => ({ pend: a.pend + g.pend, over: a.over + g.over, done: a.done + g.done, remote: a.remote + g.remote }), { pend: 0, over: 0, done: 0, remote: 0 });
  const pct = (g) => g.pend + g.done ? Math.round(g.done / (g.pend + g.done) * 100) + '%' : '–';
  $('#tkDash').innerHTML = '<div class="kx-grid mb-2">' + [['Pending', T.pend], ['Completed', T.done], ['Done remotely', T.remote], ['Overdue', T.over]].map(x => '<div class="kx"><div class="kx-l">' + x[0] + '</div><div class="kx-v">' + x[1] + '</div></div>').join('') + '</div>' +
    '<div class="small text-muted fw-bold mt-2">STATUS</div><div class="chips mb-1">' + chips([['Open', 'Pending'], ['Done', 'Completed']], v => D.st.includes(v), 'st') + '</div>' +
    '<div class="small text-muted fw-bold mt-2">HOW DONE <span class="fw-normal">(completed tasks)</span></div><div class="chips mb-1">' + chips([['site', 'On site'], ['remote', 'Remote']], v => D.how.includes(v), 'how') + '</div>' +
    '<div class="small text-muted fw-bold mt-2">DEADLINE</div><div class="chips mb-1">' + chips(TK_PER, v => D.per === v, 'per') + '</div>' +
    (branches.length > 1 ? '<div class="small text-muted fw-bold mt-2">BRANCH</div><div class="chips mb-1">' + chips([['', 'All']].concat(branches.map(b => [b, b])), v => D.branch === v, 'branch') + '</div>' : '') +
    ((d.purposes || []).length ? '<div class="small text-muted fw-bold mt-2">PURPOSE</div><div class="chips mb-1">' + chips([['', 'All']].concat(d.purposes.map(b => [b, b])), v => D.purpose === v, 'purpose') + '</div>' : '') +
    '<div class="small text-muted fw-bold mt-2">STAFF</div><div class="chips mb-2">' + chips([['', 'All']].concat(staffs.map(b => [b, b])), v => D.staff === v, 'staff') + '</div>' +
    '<div class="tk-scroll"><table class="tk-t"><thead><tr><th>Staff</th><th>Branch</th><th class="text-end">Pending</th><th class="text-end">Overdue</th><th class="text-end">Completed</th><th class="text-end">Remote</th><th class="text-end">Completion</th></tr></thead><tbody>' +
    (rows.length ? rows.map(g => '<tr><td><b>' + esc(g.staff) + '</b></td><td>' + esc(g.branch) + '</td><td class="text-end">' + g.pend + '</td><td class="text-end' + (g.over ? ' text-danger fw-bold' : '') + '">' + g.over + '</td><td class="text-end">' + g.done + '</td><td class="text-end">' + g.remote + '</td><td class="text-end"><b>' + pct(g) + '</b></td></tr>').join('') + '<tr class="fw-bold"><td>Total</td><td></td><td class="text-end">' + T.pend + '</td><td class="text-end">' + T.over + '</td><td class="text-end">' + T.done + '</td><td class="text-end">' + T.remote + '</td><td class="text-end">' + pct(T) + '</td></tr>' : '<tr><td colspan="7" class="text-muted">Nothing for these chips.</td></tr>') + '</tbody></table></div>' +
    '<button type="button" class="btn btn-soft btn-sm mt-2" id="tkDashCsv"><i class="bi bi-download me-1"></i>Download CSV</button>';
}
$('#tkDash').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (b) { const D = S.tk.dash, k = b.dataset.k, v = b.dataset.v; if (k === 'st' || k === 'how') { const a = D[k], i = a.indexOf(v); if (i >= 0) { if (a.length > 1) a.splice(i, 1); } else a.push(v); } else { D[k] = v; if (k === 'branch') D.staff = ''; } tkDashPaint(); return; }
  if (e.target.closest('#tkDashCsv')) { const rows = tkDashRows(), q = x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"', lines = [['Staff', 'Branch', 'Pending', 'Overdue', 'Completed', 'Remote', 'Completion %']].concat(rows.map(g => [g.staff, g.branch, g.pend, g.over, g.done, g.remote, g.pend + g.done ? Math.round(g.done / (g.pend + g.done) * 100) : ''])); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'tasks-dashboard.csv'; a.click(); }
});
function tkViewPaint() {
  const wide = isWide(), dash = wide && S.tk.view === 'dash';
  show($('#tkView'), wide);
  $('#tkView').innerHTML = [['list', 'List'], ['dash', 'Dashboard']].map(x => '<button type="button" class="chip' + (S.tk.view === x[0] ? ' active' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>').join('');
  show($('#tkDash'), dash); show($('#tkFilters'), !dash); show($('#tkCard'), !dash);
  if (dash) { show($('#tkKpi'), false); tkDashPaint(); }
}
$('#tkView').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.tk.view = b.dataset.v; tkPaint(); });
/* remote points (admin) */
$('#tkPtsBtn').addEventListener('click', () => {
  const d = S.tk.d || {}, c = d.remotePts || { m: {}, o: 0 }, names = [...new Set((d.purposes || []).concat(Object.keys(c.m || {})))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  $('#tkPtsRows').innerHTML = names.map(n => '<div class="d-flex align-items-center gap-2 mb-1"><span class="flex-grow-1">' + esc(n) + '</span><input type="number" min="0" step="0.5" class="form-control form-control-sm tk-pp" style="max-width:100px" data-p="' + esc(n) + '" value="' + (c.m[n] || '') + '"></div>').join('') + '<div class="d-flex align-items-center gap-2 mb-1 border-top pt-2"><span class="flex-grow-1"><b>Any other purpose</b></span><input type="number" min="0" step="0.5" class="form-control form-control-sm" style="max-width:100px" id="tkPtsOther" value="' + (c.o || '') + '"></div>';
  $('#tkPtsMsg').textContent = ''; tkPtsModal.show();
});
$('#tkPtsSave').addEventListener('click', async () => {
  const m = {}; $$('.tk-pp').forEach(i => { const v = +i.value; if (v > 0) m[i.dataset.p] = v; });
  const b = $('#tkPtsSave'); busy(b, true, 'Saving…');
  try { const r = await api('saveTaskPoints', S.token, { m, o: +$('#tkPtsOther').value || 0 }); if (S.tk.d) S.tk.d.remotePts = r; tkPtsModal.hide(); toast('Remote points saved.', 'success'); loadTasks(); } catch (e) { $('#tkPtsMsg').textContent = e.message; }
  busy(b, false);
});
setInterval(() => { $$('.tk-rem').forEach(el => { const r = tkRem(+el.dataset.due); el.className = 'tk-rem ' + r.cls; el.innerHTML = '<i class="bi bi-clock me-1"></i>' + r.text; }); }, 30000);
$('#tkStatus').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.tk.status = b.dataset.v; tkPaint(); });
$('#tkStaffF').addEventListener('change', tkPaint); $('#tkPurF').addEventListener('change', tkPaint);
let tkT = 0; $('#tkQ').addEventListener('input', () => { clearTimeout(tkT); tkT = setTimeout(tkPaint, 120); });
const tkDoneModal = new bootstrap.Modal($('#tkDoneModal')), tkModal = new bootstrap.Modal($('#tkModal')), tkPtsModal = new bootstrap.Modal($('#tkPtsModal'));
$('#tkList').addEventListener('click', async e => {
  const ed = e.target.closest('.tk-ed'), del = e.target.closest('.tk-del'), ck = e.target.closest('.tk-ck'), go = e.target.closest('.tk-go'), hs = e.target.closest('.tk-hist');
  if (hs) { const t = ((S.tk.d || {}).rows || []).find(r => r.id === hs.dataset.id); if (t) { const q = t.mid || t.tid || t.merchant; $('#mhQ').value = q; lkModal.show(); mhRun(q); } return; }
  if (go) { tkStart(go.dataset.id); return; }
  if (ed) { tkEdit(ed.dataset.id); return; }
  if (del) { if (!confirm('Delete this task?')) return; try { await api('deleteTask', S.token, del.dataset.id); toast('Task deleted.', 'success'); loadTasks(); tkBadge(); } catch (x) { toast(x.message, 'danger'); } return; }
  if (!ck) return; const t = (S.tk.d.rows || []).find(r => r.id === ck.dataset.id); if (!t) return;
  if (t.status === 'Done') { if (!isWide() || !confirm('Put this task back to Open?')) return; try { await api('reopenTask', S.token, t.id); loadTasks(); tkBadge(); } catch (x) { toast(x.message, 'danger'); } return; }
  S.tk.id = t.id; S.tk.remote = false; tkHowPaint(t.rp || 0); $('#tkDoneWho').innerHTML = '<b>' + esc(t.merchant) + '</b> · ' + esc(t.purpose); $('#tkRemark').value = ''; $('#tkDoneMsg').textContent = ''; tkDoneModal.show(); setTimeout(() => $('#tkRemark').focus(), 300);
});
function tkHowPaint(rp) {
  show($('#tkHowW'), rp > 0);
  $('#tkHow').innerHTML = rp > 0 ? '<button type="button" class="chip' + (S.tk.remote ? '' : ' active') + '" data-r="0">Closed (no points)</button><button type="button" class="chip' + (S.tk.remote ? ' active' : '') + '" data-r="1"><i class="bi bi-telephone me-1"></i>Done remotely · ' + rp + ' pts</button>' : '';
}
$('#tkHow').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.tk.remote = b.dataset.r === '1'; $$('#tkHow .chip').forEach(x => x.classList.toggle('active', x === b)); });
$('#tkDoneSave').addEventListener('click', async () => {
  const r = $('#tkRemark').value.trim(); if (r.length < 2) { $('#tkDoneMsg').textContent = 'Write the remark: what you did and the result.'; return; }
  const b = $('#tkDoneSave'); busy(b, true, 'Saving…');
  try { await api('completeTask', S.token, S.tk.id, r, '', S.tk.remote === true); tkDoneModal.hide(); toast('Task marked done ✅', 'success'); loadTasks(); tkBadge(); } catch (e) { $('#tkDoneMsg').textContent = e.message; }
  busy(b, false);
});
/* new / paste */
function tkMode(m) { S.tk.mode = m; $$('#tkMode .chip').forEach(b => b.classList.toggle('active', b.dataset.m === m)); show($('#tkOne'), m === 'one'); show($('#tkMany'), m === 'paste'); $('#tkSave').textContent = m === 'one' ? 'Create task' : 'Create tasks'; tkParseN(); }
function tkParse(txt) {
  return String(txt || '').split(/\r?\n/).filter(l => l.trim()).map(l => { const c = (l.indexOf('\t') >= 0 ? l.split('\t') : l.split(/[;,]/)).map(x => x.trim()); return { merchant: c[0] || '', mid: c[1] || '', tid: c[2] || '', purpose: c[3] || '', contact: c[4] || '', deadline: c[5] || '', staff: c[6] || '' }; }).filter((r, i) => !(i === 0 && /^merchant/i.test(r.merchant)));
}
function tkParseN() { const n = tkParse($('#tkPaste').value).length; $('#tkPasteN').textContent = S.tk.mode === 'paste' ? (n ? n + ' task' + (n > 1 ? 's' : '') + ' found' : '') : ''; }
$('#tkPaste').addEventListener('input', tkParseN);
$('#tkMode').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) tkMode(b.dataset.m); });
async function tkOpen(mode) {
  await tkStaffLoad(); const f = $('#tkStaffF').value; if (f) $('#tkStaff').value = f;
  const t = new Date(Date.now() + S.tk.off); const today = t.getFullYear() ? new Date(Date.now() + S.tk.off + 7 * 36e5).toISOString().slice(0, 10) : '';      // Phnom Penh date
  $('#tkDue').min = today; if (!$('#tkDue').value || $('#tkDue').value < today) $('#tkDue').value = today;
  tkLinkFill('#tkType', '#tkAct', '', ''); $('#tkMsg').textContent = ''; tkMode(mode); tkModal.show();
}
$('#tkNewBtn').addEventListener('click', () => tkOpen('one')); $('#tkPasteBtn').addEventListener('click', () => tkOpen('paste'));
$('#tkSave').addEventListener('click', async () => {
  const msg = $('#tkMsg'), btn = $('#tkSave'); msg.className = 'small mt-2 text-danger'; msg.textContent = '';
  const rows = S.tk.mode === 'one' ? [{ merchant: $('#tkMerchant').value, mid: $('#tkMid').value, tid: $('#tkTid').value, purpose: $('#tkPurpose').value, contact: $('#tkContact').value, deadline: '', staff: '' }] : tkParse($('#tkPaste').value);
  if (!rows.length) { msg.textContent = 'Paste at least one line.'; return; }
  busy(btn, true, 'Saving…');
  try {
    const r = await api('createTasks', S.token, { rows, staff: $('#tkStaff').value, deadline: $('#tkDue').value, type: $('#tkType').value, activity: $('#tkAct').value });
    if (r.errors && r.errors.length) { msg.innerHTML = '<b>Nothing was saved. Please fix:</b><br>' + r.errors.map(esc).join('<br>'); }
    else { tkModal.hide(); toast(r.added + ' task' + (r.added > 1 ? 's' : '') + ' created.', 'success'); ['#tkMerchant', '#tkMid', '#tkTid', '#tkPurpose', '#tkContact', '#tkPaste'].forEach(i => { $(i).value = ''; }); S.tk.status = 'Open'; loadTasks(); tkBadge(); }
  } catch (e) { msg.textContent = e.message; }
  busy(btn, false);
});
setInterval(() => { if (S.user && document.visibilityState === 'visible') tkBadge(); }, 120000);
document.addEventListener('visibilitychange', () => { if (S.user && document.visibilityState === 'visible') setTimeout(tkBadge, 800); });

/* tasks: edit and CSV export (admin / supervisor) */
const tkEditModal = new bootstrap.Modal($('#tkEditModal'));
async function tkEdit(id) {
  const t = ((S.tk.d || {}).rows || []).find(r => r.id === id); if (!t) return; await tkStaffLoad();
  S.tk.editId = id; $('#teId').textContent = id;
  const have = (S.tk.staff || []).some(u => u.name === t.staff); $('#teStaff').innerHTML = (have ? '' : '<option value="' + esc(t.staff) + '">' + esc(t.staff) + '</option>') + $('#tkStaff').innerHTML.replace('<option value="">— choose —</option>', ''); $('#teStaff').value = t.staff;
  $('#teDue').value = t.deadline; $('#teMerchant').value = t.merchant; $('#teMid').value = t.mid; $('#teTid').value = t.tid; $('#tePurpose').value = t.purpose; $('#teContact').value = t.contact; $('#teRemark').value = t.remark; $('#teMsg').textContent = ''; tkLinkFill('#teType', '#teAct', t.type, t.activity);
  tkEditModal.show();
}
$('#teSave').addEventListener('click', async () => {
  const b = $('#teSave'); busy(b, true, 'Saving…');
  try {
    await api('updateTask', S.token, S.tk.editId, { staff: $('#teStaff').value, deadline: $('#teDue').value, merchant: $('#teMerchant').value, mid: $('#teMid').value, tid: $('#teTid').value, purpose: $('#tePurpose').value, contact: $('#teContact').value, remark: $('#teRemark').value, type: $('#teType').value, activity: $('#teAct').value });
    tkEditModal.hide(); toast('Task saved.', 'success'); loadTasks(); tkBadge();
  } catch (e) { $('#teMsg').textContent = e.message; }
  busy(b, false);
});
$('#tkCsvBtn').addEventListener('click', () => {
  const rows = S.tk.shown || []; if (!rows.length) { toast('Nothing to export.', 'warning'); return; }
  const head = ['Task ID', 'Staff', 'Branch', 'Merchant', 'MID', 'TID', 'Purpose', 'Contact', 'Deadline', 'Status', 'Done time', 'Done by', 'Remark', 'Category', 'Activity', 'Record', 'Created', 'Created by'];
  const cell = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const lines = [head].concat(rows.map(t => [t.id, t.staff, t.branch, t.merchant, t.mid, t.tid, t.purpose, t.contact, t.deadline + ' 17:00', t.status, t.doneAt, t.doneBy, t.remark, t.type, t.activity, t.record, t.created, t.by]));
  const csv = '﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'tasks_' + ymd(new Date()) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  toast(rows.length + ' task' + (rows.length > 1 ? 's' : '') + ' exported (what the list shows now).', 'success');
});


/* ============================ Tab access + Points tab ============================ */
const TAB_KEYS = ['records', 'tasks', 'stock', 'points'], TAB_NAMES = { records: 'Records', tasks: 'Tasks', stock: 'Stock', points: 'Points' };
function tabDefaults(role) { return role === 'Supervisor' || role === 'Admin' ? TAB_KEYS.slice() : ['records', 'tasks']; }
/** Which tabs this person may see: the admin's choice for them, else the role's default. */
function canTab(k) { const u = S.user; if (!u) return false; if (u.role === 'Admin') return true; return (Array.isArray(u.tabs) ? u.tabs : tabDefaults(u.role)).includes(k); }
function paintTabs() {
  const u = S.user, adm = u.role === 'Admin';
  show($('.bottom-nav [data-tab="records"]'), canTab('records')); show($('#navTasks'), canTab('tasks')); show($('#navStock'), adm || (u.role === 'Supervisor' && canTab('stock'))); show($('#navPoints'), canTab('points'));
}
S.uTabs = { custom: false, set: new Set() };
function paintUTabs() {
  const role = $('#uRole').value, items = ['records', 'tasks'].concat(role === 'Supervisor' ? ['stock'] : []).concat(['points']);
  show($('#uTabsW'), role !== 'Admin');
  $('#uTabs').innerHTML = items.map(k => '<button type="button" class="chip' + (S.uTabs.set.has(k) ? ' active' : '') + '" data-k="' + k + '">' + TAB_NAMES[k] + '</button>').join('') + (S.uTabs.custom ? '<button type="button" class="chip" data-k="__reset">Reset to default</button>' : '');
  $('#uTabsHint').textContent = S.uTabs.custom ? 'Custom: this person sees New and the ticked tabs only.' : 'Default for ' + roleName(role) + ': New, ' + tabDefaults(role).filter(k => k !== 'stock' || role === 'Supervisor').map(k => TAB_NAMES[k]).join(', ') + '.';
}
$('#uTabs').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  if (b.dataset.k === '__reset') { S.uTabs = { custom: false, set: new Set(tabDefaults($('#uRole').value)) }; }
  else { if (!S.uTabs.custom) S.uTabs.custom = true; if (S.uTabs.set.has(b.dataset.k)) S.uTabs.set.delete(b.dataset.k); else S.uTabs.set.add(b.dataset.k); }
  paintUTabs();
});
$('#uRole').addEventListener('change', () => { if (!S.uTabs.custom) S.uTabs.set = new Set(tabDefaults($('#uRole').value)); paintUTabs(); });

S.pt = { sort: 'az', range: 'month', cmp: false, seq: 0, data: null, per: null, open: {} };
const PT_RANGES = [['today', 'Today'], ['7d', 'Last 7 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['quarter', 'This quarter'], ['custom', 'Custom']];
const dAdd = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
/** The period shown and the one before it (same length, or the same days of the previous month / quarter). */
function ptPeriods() {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const y = t.getFullYear(), m = t.getMonth(), r = S.pt.range; let cur, prev;
  if (r === 'today') { cur = [t, t]; prev = [dAdd(t, -1), dAdd(t, -1)]; }
  else if (r === '7d') { cur = [dAdd(t, -6), t]; prev = [dAdd(t, -13), dAdd(t, -7)]; }
  else if (r === 'month') { const pl = new Date(y, m, 0); cur = [new Date(y, m, 1), t]; prev = [new Date(y, m - 1, 1), new Date(y, m - 1, Math.min(t.getDate(), pl.getDate()))]; }
  else if (r === 'lastmonth') { cur = [new Date(y, m - 1, 1), new Date(y, m, 0)]; prev = [new Date(y, m - 2, 1), new Date(y, m - 1, 0)]; }
  else if (r === 'quarter') { const qm = Math.floor(m / 3) * 3, f = new Date(y, qm, 1), pf = new Date(y, qm - 3, 1), pe = dAdd(pf, Math.round((t - f) / 864e5)), pl = new Date(y, qm, 0); cur = [f, t]; prev = [pf, pe > pl ? pl : pe]; }
  else {
    const a = $('#ptFrom').value, b = $('#ptTo').value; if (!a || !b) return null;
    const f = new Date(a + 'T00:00:00'), l = new Date(b + 'T00:00:00'); if (l < f) return null;
    const n = Math.round((l - f) / 864e5) + 1; cur = [f, l]; prev = [dAdd(f, -n), dAdd(f, -1)];
  }
  return { cur: { from: ymd(cur[0]), to: ymd(cur[1]) }, prev: { from: ymd(prev[0]), to: ymd(prev[1]) } };
}
function ptSortChips() { $('#ptSort').innerHTML = [['az', 'A to Z (category + sub + activity)'], ['pts', 'Highest points']].map(r => '<button type="button" class="chip' + (S.pt.sort === r[0] ? ' active' : '') + '" data-s="' + r[0] + '">' + r[1] + '</button>').join(''); }
function ptChips() { ptSortChips(); $('#ptRange').innerHTML = PT_RANGES.map(r => '<button type="button" class="chip' + (S.pt.range === r[0] ? ' active' : '') + '" data-r="' + r[0] + '">' + r[1] + '</button>').join(''); show($('#ptCustom'), S.pt.range === 'custom'); }
async function loadPoints() {
  ptChips();
  const per = ptPeriods();
  if (!per) { $('#ptTbl').innerHTML = '<tr><td class="empty">Choose the From and To dates.</td></tr>'; $('#ptKpi').innerHTML = ''; $('#ptPer').textContent = ''; return; }
  const my = ++S.pt.seq;
  $('#ptTbl').innerHTML = '<tr><td class="empty"><span class="spinner-border spinner-border-sm"></span></td></tr>';
  try {
    const d = await api('getPoints', S.token, per.cur, S.pt.cmp ? per.prev : null);
    if (my !== S.pt.seq) return;
    S.pt.data = d; S.pt.per = per; renderPoints();
  } catch (e) { $('#ptTbl').innerHTML = ''; toast(e.message, 'danger'); }
}
const ptN = n => (Math.round(n * 100) / 100).toLocaleString();
function ptDelta(a, b, pct) {
  const diff = a - b; if (!diff) return '<span class="text-muted">–</span>';
  const up = diff > 0, txt = pct ? (b ? Math.abs(Math.round(diff / b * 100)) + '%' : 'new') : ptN(Math.abs(diff));
  return '<span class="pt-' + (up ? 'up' : 'dn') + '">' + (up ? '▲ ' : '▼ ') + txt + '</span>';
}
function ptKey(g) { return [g.branch, g.user, g.type, g.sub, g.activity, g.res].join('\u0001'); }
const ptMk = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
/** The target of the period shown: this / last month = that month's target, quarter = its 3 months, other periods = each month's target by the days that fall in it. */
/** Working days between two dates (yyyy-MM-dd, both included): the chosen weekdays minus the public holidays. */
function wkCount(from, to, W) {
  if (!W) return 0; const hs = {}; (W.hol || []).forEach(h => { hs[h.d] = 1; }); let n = 0;
  for (let t = Date.parse(from + 'T00:00:00Z'), e = Date.parse(to + 'T00:00:00Z'); t <= e; t += 864e5) { const dt = new Date(t), k = dt.toISOString().slice(0, 10); if ((W.wd || [1, 2, 3, 4, 5]).includes(dt.getUTCDay()) && !hs[k]) n++; }
  return n;
}
/** Points per working day of one person: their own number, else their branch code's, else the default. */
function ptDailyOf(W, user, branch) { W = W || {}; const u = W.us && W.us[String(user || '').toLowerCase()]; if (u > 0) return u; const b = W.br && W.br[branch]; if (b > 0) return b; return +W.daily || 0; }
function ptTargetFor(per, d, user, branch) {
  const w = d.work; if (!w) return 0;
  const dy = user === undefined ? (+w.daily || 0) : ptDailyOf(w, user, branch);
  return dy > 0 ? Math.round(dy * wkCount(per.cur.from, per.cur.to, w) * 100) / 100 : 0;      // points per working day x working days of the period
}
/** Does anyone have a daily target (default, a branch code or a staff user)? */
function ptAnyDaily(w) { w = w || {}; return (+w.daily > 0) || Object.keys(w.br || {}).length > 0 || Object.keys(w.us || {}).length > 0; }
/** Copies the numbers typed in the branch / staff rows back into the draft. */
function ptSyncMaps() {
  const W = S.pt.wk; if (!W) return; const g = $('#ptGrand');
  $$('.pt-brv', g).forEach(i => { const v = +i.value || 0; if (v > 0) W.br[i.dataset.k] = v; else delete W.br[i.dataset.k]; });
  $$('.pt-usv', g).forEach(i => { const v = +i.value || 0; if (v > 0) W.us[i.dataset.k] = v; else delete W.us[i.dataset.k]; });
}
/** The admin's editor: the default target and a target for each month. */
function ptTargetWho(W) {
  const d = S.pt.data || {}, st = d.staff || [], brs = Array.from(new Set(st.map(s => s.branch).concat(Object.keys(W.br || {})))).filter(Boolean).sort();
  const cnt = b => st.filter(s => s.branch === b).length, brOf = u => { const s = st.find(x => x.user.toLowerCase() === u); return s ? s.branch : ''; };
  const brT = Object.keys(W.br || {}).sort().map(k => '<div class="d-flex align-items-center gap-2 py-1 border-bottom small"><b style="width:92px;color:var(--brand)">' + esc(k) + '</b><span class="flex-grow-1 text-muted">' + cnt(k) + ' staff</span><input type="number" min="0" max="10000" step="0.5" class="form-control form-control-sm pt-brv" data-k="' + esc(k) + '" style="width:80px" value="' + W.br[k] + '"><button type="button" class="btn btn-sm btn-outline-danger border-0 pt-brdel" data-k="' + esc(k) + '"><i class="bi bi-x-lg"></i></button></div>').join('');
  const usT = Object.keys(W.us || {}).sort().map(k => { const s = st.find(x => x.user.toLowerCase() === k); return '<div class="d-flex align-items-center gap-2 py-1 border-bottom small"><b style="width:92px;color:var(--brand)">' + esc(s ? s.user : k) + '</b><span class="flex-grow-1 text-muted">' + esc(brOf(k)) + '</span><input type="number" min="0" max="10000" step="0.5" class="form-control form-control-sm pt-usv" data-k="' + esc(k) + '" style="width:80px" value="' + W.us[k] + '"><button type="button" class="btn btn-sm btn-outline-danger border-0 pt-usdel" data-k="' + esc(k) + '"><i class="bi bi-x-lg"></i></button></div>'; }).join('');
  return '<div class="small text-muted mb-1">By branch code <span style="font-size:.7rem">(overrides the default for all staff of that branch)</span></div>' + (brT || '<div class="small text-muted mb-1">None.</div>') +
    '<div class="d-flex gap-2 mt-1 mb-3"><select class="form-select form-select-sm pt-brnew" style="max-width:170px"><option value="">Branch code…</option>' + brs.filter(b => !(b in (W.br || {}))).map(b => '<option>' + esc(b) + '</option>').join('') + '</select><input type="number" min="0" max="10000" step="0.5" class="form-control form-control-sm pt-brval" style="width:80px" placeholder="Pts"><button type="button" class="btn btn-soft btn-sm pt-bradd">+ Add</button></div>' +
    '<div class="small text-muted mb-1">By staff user <span style="font-size:.7rem">(overrides the branch and the default)</span></div>' + (usT || '<div class="small text-muted mb-1">None.</div>') +
    '<div class="d-flex gap-2 mt-1 mb-3"><select class="form-select form-select-sm pt-usnew" style="max-width:170px"><option value="">Staff…</option>' + st.filter(s => !(s.user.toLowerCase() in (W.us || {}))).sort((a, b) => a.user.localeCompare(b.user)).map(s => '<option value="' + esc(s.user) + '">' + esc(s.user) + (s.branch ? ' · ' + esc(s.branch) : '') + '</option>').join('') + '</select><input type="number" min="0" max="10000" step="0.5" class="form-control form-control-sm pt-usval" style="width:80px" placeholder="Pts"><button type="button" class="btn btn-soft btn-sm pt-usadd">+ Add</button></div>';
}
function ptTargetPanel(d) {
  const t = new Date();
  const W = S.pt.wk || { daily: 0, wd: [1, 2, 3, 4, 5], hol: [] }, DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], yr = t.getFullYear(), ymC = ptMk(t), dimC = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  const wdTot = wkCount(ymC + '-01', ymC + '-' + String(dimC).padStart(2, '0'), W);
  const wk = '<div class="pt-wk mb-3 pb-2" style="border-bottom:1px solid var(--line,#e3e6f2)"><div class="fw-semibold small mb-1"><i class="bi bi-calendar-week me-1"></i>Target by working day <span class="fw-normal text-muted">(default for all staff; blank = no target)</span></div>' +
    '<div class="d-flex align-items-center gap-2 mb-2"><span class="small">Default points per working day</span><input type="number" min="0" max="10000" step="0.5" class="form-control form-control-sm pt-wdaily" style="width:90px" value="' + (+W.daily || '') + '" placeholder="0"></div>' +
    ptTargetWho(W) +
    '<div class="small text-muted mb-1">Working days</div><div class="chips mb-2">' + [1, 2, 3, 4, 5, 6, 0].map(k => '<button type="button" class="chip pt-wd' + (W.wd.includes(k) ? ' active' : '') + '" data-d="' + k + '">' + DN[k] + '</button>').join('') + '</div>' +
    '<div class="small text-muted mb-1">Public holidays (not working days)</div><div class="d-flex gap-2 flex-wrap mb-2"><button type="button" class="btn btn-soft btn-sm pt-hfetch"><i class="bi bi-arrow-repeat me-1"></i>Fetch ' + yr + ' from Google holiday calendar</button><button type="button" class="btn btn-soft btn-sm pt-hpaste">Paste list</button></div>' +
    (S.pt.hpaste ? '<div class="mb-2"><textarea class="form-control form-control-sm pt-htext" rows="4" placeholder="2026-12-29 Peace Day&#10;2027-01-01 New Year"></textarea><button type="button" class="btn btn-primary btn-sm mt-1 pt-happly">Add these days</button></div>' : '') +
    '<div style="max-height:200px;overflow-y:auto">' + (W.hol.length ? W.hol.map(h => '<div class="d-flex align-items-center gap-2 py-1 border-bottom small"><b style="width:92px;color:var(--brand)">' + esc(h.d) + '</b><span class="flex-grow-1">' + esc(h.n) + '</span><span class="text-muted" style="font-size:.68rem">' + (h.s === 'auto' ? 'auto' : 'manual') + '</span><button type="button" class="btn btn-sm btn-outline-danger border-0 pt-hdel" data-d="' + esc(h.d) + '"><i class="bi bi-x-lg"></i></button></div>').join('') : '<div class="small text-muted">No holidays yet.</div>') + '</div>' +
    '<div class="d-flex gap-2 mt-2"><input type="date" class="form-control form-control-sm pt-hdate" style="max-width:150px"><input class="form-control form-control-sm pt-hname flex-grow-1" maxlength="60" placeholder="Name"><button type="button" class="btn btn-soft btn-sm pt-hadd">Add</button></div>' +
    (+W.daily > 0 ? '<div class="small mt-2">This month: <b>' + wdTot + '</b> working days × <b>' + (+W.daily) + '</b> = <b>' + Math.round(wdTot * W.daily * 100) / 100 + '</b> pts target</div>' : '') + '</div>';
  return '<div class="pt-tpanel mb-2 p-2" style="border:1px solid var(--line,#e3e6f2);border-radius:10px">' + wk + '</div>';
}
/** This month only: how far through the month we are (the share of the target expected by today). */
function ptPace(per) {
  const t = new Date(), W = S.pt.data && S.pt.data.work, ym = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0'), td = ym + '-' + String(t.getDate()).padStart(2, '0'), last = ym + '-' + String(new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()).padStart(2, '0');
  if (W && ptAnyDaily(W)) { const tot = wkCount(ym + '-01', last, W); return tot ? wkCount(ym + '-01', td, W) / tot : 0; }      // working days done / working days of the month
  return t.getDate() / new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
}
$('#ptGrand').addEventListener('click', async e => {
  const wkSync = () => { const i = $('.pt-wdaily', $('#ptGrand')); if (i && S.pt.wk) { S.pt.wk.daily = +i.value || 0; ptSyncMaps(); } };
  if (e.target.closest('.pt-tedit')) { const w0 = (S.pt.data && S.pt.data.work) || {}; S.pt.wk = { daily: +w0.daily || 0, wd: (w0.wd || [1, 2, 3, 4, 5]).slice(), hol: (w0.hol || []).map(h => Object.assign({}, h)), br: Object.assign({}, w0.br || {}), us: Object.assign({}, w0.us || {}) }; S.pt.editT = true; renderPoints(); return; }
  if (S.pt.wk && S.pt.editT) {
    const W = S.pt.wk, wd = e.target.closest('.pt-wd'), hd = e.target.closest('.pt-hdel');
    const bd = e.target.closest('.pt-brdel'), ud = e.target.closest('.pt-usdel');
    if (bd) { wkSync(); delete W.br[bd.dataset.k]; renderPoints(); return; }
    if (ud) { wkSync(); delete W.us[ud.dataset.k]; renderPoints(); return; }
    if (e.target.closest('.pt-bradd')) { wkSync(); const k = $('.pt-brnew', $('#ptGrand')).value, v = +$('.pt-brval', $('#ptGrand')).value || 0; if (!k || !(v > 0)) { toast('Choose a branch code and enter the points per day.', 'warning'); return; } W.br[k] = v; renderPoints(); return; }
    if (e.target.closest('.pt-usadd')) { wkSync(); const k = $('.pt-usnew', $('#ptGrand')).value, v = +$('.pt-usval', $('#ptGrand')).value || 0; if (!k || !(v > 0)) { toast('Choose a staff member and enter the points per day.', 'warning'); return; } W.us[k.toLowerCase()] = v; renderPoints(); return; }
    if (wd) { wkSync(); const k = +wd.dataset.d; W.wd = W.wd.includes(k) ? W.wd.filter(x => x !== k) : W.wd.concat(k); renderPoints(); return; }
    if (hd) { wkSync(); W.hol = W.hol.filter(h => h.d !== hd.dataset.d); renderPoints(); return; }
    if (e.target.closest('.pt-hadd')) { wkSync(); const d = $('.pt-hdate', $('#ptGrand')).value, n = $('.pt-hname', $('#ptGrand')).value.trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) { W.hol = W.hol.filter(h => h.d !== d).concat({ d, n: n || 'Holiday', s: 'manual' }).sort((x, y) => x.d < y.d ? -1 : 1); renderPoints(); } return; }
    if (e.target.closest('.pt-hpaste')) { wkSync(); S.pt.hpaste = !S.pt.hpaste; renderPoints(); return; }
    if (e.target.closest('.pt-happly')) {
      wkSync(); const add = [];
      ($('.pt-htext', $('#ptGrand')).value || '').split(/\r?\n/).forEach(l => { l = l.trim(); if (!l) return; let m = /^(\d{4})-(\d{2})-(\d{2})\s*[,;\t -]*\s*(.*)$/.exec(l), d = '', n = ''; if (m) { d = m[1] + '-' + m[2] + '-' + m[3]; n = m[4]; } else if ((m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})\s*[,;\t -]*\s*(.*)$/.exec(l))) { d = m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); n = m[4]; } if (d) add.push({ d, n: n.trim() || 'Holiday', s: 'manual' }); });
      const ds = new Set(add.map(h => h.d)); W.hol = W.hol.filter(h => !ds.has(h.d)).concat(add).sort((x, y) => x.d < y.d ? -1 : 1); S.pt.hpaste = false; toast(add.length ? add.length + ' day(s) added.' : 'No dates found. Use: 2026-12-29 Peace Day', add.length ? 'success' : 'warning'); renderPoints(); return;
    }
    const hf = e.target.closest('.pt-hfetch');
    if (hf) {
      wkSync(); const y = new Date().getFullYear(); busy(hf, true, 'Fetching…');
      try { const r = await api('fetchHolidays', S.token, y); const ds = new Set(r.list.map(h => h.d)); W.hol = W.hol.filter(h => !(h.s === 'auto' && h.d.slice(0, 4) === String(y)) && !ds.has(h.d)).concat(r.list).sort((x, y2) => x.d < y2.d ? -1 : 1); toast(r.list.length + ' holidays fetched for ' + y + '. Check the list, then Save.', 'success'); renderPoints(); }
      catch (ex) { busy(hf, false); toast(ex.message, 'danger'); }
      return;
    }
  }
  if (e.target.closest('.pt-tmadd')) { if (S.pt.wk) { const i = $('.pt-wdaily', $('#ptGrand')); if (i) { S.pt.wk.daily = +i.value || 0; ptSyncMaps(); } } const v = $('.pt-tmnew', $('#ptGrand')).value; if (/^\d{4}-\d{2}$/.test(v)) { const d0 = S.pt.data, def = +($('.pt-tdef', $('#ptGrand')).value || 0); d0.targetM = Object.assign({}, d0.targetM); $$('.pt-tm', $('#ptGrand')).forEach(i => { if (+i.value > 0) d0.targetM[i.dataset.m] = +i.value; }); d0.target = def; (S.pt.extraM = S.pt.extraM || []).push(v); renderPoints(); } return; }
  if (e.target.closest('.pt-tcancel')) { S.pt.editT = false; S.pt.extraM = []; S.pt.wk = null; S.pt.hpaste = false; loadPoints(); return; }
  const sv = e.target.closest('.pt-tsave'); if (!sv) return;
  busy(sv, true, 'Saving…');
  try { if (S.pt.wk) { const i = $('.pt-wdaily', $('#ptGrand')); if (i) { S.pt.wk.daily = +i.value || 0; ptSyncMaps(); } await api('savePointWork', S.token, S.pt.wk); } S.pt.editT = false; S.pt.extraM = []; S.pt.wk = null; S.pt.hpaste = false; toast('Targets saved.', 'success'); loadPoints(); } catch (ex) { busy(sv, false); toast(ex.message, 'danger'); }
});
function renderPoints() {
  const d = S.pt.data, per = S.pt.per; if (!d) return;
  const cmp = !!d.prev, sum = (l, f) => l.reduce((t, g) => t + f(g), 0), tot = l => sum(l, g => g.pts);
  const nOk = l => sum(l.filter(g => g.res === 'ok'), g => g.n), nBad = l => sum(l.filter(g => g.res === 'fail'), g => g.n);
  $('#ptPer').textContent = fmtD(per.cur.from) + (per.cur.to !== per.cur.from ? ' to ' + fmtD(per.cur.to) : '') + (cmp ? ' · compared with ' + fmtD(per.prev.from) + (per.prev.to !== per.prev.from ? ' to ' + fmtD(per.prev.to) : '') : '');
  const byB = {}; d.cur.forEach(g => { (byB[g.branch] = byB[g.branch] || []).push(g); });
  const prevB = {}, prevK = {}; (d.prev || []).forEach(g => { prevB[g.branch] = (prevB[g.branch] || 0) + g.pts; prevK[ptKey(g)] = g.pts; });
  const branches = Object.keys(byB).sort((a, b) => tot(byB[b]) - tot(byB[a]));
  const top = branches[0];
  const tile = (l, v, s) => '<div class="kpi"><div class="k-l">' + esc(l) + '</div><div class="k-v">' + esc(String(v)) + '</div><div class="k-s">' + s + '</div></div>';
  $('#ptKpi').innerHTML = tile('Total points', ptN(tot(d.cur)), cmp ? ptDelta(tot(d.cur), tot(d.prev), true) : 'in this period') + tile('Successful', nOk(d.cur), cmp ? ptDelta(nOk(d.cur), nOk(d.prev)) : 'actions') + tile('Unsuccessful', nBad(d.cur), cmp ? ptDelta(nBad(d.cur), nBad(d.prev)) : 'actions') + tile('Top branch', top ? top : '–', top ? ptN(tot(byB[top])) + ' points' : '');
  // grand total by staff (all branches), best first
  const byU = {}; d.cur.forEach(g => { const u = byU[g.user] = byU[g.user] || { user: g.user, branch: g.branch, n: 0, pts: 0 }; u.n += g.n; u.pts += g.pts; });
  const prevU = {}; (d.prev || []).forEach(g => { prevU[g.user] = (prevU[g.user] || 0) + g.pts; });
  const ranked = Object.keys(byU).map(k => byU[k]).sort((x, y) => y.pts - x.pts || x.user.localeCompare(y.user)), mxU = ranked.length ? Math.max(ranked[0].pts, 1) : 1;
  show($('#ptGrand'), ranked.length > 0);
  const edit = !!S.pt.editT && S.user.role === 'Admin', fac = 1, tmap = {}, tkey = u => { const k = u.toLowerCase(); return k in tmap ? tmap[k] : 0; };
  ranked.forEach(u => { tmap[u.user.toLowerCase()] = ptTargetFor(per, d, u.user, u.branch); }); (d.staff || []).forEach(s => { tmap[s.user.toLowerCase()] = ptTargetFor(per, d, s.user, s.branch); });
  const seen = {}; ranked.forEach(u => { seen[u.user.toLowerCase()] = 1; });
  (d.staff || []).forEach(s => { if (tkey(s.user) && !seen[s.user.toLowerCase()]) { seen[s.user.toLowerCase()] = 1; ranked.push({ user: s.user, branch: s.branch, n: 0, pts: 0 }); } });
  ranked.sort((x, y) => y.pts - x.pts || x.user.localeCompare(y.user));
  const anyT = ptAnyDaily(d.work);
  show($('#ptGrand'), ranked.length > 0);
  const tcell = u => { const t = tkey(u.user); if (!anyT) return ''; if (!t) return '<td class="n text-muted">–</td><td class="n text-muted">–</td>';
    const tp = Math.round(t * fac * 100) / 100, pc = tp ? Math.round(u.pts / tp * 100) : 0, col = pc >= 100 ? '#16a34a' : pc >= 70 ? '#f59e0b' : '#dc2626';
    const pace = ptPace(per), pz = pace && S.pt.range === 'month' ? '<div class="small text-muted">pace ' + Math.round(pace * 100) + '%</div>' : '';
    return '<td class="n">' + ptN(tp) + '</td><td style="min-width:96px"><div style="height:8px;border-radius:5px;background:var(--line,#e3e6f2);overflow:hidden"><i style="display:block;height:100%;width:' + Math.min(100, pc) + '%;background:' + col + '"></i></div><b style="color:' + col + '">' + pc + '%</b>' + pz + '</td>'; };
  const tHead = anyT ? '<th class="n">TARGET</th><th>% OF TARGET</th>' : '';
  bkBtn();
  $('#ptGrand').innerHTML = ranked.length ? '<div class="d-flex justify-content-between align-items-center mb-1 gap-2"><div class="fw-bold small"><i class="bi bi-people me-1"></i>Grand total by staff</div>' + (S.user.role === 'Admin' ? (edit ? '<span><button type="button" class="btn btn-soft btn-sm pt-tcancel">Cancel</button> <button type="button" class="btn btn-primary btn-sm pt-tsave">Save</button></span>' : '<button type="button" class="btn btn-soft btn-sm pt-tedit"><i class="bi bi-bullseye me-1"></i>Daily target</button>') : '') + '</div>' + (edit ? ptTargetPanel(d) : '') + '<div style="overflow-x:auto"><table class="pt-tbl"><tr><th>#</th><th>STAFF</th><th>BRANCH</th><th class="n">ACTIONS</th><th class="n">GRAND TOTAL POINT</th><th></th>' + tHead + (cmp ? '<th class="n">VS PREVIOUS</th>' : '') + '</tr>' +
    ranked.map((u, i) => '<tr><td>' + (i + 1) + '</td><td><b>' + esc(u.user) + '</b></td><td>' + esc(u.branch) + '</td><td class="n">' + u.n + '</td><td class="n"><b>' + ptN(u.pts) + '</b></td><td style="min-width:70px"><div class="rb-t" style="height:8px;border-radius:5px;background:var(--line,#e3e6f2);overflow:hidden"><i style="display:block;height:100%;width:' + Math.round(u.pts / mxU * 100) + '%;background:#5b4bd5"></i></div></td>' + tcell(u) + (cmp ? '<td class="n">' + ptDelta(u.pts, prevU[u.user] || 0) + '</td>' : '') + '</tr>').join('') +
    '<tr class="pt-gt"><td></td><td>GRAND TOTAL</td><td></td><td class="n">' + sum(ranked, u => u.n) + '</td><td class="n">' + ptN(tot(d.cur)) + '</td><td></td>' + (anyT ? '<td class="n">' + ptN(Math.round(sum(ranked, u => tkey(u.user)) * fac * 100) / 100) + '</td><td></td>' : '') + (cmp ? '<td class="n">' + ptDelta(tot(d.cur), tot(d.prev), true) + '</td>' : '') + '</tr></table></div>' : '';
  const lab = g => shortName(g.type) + (g.sub ? ' · ' + g.sub : '') + ' · ' + g.activity, az = S.pt.sort !== 'pts';
  const cmpG = az ? (x, y) => lab(x).localeCompare(lab(y)) || (x.res === y.res ? 0 : x.res === 'ok' ? -1 : 1) : (x, y) => y.pts - x.pts || y.n - x.n;
  const cols = cmp ? 7 : 6;
  const arow = (g, ind) => '<tr><td></td><td></td><td>' + (ind ? '&nbsp;&nbsp;' : '') + esc((ind ? (g.sub ? g.sub + ' · ' : '') + g.activity : lab(g))) + (g.res === 'fail' ? ' · <span class="pt-dn">Unsuccessful</span>' : '') + '</td><td class="n">' + g.n + '</td><td class="n">' + (g.n ? ptN(g.pts / g.n) : '') + '</td><td class="n">' + ptN(g.pts) + '</td>' + (cmp ? '<td class="n">' + ptDelta(g.pts, prevK[ptKey(g)] || 0) + '</td>' : '') + '</tr>';
  let h = '<tr><th>BRANCH CODE</th><th>STAFF</th><th>CATEGORY + SUB + ACTIVITY</th><th class="n">NUMBER OF ACTION</th><th class="n">KPI POINT</th><th class="n">TOTAL POINT</th>' + (cmp ? '<th class="n">VS PREVIOUS</th>' : '') + '</tr>';
  branches.forEach(b => {
    const list = byB[b], users = Array.from(new Set(list.map(g => g.user))), open = S.pt.open[b] !== false;
    h += '<tr class="pt-br" data-b="' + esc(b) + '"><td><i class="bi bi-chevron-' + (open ? 'down' : 'right') + ' me-1"></i>' + esc(b) + '</td><td>' + users.length + ' staff</td><td></td><td class="n">' + sum(list, g => g.n) + '</td><td></td><td class="n">' + ptN(tot(list)) + '</td>' + (cmp ? '<td class="n">' + ptDelta(tot(list), prevB[b] || 0, true) + '</td>' : '') + '</tr>';
    if (!open) return;
    users.sort((x, y) => byU[y].pts - byU[x].pts || x.localeCompare(y)).forEach(u => {
      const ul = list.filter(g => g.user === u);
      h += '<tr><td></td><td colspan="' + (cols - 1) + '"><b>' + esc(u) + '</b></td></tr>';
      h += ul.sort(cmpG).map(g => arow(g, false)).join('');      // one line per activity: category + sub + activity (A to Z, or highest points)
      h += '<tr class="pt-st"><td></td><td>' + esc(u) + ' total</td><td></td><td class="n">' + byU[u].n + '</td><td></td><td class="n">' + ptN(byU[u].pts) + '</td>' + (cmp ? '<td class="n">' + ptDelta(byU[u].pts, prevU[u] || 0) + '</td>' : '') + '</tr>';
    });
  });
  if (!branches.length) h += '<tr><td colspan="' + cols + '" class="empty">No records in this period</td></tr>';
  $('#ptTbl').innerHTML = h;
}
$('#ptTbl').addEventListener('click', e => { const tr = e.target.closest('.pt-br'); if (!tr) return; S.pt.open[tr.dataset.b] = S.pt.open[tr.dataset.b] === false; renderPoints(); });
$('#ptRange').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.pt.range = b.dataset.r; if (b.dataset.r === 'custom' && !$('#ptFrom').value) { $('#ptFrom').value = ymd(dAdd(new Date(), -6)); $('#ptTo').value = ymd(new Date()); } loadPoints(); });
$('#ptSort').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; S.pt.sort = b.dataset.s; ptSortChips(); renderPoints(); });
$('#ptCmp').addEventListener('change', () => { S.pt.cmp = $('#ptCmp').checked; loadPoints(); });
['#ptFrom', '#ptTo'].forEach(s => $(s).addEventListener('change', () => loadPoints()));
$('#ptCsv').addEventListener('click', () => {
  const d = S.pt.data; if (!d || !d.cur.length) { toast('Nothing to export.', 'warning'); return; }
  const cmp = !!d.prev, prevK = {}; (d.prev || []).forEach(g => { prevK[ptKey(g)] = g.pts; });
  const lines = [['Branch Code', 'Staff', 'Category', 'Sub Category', 'Activity', 'Result', 'Number of action', 'KPI point', 'Total point'].concat(cmp ? ['Previous period total point'] : [])]
    .concat(d.cur.slice().sort((a, b) => a.branch.localeCompare(b.branch) || a.user.localeCompare(b.user) || (a.type + a.sub + a.activity).localeCompare(b.type + b.sub + b.activity)).map(g => [g.branch, g.user, g.type, g.sub, g.activity, g.res === 'fail' ? 'Unsuccessful' : 'Successful', g.n, g.n ? Math.round(g.pts / g.n * 100) / 100 : 0, g.pts].concat(cmp ? [prevK[ptKey(g)] || 0] : [])));
  const cell = v => { const x = String(v == null ? '' : v); return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'points_' + S.pt.per.cur.from + '_' + S.pt.per.cur.to + '.csv'; document.body.appendChild(a); a.click(); a.remove();
});

['#tkContact', '#teContact'].forEach(id => { const el = $(id); if (el) el.addEventListener('blur', () => { el.value = phone0(el.value); }); });
