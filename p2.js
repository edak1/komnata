function apply(type, p, from) {
  const idx = id => S.pl.findIndex(x => x.id === id);
  switch (type) {
    case 'add': {
      const it = parse(p.url); if (!it) return;
      it.id = uid(); it.title = String(p.title || it.title || '').slice(0, 140); it.by = String(from).slice(0, 20);
      S.pl.push(it);
      if (S.cur < 0) play(S.pl.length - 1);
      break;
    }
    case 'rename': { const i = idx(p.id); if (i >= 0) S.pl[i].title = String(p.title || '').slice(0, 140); break; }
    case 'remove': {
      const i = idx(p.id); if (i < 0) return;
      S.pl.splice(i, 1);
      if (i < S.cur) S.cur--;
      else if (i === S.cur) { S.cur = S.pl.length ? Math.min(i, S.pl.length - 1) : -1; loadCurrent(S.playing, 0); }
      break;
    }
    case 'move': {
      const i = idx(p.id), j = i + (p.dir > 0 ? 1 : -1);
      if (i < 0 || j < 0 || j >= S.pl.length) return;
      [S.pl[i], S.pl[j]] = [S.pl[j], S.pl[i]];
      if (S.cur === i) S.cur = j; else if (S.cur === j) S.cur = i;
      break;
    }
    case 'play': { const i = idx(p.id); if (i >= 0) play(i); break; }
    case 'toggle': toggle(); break;
    case 'next': if (S.pl.length) play((S.cur + 1) % S.pl.length); break;
    case 'prev': if (S.pl.length) play((S.cur - 1 + S.pl.length) % S.pl.length); break;
    case 'chat': {
      const t = String(p.text || '').trim().slice(0, 200); if (!t) return;
      S.chat.push({ n: String(from).slice(0, 20), t }); S.chat = S.chat.slice(-60); break;
    }
    case 'sys': S.chat.push({ n: '', t: String(p.text).slice(0, 120), sys: 1 }); S.chat = S.chat.slice(-60); break;
    case 'tstart': if (!T.running) { T.endsAt = Date.now() + T.remain * 1000; T.running = true; } break;
    case 'tpause': if (T.running) { T.remain = remainNow(); T.running = false; } break;
    case 'treset': T.running = false; T.remain = dur(T.mode); break;
    case 'tskip': phaseEnd(); break;
    case 'tmode': if (['work', 'short', 'long'].includes(p.m)) { T.mode = p.m; T.running = false; T.remain = dur(p.m); } break;
    case 'tcfg': T.cfg = cleanCfg(p.cfg); if (!T.running) T.remain = dur(T.mode); break;
    default: return;
  }
  commit();
}

function commit() { render(); save(); if (role === 'host') broadcast(); }
function save() { if (role !== 'guest') store('komnata', { pl: S.pl, cur: S.cur, cfg: T.cfg }); }

function phaseEnd() {
  if (T.mode === 'work') T.mode = T.round % T.cfg.every === 0 ? 'long' : 'short';
  else { T.mode = 'work'; T.round++; }
  T.remain = dur(T.mode);
  if (T.running) T.endsAt = Date.now() + T.remain * 1000;
  alertPhase();
}

/* ---------- плеер ---------- */
let yt = null, ytReady = false, loadedKey = null, pendingPos = 0;
const curItem = () => S.pl[S.cur];

function play(i) { S.cur = i; S.playing = true; loadCurrent(true, 0); }

function toggle() {
  const it = curItem();
  if (!it) { if (S.pl.length) play(0); return; }
  if (it.kind !== 'yt') return;
  if (S.playing) { S.playing = false; if (ytReady) yt.pauseVideo(); }
  else { S.playing = true; if (loadedKey !== it.id) loadCurrent(true, 0); else if (ytReady) yt.playVideo(); }
}

