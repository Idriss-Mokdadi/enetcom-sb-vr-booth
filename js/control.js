// PC control page for the booth. Talks to the booth through ntfy.sh (see js/remote.js).
const HOST = 'https://ntfy.sh';
const TOPIC_RE = /^[A-Za-z0-9_-]{16,64}$/;
const $ = (id) => document.getElementById(id);

let topic = null;
let stateSource = null;
let last = null;

function makeTopic() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const random = btoa(String.fromCharCode(...bytes)).replace(/[^A-Za-z0-9]/g, '').slice(0, 28);
  return `enetcom-${random}`;
}

function boothLink(t) {
  const base = location.href.split('?')[0].replace(/control\.html$/, '');
  return `${base}?ctl=${t}`;
}

function render() {
  const dot = $('dot');
  const text = $('booth-state');
  if (!last) {
    dot.classList.remove('on');
    text.textContent = topic ? 'Waiting for the booth to report…' : 'Not connected';
    return;
  }
  const age = Math.round((Date.now() - last.at) / 1000);
  const online = age < 30;
  dot.classList.toggle('on', online);
  const intro = { waiting: 'waiting at the start logo', playing: 'intro playing', done: 'presentation running' }[last.intro] || last.intro;
  text.textContent = online
    ? `Booth online · ${intro} · theme ${last.theme} · gaze test ${last.gaze ? 'on' : 'off'}${last.vr ? ' · in VR' : ''}`
    : `Booth offline (last seen ${age} s ago)`;
  document.querySelectorAll('[data-theme]').forEach((b) => b.classList.toggle('on', b.dataset.theme === last.theme));
  document.querySelectorAll('[data-gaze]').forEach((b) => b.classList.toggle('on', (b.dataset.gaze === 'true') === !!last.gaze));
}

function connect(t) {
  topic = t;
  localStorage.setItem('ctl.topic', t);
  $('topic').value = t;
  $('booth-link').textContent = boothLink(t);
  last = null;
  if (stateSource) stateSource.close();
  stateSource = new EventSource(`${HOST}/${t}-state/sse?since=1h`);
  stateSource.onmessage = (e) => {
    try {
      const wrap = JSON.parse(e.data);
      if (wrap.event !== 'message') return;
      last = JSON.parse(wrap.message);
      render();
    } catch (err) {
      console.warn('bad state', err);
    }
  };
  render();
}

async function send(cmd, arg) {
  if (!topic) {
    $('sent').textContent = 'Connect a topic first.';
    return;
  }
  const label = arg === undefined ? cmd : `${cmd} ${arg}`;
  try {
    const r = await fetch(`${HOST}/${topic}`, { method: 'POST', body: JSON.stringify({ cmd, arg }) });
    $('sent').textContent = r.ok ? `Sent: ${label}` : `Not sent (${r.status}).`;
  } catch {
    $('sent').textContent = `Not sent: no connection to the relay.`;
  }
}

document.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => send(b.dataset.cmd)));
document.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => send('theme', b.dataset.theme)));
document.querySelectorAll('[data-gaze]').forEach((b) => b.addEventListener('click', () => send('gaze', b.dataset.gaze === 'true')));

$('connect').addEventListener('click', () => {
  const t = $('topic').value.trim();
  if (!TOPIC_RE.test(t)) {
    $('sent').textContent = 'That topic looks wrong (letters, digits, - and _ only).';
    return;
  }
  connect(t);
});
$('new-topic').addEventListener('click', () => connect(makeTopic()));

const saved = new URLSearchParams(location.search).get('ctl') || localStorage.getItem('ctl.topic');
if (saved && TOPIC_RE.test(saved)) connect(saved);
setInterval(render, 1000);
