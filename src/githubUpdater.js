const { app, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const GITHUB_REPO = 'metfey18/AnixartMet';
const CURRENT_VERSION = '1.3.17';
const CURRENT_VERSION_LABEL = `AnixartMet v${CURRENT_VERSION}`;

function parseVersionTuple(tag) {
  if (typeof tag !== 'string') return [0, 0, 0];
  const clean = tag.trim();
  const legacyMatch = /-met(\d+)/i.exec(clean);
  if (legacyMatch) return [0, 0, Number(legacyMatch[1])];
  const semverMatch = /^v?(\d+)\.(\d+)(?:\.(\d+))?/i.exec(clean);
  if (semverMatch) {
    return [Number(semverMatch[1]), Number(semverMatch[2]), Number(semverMatch[3] || 0)];
  }
  return [0, 0, 0];
}

function compareVersionTuples(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

const CURRENT_TUPLE = parseVersionTuple(CURRENT_VERSION);

async function checkForUpdates() {
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`, {
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Cache-Control': 'no-cache',
        'User-Agent': `AnixartMet/${CURRENT_VERSION}`,
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        currentVersion: CURRENT_VERSION_LABEL,
        error: `GitHub вернул HTTP ${res.status}`,
      };
    }

    const releases = await res.json();
    const candidates = (Array.isArray(releases) ? releases : [])
      .filter((r) => r && !r.draft)
      .map((r) => {
        const asset = Array.isArray(r.assets)
          ? r.assets.find((a) => /^AnixartMet-Setup.*\.exe$/i.test(String(a.name || '')))
          : null;
        const tag = String(r.tag_name || '');
        return {
          release: r,
          asset,
          tag,
          tuple: parseVersionTuple(tag),
        };
      })
      .filter((item) => compareVersionTuples(item.tuple, [0, 0, 0]) > 0 && item.asset?.browser_download_url)
      .sort((a, b) => compareVersionTuples(b.tuple, a.tuple));

    const best = candidates[0];
    if (!best) {
      return {
        ok: true,
        hasUpdate: false,
        currentVersion: CURRENT_VERSION_LABEL,
      };
    }

    const { release, asset, tag: latestTag, tuple: latestTuple } = best;
    const hasUpdate = compareVersionTuples(latestTuple, CURRENT_TUPLE) > 0;
    return {
      ok: true,
      hasUpdate,
      currentVersion: CURRENT_VERSION_LABEL,
      latestTag,
      latestBuild: latestTuple.join('.'),
      latestName: String(release.name || latestTag),
      notes: String(release.body || ''),
      releaseUrl: String(release.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`),
      downloadUrl: asset.browser_download_url,
      assetName: asset.name || 'AnixartMet-Setup.exe',
      assetSize: Number(asset.size || 0),
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion: CURRENT_VERSION_LABEL,
      error: err?.message || 'Не удалось проверить обновления',
    };
  }
}

async function downloadAndInstallUpdate(downloadUrl, onProgress) {
  let parsed;
  try {
    parsed = new URL(downloadUrl);
  } catch {
    return { ok: false, error: 'Некорректная ссылка загрузки' };
  }
  if (
    parsed.protocol !== 'https:' ||
    (!parsed.hostname.endsWith('github.com') && !parsed.hostname.endsWith('githubusercontent.com'))
  ) {
    return { ok: false, error: 'Недопустимый источник обновления' };
  }

  const targetPath = path.join(os.tmpdir(), 'AnixartMet-Setup-update.exe');
  const partPath = targetPath + '.part';
  try {
    const res = await fetch(parsed.href, {
      redirect: 'follow',
      signal: AbortSignal.timeout(180000),
      headers: { 'User-Agent': `AnixartMet/${CURRENT_VERSION}` },
    });
    if (!res.ok || !res.body) {
      return { ok: false, error: `Ошибка загрузки (HTTP ${res.status})` };
    }

    const total = Number(res.headers.get('content-length') || 0);
    let received = 0;
    const tmpStream = fs.createWriteStream(partPath);
    const reader = res.body.getReader();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        tmpStream.write(Buffer.from(value));
        received += value.length;
        if (typeof onProgress === 'function') {
          onProgress({
            stage: 'downloading',
            received,
            total,
            percent: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0,
          });
        }
      }
    }

    await new Promise((resolve, reject) => {
      tmpStream.on('finish', resolve);
      tmpStream.on('error', reject);
      tmpStream.end();
    });

    const stat = fs.statSync(partPath);
    if (stat.size < 10 * 1024 * 1024) {
      fs.rmSync(partPath, { force: true });
      return { ok: false, error: 'Скачанный файл повреждён' };
    }

    if (fs.existsSync(targetPath)) {
      fs.rmSync(targetPath, { force: true });
    }
    fs.renameSync(partPath, targetPath);

    if (typeof onProgress === 'function') {
      onProgress({
        stage: 'installing',
        received: stat.size,
        total: stat.size,
        percent: 100,
      });
    }

    // Build headless silent update args so no installer window is ever shown on auto-update
    const args = ['--silent-update', '--wait-pid', String(process.pid)];
    const currentExe = app.getPath('exe');
    const isInstalledApp = app.isPackaged && path.basename(currentExe).toLowerCase() === 'anidesk.exe';
    if (isInstalledApp) {
      const exeDir = path.dirname(currentExe);
      const isSquirrelLayout = /^app-/i.test(path.basename(exeDir));
      const installRoot = isSquirrelLayout ? path.dirname(exeDir) : exeDir;
      const stubExe = path.join(installRoot, 'anidesk.exe');
      const relaunchExe = isSquirrelLayout && fs.existsSync(stubExe) ? stubExe : currentExe;
      args.push('--target-dir', exeDir, '--install-root', installRoot, '--relaunch', relaunchExe);
    }

    const child = spawn(targetPath, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    setTimeout(() => {
      app.quit();
    }, 500);

    return { ok: true, silent: true, path: targetPath };
  } catch (err) {
    try { if (fs.existsSync(partPath)) fs.rmSync(partPath, { force: true }); } catch {}
    try { if (fs.existsSync(targetPath)) fs.rmSync(targetPath, { force: true }); } catch {}
    return { ok: false, error: err?.message || 'Ошибка при загрузке обновления' };
  }
}

function openReleasesPage() {
  return shell.openExternal(`https://github.com/${GITHUB_REPO}/releases/latest`);
}

module.exports = {
  GITHUB_REPO,
  CURRENT_VERSION,
  CURRENT_VERSION_LABEL,
  checkForUpdates,
  downloadAndInstallUpdate,
  openReleasesPage,
};