function loadCurrent(auto, start) {
  const it = curItem();
  $('empty').hidden = !!it;
  if (!it) {
    loadedKey = null; S.playing = false;
    $('ya').classList.add('off'); $('ya').src = 'about:blank';
    if (ytReady) yt.stopVideo();
    return;
  }
  if (it.kind === 'yt') {
    if ($('ya').getAttribute('src') !== 'about:blank') $('ya').src = 'about:blank';
    $('ya').classList.add('off'); $('ytwrap').classList.remove('off');
    if (!ytReady) { pendingPos = start; return; }
    const o = { videoId: it.ref, startSeconds: Math.max(0, start || 0) };
    if (auto) yt.loadVideoById(o); else yt.cueVideoById(o);
    loadedKey = it.id;
  } else {
    if (ytReady) yt.pauseVideo();
    $('ytwrap').classList.add('off'); $('ya').classList.remove('off');
    if (/^https:\/\/music\.yandex\.ru\/iframe\/[\w/.-]+$/.test(it.embed || '')) $('ya').src = it.embed;
    loadedKey = it.id;
  }
}

function curPos() { const it = curItem(); return it && it.kind === 'yt' && ytReady && loadedKey === it.id ? (yt.getCurrentTime() || 0) : 0; }

function syncPlayer(pos) {
  const it = curItem();
  if (!it) { if (loadedKey) loadCurrent(false, 0); $('empty').hidden = false; return; }
  if (loadedKey !== it.id) { loadCurrent(S.playing, pos); return; }
  if (it.kind !== 'yt' || !ytReady) return;
  const st = yt.getPlayerState();
  if (S.playing) {
    if (Math.abs((yt.getCurrentTime() || 0) - pos) > 2.5) yt.seekTo(pos, true);
    if (st !== 1 && st !== 3) yt.playVideo();
  } else if (st === 1) yt.pauseVideo();
}

window.onYouTubeIframeAPIReady = () => {
  const vars = { playsinline: 1, rel: 0, modestbranding: 1 };
  if (/^https?:$/.test(location.protocol)) vars.origin = location.origin;
  yt = new YT.Player('yt', {
    width: '100%', height: '100%', playerVars: vars,
    events: {
      onReady: () => { ytReady = true; if (role === 'guest') { loadedKey = null; syncPlayer(lastPos); } else if (curItem()) loadCurrent(false, pendingPos); },
      onStateChange: e => {
        if (role === 'guest') return;
        if (e.data === 0) apply('next', {}, '');
        else if (e.data === 1 && !S.playing) { S.playing = true; commit(); }
        else if (e.data === 2 && S.playing) { S.playing = false; commit(); }
      },
      onError: () => { if (role !== 'guest') { toast('Это видео нельзя встроить — пропускаю'); setTimeout(() => apply('next', {}, ''), 1500); } }
    }
  });
};

/* ---------- комната (PeerJS) ---------- */
let lastPos = 0;
function snap() {
  return { pl: S.pl, cur: S.cur, playing: S.playing, pos: curPos(), chat: S.chat, people: people(),
    timer: { mode: T.mode, running: T.running, remain: remainNow(), round: T.round, cfg: T.cfg } };
}
function people() { return role === 'host' ? [myName() + ' · хозяин', ...conns.values()] : [myName()]; }
function broadcast() { const s = snap(); for (const c of conns.keys()) if (c.open) c.send({ t: 'state', s }); }

function applyRemote(s) {
  if (!s || typeof s !== 'object') return;
  const prevMode = T.mode, first = !S._got;
  S = { pl: Array.isArray(s.pl) ? s.pl : [], cur: Number.isInteger(s.cur) ? s.cur : -1, playing: !!s.playing,
    chat: Array.isArray(s.chat) ? s.chat : [], people: Array.isArray(s.people) ? s.people : [], _got: 1 };
  const t = s.timer || {};
  T.mode = ['work', 'short', 'long'].includes(t.mode) ? t.mode : 'work';
  T.cfg = cleanCfg(t.cfg); T.round = +t.round || 1; T.running = !!t.running;
  T.remain = Math.max(0, +t.remain || 0); T.endsAt = Date.now() + T.remain * 1000;
  if (!first && prevMode !== T.mode) alertPhase();
  lastPos = +s.pos || 0;
  syncPlayer(lastPos);
  render();
}

