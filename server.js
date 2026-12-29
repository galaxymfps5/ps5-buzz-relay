const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('ws');

const html = fs.readFileSync('index.html', 'utf8');
let mask = [0, 0, 0, 0];
let holdUntil = [0, 0, 0, 0];
let slots = [
  { name: '', id: '', seen: 0 },
  { name: '', id: '', seen: 0 },
  { name: '', id: '', seen: 0 },
  { name: '', id: '', seen: 0 }
];
const B = {
  BUZZ: 0x2800, BLUE: 0x4010, ORANGE: 0x8020, GREEN: 0x1040,
  YELLOW: 0x0480, UP: 0x0010, DOWN: 0x0040, START: 0x4008
};

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, 'http://x');

  if (u.pathname === '/' || u.pathname === '/buzz') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  if (u.pathname === '/api/ps5-poll') {
    const now = Date.now();
    for (let i = 0; i < 4; i++) if (mask[i] && now > holdUntil[i]) mask[i] = 0;
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end(mask.join(','));
  }
  res.writeHead(404); res.end();
});

const wss = new WebSocketServer({ server });

function broadcastSlots() {
  const now = Date.now();
  slots.forEach((sl, i) => {
    if (sl.id && now - sl.seen > 30000) slots[i] = { name: '', id: '', seen: 0 };
  });
  const payload = JSON.stringify({
    type: 'slots',
    slots: slots.map(({ name, id }) => ({ name, id }))
  });
  wss.clients.forEach(c => { if (c.readyState === 1) c.send(payload); });
}

wss.on('connection', ws => {
  ws.send(JSON.stringify({ type: 'slots', slots: slots.map(({ name, id }) => ({ name, id })) }));

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const now = Date.now();

    if (msg.type === 'tap') {
      const p = +msg.p;
      if (p >= 0 && p < 4 && B[msg.b]) {
        mask[p] |= B[msg.b];
        holdUntil[p] = now + 130;
      }
      return;
    }

    const id = String(msg.id || '').slice(0, 32);
    if (!id) return;
    ws.cid = id;

    if (msg.type === 'claim') {
      const p = +msg.p;
      const name = String(msg.name || '').trim().slice(0, 14);
      if (p >= 0 && p < 4 && (!slots[p].id || slots[p].id === id)) {
        slots.forEach((sl, i) => { if (i !== p && sl.id === id) slots[i] = { name: '', id: '', seen: 0 }; });
        slots[p] = { name: name || `Player ${p + 1}`, id, seen: now };
        broadcastSlots();
      }
    } else if (msg.type === 'leave') {
      slots.forEach((sl, i) => { if (sl.id === id) slots[i] = { name: '', id: '', seen: 0 }; });
      broadcastSlots();
    } else if (msg.type === 'ping') {
      slots.forEach(sl => { if (sl.id === id) sl.seen = now; });
    }
  });

  ws.on('close', () => {
    if (!ws.cid) return;
    let changed = false;
    slots.forEach((sl, i) => {
      if (sl.id === ws.cid) { slots[i] = { name: '', id: '', seen: 0 }; changed = true; }
    });
    if (changed) broadcastSlots();
  });
});

setInterval(broadcastSlots, 10000);
server.listen(process.env.PORT || 3000);
