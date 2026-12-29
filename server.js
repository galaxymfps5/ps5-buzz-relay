const http = require('http');
const fs = require('fs');

const HOST_KEY = '2026';
const html = fs.readFileSync('index.html', 'utf8');
let heldMask = [0, 0, 0, 0];
let pendingMask = [0, 0, 0, 0];
let pendingUntil = [0, 0, 0, 0];
let pulseMask = [0, 0, 0, 0];
let pulseUntil = [
  { BUZZ: 0, BLUE: 0, ORANGE: 0, GREEN: 0, YELLOW: 0, UP: 0, DOWN: 0, START: 0 },
  { BUZZ: 0, BLUE: 0, ORANGE: 0, GREEN: 0, YELLOW: 0, UP: 0, DOWN: 0, START: 0 },
  { BUZZ: 0, BLUE: 0, ORANGE: 0, GREEN: 0, YELLOW: 0, UP: 0, DOWN: 0, START: 0 },
  { BUZZ: 0, BLUE: 0, ORANGE: 0, GREEN: 0, YELLOW: 0, UP: 0, DOWN: 0, START: 0 }
];
let slots = [
  { name: '', id: '', seen: 0 },
  { name: '', id: '', seen: 0 },
  { name: '', id: '', seen: 0 },
  { name: '', id: '', seen: 0 }
];
const sseClients = new Set();

const B = {
  BUZZ: 0x2800, BLUE: 0x4010, ORANGE: 0x8020, GREEN: 0x1040,
  YELLOW: 0x0480, UP: 0x0010, DOWN: 0x0040, START: 0x4008
};

function cleanSlots(now) {
  let changed = false;
  for (let i = 0; i < 4; i++) {
    if (slots[i].id && now - slots[i].seen > 45000) {
      slots[i] = { name: '', id: '', seen: 0 };
      heldMask[i] = 0;
      pendingMask[i] = 0;
      changed = true;
    }
  }
  return changed;
}

function slotsPayload() {
  return JSON.stringify({ slots: slots.map(({ name, id }) => ({ name, id })) });
}

function broadcastSlots() {
  const data = `data: ${slotsPayload()}\n\n`;
  for (const res of sseClients) {
    try { res.write(data); } catch { sseClients.delete(res); }
  }
}

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, 'http://x');
  const now = Date.now();

  if (u.pathname === '/' || u.pathname === '/buzz') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(html);
  }

  if (u.pathname === '/api/ping') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    return res.end(String(now));
  }

  if (u.pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    cleanSlots(now);
    res.write(`data: ${slotsPayload()}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  if (u.pathname === '/api/buzz') {
    const p = +u.searchParams.get('p');
    const b = u.searchParams.get('b');
    const s = u.searchParams.get('s');
    if (p >= 0 && p < 4 && B[b]) {
      if (s === '0') {
        heldMask[p] &= ~B[b];
      } else {
        heldMask[p] |= B[b];
        if (now > pendingUntil[p]) pendingMask[p] = 0;
        pendingMask[p] |= B[b];
        pendingUntil[p] = now + 1500;
        pulseMask[p] |= B[b];
        pulseUntil[p][b] = now + 140;
      }
    }
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    return res.end('1');
  }

  if (u.pathname === '/api/buzz-slots') {
    let changed = cleanSlots(now);
    const act = u.searchParams.get('act') || '';
    const p = +u.searchParams.get('p');
    const id = (u.searchParams.get('id') || '').slice(0, 32);
    const name = (u.searchParams.get('name') || '').trim().slice(0, 14);
    const key = u.searchParams.get('key') || '';

    if (act === 'reset' && key === HOST_KEY) {
      for (let i = 0; i < 4; i++) { slots[i] = { name: '', id: '', seen: 0 }; heldMask[i] = 0; pendingMask[i] = 0; }
      changed = true;
    } else if (act === 'claim' && p >= 0 && p < 4 && id) {
      if (!slots[p].id || slots[p].id === id) {
        for (let i = 0; i < 4; i++) {
          if (i !== p && slots[i].id === id) slots[i] = { name: '', id: '', seen: 0 };
        }
        slots[p] = { name: name || `Player ${p + 1}`, id, seen: now };
        changed = true;
      }
    } else if (act === 'leave' && id) {
      for (let i = 0; i < 4; i++) {
        if (slots[i].id === id) { slots[i] = { name: '', id: '', seen: 0 }; heldMask[i] = 0; pendingMask[i] = 0; changed = true; }
      }
    } else if (id) {
      for (let i = 0; i < 4; i++) {
        if (slots[i].id === id) slots[i].seen = now;
      }
    }

    if (changed) broadcastSlots();
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(slotsPayload());
  }

  if (u.pathname === '/api/ps5-poll') {
    const out = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      if (now > pendingUntil[i]) pendingMask[i] = 0;
      let activePulse = 0;
      for (const k in B) {
        if (now < pulseUntil[i][k]) activePulse |= B[k];
      }
      pulseMask[i] = activePulse;
      out[i] = heldMask[i] | pendingMask[i] | pulseMask[i];
      pendingMask[i] = 0;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    return res.end(out.join(','));
  }

  res.writeHead(404); res.end();
}).listen(process.env.PORT || 3000);

setInterval(() => { if (cleanSlots(Date.now())) broadcastSlots(); }, 5000);