function randCode() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }

function noPeer() { if (typeof Peer === 'undefined') { toast('Не загрузилась библиотека комнат — проверь интернет'); return true; } return false; }

function createRoom(tries = 0) {
  if (noPeer()) return;
  closePeer();
  code = randCode();
  peer = new Peer(PFX + code, { debug: 0 });
  toast('Создаю комнату…');
  peer.on('open', () => {
    role = 'host'; S.chat = []; apply('sys', { text: 'Комната создана' }, '');
    history.replaceState(null, '', '#room=' + code); toast(''); render();
  });
  peer.on('connection', c => {
    c.on('open', () => { conns.set(c, 'Гость'); c.send({ t: 'state', s: snap() }); });
    c.on('data', d => {
      if (!d || typeof d !== 'object') return;
      if (d.t === 'hello') { const n = String(d.name || 'Гость').slice(0, 20); conns.set(c, n); apply('sys', { text: n + ' зашёл(ла)' }, ''); }
      else if (d.t === 'act' && d.type !== 'sys') apply(String(d.type), d.p || {}, conns.get(c) || 'Гость');
    });
    c.on('close', () => { const n = conns.get(c); conns.delete(c); if (n) apply('sys', { text: n + ' вышел(ла)' }, ''); });
  });
  peer.on('disconnected', () => { if (role === 'host' && peer && !peer.destroyed) peer.reconnect(); });
  peer.on('error', e => {
    if (e.type === 'unavailable-id' && tries < 3) createRoom(tries + 1);
    else toast('Ошибка комнаты: ' + e.type);
  });
}

function joinRoom(c) {
  if (noPeer()) return;
  c = String(c || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,6}$/.test(c)) { toast('Введи код комнаты'); return; }
  closePeer();
  toast('Подключаюсь…');
  peer = new Peer({ debug: 0 });
  peer.on('open', () => {
    conn = peer.connect(PFX + c, { reliable: true });
    conn.on('open', () => {
      role = 'guest'; code = c; S._got = 0;
      conn.send({ t: 'hello', name: myName() });
      history.replaceState(null, '', '#room=' + code); toast(''); render();
    });
    conn.on('data', d => { if (d && d.t === 'state') applyRemote(d.s); });
    conn.on('close', () => { if (role === 'guest') { leave(); toast('Связь с комнатой пропала — хозяин вышел или пропал интернет'); } });
  });
  peer.on('error', e => toast(e.type === 'peer-unavailable' ? 'Комната не найдена. Проверь код — и что хозяин не закрыл вкладку' : 'Ошибка подключения: ' + e.type));
}

function closePeer() { try { if (peer) peer.destroy(); } catch (e) {} peer = null; conn = null; conns.clear(); }

function leave() {
  const wasGuest = role === 'guest';
  closePeer(); role = 'solo'; code = '';
  history.replaceState(null, '', location.pathname + location.search);
  if (wasGuest) {
    const sv = store('komnata') || {};
    S = { pl: Array.isArray(sv.pl) ? sv.pl : [], cur: Number.isInteger(sv.cur) ? sv.cur : -1, playing: false, chat: [], people: [] };
    if (S.cur >= S.pl.length) S.cur = S.pl.length - 1;
    T = { mode: 'work', running: false, remain: 0, endsAt: 0, round: 1, cfg: cleanCfg(sv.cfg) }; T.remain = dur('work');
    loadCurrent(false, 0);
  }
  render();
}

setInterval(() => { if (role === 'host' && S.playing) broadcast(); }, 4000);

