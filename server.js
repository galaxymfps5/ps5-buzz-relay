const http = require('http');
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
let mask = [0, 0, 0, 0];
let slots = [{ name: '', id: '', seen: 0 }, { name: '', id: '', seen: 0 }, { name: '', id: '', seen: 0 }, { name: '', id: '', seen: 0 }];
const B = { BUZZ: 0x2800, BLUE: 0x4010, ORANGE: 0x8020, GREEN: 0x1040, YELLOW: 0x0480, UP: 0x0010, DOWN: 0x0040, START: 0x4008 };

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/' || u.pathname === '/buzz') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  if (u.pathname === '/api/buzz') {
    const p = +u.searchParams.get('p'), b = u.searchParams.get('b'), s = +u.searchParams.get('s');
    if (p >= 0 && p < 4 && B[b]) mask[p] = s ? (mask[p] | B[b]) : (mask[p] & ~B[b]);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end('{"ok":true}');
  }
  if (u.pathname === '/api/buzz-slots') {
    const now = Date.now(), act = u.searchParams.get('act'), p = +u.searchParams.get('p'), id = u.searchParams.get('id') || '';
    const name = (u.searchParams.get('name') || '').trim().slice(0, 14);
    slots.forEach((sl, i) => { if (sl.id && now - sl.seen > 25000) slots[i] = { name: '', id: '', seen: 0 }; });
    if (act === 'claim' && p >= 0 && p < 4 && id && (!slots[p].id || slots[p].id === id)) {
      slots.forEach((sl, i) => { if (i !== p && sl.id === id) slots[i] = { name: '', id: '', seen: 0 }; });
      slots[p] = { name: name || `Player ${p + 1}`, id, seen: now };
    } else if (act === 'leave' && id) {
      slots.forEach((sl, i) => { if (sl.id === id) slots[i] = { name: '', id: '', seen: 0 }; });
    } else if (id) {
      slots.forEach(sl => { if (sl.id === id) sl.seen = now; });
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ slots: slots.map(({ name, id }) => ({ name, id })) }));
  }
  if (u.pathname === '/api/ps5-poll') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end(mask.join(','));
  }
  res.writeHead(404); res.end();
}).listen(process.env.PORT || 3000);
