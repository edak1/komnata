const $ = id => document.getElementById(id);
const PFX = 'komnata-fm-v1-';
const C = 565.49;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };

const saved = store('komnata') || {};
let role = 'solo', peer = null, conn = null, code = '';
const conns = new Map();
let S = { pl: Array.isArray(saved.pl) ? saved.pl : [], cur: Number.isInteger(saved.cur) ? saved.cur : -1, playing: false, chat: [], people: [] };
let T = { mode: 'work', running: false, remain: 0, endsAt: 0, round: 1, cfg: cleanCfg(saved.cfg) };
T.remain = dur(T.mode);
if (S.cur >= S.pl.length) S.cur = S.pl.length - 1;

$('name').value = store('komnata-name') || '';
$('name').addEventListener('input', () => store('komnata-name', $('name').value.trim()));
const myName = () => ($('name').value.trim() || 'Без имени').slice(0, 20);

function cleanCfg(c) {
  c = c || {};
  const n = (v, d, mx) => { v = Math.round(+v); return v >= 1 && v <= mx ? v : d; };
  return { work: n(c.work, 25, 180), short: n(c.short, 5, 60), long: n(c.long, 15, 90), every: n(c.every, 4, 12) };
}
function dur(m) { return T.cfg[m] * 60; }
function remainNow() { return T.running ? Math.max(0, (T.endsAt - Date.now()) / 1000) : T.remain; }

/* ---------- ссылки ---------- */
function parse(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch (e) { return null; }
  const h = u.hostname.replace(/^(www|m)\./, '');
  let id = null;
  if (h === 'youtu.be') id = u.pathname.split('/')[1];
  else if (/(^|\.)youtube\.com$/.test(h)) id = u.searchParams.get('v') || (u.pathname.match(/\/(shorts|embed|live)\/([\w-]{11})/) || [])[2];
  if (id && /^[\w-]{11}$/.test(id)) return { kind: 'yt', ref: id };
  if (/^music\.yandex\.[a-z]+$/.test(h)) {
    const p = u.pathname; let m;
    const base = 'https://music.yandex.ru/iframe/';
    if ((m = p.match(/\/album\/(\d+)\/track\/(\d+)/))) return { kind: 'ya', ref: 't' + m[2], embed: base + 'track/' + m[2] + '/' + m[1], title: 'Трек Яндекс Музыки' };
    if ((m = p.match(/\/track\/(\d+)/))) return { kind: 'ya', ref: 't' + m[1], embed: base + 'track/' + m[1], title: 'Трек Яндекс Музыки' };
    if ((m = p.match(/\/users\/([\w.-]+)\/playlists\/(\d+)/))) return { kind: 'ya', ref: 'p' + m[2], embed: base + 'playlist/' + m[1] + '/' + m[2], title: 'Плейлист Яндекс Музыки' };
    if ((m = p.match(/\/album\/(\d+)/))) return { kind: 'ya', ref: 'a' + m[1], embed: base + 'album/' + m[1], title: 'Альбом Яндекс Музыки' };
  }
  return null;
}

/* ---------- действия ---------- */
function act(type, p = {}) {
  if (role === 'guest') { if (conn && conn.open) conn.send({ t: 'act', type, p }); return; }
  apply(type, p, myName());
}
