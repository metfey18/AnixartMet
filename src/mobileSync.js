const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { getLocalAddresses } = require('./watchTogether');

const DEFAULT_MOBILE_PORT = 48124;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MOBILE_HTML = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" />
<title>AnixartMet · Тайминги</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #121212; color: #eae7e2; padding: 14px 14px 40px;
  }
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
  h1 { font-size: 19px; margin: 0; }
  .pill { font-size: 11px; padding: 3px 9px; border-radius: 99px; background: rgba(82,182,40,.2); color: #8cf06c; font-weight: 700; }
  .search {
    width: 100%; height: 40px; border-radius: 10px; border: 1px solid #2e2a2a;
    background: #1a1919; color: #fff; padding: 0 12px; font-size: 14px; margin-bottom: 12px;
  }
  .hint { font-size: 12px; color: #9c958c; margin-bottom: 12px; line-height: 1.4; }
  .list { display: flex; flex-direction: column; gap: 10px; }
  .card {
    background: #1a1919; border: 1px solid #2c2828; border-radius: 12px; padding: 12px;
    display: flex; flex-direction: column; gap: 8px;
  }
  .title { font-size: 15px; font-weight: 700; }
  .meta { font-size: 12px; color: #ada69c; display: flex; justify-content: space-between; gap: 8px; }
  .bar-bg { height: 5px; background: #2c2828; border-radius: 99px; overflow: hidden; }
  .bar { height: 100%; background: #cc2e56; border-radius: 99px; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  button, a.btn {
    border: 0; border-radius: 8px; padding: 7px 11px; font-size: 12px; font-weight: 600;
    background: #2b2929; color: #fff; text-decoration: none; cursor: pointer;
  }
  button.primary, a.primary { background: #cc2e56; }
  button.danger { background: rgba(190,20,20,.25); color: #ff9c9c; margin-left: auto; }
  .time-input {
    width: 74px; height: 30px; border-radius: 7px; border: 1px solid #353131;
    background: #121212; color: #fff; text-align: center; font-size: 13px; font-weight: 700;
  }
  .empty { text-align: center; color: #8c857d; padding: 36px 12px; font-size: 14px; }
</style>
</head>
<body>
  <header>
    <h1>AnixartMet · Тайминги</h1>
    <span class="pill" id="status">Синхронизация...</span>
  </header>
  <div class="hint">
    Изменения здесь сразу синхронизируются с ПК (AnixartMet). Нажмите на время, если досмотрели серию на телефоне и хотите продолжить на ПК с нужной секунды.
  </div>
  <input id="q" class="search" type="search" placeholder="Поиск по аниме..." />
  <div id="list" class="list"></div>
<script>
  let all = [];
  const qEl = document.getElementById('q');
  const listEl = document.getElementById('list');
  const statusEl = document.getElementById('status');

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = n => n < 10 ? '0' + n : '' + n;
    return h > 0 ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
  }
  function parseClock(str) {
    const parts = String(str || '').trim().split(':').map(Number);
    if (parts.some(n => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 1) return Math.floor(parts[0]);
    if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    return null;
  }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  async function load() {
    try {
      const r = await fetch('/api/positions', { cache: 'no-store' });
      const data = await r.json();
      all = Object.entries(data.positions || {}).map(([key, v]) => ({ key, ...v }));
      all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      statusEl.textContent = 'Онлайн · ' + all.length;
      render();
    } catch {
      statusEl.textContent = 'Нет связи';
    }
  }

  async function updateTime(key, newSec) {
    if (newSec == null || newSec < 0) return;
    await fetch('/api/positions/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, currentTime: newSec })
    });
    await load();
  }

  async function removeEntry(key) {
    await fetch('/api/positions/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key })
    });
    await load();
  }

  function render() {
    const q = qEl.value.trim().toLowerCase();
    const filtered = q ? all.filter(x => (x.releaseTitle || '').toLowerCase().includes(q) || (x.episodeName || '').toLowerCase().includes(q)) : all;
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">Пока нет сохранённых таймингов.</div>';
      return;
    }
    listEl.innerHTML = filtered.map(item => {
      const pct = item.duration > 0 ? Math.min(100, Math.round((item.currentTime / item.duration) * 100)) : 0;
      const dateStr = item.updatedAt ? new Date(item.updatedAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      return '<div class="card">' +
        '<div class="title">' + esc(item.releaseTitle || ('Релиз #' + item.releaseId)) + '</div>' +
        '<div class="meta"><span>' + esc(item.episodeName || ('Серия ' + item.episodePosition)) + (item.dubberName ? ' · ' + esc(item.dubberName) : '') + '</span><span>' + esc(dateStr) + '</span></div>' +
        (pct > 0 ? '<div class="bar-bg"><div class="bar" style="width:' + pct + '%"></div></div>' : '') +
        '<div class="meta"><span>Остановка: <b>' + fmt(item.currentTime) + '</b>' + (item.duration > 0 ? ' / ' + fmt(item.duration) : '') + '</span><span>' + (pct > 0 ? pct + '%' : '') + '</span></div>' +
        '<div class="actions">' +
          '<input class="time-input" value="' + fmt(item.currentTime) + '" data-key="' + esc(item.key) + '" />' +
          '<button class="primary" onclick="saveInput(this)">Сохр.</button>' +
          '<button onclick="shift(\'' + esc(item.key) + '\',' + item.currentTime + ',-60)">−1м</button>' +
          '<button onclick="shift(\'' + esc(item.key) + '\',' + item.currentTime + ',60)">+1м</button>' +
          '<a class="btn" href="https://anixart.app/release/' + item.releaseId + '" target="_blank">Anixart</a>' +
          '<button class="danger" onclick="removeEntry(\'' + esc(item.key) + '\')">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  window.shift = (key, cur, delta) => updateTime(key, Math.max(0, cur + delta));
  window.saveInput = (btn) => {
    const inp = btn.parentElement.querySelector('.time-input');
    const sec = parseClock(inp.value);
    if (sec !== null) updateTime(inp.dataset.key, sec);
  };
  window.removeEntry = removeEntry;
  qEl.addEventListener('input', render);
  load();
  setInterval(load, 8000);
</script>
</body>
</html>`;

class MobileSyncServer {
  constructor(storagePath, onPositionsChanged) {
    this.storagePath = storagePath;
    this.onPositionsChanged = onPositionsChanged;
    this.server = null;
    this.port = DEFAULT_MOBILE_PORT;
    this.running = false;
  }

  readPositions() {
    try {
      if (!fs.existsSync(this.storagePath)) return {};
      const parsed = JSON.parse(fs.readFileSync(this.storagePath, 'utf8'));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  writePositions(map, notifyRenderer = false) {
    try {
      fs.mkdirSync(path.dirname(this.storagePath), { recursive: true });
      fs.writeFileSync(this.storagePath, JSON.stringify(map), 'utf8');
      if (notifyRenderer && typeof this.onPositionsChanged === 'function') {
        this.onPositionsChanged(map);
      }
    } catch {
      // ignore write errors
    }
  }

  getStatus() {
    const addrs = getLocalAddresses();
    return {
      running: this.running,
      port: this.port,
      urls: this.running ? addrs.map(a => ({ url: `http://${a.address}:${this.port}`, label: a.label })) : [],
    };
  }

  async start(port = DEFAULT_MOBILE_PORT) {
    const targetPort = Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : DEFAULT_MOBILE_PORT;
    if (this.running && this.port === targetPort) return this.getStatus();
    await this.stop();

    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (urlPath === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(MOBILE_HTML);
        return;
      }

      if (urlPath === '/api/positions' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ positions: this.readPositions() }));
        return;
      }

      if ((urlPath === '/api/positions/update' || urlPath === '/api/positions/delete') && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => {
          body += chunk;
          if (body.length > 64 * 1024) req.destroy();
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const map = this.readPositions();
            if (urlPath.endsWith('/update')) {
              const key = String(payload.key || '');
              const t = Number(payload.currentTime);
              if (Object.hasOwn(map, key) && Number.isFinite(t) && t >= 0 && t <= 86400) {
                map[key] = { ...map[key], currentTime: Math.floor(t), updatedAt: Date.now() };
                this.writePositions(map, true);
              }
            } else {
              const key = String(payload.key || '');
              if (Object.hasOwn(map, key)) {
                delete map[key];
                this.writePositions(map, true);
              }
            }
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: true }));
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false }));
          }
        });
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    });

    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(targetPort, '0.0.0.0', () => {
        server.removeListener('error', reject);
        resolve();
      });
    });

    this.server = server;
    this.port = targetPort;
    this.running = true;
    return this.getStatus();
  }

  async stop() {
    if (!this.server) {
      this.running = false;
      return this.getStatus();
    }
    const prev = this.server;
    this.server = null;
    this.running = false;
    await new Promise(resolve => {
      try {
        prev.close(() => resolve());
      } catch {
        resolve();
      }
    });
    return this.getStatus();
  }

  dispose() {
    this.stop();
  }
}

module.exports = { MobileSyncServer, DEFAULT_MOBILE_PORT, escapeHtml };
