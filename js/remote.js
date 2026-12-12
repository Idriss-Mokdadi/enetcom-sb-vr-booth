// PC remote for the booth. The booth (on the headset) and the PC control page
// talk through ntfy.sh, a public message relay, on two topics that only the
// booth and the control page know: <topic> carries commands (PC -> booth) and
// <topic>-state carries the booth's status (booth -> PC). The topic is the
// secret: anyone who knows it can control the booth, so keep it private.
// Nothing runs unless the booth page is opened with ?ctl=<topic> (kept in localStorage).

const HOST = 'https://ntfy.sh';
const TOPIC_RE = /^[A-Za-z0-9_-]{16,64}$/;
const STATE_EVERY_MS = 10000;

export function remoteTopic() {
  const q = new URLSearchParams(location.search).get('ctl');
  if (q && TOPIC_RE.test(q)) localStorage.setItem('booth.ctl', q);
  const t = q || localStorage.getItem('booth.ctl');
  return t && TOPIC_RE.test(t) ? t : null;
}

export function startRemote({ topic, onCommand, getState }) {
  const cmds = new EventSource(`${HOST}/${topic}/sse`);
  cmds.onmessage = (e) => {
    let wrap;
    try {
      wrap = JSON.parse(e.data);
      if (wrap.event !== 'message') return;
      onCommand(JSON.parse(wrap.message));
    } catch (err) {
      console.warn('[remote] bad command', err);
    }
  };

  const publish = () => {
    const body = JSON.stringify({ ...getState(), at: Date.now() });
    fetch(`${HOST}/${topic}-state`, { method: 'POST', body }).catch(() => {});
  };
  setInterval(publish, STATE_EVERY_MS);
  return { publish };
}
