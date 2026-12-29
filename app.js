import { store, demo, newId } from './store.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = n => (n < 0 ? '−' : '') + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, '.');
const den = n => fmt(n) + ' ден';
const parse = s => Number(String(s).split(',')[0].replace(/\D/g, '')) || 0;
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const MONTHS = ['Јануари', 'Февруари', 'Март', 'Април', 'Мај', 'Јуни', 'Јули', 'Август', 'Септември', 'Октомври', 'Ноември', 'Декември'];
const monthName = m => MONTHS[m.slice(5) - 1] + ' ' + m.slice(0, 4);
const shift = (m, k) => { const d = new Date(+m.slice(0, 4), m.slice(5) - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const GROUPS = { needs: 'Потреби', personal: 'Лично', pots: 'Касички' };
const BASE = { income: 0, categories: [
  { name: 'Храна', group: 'needs', amount: 0, subs: [] },
  { name: 'Сметки', group: 'needs', amount: 0, subs: ['Струја', 'Комунални', 'Телефон'] },
  { name: 'Гориво', group: 'needs', amount: 0, subs: [] },
  { name: 'Аптека', group: 'needs', amount: 0, subs: [] },
  { name: 'Џепарлак', group: 'personal', amount: 0, subs: [] },
  { name: 'Друго', group: 'personal', amount: 0, subs: [] },
  { name: 'Итни случаи', group: 'pots', amount: 0, subs: [] },
  { name: 'Одмор', group: 'pots', amount: 0, subs: [] }
] };

let user, hid, house, cats = [], month = today().slice(0, 7), entries = [], pots = [];
let opened = new Set();
try { opened = new Set(JSON.parse(localStorage.getItem('smhb-open')) || []); } catch {}
let q = '', year = false, yearList = [], offYear;
let tab = 'home', filter = null, offs = [], offMonth;
const joinCode = (location.hash.match(/^#join=([\w-]+)$/) || [])[1];

const sumOf = (l, f) => l.reduce((a, x) => a + (f(x) ? x.amount : 0), 0);
const isPot = c => c.group === 'pots';
const spent = c => sumOf(entries, e => e.cat === c.id && e.type !== 'in');
const balance = c => sumOf(pots, e => e.cat === c.id && e.type === 'in') - sumOf(pots, e => e.cat === c.id && e.type !== 'in');
const catOf = id => cats.find(c => c.id === id);
const who = id => house?.names?.[id] || '?';
const depId = c => `dep_${month}_${c.id}`;
const waiting = () => cats.filter(c => isPot(c) && c.amount > 0 && !entries.some(e => e.id === depId(c)));

let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2500); }
// Записите одат веднаш на екран; јавуваме само ако базата ги одбие.
const push = p => p.catch(e => { console.error(e); toast('Не се зачува. Пробај повторно.'); });

function ask(text, yes, danger) {
  return new Promise(res => {
    const d = $('#ask');
    d.innerHTML = `<p>${esc(text)}</p><div class="two"><button value="">Откажи</button><button value="1" class="${danger ? 'del' : 'go'}">${esc(yes)}</button></div>`;
    d.returnValue = '';
    d.querySelectorAll('button').forEach(b => b.onclick = () => d.close(b.value));
    d.onclose = () => res(d.returnValue === '1');
    d.showModal();
  });
}
function sheet(title, html) {
  const d = $('#sheet');
  d.innerHTML = `<div class="head"><h1>${esc(title)}</h1><button id="x">Затвори</button></div>${html}`;
  $('#x').onclick = () => d.close();
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

/* ---------- Почетна ---------- */
const monthBar = () => `<div class="m"><button data-m="-1" aria-label="Претходен месец">‹</button><b>${monthName(month)}</b><button data-m="1" aria-label="Следен месец">›</button></div>`;
// Зелено до 80%, жолто до 100%, црвено над буџетот.
const pct = (part, all) => all > 0 ? (part > all ? Math.max(101, Math.round(part / all * 100)) : Math.min(part < all ? 99 : 100, Math.round(part / all * 100))) : part > 0 ? 101 : 0;
const pctText = (part, all) => all > 0 || !part ? pct(part, all) + '%' : 'без буџет';
const bar = (part, all) => { const p = pct(part, all); return `<span class="bar ${p > 100 ? 'bad' : p >= 80 ? 'near' : 'ok'}"><i style="width:${Math.min(100, Math.max(0, p))}%"></i></span>`; };

function home() {
  const daily = cats.filter(c => !isPot(c));
  const plan = sumOf(daily, () => true), out = daily.reduce((a, c) => a + spent(c), 0), left = plan - out;
  const w = waiting();
  const group = g => {
    const l = cats.filter(c => c.group === g);
    if (!l.length) return '';
    const pot = g === 'pots', on = opened.has(g);
    const all = sumOf(l, () => true), used = l.reduce((a, c) => a + spent(c), 0);
    const total = pot ? l.reduce((a, c) => a + balance(c), 0) : all - used;
    // Затворена картичка сепак кажува ако некоја категорија е надмината.
    const over = l.filter(c => (pot ? balance(c) : c.amount - spent(c)) < 0);
    const rows = l.map(c => {
      const r = pot ? balance(c) : c.amount - spent(c);
      return `<button class="line ${r < 0 ? 'over' : pot ? 'potc' : ''}" data-cat="${esc(c.id)}"><span class="row"><span>${esc(c.name)}</span><b>${pot || r >= 0 ? den(r) : 'над ' + den(-r)}</b></span>${pot ? '' : `<span class="meter">${bar(spent(c), c.amount)}<small>${pctText(spent(c), c.amount)}</small></span>`}</button>`;
    }).join('');
    return `<section class="card"><button class="sum ${total < 0 ? 'over' : pot ? 'potc' : ''}" data-g="${g}" aria-expanded="${on}"><span class="row"><strong>${GROUPS[g]}</strong><b>${total < 0 && !pot ? 'над ' + den(-total) : den(total)}</b></span>${pot ? '' : bar(used, all)}<span class="row"><small>${pot ? 'заштедено вкупно' : `${pctText(used, all)} потрошено, ${fmt(used)} од ${den(all)}`}</small><i class="chev"></i></span>${over.length && !on ? `<small class="warn">Надминато: ${over.map(c => esc(c.name)).join(', ')}</small>` : ''}</button>${on ? `<div class="lines">${rows}</div>` : ''}</section>`;
  };
  return `<header class="top">${monthBar()}<p>${left < 0 ? 'Над буџетот за' : 'Остануваат за трошење'}</p><div class="big">${den(Math.abs(left))}</div>${bar(out, plan)}<span>${pctText(out, plan)} потрошено, ${fmt(out)} од ${den(plan)}</span></header>
  <div class="pad" style="padding-top:0">${w.length ? `<div class="note"><p>Касичките за ${monthName(month).toLowerCase()} уште не се наполнети: <b>${den(sumOf(w, () => true))}</b>.</p><button class="go" id="fill">Тргни ги на страна</button></div>` : ''}
  ${Object.keys(GROUPS).map(group).join('')}</div>`;
}

/* ---------- Трошоци ---------- */
// Буквите се сведуваат на латиница без квачки, па „kam“ го наоѓа и „КАМ“.
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ѓ: 'g', е: 'e', ж: 'z', з: 'z', ѕ: 'dz', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ќ: 'k', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's' };
const plain = t => String(t || '').normalize('NFC').toLowerCase().replace(/[а-џ]/g, c => LAT[c] || c).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const source = () => year ? yearList : entries;
function found() {
  const words = plain(q).split(/\s+/).filter(Boolean);
  return source().filter(e => {
    if (filter && e.cat !== filter) return false;
    const text = plain([catOf(e.cat)?.name, e.sub, e.note, e.amount, fmt(e.amount)].join(' '));
    return words.every(w => text.includes(w));
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
}
function results() {
  const l = found(), some = q.trim() || filter;
  let day = '';
  const rows = l.map(e => {
    const h = e.date !== day ? `<h2>${+e.date.slice(8)}.${+e.date.slice(5, 7)}.</h2>` : '';
    day = e.date;
    const sub = [e.sub, e.note, house.members.length > 1 && who(e.who)].filter(Boolean).join(' · ');
    return `${h}<button class="cat ${e.type === 'in' ? 'potc' : ''}" data-e="${esc(e.id)}"><span class="row"><span>${esc(catOf(e.cat)?.name || 'Избришана категорија')}</span><b>${e.type === 'in' ? '+' : ''}${den(e.amount)}</b></span><small>${esc(sub)}</small></button>`;
  }).join('');
  $('#total').textContent = den(sumOf(l, e => e.type !== 'in'));
  $('#count').textContent = `Записи: ${l.length}`;
  $('#nofilter').hidden = !some;
  $('#rows').innerHTML = rows || `<p class="dim">${some ? 'Нема таков трошок во овој период.' : 'Нема внесено ништо во овој период.'}</p>`;
}
function list() {
  const label = year ? month.slice(0, 4) : monthName(month), k = year ? 12 : 1;
  return `<header class="top"><div class="m"><button data-m="-${k}" aria-label="Претходен период">‹</button><b>${label}</b><button data-m="${k}" aria-label="Следен период">›</button></div><p>Потрошено</p><div class="big" id="total"></div><span id="count"></span></header>
  <div class="pad" style="padding-top:16px"><input id="q" type="search" placeholder="Барај по опис, категорија или износ" aria-label="Барај трошок" autocomplete="off" enterkeyhint="search" value="${esc(q)}">
  <div class="filters"><select id="fc" aria-label="Категорија"><option value="">Сите категории</option>${Object.entries(GROUPS).map(([g, n]) => `<optgroup label="${n}">${cats.filter(c => c.group === g).map(c => `<option value="${esc(c.id)}" ${c.id === filter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('')}</select>
  <select id="fp" aria-label="Период"><option value="">Еден месец</option><option value="1" ${year ? 'selected' : ''}>Цела година</option></select></div>
  <button id="nofilter" hidden>Исчисти филтер</button><div id="rows"></div></div>`;
}
$('#view').addEventListener('input', ev => { if (ev.target.id === 'q') { q = ev.target.value; results(); } });
$('#view').addEventListener('change', ev => {
  if (ev.target.id === 'fc') { filter = ev.target.value || null; results(); }
  if (ev.target.id === 'fp') { year = !!ev.target.value; watchYear(); render(); }
});

/* ---------- Поставки ---------- */
function settings() {
  const plan = sumOf(cats, () => true), rest = (house.income || 0) - plan;
  const link = location.origin + location.pathname + '#join=' + hid;
  return `<div class="pad" style="padding-top:calc(env(safe-area-inset-top) + 20px)"><h1>Поставки</h1>
  <button class="cat" id="income"><span class="row"><span>Месечни приходи</span><b>${den(house.income || 0)}</b></span><small>распоредено ${den(plan)}, ${rest < 0 ? 'повеќе од приходите за ' + den(-rest) : 'нераспоредено ' + den(rest)}</small></button>
  ${Object.entries(GROUPS).map(([g, n]) => `<h2>${n}</h2>` + cats.filter(c => c.group === g).map(c => `<button class="cat" data-edit="${esc(c.id)}"><span class="row"><span>${esc(c.name)}</span><b>${den(c.amount)}</b></span><small>${esc((c.subs || []).join(', '))}</small></button>`).join('')).join('')}
  <div class="stack" style="margin-top:20px"><button class="go" id="newcat">Нова категорија</button></div>
  <h2>Кој го користи буџетот</h2><p>${house.members.map(m => esc(who(m))).join(', ')}</p>
  ${house.members.length < 2 && !demo ? `<p class="dim">Прати ѝ ја оваа врска на втората личност. Може да се искористи само еднаш.</p><div class="stack"><code>${esc(link)}</code><button id="copy">Копирај врска</button></div>` : ''}
  <div class="stack" style="margin-top:28px"><button id="myname">Смени го моето име</button> <button id="out">${demo ? 'Почни одново' : 'Одјави се'}</button></div></div>`;
}

/* ---------- Внесување ---------- */
function pick() {
  sheet('Каде оди трошокот?', Object.entries(GROUPS).map(([g, n]) => {
    const l = cats.filter(c => c.group === g);
    return l.length ? `<div class="lab">${n}</div><div class="grid">${l.map(c => `<button data-c="${esc(c.id)}">${esc(c.name)}<small>${fmt(isPot(c) ? balance(c) : c.amount - spent(c))} останато</small></button>`).join('')}</div>` : '';
  }).join(''));
  $('#sheet').querySelectorAll('[data-c]').forEach(b => b.onclick = () => form({ cat: b.dataset.c }));
}
function form(e) {
  const c = catOf(e.cat), old = !!e.id;
  if (!c) { toast('Категоријата е избришана.'); return; }
  const st = { sub: e.sub || '', who: e.who || user.uid, type: e.type || 'out' };
  const chips = (k, l) => `<div class="chips" data-k="${k}">${l.map(([v, t]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${st[k] === v}">${esc(t)}</button>`).join('')}</div>`;
  const date = e.date || (month === today().slice(0, 7) ? today() : month + '-01');
  const subs = [...new Set([...(c.subs || []), ...(e.sub ? [e.sub] : [])])];
  sheet(c.name, `<form id="f">${isPot(c) ? chips('type', [['out', 'Потрошено'], ['in', 'Ставам пари']]) : ''}
    ${subs.length ? `<div class="lab">Поткатегорија</div>${chips('sub', subs.map(s => [s, s]))}` : ''}
    <label for="amt">Износ во денари</label><input id="amt" class="sum" inputmode="numeric" autocomplete="off" value="${e.amount ? fmt(e.amount) : ''}">
    <label for="note">Опис (не мора)</label><input id="note" maxlength="200" autocomplete="off" value="${esc(e.note)}">
    ${house.members.length > 1 ? `<div class="lab">Кој платил</div>${chips('who', house.members.map(m => [m, who(m)]))}` : ''}
    <label for="date">Датум</label><input id="date" type="date" required value="${esc(date)}">
    <p class="err" id="err"></p><button class="go">Зачувај</button>${old ? '<p></p><button type="button" class="del" id="del">Избриши</button>' : ''}</form>`);
  const amt = $('#amt');
  amt.oninput = () => { const n = parse(amt.value); amt.value = n ? fmt(n) : ''; };
  if (!old) amt.focus();
  $('#f').querySelectorAll('[data-k] button').forEach(b => b.onclick = () => {
    const k = b.parentNode.dataset.k, v = b.dataset.v;
    st[k] = k === 'sub' && st[k] === v ? '' : v;
    b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === st[k]));
  });
  $('#f').onsubmit = ev => {
    ev.preventDefault();
    const amount = parse(amt.value), d = $('#date').value;
    if (!amount) { $('#err').textContent = 'Внеси износ.'; amt.focus(); return; }
    if (!d) { $('#err').textContent = 'Избери датум.'; return; }
    const isDep = old && e.id.startsWith('dep_');
    push(store.save(hid, 'entries', e.id || newId(), { cat: c.id, sub: st.sub, amount, note: $('#note').value.trim(), who: st.who, type: st.type, pot: isPot(c), date: d, month: isDep ? e.month : d.slice(0, 7), at: e.at || Date.now() }));
    $('#sheet').close();
    toast(isPot(c) && st.type === 'in' ? 'Ставено во касичка' : 'Зачувано');
  };
  if (old) $('#del').onclick = async () => {
    if (!await ask(`Да се избрише записот од ${den(e.amount)}?`, 'Избриши', true)) return;
    push(store.remove(hid, 'entries', e.id)); $('#sheet').close(); toast('Избришано');
  };
}
function editCat(c) {
  const isNew = !c; c = c || { name: '', group: 'needs', amount: 0, subs: [], order: Math.max(0, ...cats.map(x => x.order || 0)) + 1 };
  // Касичка и обична категорија се сметаат различно, па видот не се менува подоцна.
  const groups = Object.entries(GROUPS).filter(([g]) => isNew || (g === 'pots') === isPot(c));
  sheet(isNew ? 'Нова категорија' : c.name, `<form id="f"><label for="n">Име</label><input id="n" maxlength="40" required value="${esc(c.name)}">
    <label for="g">Група</label><select id="g">${groups.map(([g, n]) => `<option value="${g}" ${g === c.group ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label for="a">Месечен износ во денари</label><input id="a" inputmode="numeric" value="${fmt(c.amount)}">
    <label for="s">Поткатегории, одделени со запирка</label><input id="s" value="${esc((c.subs || []).join(', '))}">
    <p class="err"></p><button class="go">Зачувај</button>${isNew ? '' : '<p></p><button type="button" class="del" id="del">Избриши категорија</button>'}</form>`);
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    const x = { name: $('#n').value.trim(), group: $('#g').value, amount: parse($('#a').value), subs: [...new Set($('#s').value.split(',').map(s => s.trim()).filter(Boolean))], order: c.order || 0 };
    if (!x.name) return;
    if (!isNew && !await ask(`Да се зачуваат промените во „${c.name}“?`, 'Зачувај')) return;
    push(store.save(hid, 'categories', c.id || newId(), x)); $('#sheet').close(); toast('Зачувано');
  };
  if (!isNew) $('#del').onclick = async () => {
    if (!await ask(`Да се избрише „${c.name}“? Старите записи остануваат во списокот, но без категорија${isPot(c) ? ', а салдото на касичката се губи од прегледот' : ''}.`, 'Избриши', true)) return;
    push(store.remove(hid, 'categories', c.id)); $('#sheet').close();
  };
}
function editOne(title, label, value, save, numeric) {
  sheet(title, `<form id="f"><label for="v">${label}</label><input id="v" ${numeric ? 'inputmode="numeric"' : 'maxlength="30"'} value="${esc(value)}"><p class="err"></p><button class="go">Зачувај</button></form>`);
  $('#f').onsubmit = async ev => {
    ev.preventDefault(); const v = $('#v').value.trim(); if (!v) return;
    if (!await ask('Да се зачува промената?', 'Зачувај')) return;
    push(store.saveHouse(hid, save(v))); $('#sheet').close(); toast('Зачувано');
  };
}

/* ---------- Прикажување ---------- */
function render() {
  if (!hid || !house) return;
  // Нови податоци не смеат да го прекинат пишувањето во полето за барање.
  const old = document.activeElement?.id === 'q' && $('#q').selectionStart;
  $('#view').innerHTML = (demo ? '<p class="demo">Проба: ништо не се зачувува додека не се поврзе Firebase.</p>' : '') + { home, list, settings }[tab]();
  if (tab === 'list') { results(); if (typeof old === 'number') { $('#q').focus({ preventScroll: true }); $('#q').setSelectionRange(old, old); } }
  const nav = $('#nav'); nav.hidden = false;
  nav.innerHTML = `<button data-t="home" ${tab === 'home' ? 'aria-current="page"' : ''}>Почетна</button><button data-t="list" ${tab === 'list' ? 'aria-current="page"' : ''}>Трошоци</button><button class="add" id="add">+ Додади</button><button data-t="settings" ${tab === 'settings' ? 'aria-current="page"' : ''}>Поставки</button>`;
}
function go(t, f = null) { tab = t; filter = f; q = ''; if (year) { year = false; watchYear(); } render(); scrollTo(0, 0); }
document.addEventListener('click', async ev => {
  const b = ev.target.closest('#view button, #nav button'); if (!b || !house) return;
  const d = b.dataset;
  if (d.t) go(d.t);
  else if (d.m) { month = shift(month, +d.m); watchMonth(); if (year) { watchYear(); render(); } }
  else if (d.g) { opened.has(d.g) ? opened.delete(d.g) : opened.add(d.g); try { localStorage.setItem('smhb-open', JSON.stringify([...opened])); } catch {} render(); $(`[data-g="${d.g}"]`).focus({ preventScroll: true }); }
  else if (d.cat) go('list', d.cat);
  else if (d.e) form(source().find(e => e.id === d.e));
  else if (d.edit) editCat(catOf(d.edit));
  else if (b.id === 'add') filter && tab === 'list' && catOf(filter) ? form({ cat: filter }) : pick();
  else if (b.id === 'nofilter') { q = ''; filter = null; render(); }
  else if (b.id === 'newcat') editCat();
  else if (b.id === 'income') editOne('Месечни приходи', 'Двете плати заедно, во денари', fmt(house.income || 0), v => ({ income: parse(v) }), true);
  else if (b.id === 'myname') editOne('Моето име', 'Име', who(user.uid), v => ({ names: { ...house.names, [user.uid]: v } }));
  else if (b.id === 'copy') { try { await navigator.clipboard.writeText($('code').textContent); toast('Копирано'); } catch { toast('Држи на врската за да ја копираш.'); } }
  else if (b.id === 'out') { if (await ask(demo ? 'Пробните записи ќе се избришат.' : 'Да те одјавам?', demo ? 'Почни одново' : 'Одјави ме')) store.signOut(); }
  else if (b.id === 'fill') {
    const date = month === today().slice(0, 7) ? today() : month + '-01';
    // Ист број на запис од двата телефона, па касичката не се полни двапати.
    waiting().forEach(c => push(store.save(hid, 'entries', depId(c), { cat: c.id, sub: '', amount: c.amount, note: 'Месечно', who: user.uid, type: 'in', pot: true, date, month, at: Date.now() })));
    toast('Касичките се наполнети');
  }
});

/* ---------- Почеток ---------- */
const lost = e => { console.error(e); if (e.code === 'permission-denied') { store.forget(user.uid); stop(); start(true); } else toast('Нема врска со базата.'); };
function stop() { offs.forEach(f => f()); offs = []; offMonth?.(); offMonth = null; offYear?.(); offYear = null; year = false; yearList = []; q = ''; hid = house = null; cats = []; entries = []; pots = []; $('#nav').hidden = true; }
function watchMonth() { offMonth?.(); entries = []; offMonth = store.subMonth(hid, month, l => { entries = l; render(); }, lost); render(); }
function watchYear() { offYear?.(); offYear = null; yearList = []; if (year) offYear = store.subYear(hid, month.slice(0, 4), l => { yearList = l; render(); }, lost); }
function open(h) {
  hid = h; if (joinCode) history.replaceState(null, '', location.pathname);
  offs = [
    store.subHouse(h, x => { if (x) { house = x; render(); } }, lost),
    store.subCats(h, l => { cats = l.sort((a, b) => (a.order || 0) - (b.order || 0)); render(); }, lost),
    store.subPots(h, l => { pots = l; render(); }, lost)
  ];
  watchMonth();
}
function valid(b) {
  if (!b || !Array.isArray(b.categories) || !b.categories.length) throw 0;
  return { income: Number(b.income) || 0, categories: b.categories.map(c => {
    if (!c.name || !GROUPS[c.group]) throw 0;
    return { name: String(c.name), group: c.group, amount: Number(c.amount) || 0, subs: (c.subs || []).map(String) };
  }) };
}
function welcome() {
  $('#view').innerHTML = `<div class="pad stack" style="padding-top:15vh"><h1>SM Home Budget</h1>
    ${demo ? '<p class="dim">Проба: ништо не се зачувува додека не се поврзе Firebase.</p>' : ''}
    <p>Ако имаш датотека со буџетот, избери ја. Ако немаш, почни со основните категории.</p>
    <input type="file" id="file" accept=".json,application/json" hidden><button class="go" id="pickf">Избери датотека со буџет</button>
    <button id="base" style="width:100%">Почни со основните категории</button>
    ${demo ? '' : `<label for="code">Имаш врска од другата личност? Залепи ја тука</label><input id="code" value="${esc(joinCode || '')}"><button id="join" style="width:100%">Приклучи се</button>`}
    <p class="err" id="werr"></p></div>`;
  const err = t => { $('#werr').textContent = t; };
  const make = async b => { try { open(await store.create(user, b)); } catch (e) { console.error(e); err('Не успеа. Провери дали има интернет и дали се поставени правилата во Firebase.'); } };
  $('#pickf').onclick = () => $('#file').click();
  $('#file').onchange = async ev => { let b; try { b = valid(JSON.parse(await ev.target.files[0].text())); } catch { err('Оваа датотека не е буџет.'); return; } make(b); };
  $('#base').onclick = () => make(BASE);
  if (!demo) $('#join').onclick = async () => {
    const h = $('#code').value.trim().split('join=').pop();
    if (!/^[\w-]+$/.test(h)) return err('Залепи ја целата врска.');
    try { open(await store.join(user, h)); } catch (e) { console.error(e); err('Врската не важи, или веќе се приклучени двајца.'); }
  };
}
async function start(fresh) {
  try { const h = await store.findHouse(user.uid); if (h) return open(h); }
  catch (e) { console.error(e); $('#view').innerHTML = '<p class="wait">Нема врска со базата. Провери го интернетот и отвори пак.</p>'; return; }
  welcome();
}
store.onAuth(u => {
  stop(); user = u;
  if (u) return start();
  $('#view').innerHTML = '<div class="pad stack" style="padding-top:25vh"><h1>SM Home Budget</h1><p>Домашен буџет за двајца.</p><button class="go" id="in">Најави се со Google</button><p class="err" id="ierr"></p></div>';
  $('#in').onclick = () => store.signIn().catch(e => { console.error(e); if (!/closed|cancelled/.test(e.code)) $('#ierr').textContent = e.code === 'auth/unauthorized-domain' ? 'Додај го овој домен во Firebase: Authentication, Settings, Authorized domains.' : 'Најавата не успеа. Пробај повторно.'; });
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
