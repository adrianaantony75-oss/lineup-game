// Network layer: Trystero (real P2P over public Nostr relays) or BroadcastChannel (?net=local, for same-browser testing).
import { joinRoom } from 'trystero';

export const APP_ID = 'adrianaantony75-oss/lineup-payasam-thief-v1';

export async function connect(code, log) {
  const params = new URLSearchParams(location.search);
  if (params.get('net') === 'local') return localNet(code, log);
  const room = joinRoom({ appId: APP_ID, identity: 'none', maxUsers: 8 }, 'lineup-' + code);
  const msg = room.makeAction('m');
  const self = await room.getSelf();
  const h = { msg: [], join: [], leave: [], err: [] };
  msg.onMessage((data, ctx) => { log && log('in', ctx.peerId, data); h.msg.forEach(f => f(data, ctx.peerId)); });
  room.onPeerJoin(({ peerId }) => h.join.forEach(f => f(peerId)));
  room.onPeerLeave(({ peerId }) => h.leave.forEach(f => f(peerId)));
  room.onError(e => h.err.forEach(f => f(e)));
  return {
    id: self.peerId,
    send(data, target) { log && log('out', target || '*', data); return msg.send(data, target ? { target } : undefined).catch(() => {}); },
    on(type, f) { h[type].push(f); },
    peers: () => Object.keys(room.getPeers()),
    ping: id => room.ping(id).catch(() => null),
    leave: () => room.leave(),
  };
}

function localNet(code, log) {
  const id = 'L' + Math.random().toString(36).slice(2, 9);
  const bc = new BroadcastChannel('lineup-' + code);
  const h = { msg: [], join: [], leave: [], err: [] };
  const known = new Map();
  const seen = pid => { const was = known.has(pid); known.set(pid, Date.now()); if (!was) h.join.forEach(f => f(pid)); };
  bc.onmessage = ({ data: m }) => {
    if (m.from === id) return;
    if (m.k === 'hb') { seen(m.from); return; }
    if (m.k === 'bye') { if (known.delete(m.from)) h.leave.forEach(f => f(m.from)); return; }
    if (m.to && m.to !== id) return;
    seen(m.from);
    log && log('in', m.from, m.d);
    h.msg.forEach(f => f(m.d, m.from));
  };
  const hb = () => bc.postMessage({ k: 'hb', from: id });
  hb(); setInterval(() => {
    hb(); const now = Date.now();
    for (const [p, t] of known) if (now - t > 5000) { known.delete(p); h.leave.forEach(f => f(p)); }
  }, 1000);
  addEventListener('pagehide', () => bc.postMessage({ k: 'bye', from: id }));
  return Promise.resolve({
    id,
    send(d, to) { log && log('out', to || '*', d); bc.postMessage({ k: 'm', from: id, to: to || null, d }); return Promise.resolve(); },
    on(type, f) { h[type].push(f); },
    peers: () => [...known.keys()],
    ping: () => Promise.resolve(1),
    leave: () => bc.postMessage({ k: 'bye', from: id }),
  });
}
