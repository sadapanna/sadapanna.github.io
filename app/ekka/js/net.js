/* Ekka — transport. Interchangeable back ends:
   - Game server (online games): one WebSocket per player to backend/ekka.
   - PeerJS (WebRTC data channels): devices talk to each other directly; a public
     broker is only used to introduce them by room code.
   - BroadcastChannel (?local=1): tabs of one browser, used for testing.
   Both give the same tiny API:
     Net.host(code, {onOpen, onConn(conn), onError(type)})  -> {close()}
     Net.join(code, {onOpen(conn), onError(type)})          -> {close()}
     Net.joinOnline(code | null, {onOpen(conn), onError(type)}): null opens a new room
     conn: {send(obj), close(), onData, onClose}                                  */
(function (root) {
  'use strict';

  const PREFIX = 'sadapanna-ekka-';
  const LOCAL = /[?&]local=1/.test(location.search);

  /* ---------- game server ---------- */
  // Address of the deployed backend/ekka worker. Empty = online games are hidden.
  const LIVE_SERVER = 'wss://ekka.ekka-server.workers.dev';
  const SERVER = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'ws://' + location.hostname + ':8787' : LIVE_SERVER;

  function joinOnline(code, h) {
    let ws = null, up = false, done = false;
    const conn = {
      onData: null, onClose: null, closed: false,
      send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
      close() { conn.closed = true; try { ws.close(); } catch (e) { /* noop */ } },
    };
    const fail = (type) => { if (done || up) return; done = true; clearTimeout(timer); conn.close(); h.onError && h.onError(type); };
    const timer = setTimeout(() => fail('offline'), 9000);
    const gone = () => {
      if (!up) { fail('offline'); return; }
      if (conn.closed) return;
      conn.closed = true;
      if (conn.onClose) conn.onClose();
    };
    try { ws = new WebSocket(SERVER + '/ws?' + (code ? 'room=' + code : 'new=1')); } catch (e) { setTimeout(() => fail('offline'), 0); return { close() { done = true; clearTimeout(timer); } }; }
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (x) { return; }
      if (up) { if (conn.onData) conn.onData(m); return; }
      if (m.t === 'hi') { if (done) return; up = true; clearTimeout(timer); h.onOpen(conn); }
      else if (m.t === 'bye') fail(m.why);
    };
    ws.onclose = gone;
    ws.onerror = gone;
    return { close() { done = true; clearTimeout(timer); conn.close(); } };
  }

  /* ---------- PeerJS ---------- */
  function wrapPeerConn(dc) {
    const conn = {
      onData: null, onClose: null, closed: false,
      send(obj) { if (dc.open) { try { dc.send(obj); } catch (e) { /* closing */ } } },
      close() { conn.closed = true; try { dc.close(); } catch (e) { /* noop */ } },
    };
    const shut = () => {
      if (conn.closed) return;
      conn.closed = true;
      if (conn.onClose) conn.onClose();
    };
    dc.on('data', (d) => { if (conn.onData) conn.onData(d); });
    dc.on('close', shut);
    dc.on('error', shut);
    // 'close' is unreliable when a phone drops off wifi — watch ICE too
    dc.on('iceStateChanged', (st) => { if (st === 'failed' || st === 'closed' || st === 'disconnected') shut(); });
    return conn;
  }

  function peerHost(code, h) {
    const peer = new Peer(PREFIX + code, { debug: 0 });
    let closed = false;
    peer.on('open', () => h.onOpen && h.onOpen());
    peer.on('connection', (dc) => {
      dc.on('open', () => h.onConn(wrapPeerConn(dc)));
    });
    peer.on('disconnected', () => { if (!closed) setTimeout(() => { if (!closed && !peer.destroyed) peer.reconnect(); }, 1500); });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') h.onError && h.onError('taken');
      else if (err.type === 'peer-unavailable') { /* a guest vanished mid-handshake */ }
      else if (!peer.open) h.onError && h.onError('network');
    });
    return { close() { closed = true; peer.destroy(); } };
  }

  function peerJoin(code, h) {
    const peer = new Peer({ debug: 0 });
    let done = false;
    const failOnce = (type) => { if (!done) { done = true; h.onError && h.onError(type); peer.destroy(); } };
    const timer = setTimeout(() => failOnce('timeout'), 12000);
    peer.on('open', () => {
      const dc = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      dc.on('open', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const conn = wrapPeerConn(dc);
        const close0 = conn.close;
        conn.close = () => { close0(); peer.destroy(); };
        h.onOpen(conn);
      });
    });
    peer.on('error', (err) => {
      clearTimeout(timer);
      failOnce(err.type === 'peer-unavailable' ? 'notfound' : 'network');
    });
    return { close() { done = true; clearTimeout(timer); peer.destroy(); } };
  }

  /* ---------- BroadcastChannel (same browser, for tests) ---------- */
  function bcHost(code, h) {
    const ch = new BroadcastChannel(PREFIX + code);
    const conns = {};
    ch.onmessage = (e) => {
      const m = e.data;
      if (m.to !== 'host') return;
      if (m.k === 'open') {
        const conn = {
          onData: null, onClose: null,
          send(obj) { ch.postMessage({ to: m.from, k: 'data', d: obj }); },
          close() { ch.postMessage({ to: m.from, k: 'close' }); delete conns[m.from]; },
        };
        conns[m.from] = conn;
        ch.postMessage({ to: m.from, k: 'ack' });
        h.onConn(conn);
      } else if (m.k === 'data') {
        const c = conns[m.from];
        if (c && c.onData) c.onData(m.d);
      } else if (m.k === 'close') {
        const c = conns[m.from];
        delete conns[m.from];
        if (c && c.onClose) c.onClose();
      }
    };
    setTimeout(() => h.onOpen && h.onOpen(), 0);
    return {
      close() {
        for (const id in conns) ch.postMessage({ to: id, k: 'close' });
        ch.close();
      },
    };
  }

  function bcJoin(code, h) {
    const ch = new BroadcastChannel(PREFIX + code);
    const me = 'g' + Math.random().toString(36).slice(2, 9);
    let open = false;
    const conn = {
      onData: null, onClose: null,
      send(obj) { try { ch.postMessage({ to: 'host', from: me, k: 'data', d: obj }); } catch (e) { /* closed */ } },
      close() { try { ch.postMessage({ to: 'host', from: me, k: 'close' }); ch.close(); } catch (e) { /* closed */ } },
    };
    ch.onmessage = (e) => {
      const m = e.data;
      if (m.to !== me) return;
      if (m.k === 'ack') { open = true; h.onOpen(conn); }
      else if (m.k === 'data') { if (conn.onData) conn.onData(m.d); }
      else if (m.k === 'close') { if (conn.onClose) conn.onClose(); }
    };
    ch.postMessage({ to: 'host', from: me, k: 'open' });
    const timer = setTimeout(() => { if (!open) { ch.close(); h.onError && h.onError('notfound'); } }, 1200);
    addEventListener('pagehide', () => { try { conn.close(); } catch (e) { /* noop */ } });
    return { close() { clearTimeout(timer); try { ch.close(); } catch (e) { /* noop */ } } };
  }

  root.EkkaNet = {
    local: LOCAL,
    online: !!SERVER,
    joinOnline,
    host: LOCAL ? bcHost : peerHost,
    join: LOCAL ? bcJoin : peerJoin,
  };
})(self);
