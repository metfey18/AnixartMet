const { app, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const GITHUB_REPO = 'metfey18/AnixartMet';
const CURRENT_BUILD_NUMBER = 34;
const CURRENT_VERSION_LABEL = '0.0.1-beta.8 (AnixartMet r34)';

function parseBuildNumber(tag) {
  if (typeof tag !== 'string') return 0;
  const match = /-met(\d+)/i.exec(tag);
  return match ? Number(match[1]) : 0;
}

async function checkForUpdates() {
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`, {
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Cache-Control': 'no-cache',
        'User-Agent': `AnixartMet/${CURRENT_BUILD_NUMBER}`,
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        currentBuild: CURRENT_BUILD_NUMBER,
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
        return {
          release: r,
          asset,
          build: parseBuildNumber(String(r.tag_name || '')),
        };
      })
      .filter((item) => item.build > 0 && item.asset?.browser_download_url)
      .sort((a, b) => b.build - a.build);

    const best = candidates[0];
    if (!best) {
      return {
        ok: true,
        hasUpdate: false,
        currentBuild: CURRENT_BUILD_NUMBER,
        currentVersion: CURRENT_VERSION_LABEL,
      };
    }

    const { release, asset, build: latestBuild } = best;
    const latestTag = String(release.tag_name || '');
    const hasUpdate = latestBuild > CURRENT_BUILD_NUMBER;
    return {
      ok: true,
      hasUpdate,
      currentBuild: CURRENT_BUILD_NUMBER,
      currentVersion: CURRENT_VERSION_LABEL,
      latestTag,
      latestBuild,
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
      currentBuild: CURRENT_BUILD_NUMBER,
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
  try {
    const res = await fetch(parsed.href, {
      redirect: 'follow',
      signal: AbortSignal.timeout(180000),
      headers: { 'User-Agent': `AnixartMet/${CURRENT_BUILD_NUMBER}` },
    });
    if (!res.ok || !res.body) {
      return { ok: false, error: `Ошибка загрузки (HTTP ${res.status})` };
    }

    const total = Number(res.headers.get('content-length') || 0);
    let received = 0;
    const tmpStream = fs.createWriteStream(targetPath);
    const reader = res.body.getReader();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        tmpStream.write(Buffer.from(value));
        received += value.length;
        if (typeof onProgress === 'function') {
          onProgress({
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

    const stat = fs.statSync(targetPath);
    if (stat.size < 10 * 1024 * 1024) {
      fs.rmSync(targetPath, { force: true });
      return { ok: false, error: 'Скачанный файл повреждён' };
    }

    const child = spawn(targetPath, [], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();

    setTimeout(() => {
      app.quit();
    }, 500);

    return { ok: true, path: targetPath };
  } catch (err) {
    try { if (fs.existsSync(targetPath)) fs.rmSync(targetPath, { force: true }); } catch {}
    return { ok: false, error: err?.message || 'Ошибка при загрузке обновления' };
  }
}

function openReleasesPage() {
  return shell.openExternal(`https://github.com/${GITHUB_REPO}/releases/latest`);
}

module.exports = {
  GITHUB_REPO,
  CURRENT_BUILD_NUMBER,
  CURRENT_VERSION_LABEL,
  checkForUpdates,
  downloadAndInstallUpdate,
  openReleasesPage,
};