/* ---------- звук и уведомления ---------- */
let ac = null;
addEventListener('pointerdown', () => {
  try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); else if (ac.state === 'suspended') ac.resume(); } catch (e) {}
}, true);
function beep() {
  if (!ac) return;
  const t0 = ac.currentTime;
  [660, 880, 990].forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), d = t0 + i * 0.22;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, d); g.gain.exponentialRampToValueAtTime(0.3, d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, d + 0.2);
    o.connect(g).connect(ac.destination); o.start(d); o.stop(d + 0.22);
  });
}
const PH = { work: 'Работа', short: 'Перерыв', long: 'Длинный перерыв' };
function alertPhase() {
  beep();
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification(T.mode === 'work' ? 'Пора работать' : 'Перерыв!', { body: PH[T.mode] + ' · ' + T.cfg[T.mode] + ' мин' }); } catch (e) {}
}
function askNotify() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {} }

/* ---------- отрисовка ---------- */
let toastT = 0;
function toast(t) { $('toast').textContent = t; clearTimeout(toastT); if (t) toastT = setTimeout(() => { $('toast').textContent = ''; }, 6000); }

function fmt(sec) { sec = Math.ceil(sec); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }

function renderTimer() {
  const r = remainNow(), total = dur(T.mode) || 1;
  $('time').textContent = fmt(r);
  $('phase').textContent = PH[T.mode] + ' · раунд ' + T.round;
  $('arc').setAttribute('stroke-dashoffset', (C * (1 - Math.min(1, r / total))).toFixed(1));
  $('tstart').textContent = T.running ? 'Пауза' : (r < total ? 'Продолжить' : 'Старт');
  document.body.dataset.mode = T.mode === 'work' ? 'work' : 'rest';
  document.title = fmt(r) + ' · ' + PH[T.mode] + ' — Комната';
  for (const b of $('modes').children) b.classList.toggle('on', b.dataset.m === T.mode);
}

function render() {
  const inRoom = role !== 'solo';
  $('roombar').hidden = inRoom; $('roominfo').hidden = !inRoom;
  $('rrole').textContent = role === 'host' ? 'Ты хозяин комнаты' : 'Комната';
  $('rcode').textContent = code;
  $('sync').hidden = role !== 'guest';
  $('solohint').hidden = inRoom; $('roomblock').hidden = !inRoom;

  const it = curItem();
  $('empty').hidden = !!it;
  $('ntitle').textContent = it ? (it.title || (it.kind === 'yt' ? 'Видео YouTube' : 'Яндекс Музыка')) : '—';
  $('nby').textContent = it && it.by ? 'добавил(а) ' + it.by : '';
  $('toggle').innerHTML = S.playing && it && it.kind === 'yt' ? '&#10074;&#10074;' : '&#9654;';
  $('yanote').hidden = !(it && it.kind === 'ya');

  $('list').innerHTML = S.pl.map((x, i) => {
    const th = x.kind === 'yt' ? '<img src="https://i.ytimg.com/vi/' + esc(x.ref) + '/mqdefault.jpg" alt="" loading="lazy">' : '<span class="ya">Я</span>';
    const title = x.title || (x.kind === 'yt' ? 'Видео YouTube' : 'Яндекс Музыка');
    return '<li data-id="' + esc(x.id) + '" class="' + (i === S.cur ? 'on' : '') + '"><span class="n">' + (i + 1) + '</span>' + th +
      '<div class="ti"><b>' + esc(title) + '</b><small>' + (x.kind === 'yt' ? 'YouTube' : 'Яндекс Музыка') + (x.by ? ' · ' + esc(x.by) : '') + '</small></div>' +
      '<span class="act"><button data-a="ren" title="Переименовать">&#9998;</button><button data-a="up" title="Выше">&#8593;</button><button data-a="down" title="Ниже">&#8595;</button><button data-a="del" title="Убрать">&#10005;</button></span></li>';
  }).join('');
  $('listhint').hidden = S.pl.length > 0;

  $('people').innerHTML = (role === 'host' ? people() : S.people).map(n => '<li>' + esc(n) + '</li>').join('');
  const ch = $('chat'), atBottom = ch.scrollHeight - ch.scrollTop - ch.clientHeight < 40;
  ch.innerHTML = S.chat.map(m => m.sys ? '<p class="sys">' + esc(m.t) + '</p>' : '<p><b>' + esc(m.n) + '</b> ' + esc(m.t) + '</p>').join('');
  if (atBottom) ch.scrollTop = ch.scrollHeight;

  for (const k of ['work', 'short', 'long', 'every']) { const el = $('c-' + k); if (document.activeElement !== el) el.value = T.cfg[k]; }
  renderTimer();
}

