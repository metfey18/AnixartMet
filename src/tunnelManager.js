const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Readable } = require('node:stream');

const CLOUDFLARED_URLS = {
  win32: {
    x64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe',
    ia32: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-386.exe',
  },
  linux: {
    x64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64',
    arm64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64',
  },
  darwin: {
    x64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-amd64.tgz',
    arm64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz',
  },
};

function findInPath(binName) {
  const pathEnv = process.env.PATH || '';
  const parts = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of parts) {
    const candidate = path.join(dir, binName);
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

class TunnelManager {
  constructor(binDir, onStatus) {
    this.binDir = binDir;
    this.onStatus = onStatus;
    this.proc = null;
    this.publicUrl = '';
    this.status = 'idle'; // 'idle' | 'downloading' | 'starting' | 'ready' | 'error'
    this.error = null;
    this.progress = null;
    this.aborted = false;
  }

  emitStatus() {
    if (typeof this.onStatus === 'function') {
      this.onStatus({
        status: this.status,
        url: this.publicUrl,
        error: this.error,
        progress: this.progress,
      });
    }
  }

  getBinaryPath() {
    const binName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
    const managed = path.join(this.binDir, binName);
    if (fs.existsSync(managed)) return managed;
    return findInPath(binName);
  }

  async ensureBinary() {
    const existing = this.getBinaryPath();
    if (existing) return existing;

    const url = CLOUDFLARED_URLS[process.platform]?.[process.arch];
    if (!url || url.endsWith('.tgz')) {
      throw new Error('Автозагрузка cloudflared не поддерживается для этой ОС. Установите cloudflared вручную.');
    }

    fs.mkdirSync(this.binDir, { recursive: true });
    const binName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
    const destPath = path.join(this.binDir, binName);
    const tmpPath = destPath + '.download';

    this.status = 'downloading';
    this.progress = 0;
    this.error = null;
    this.emitStatus();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      const response = await fetch(url, { redirect: 'follow', signal: controller.signal });
      if (!response.ok || !response.body) {
        throw new Error(`Не удалось скачать cloudflared (HTTP ${response.status})`);
      }

      const total = Number(response.headers.get('content-length')) || 0;
      let downloaded = 0;
      let lastPct = -1;

      const fileStream = fs.createWriteStream(tmpPath);
      const nodeStream = Readable.fromWeb(response.body);

      await new Promise((resolve, reject) => {
        nodeStream.on('data', (chunk) => {
          if (this.aborted) {
            controller.abort();
            fileStream.destroy();
            reject(new Error('Загрузка отменена'));
            return;
          }
          downloaded += chunk.length;
          if (total > 0) {
            const pct = Math.min(100, Math.floor((downloaded / total) * 100));
            if (pct !== lastPct && (pct % 5 === 0 || pct === 100)) {
              lastPct = pct;
              this.progress = pct;
              this.emitStatus();
            }
          }
        });
        nodeStream.on('error', reject);
        fileStream.on('error', reject);
        fileStream.on('finish', resolve);
        nodeStream.pipe(fileStream);
      });

      const stat = fs.statSync(tmpPath);
      if (stat.size < 5 * 1024 * 1024) {
        throw new Error('Скачанный файл cloudflared повреждён');
      }

      fs.renameSync(tmpPath, destPath);
      if (process.platform !== 'win32') {
        try { fs.chmodSync(destPath, 0o755); } catch {}
      }
      return destPath;
    } catch (err) {
      try { if (fs.existsSync(tmpPath)) fs.rmSync(tmpPath, { force: true }); } catch {}
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  async start(localPort) {
    this.stop(false);
    this.aborted = false;
    this.error = null;
    this.publicUrl = '';
    this.progress = null;

    let binary;
    try {
      binary = await this.ensureBinary();
    } catch (err) {
      if (this.aborted) return null;
      this.status = 'error';
      this.error = err?.message || 'Не удалось подготовить cloudflared';
      this.emitStatus();
      throw new Error(this.error);
    }

    if (this.aborted) return null;

    this.status = 'starting';
    this.progress = null;
    this.emitStatus();

    return new Promise((resolve, reject) => {
      let settled = false;
      const args = [
        'tunnel',
        '--no-autoupdate',
        '--url',
        `http://127.0.0.1:${localPort}`,
      ];

      let proc;
      try {
        proc = spawn(binary, args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err) {
        this.status = 'error';
        this.error = `Не удалось запустить cloudflared: ${err?.message || 'ошибка'}`;
        this.emitStatus();
        reject(new Error(this.error));
        return;
      }

      this.proc = proc;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.stop(false);
        this.status = 'error';
        this.error = 'Время ожидания туннеля истекло (проверьте интернет или доступ к trycloudflare.com)';
        this.emitStatus();
        reject(new Error(this.error));
      }, 28000);

      const urlRegex = /https:\/\/([a-z0-9-]+\.trycloudflare\.com)/i;
      const handleOutput = (chunk) => {
        const text = chunk.toString('utf8');
        const match = text.match(urlRegex);
        if (match && !settled) {
          settled = true;
          clearTimeout(timer);
          this.publicUrl = `wss://${match[1]}`;
          this.status = 'ready';
          this.error = null;
          this.emitStatus();
          resolve(this.publicUrl);
        }
      };

      proc.stdout?.on('data', handleOutput);
      proc.stderr?.on('data', handleOutput);

      proc.on('error', (err) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          this.proc = null;
          this.status = 'error';
          this.error = `Ошибка cloudflared: ${err?.message || 'сбой'}`;
          this.emitStatus();
          reject(new Error(this.error));
        }
      });

      proc.on('exit', (code) => {
        clearTimeout(timer);
        const wasCurrent = this.proc === proc;
        if (wasCurrent) this.proc = null;
        if (!settled) {
          settled = true;
          if (!this.aborted) {
            this.status = 'error';
            this.error = `cloudflared завершился (код ${code ?? 'неизвестно'})`;
            this.emitStatus();
            reject(new Error(this.error));
          } else {
            resolve(null);
          }
        } else if (wasCurrent && !this.aborted && this.status === 'ready') {
          this.publicUrl = '';
          this.status = 'error';
          this.error = 'Временный туннель закрылся';
          this.emitStatus();
        }
      });
    });
  }

  stop(emit = true) {
    this.aborted = true;
    const proc = this.proc;
    this.proc = null;
    this.publicUrl = '';
    this.progress = null;
    if (proc) {
      try {
        proc.kill();
      } catch {
        // ignore
      }
    }
    this.status = 'idle';
    this.error = null;
    if (emit) this.emitStatus();
  }

  dispose() {
    this.stop(false);
  }
}

module.exports = { TunnelManager };