/* ---------- события ---------- */
$('create').onclick = () => createRoom();
$('join').onclick = () => joinRoom($('code').value);
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom($('code').value); });
$('leave').onclick = leave;
$('copy').onclick = async () => {
  const link = location.href.split('#')[0] + '#room=' + code;
  try { await navigator.clipboard.writeText(link); toast('Ссылка скопирована — отправь друзьям'); } catch (e) { toast(link); }
};
$('sync').onclick = () => { loadedKey = null; syncPlayer(lastPos); };

$('addf').onsubmit = async e => {
  e.preventDefault();
  const url = $('url').value.trim(); if (!url) return;
  const it = parse(url);
  if (!it) { toast('Не понял ссылку. Нужно видео с YouTube или трек, альбом, плейлист с Яндекс Музыки'); return; }
  $('url').value = '';
  let title = '';
  if (it.kind === 'yt') {
    try { const r = await fetch('https://noembed.com/embed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + it.ref)); const j = await r.json(); title = j.title || ''; } catch (err) {}
  }
  act('add', { url, title });
};

$('list').onclick = e => {
  const li = e.target.closest('li'); if (!li) return;
  const id = li.dataset.id, a = e.target.closest('button')?.dataset.a;
  if (a === 'del') act('remove', { id });
  else if (a === 'up') act('move', { id, dir: -1 });
  else if (a === 'down') act('move', { id, dir: 1 });
  else if (a === 'ren') {
    const x = S.pl.find(y => y.id === id);
    const t = window.prompt('Название', x ? x.title : '');
    if (t !== null && t.trim()) act('rename', { id, title: t.trim() });
  } else act('play', { id });
};
$('toggle').onclick = () => act('toggle');
$('next').onclick = () => act('next');
$('prev').onclick = () => act('prev');

$('tstart').onclick = () => { askNotify(); act(T.running ? 'tpause' : 'tstart'); };
$('treset').onclick = () => act('treset');
$('tskip').onclick = () => act('tskip');
$('modes').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (m) act('tmode', { m }); };
for (const k of ['work', 'short', 'long', 'every']) $('c-' + k).addEventListener('change', () => {
  act('tcfg', { cfg: { work: $('c-work').value, short: $('c-short').value, long: $('c-long').value, every: $('c-every').value } });
});

$('chatf').onsubmit = e => { e.preventDefault(); const t = $('msg').value.trim(); if (t) { act('chat', { text: t }); $('msg').value = ''; } };

addEventListener('keydown', e => {
  if (e.code !== 'Space' || /INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) return;
  e.preventDefault(); askNotify(); act(T.running ? 'tpause' : 'tstart');
});

setInterval(() => {
  if (role !== 'guest' && T.running && remainNow() <= 0) { phaseEnd(); commit(); }
  else renderTimer();
}, 250);

const m = location.hash.match(/room=([A-Za-z0-9]{4,6})/);
if (m) { $('code').value = m[1].toUpperCase(); toast('Тебя пригласили в комнату ' + m[1].toUpperCase() + ' — впиши имя и нажми «Войти»'); $('join').focus(); }

if (location.protocol === 'file:') toast('YouTube не играет из открытого с диска файла — выложи страницу в интернет (см. инструкцию)');

render();
if (curItem()) loadCurrent(false, 0);
