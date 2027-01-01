const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, ClipboardItem, nativeImage, protocol, net } = require('electron')
const path = require('node:path')
const fs = require('fs');
const { pathToFileURL } = require('node:url');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      allowServiceWorkers: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
  {
    scheme: 'anixbg',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

const isSquirrelInstall = process.platform === 'win32' && app.isPackaged &&
  fs.existsSync(path.resolve(path.dirname(process.execPath), '..', 'Update.exe'));
if (isSquirrelInstall && require('electron-squirrel-startup')) return;

const { randomUUID } = require('node:crypto');
const publicDir = path.resolve(app.getAppPath(), './public');
async function loadURL(window_) {
  await window_.loadURL('app://-');
}
const rpc = require("./discordRpc");
const { Anixart, KodikParser, SibnetParser, AniLibriaParser } = require('anixartjs');
const [sdkMajor, sdkMinor, sdkPatch] = require('anixartjs/package.json').version.split('.').map(Number);
const { isBoolean, isText, isRecord, apiHosts, validArguments } = require('./anixartBridge');
const { WatchTogetherService, getLocalAddresses } = require('./watchTogether');
const { MobileSyncServer, DEFAULT_MOBILE_PORT } = require('./mobileSync');
const { TunnelManager } = require('./tunnelManager');
const githubUpdater = require('./githubUpdater');
const listImport = require('./listImport');
/**
 * @type {BrowserWindow}
 */
let mainWindow;
let anixartConnection;

const watchTogether = new WatchTogetherService((event) => {
  const contents = mainWindow?.webContents;
  if (contents && !contents.isDestroyed()) {
    contents.send('wt:event', event);
  }
});

const tunnelBinDir = path.join(app.getPath("userData"), "bin");
const tunnelManager = new TunnelManager(tunnelBinDir, (payload) => {
  const contents = mainWindow?.webContents;
  if (contents && !contents.isDestroyed()) {
    contents.send('wt:event', { type: 'tunnel', payload });
  }
});

const PositionsPath = path.join(app.getPath("userData"), "playback-positions.json");
const mobileSync = new MobileSyncServer(PositionsPath, (positions) => {
  const contents = mainWindow?.webContents;
  if (contents && !contents.isDestroyed()) {
    contents.send('mobileSync:positionsUpdated', positions);
  }
});

const rpcClientId = '1372649290438148137';
const SettingsPath = path.join(app.getPath("userData"), "settings.json");
const DefaultSettings = {
  EnableRPC: false,
  EnableDevTools: false
};

// Force discrete GPU (RTX/Radeon) on hybrid Optimus laptops so Chromium doesn't stall on iGPU
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('force_high_performance_gpu');
}

// Linux WebGPU/ANGLE can be unstable with only `enable-unsafe-webgpu`,
// especially on AMDGPU. Prefer the Vulkan ANGLE path explicitly.
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'vulkan');
  app.commandLine.appendSwitch(
    'enable-features',
    'Vulkan,VulkanFromANGLE,DefaultANGLEVulkan',
  );
  app.commandLine.appendSwitch('enable-unsafe-webgpu');
}

// discordRpcClient is initialized after reading settings so custom DiscordRpcClientId works

const settingsValidators = {
  ...Object.fromEntries(Object.keys(DefaultSettings).map(key => [key, isBoolean])),
  DiscordRpcClientId: value => typeof value === 'string' && (value === '' || /^\d{15,22}$/.test(value)),
  PlayerSaveUserVolumeEnabled: isBoolean,
  PlayerLastVolume: value => Number.isFinite(value) && value >= 0 && value <= 1,
  MobileSyncEnabled: isBoolean,
  MobileSyncPort: value => Number.isInteger(value) && value >= 1024 && value <= 65535,
};

let invalidSettingsFile = false;
let settingsReadFailed = false;

function readSettings() {
  const values = { ...DefaultSettings };
  try {
    const saved = JSON.parse(fs.readFileSync(SettingsPath, 'utf8').replace(/^\uFEFF/, ''));
    if (!isRecord(saved)) throw new SyntaxError("Invalid settings format");
    for (const [key, validate] of Object.entries(settingsValidators)) {
      if (validate(saved[key])) values[key] = saved[key];
    }
  } catch (error) {
    if (error.code === 'ENOENT') return values;
    if (error instanceof SyntaxError) {
      invalidSettingsFile = true;
      console.warn("[Settings] Invalid settings file. Using defaults");
    } else {
      settingsReadFailed = true;
      console.warn("[Settings] Could not read settings");
    }
  }
  return values;
}

function writeSettings(values) {
  if (settingsReadFailed) throw new Error("Settings file could not be read");
  const temporaryPath = SettingsPath + "." + randomUUID() + ".tmp";
  let temporaryCreated = false;
  try {
    fs.mkdirSync(path.dirname(SettingsPath), { recursive: true });
    const fd = fs.openSync(temporaryPath, 'wx', 0o600);
    temporaryCreated = true;
    try {
      fs.writeFileSync(fd, JSON.stringify(values));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (invalidSettingsFile) {
      fs.copyFileSync(SettingsPath, SettingsPath + "." + randomUUID() + ".corrupt", fs.constants.COPYFILE_EXCL);
    }
    fs.renameSync(temporaryPath, SettingsPath);
    invalidSettingsFile = false;
  } finally {
    if (temporaryCreated) fs.rmSync(temporaryPath, { force: true });
  }
}

let settings = readSettings();
const SettingsFirst = settings;
const activeRpcClientId = SettingsFirst.DiscordRpcClientId || rpcClientId;

const discordRpcClient = new rpc.Client({
  clientId: activeRpcClientId,
  fallbackClientId: rpcClientId,
  transport: { type: 'ipc' }
})

discordRpcClient.on('ready', () => {
  console.log("[RPC] Hooked!");
});

const isFirstInstance = app.requestSingleInstanceLock();

let pendingWtInvite = null;

function parseWtDeepLink(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^anixartmet:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    const rawAddr = (u.searchParams.get('addr') || u.searchParams.get('url') || '').trim();
    const rawCode = (u.searchParams.get('code') || u.hash.replace(/^#/, '') || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(rawCode)) return null;
    if (!rawAddr || rawAddr.length > 256 || /[\s\u0000-\u001f]/.test(rawAddr)) return null;
    let address = '';
    if (/^(https?|wss?):\/\//i.test(rawAddr)) {
      const parsed = new URL(rawAddr);
      if (!parsed.hostname) return null;
      address = parsed.href.replace(/#.*$/, '');
    } else if (/^[a-z0-9.-]+(:\d{2,5})?$/i.test(rawAddr)) {
      address = rawAddr;
    }
    if (!address) return null;
    return { address, roomCode: rawCode };
  } catch {
    return null;
  }
}

function handleWtDeepLinkArg(argvOrUrl) {
  const candidates = Array.isArray(argvOrUrl) ? argvOrUrl : [argvOrUrl];
  for (const item of candidates) {
    const parsed = parseWtDeepLink(item);
    if (!parsed) continue;
    pendingWtInvite = parsed;
    const contents = mainWindow?.webContents;
    if (contents && !contents.isDestroyed() && !contents.isLoading()) {
      contents.send('wt:event', { type: 'invite', payload: parsed });
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    return true;
  }
  return false;
}

try {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('anixartmet', process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient('anixartmet');
  }
} catch {}

let customProtocolsRegistered = false;
function registerCustomProtocols() {
  if (customProtocolsRegistered) return;
  customProtocolsRegistered = true;
  protocol.handle('app', async (request) => {
    const indexPath = path.join(publicDir, 'index.html');
    const requestedPath = decodeURIComponent(new URL(request.url).pathname);
    const filePath = path.join(publicDir, requestedPath);
    const relativePath = path.relative(publicDir, filePath);
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
      return new Response(null, { status: 404, statusText: 'Not Found' });
    }
    let finalPath = null;
    try {
      const st = fs.statSync(filePath);
      if (st.isFile()) finalPath = filePath;
      else if (st.isDirectory()) {
        const idx = path.join(filePath, 'index.html');
        if (fs.existsSync(idx)) finalPath = idx;
      }
    } catch {}
    const ext = path.extname(filePath);
    if (!finalPath && ext && ext !== '.html' && ext !== '.asar') {
      return new Response(null, { status: 404, statusText: 'Not Found' });
    }
    return await net.fetch(pathToFileURL(finalPath || indexPath).href);
  });
  protocol.handle('anixbg', async (request) => {
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname !== 'bg' || parsed.pathname !== '/file') {
        return new Response('Not found', { status: 404 });
      }
      if (!fs.existsSync(bgMetaPath)) return new Response('Not found', { status: 404 });
      const meta = JSON.parse(fs.readFileSync(bgMetaPath, 'utf8'));
      if (!meta?.ext || !mimeByExt[meta.ext]) return new Response('Not found', { status: 404 });
      const filePath = path.join(app.getPath("userData"), `custom-bg${meta.ext}`);
      if (!fs.existsSync(filePath)) return new Response('Not found', { status: 404 });
      const range = request.headers.get('range');
      return await net.fetch(pathToFileURL(filePath).href, {
        headers: range ? { range } : undefined,
      });
    } catch {
      return new Response('Error', { status: 500 });
    }
  });
}

if (!isFirstInstance) {
  app.quit();
} else {
  handleWtDeepLinkArg(process.argv);
  app.on('second-instance', (_event, commandLine) => {
    handleWtDeepLinkArg(commandLine);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleWtDeepLinkArg(url);
  });
}

if (SettingsFirst.EnableRPC) {
  discordRpcClient.login().catch(() => console.warn("[RPC] Discord is unavailable"));
}

function isDev() {
  return !app.isPackaged;
}

function isAppUrl(value) {
  const url = URL.canParse(value) && new URL(value);
  return url && !url.username && !url.password && (isDev()
    ? url.protocol === 'http:' && url.origin === 'http://localhost:8080'
    : url.protocol === 'app:' && url.host === '-');
}

function handle(channel, callback) {
  ipcMain.handle(channel, (event, ...args) => {
    const contents = mainWindow?.webContents;
    const frame = event.senderFrame;
    if (!contents || !frame || event.sender !== contents || frame !== contents.mainFrame ||
        !isAppUrl(frame.url)) {
      throw new Error("Invalid IPC sender");
    }
    return callback(...args);
  });
}

function httpsUrl(value) {
  if (!isText(value, 2081) || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password ? url : null;
}

function isActivity(activity) {
  if (!isRecord(activity) || activity.type !== 3) return false;
  return Object.entries(activity).every(([key, value]) => {
    switch (key) {
      case 'type': return value === 3;
      case 'statusDisplayType': return [0, 1, 2].includes(value);
      case 'name':
      case 'state':
      case 'details':
      case 'largeImageKey':
      case 'largeImageText': return isText(value, 256);
      case 'instance': return isBoolean(value);
      case 'startTimestamp':
      case 'endTimestamp': return Number.isFinite(value) && value >= 0 && value <= 8640000000000000;
      case 'buttons': return Array.isArray(value) && value.length <= 2 && value.every(button =>
        isRecord(button) && Object.keys(button).length === 2 &&
        isText(button.label, 32) && isText(button.url, 512) && httpsUrl(button.url));
      default: return false;
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    titleBarStyle: 'hidden',
    width: 1280,
    height: 720,
    minHeight: 720,
    minWidth: 1280,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
      spellcheck: false,
      devTools: SettingsFirst.EnableDevTools,
      additionalArguments: SettingsFirst.EnableDevTools ? ['--anidesk-log-api'] : [],
    },
    icon: path.join(__dirname, '..', 'public', 'assets', 'icons', 'anidesk-icon.png'),
    show: false,
  });

  const contents = mainWindow.webContents;
  function restrictNavigation(event) {
    if (!isAppUrl(event.url)) event.preventDefault();
  }
  contents.on('will-frame-navigate', restrictNavigation);
  contents.on('will-redirect', restrictNavigation);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (isDev()) {
    mainWindow.loadURL('http://localhost:8080/');
  } else {
    loadURL(mainWindow);
  }

  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreenChanged', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreenChanged', false);
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', false);
  });

  mainWindow.on('closed', function () {
    mainWindow = null
  });

  mainWindow.once('ready-to-show', async () => {
    mainWindow.show()
  });
}

app.on('ready', () => {
  if (!isFirstInstance) return;
  registerCustomProtocols();
  if (SettingsFirst.MobileSyncEnabled) {
    mobileSync.start(SettingsFirst.MobileSyncPort || DEFAULT_MOBILE_PORT).catch(() => {});
  }
  createWindow();
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit()
});

app.on('activate', function () {
  if (mainWindow === null) createWindow()
});

app.on('before-quit', () => {
  tunnelManager.dispose();
  watchTogether.dispose();
  mobileSync.dispose();
  discordRpcClient.destroy();
});

handle("settings:get", (key) => {
  if (typeof key !== "string" || !Object.hasOwn(settingsValidators, key)) throw new Error("Invalid setting");
  return settings[key] ?? null;
});

handle("settings:set", (key, value) => {
  if (typeof key !== "string" || !Object.hasOwn(settingsValidators, key) || !settingsValidators[key](value)) {
    throw new Error("Invalid setting");
  }
  const next = { ...settings, [key]: value };
  try {
    writeSettings(next);
  } catch {
    throw new Error("Could not save settings");
  }
  settings = next;
});

handle("settings:getAll", () => settings);

handle("window:minimize", () => {
  mainWindow.minimize();
});

handle("window:maximize", () => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

handle("window:isMaximized", () => {
  return Boolean(mainWindow?.isMaximized());
});

handle("window:close", () => {
  mainWindow.close();
});

handle("window:getSize", () => {
  return mainWindow.getSize();
});

handle("window:enterFullScreen", () => {
  mainWindow.setFullScreen(true);
})

handle("window:leaveFullScreen", () => {
  mainWindow.setFullScreen(false);
})

handle("window:isFullScreen", () => {
  return mainWindow?.isFullScreen() ?? false;
})

handle("window:setZoomFactor", (factor) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const num = Number(factor);
  if (!Number.isFinite(num)) return false;
  const clamped = Math.max(0.75, Math.min(1.4, num));
  mainWindow.webContents.setZoomFactor(clamped);
  return clamped;
})

const anixartClients = new Map();
function getAnixartClient(targetHost, sessionToken) {
  const key = `${targetHost}|${sessionToken || ''}`;
  let client = anixartClients.get(key);
  if (!client) {
    if (anixartClients.size > 16) anixartClients.clear();
    client = new Anixart({
      baseUrl: `https://${targetHost}`,
      token: sessionToken,
      throwOnAnixartError: false,
    });
    anixartClients.set(key, client);
  }
  return client;
}

const FALLBACK_API_HOSTS = ["api-s.anixsekai.com", "api.anixsekai.com", "api.anixart.app"];

handle("anixart:request", async (host, token, group, method, args) => {
  if (!apiHosts.includes(host) || (token != null && !isText(token, 4096)) ||
      !validArguments(group, method, args)) {
    throw new Error("Invalid Anixart request");
  }

  const sessionToken = token ?? undefined;
  const candidateHosts = [host, ...FALLBACK_API_HOSTS.filter((h) => h !== host)];
  let lastError = null;

  for (const targetHost of candidateHosts) {
    const client = getAnixartClient(targetHost, sessionToken);
    let timer = null;
    try {
      const result = await Promise.race([
        client.endpoints[group][method](...args),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Request timeout")), 8000);
        }),
      ]);
      return result;
    } catch (error) {
      lastError = error;
      const status = error?.status;
      // Only stop retrying on deterministic client errors (except 403/429 which can be VPN/WAF blocks)
      if (Number.isInteger(status) && status >= 400 && status < 500 && status !== 403 && status !== 429) {
        throw new Error(`Anixart HTTP error (HTTP ${status})`);
      }
      console.warn(`[Anixart] ${group}.${method} failed on ${targetHost} (${status || error?.message || "network"}), trying next mirror...`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const status = lastError?.status;
  if (Number.isInteger(status)) {
    const message = status >= 400 ? "Anixart HTTP error" : "Invalid Anixart response";
    throw new Error(`${message} (HTTP ${status})`);
  }
  throw new Error("Anixart network request failed");
});

let activeMediaRequests = 0;

function handleMediaParser(channel, parser, allowRequest, allowRedirects = false) {
  handle(channel, async (link) => {
    // Older SDKs ignore options.fetch and would issue unchecked requests.
    if (!(sdkMajor === 1 && (sdkMinor > 3 || (sdkMinor === 3 && sdkPatch >= 1)))) {
      throw new Error("Media parsing requires AnixartJS 1.3.1 or later in the 1.x series");
    }
    const page = httpsUrl(link);
    if (!page) throw new Error("Invalid media URL");
    if (activeMediaRequests >= 4) throw new Error("Too many media requests");

    activeMediaRequests++;
    try {
      return await parser.getDirectLinks(page.href, {
        timeoutMs: 8000,
        fetch: async (input, init) => {
          let url = new URL(input);
          for (let redirects = 0; ; redirects++) {
            init?.signal?.throwIfAborted();
            if (url.username || url.password || !allowRequest(url, page)) {
              throw new Error("Invalid media request URL");
            }

            const response = await fetch(url, { ...init, redirect: allowRedirects ? 'manual' : 'error' });
            if (!allowRedirects || ![301, 302, 303, 307, 308].includes(response.status)) return response;

            const location = response.headers.get('location');
            await response.body?.cancel();
            if (!location || redirects === 2) throw new Error("Invalid media redirect");
            url = new URL(location, url);
          }
        },
      });
    } catch (error) {
      if (Number.isInteger(error?.status)) throw new Error("Media request returned HTTP " + error.status);
      throw new Error("Could not resolve media links");
    } finally {
      activeMediaRequests--;
    }
  });
}

const kodikOrigins = new Set([
  'https://kodikplayer.com',
  'https://kodik.info',
  'https://kodik.cc',
  'https://kodik.biz',
  'https://aniqit.com',
]);
let cachedKodikEndpoint = '/ftor';

function isValidKodikEndpointPath(p) {
  return typeof p === 'string' && /^\/[a-zA-Z0-9_-]{2,40}$/.test(p);
}

function createSafeMediaFetch(allowRequest, allowRedirects = false) {
  return async (input, init) => {
    let url = new URL(input);
    for (let redirects = 0; ; redirects++) {
      init?.signal?.throwIfAborted();
      if (url.username || url.password || !allowRequest(url)) {
        throw new Error("Invalid media request URL");
      }

      const response = await fetch(url, { ...init, redirect: allowRedirects ? 'manual' : 'error' });
      if (!allowRedirects || ![301, 302, 303, 307, 308].includes(response.status)) return response;

      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location || redirects === 2) throw new Error("Invalid media redirect");
      url = new URL(location, url);
    }
  };
}

handle("mediaParser:kodik", async (link) => {
  if (!(sdkMajor === 1 && (sdkMinor > 3 || (sdkMinor === 3 && sdkPatch >= 1)))) {
    throw new Error("Media parsing requires AnixartJS 1.3.1 or later in the 1.x series");
  }
  const page = httpsUrl(link);
  if (!page || !kodikOrigins.has(page.origin)) throw new Error("Invalid media URL");
  if (activeMediaRequests >= 4) throw new Error("Too many media requests");

  activeMediaRequests++;
  try {
    let activeEndpoint = cachedKodikEndpoint;
    const safeFetch = createSafeMediaFetch((url) => {
      if (url.href === page.href) {
        return /^\/(?:seria|serial|video)\/[^/]+\/[^/]+\/\d+p\/?$/.test(url.pathname);
      }
      if (kodikOrigins.has(url.origin) && /^\/assets\/js\/app\.player_single\.[^/]+\.js$/i.test(url.pathname)) {
        return true;
      }
      return url.origin === 'https://kodikplayer.com' && url.pathname === activeEndpoint;
    }, false);

    try {
      const links = await KodikParser.getDirectLinks(page.href, {
        timeoutMs: 8000,
        endpointPath: activeEndpoint,
        fetch: safeFetch,
      });
      if (links && Object.keys(links).length) return links;
    } catch {
      // Fall through to auto-discovering the latest Kodik endpoint path
    }

    const latestPath = await KodikParser.getLatestLink(page.href, {
      timeoutMs: 8000,
      fetch: safeFetch,
    });
    if (isValidKodikEndpointPath(latestPath) && latestPath !== cachedKodikEndpoint) {
      cachedKodikEndpoint = latestPath;
      activeEndpoint = latestPath;
    }
    return await KodikParser.getDirectLinks(page.href, {
      timeoutMs: 8000,
      endpointPath: activeEndpoint,
      fetch: safeFetch,
    });
  } catch (error) {
    if (Number.isInteger(error?.status)) throw new Error("Media request returned HTTP " + error.status);
    throw new Error("Could not resolve media links");
  } finally {
    activeMediaRequests--;
  }
});

handleMediaParser("mediaParser:sibnet", SibnetParser, (url, page) =>
  url.origin === 'https://video.sibnet.ru' && page.origin === url.origin &&
  page.pathname === '/shell.php' &&
  (url.href === page.href || url.pathname.startsWith('/v/')), true);

handleMediaParser("mediaParser:libria", AniLibriaParser, url =>
  url.origin === 'https://aniliberty.top' && /^\/api\/v1\/anime\/releases\/\d+$/.test(url.pathname));

handle("winApi:openLink", async (link) => {
  const url = httpsUrl(link);
  if (!url) throw new Error("Invalid external URL");
  try {
    await shell.openExternal(url.href);
  } catch {
    throw new Error("Could not open external URL");
  }
});

const RPC_ICON_URL = 'https://raw.githubusercontent.com/metfey18/AnixartMet/main/public/assets/icons/anidesk-transparent.png';

handle("discordRPC:setActivity", async (activity) => {
  if (!SettingsFirst.EnableRPC) return false;
  if (!isActivity(activity)) {
    console.warn("[RPC] Invalid activity");
    return false;
  }
  const payload = {
    ...activity,
    name: activity.name || "AnixartMet",
    statusDisplayType: activity.statusDisplayType ?? 2,
    largeImageKey: RPC_ICON_URL,
    largeImageText: activity.largeImageText || "AnixartMet",
  };
  if (Array.isArray(payload.buttons) && payload.buttons.length === 0) {
    delete payload.buttons;
  }
  try {
    await discordRpcClient.user.setActivity(payload);
    return true;
  } catch {
    console.warn("[RPC] Could not update activity");
    return false;
  }
});

handle("prc:getVersions", () => {
  return {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    anidesk: app.getVersion(),
    node: process.versions.node
  };
})

handle("wt:getState", () => ({
  ...watchTogether.getState(),
  tunnel: {
    status: tunnelManager.status,
    url: tunnelManager.publicUrl,
    error: tunnelManager.error,
    progress: tunnelManager.progress,
  },
}));
handle("wt:getAddresses", () => getLocalAddresses());
handle("wt:hostRoom", (options) => watchTogether.hostRoom(options));
handle("wt:joinRoom", (options) => watchTogether.joinRoom(options));
handle("wt:leaveRoom", async () => {
  tunnelManager.stop(true);
  return watchTogether.leaveRoom(true);
});
handle("wt:startTunnel", async () => {
  const st = watchTogether.getState();
  if (!st.active || st.mode !== 'host') {
    throw new Error('Сначала создайте комнату как хост');
  }
  const url = await tunnelManager.start(st.port);
  return { url, status: tunnelManager.status };
});
handle("wt:stopTunnel", () => {
  tunnelManager.stop(true);
  return { status: tunnelManager.status };
});
handle("wt:sendChat", (text) => watchTogether.sendChat(text));
handle("wt:updateProfile", (patch) => watchTogether.updateProfile(patch));
handle("wt:sendReaction", (emoji) => watchTogether.sendReaction(emoji));
handle("wt:sendControl", (payload) => watchTogether.sendControl(payload));
handle("wt:sendMedia", (payload) => watchTogether.sendMedia(payload));
handle("wt:sendHeartbeat", (payload) => watchTogether.sendHeartbeat(payload));
handle("wt:sendBuffering", (flag) => watchTogether.sendBuffering(flag));
handle("wt:addSuggestion", (suggestion) => watchTogether.addSuggestion(suggestion));
handle("wt:voteSuggestion", (id) => watchTogether.voteSuggestion(id));
handle("wt:removeSuggestion", (id) => watchTogether.removeSuggestion(id));
handle("wt:requestSync", (snapshot) => watchTogether.requestSync(snapshot));

// Screenshots (clipboard + Pictures/AnixartMet)
const screenshotsDir = path.join(app.getPath("pictures"), "AnixartMet");

async function saveNativeImageScreenshot(img, filename) {
  if (!img || img.isEmpty()) throw new Error("Empty screenshot image");
  const pngBuffer = img.toPNG();
  const safeName = String(filename || `anixartmet_${Date.now()}.png`)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/, '')
    .slice(0, 140) || `anixartmet_${Date.now()}`;
  const finalName = safeName.toLowerCase().endsWith('.png') ? safeName : `${safeName}.png`;

  fs.mkdirSync(screenshotsDir, { recursive: true });
  const filePath = path.join(screenshotsDir, finalName);
  fs.writeFileSync(filePath, pngBuffer);

  let copied = false;
  try {
    if (typeof clipboard.write === 'function' && typeof ClipboardItem === 'function') {
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([pngBuffer], { type: 'image/png' }) }),
      ]);
      copied = true;
    } else if (typeof clipboard.writeImage === 'function') {
      clipboard.writeImage(img);
      copied = true;
    }
  } catch (err) {
    console.warn("[Screenshot] Clipboard write failed:", err?.message || err);
  }

  return { ok: true, path: filePath, filename: finalName, copied };
}

handle("player:saveScreenshot", async ({ dataUrl, filename } = {}) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
    throw new Error("Invalid screenshot data");
  }
  const b64 = dataUrl.slice('data:image/png;base64,'.length);
  const pngBuffer = Buffer.from(b64, 'base64');
  if (!pngBuffer.length) throw new Error("Empty screenshot image");

  const safeName = String(filename || `anixartmet_${Date.now()}.png`)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/, '')
    .slice(0, 140) || `anixartmet_${Date.now()}`;
  const finalName = safeName.toLowerCase().endsWith('.png') ? safeName : `${safeName}.png`;

  fs.mkdirSync(screenshotsDir, { recursive: true });
  const filePath = path.join(screenshotsDir, finalName);
  fs.writeFileSync(filePath, pngBuffer);

  let copied = false;
  try {
    if (typeof clipboard.write === 'function' && typeof ClipboardItem === 'function') {
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([pngBuffer], { type: 'image/png' }) }),
      ]);
      copied = true;
    } else if (typeof clipboard.writeImage === 'function') {
      clipboard.writeImage(nativeImage.createFromBuffer(pngBuffer));
      copied = true;
    }
  } catch (err) {
    console.warn("[Screenshot] Clipboard write failed:", err?.message || err);
  }

  return { ok: true, path: filePath, filename: finalName, copied };
});

handle("player:fetchImageDataUrl", async (rawUrl) => {
  const parsed = httpsUrl(rawUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return null;
  }
  try {
    const res = await fetch(parsed.href, {
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'AnixartApp/9.0 (Android)',
        'Referer': 'https://anixart.app/',
      },
    });
    if (!res.ok) return null;
    const rawType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const mime = rawType.startsWith('image/') ? rawType : 'image/jpeg';
    const arrBuf = await res.arrayBuffer();
    if (!arrBuf.byteLength || arrBuf.byteLength > 6 * 1024 * 1024) return null;
    return `data:${mime};base64,${Buffer.from(arrBuf).toString('base64')}`;
  } catch {
    return null;
  }
});

handle("player:captureFrame", async ({ rect, filename } = {}) => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    throw new Error("Окно приложения недоступно");
  }
  const [contentW, contentH] = mainWindow.getContentSize();
  let captureRect;
  if (rect && typeof rect === 'object') {
    const x = Math.max(0, Math.min(contentW - 1, Math.round(Number(rect.x) || 0)));
    const y = Math.max(0, Math.min(contentH - 1, Math.round(Number(rect.y) || 0)));
    const width = Math.max(1, Math.min(contentW - x, Math.round(Number(rect.width) || contentW)));
    const height = Math.max(1, Math.min(contentH - y, Math.round(Number(rect.height) || contentH)));
    captureRect = { x, y, width, height };
  }
  const img = captureRect
    ? await mainWindow.webContents.capturePage(captureRect)
    : await mainWindow.webContents.capturePage();
  return await saveNativeImageScreenshot(img, filename);
});

// OP/ED skip timestamps lookup via AniLiberty API (fast, works across Kodik/Sibnet/Libria; no tokens sent)
const skipTimesCache = new Map(); // key -> { ts, episodes }

function normalizeAnimeTitle(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\b(сезон|season|tv|часть|part)\b/gi, ' ')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

async function fetchJsonSafe(url, timeoutMs = 6500) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'AnixartMet/1.2.9' },
  });
  if (!res.ok) return null;
  return await res.json();
}

handle("player:getSkipTimes", async ({ releaseId, titleRu, titleOriginal, year, sourceName, episodeUrl, episodePosition } = {}) => {
  const epPos = Number(episodePosition);
  if (!Number.isInteger(epPos) || epPos < 1) return null;

  try {
    let libriaId = null;
    if ((sourceName === 'Libria' || sourceName === 'Liberty') && typeof episodeUrl === 'string') {
      try {
        const parsed = new URL(episodeUrl);
        const idParam = parsed.searchParams.get('id');
        if (idParam && /^\d+$/.test(idParam)) libriaId = idParam;
      } catch {}
    }

    const cacheKey = libriaId ? `lib:${libriaId}` : `rel:${releaseId || normalizeAnimeTitle(titleRu || titleOriginal)}`;
    let cached = skipTimesCache.get(cacheKey);
    const cacheTtl = cached?.episodes ? 60 * 60 * 1000 : 5 * 60 * 1000;
    if (!cached || Date.now() - cached.ts > cacheTtl) {
      let hadNetworkError = false;
      if (!libriaId) {
        const candidates = [titleRu, titleOriginal].filter((t) => typeof t === 'string' && t.trim().length >= 2);
        const wantRu = normalizeAnimeTitle(titleRu);
        const wantOrig = normalizeAnimeTitle(titleOriginal);
        const wantYear = year ? Number(year) : null;

        for (const q of candidates) {
          let searchRes = null;
          try {
            searchRes = await fetchJsonSafe(
              `https://aniliberty.top/api/v1/anime/catalog/releases?f[search]=${encodeURIComponent(q.trim())}&limit=8`,
              6500
            );
          } catch {
            hadNetworkError = true;
            continue;
          }
          const list = Array.isArray(searchRes?.data) ? searchRes.data : [];
          if (!list.length) continue;

          const exact = list.find((item) => {
            const m = normalizeAnimeTitle(item?.name?.main);
            const e = normalizeAnimeTitle(item?.name?.english);
            const titleMatch = (wantRu && m === wantRu) || (wantOrig && (e === wantOrig || m === wantOrig));
            const yearOk = !wantYear || !item?.year || Math.abs(Number(item.year) - wantYear) <= 1;
            return titleMatch && yearOk;
          });
          if (exact?.id) {
            libriaId = String(exact.id);
            break;
          }
        }
      }

      if (!libriaId) {
        if (!hadNetworkError) {
          skipTimesCache.set(cacheKey, { ts: Date.now(), episodes: null });
        }
        return null;
      }

      let relRes = null;
      try {
        relRes = await fetchJsonSafe(`https://aniliberty.top/api/v1/anime/releases/${libriaId}`, 6500);
      } catch {
        return null; // Never cache temporary network failure
      }
      const episodes = Array.isArray(relRes?.episodes) ? relRes.episodes : null;
      if (!episodes) return null;
      cached = { ts: Date.now(), episodes };
      skipTimesCache.set(cacheKey, cached);
      if (skipTimesCache.size > 150) {
        const firstKey = skipTimesCache.keys().next().value;
        skipTimesCache.delete(firstKey);
      }
    }

    if (!cached?.episodes) return null;
    const ep = cached.episodes.find((item) => Number(item?.ordinal) === epPos);
    if (!ep) return null;

    const toSeg = (seg) => {
      if (!seg || typeof seg.start !== 'number' || typeof seg.stop !== 'number') return null;
      if (!Number.isFinite(seg.start) || !Number.isFinite(seg.stop) || seg.stop <= seg.start + 3) return null;
      return { start: seg.start, end: seg.stop };
    };

    const op = toSeg(ep.opening);
    const ed = toSeg(ep.ending);
    if (!op && !ed) return null;
    return { op, ed };
  } catch {
    return null;
  }
});

// AniLiberty (AniLibria) public 1080p catalog & release episodes (no Anixart tokens sent)
const LIBRIA_ALLOWED_SORTS = new Set(['FRESH_AT_DESC', 'RATING_DESC', 'YEAR_DESC']);

handle("libria:catalog", async ({ query = '', sort = 'FRESH_AT_DESC', page = 1, limit = 20 } = {}) => {
  const safeSort = LIBRIA_ALLOWED_SORTS.has(sort) ? sort : 'FRESH_AT_DESC';
  const safePage = Math.max(1, Math.min(200, Math.floor(Number(page) || 1)));
  const safeLimit = Math.max(1, Math.min(30, Math.floor(Number(limit) || 20)));
  const cleanQuery = typeof query === 'string' ? query.trim().slice(0, 120) : '';

  const params = new URLSearchParams();
  params.set('f[sorting]', safeSort);
  params.set('page', String(safePage));
  params.set('limit', String(safeLimit));
  if (cleanQuery) params.set('f[search]', cleanQuery);

  const data = await fetchJsonSafe(`https://aniliberty.top/api/v1/anime/catalog/releases?${params.toString()}`, 6500);
  if (!data || !Array.isArray(data.data)) {
    throw new Error("Не удалось загрузить каталог AniLibria");
  }

  const items = data.data.map((item) => {
    const posterPath = item?.poster?.optimized?.src || item?.poster?.src || '';
    return {
      id: item.id,
      titleRu: item?.name?.main || '',
      titleOrig: item?.name?.english || item?.name?.alternative || '',
      year: item?.year ?? null,
      episodesTotal: item?.episodes_total ?? null,
      description: item?.description || '',
      poster: posterPath ? `https://aniliberty.top${posterPath}` : '',
    };
  });

  const pagination = data?.meta?.pagination || {};
  return {
    items,
    page: Number(pagination.current_page || safePage),
    totalPages: Number(pagination.total_pages || safePage),
  };
});

handle("libria:getRelease", async (rawId) => {
  const id = Math.floor(Number(rawId));
  if (!Number.isInteger(id) || id < 1) throw new Error("Некорректный ID релиза AniLibria");

  const data = await fetchJsonSafe(`https://aniliberty.top/api/v1/anime/releases/${id}`, 7000);
  if (!data || !Array.isArray(data.episodes)) {
    throw new Error("Не удалось получить серии с AniLibria");
  }

  const posterPath = data?.poster?.optimized?.src || data?.poster?.src || '';
  const episodes = data.episodes
    .filter((ep) => ep?.hls_1080 || ep?.hls_720 || ep?.hls_480)
    .sort((a, b) => Number(a.ordinal || 0) - Number(b.ordinal || 0))
    .map((ep) => {
      const qualities = {};
      if (ep.hls_1080) qualities['1080'] = [{ src: ep.hls_1080, type: 'application/x-mpegURL' }];
      if (ep.hls_720) qualities['720'] = [{ src: ep.hls_720, type: 'application/x-mpegURL' }];
      if (ep.hls_480) qualities['480'] = [{ src: ep.hls_480, type: 'application/x-mpegURL' }];
      const pos = Number(ep.ordinal || 1);
      return {
        position: pos,
        name: ep.name ? `${pos} серия · ${ep.name}` : `${pos} серия`,
        url: `https://aniliberty.top/api/v1/anime/releases/${id}?id=${id}`,
        directQualities: qualities,
        has1080: Boolean(ep.hls_1080),
        opening: ep.opening || null,
        ending: ep.ending || null,
        source: { id: 900001, name: 'Libria', type: { id: 900001, name: 'AniLibria (1080p)' } },
      };
    });

  return {
    id,
    titleRu: data?.name?.main || '',
    titleOrig: data?.name?.english || data?.name?.alternative || '',
    year: data?.year ?? null,
    poster: posterPath ? `https://aniliberty.top${posterPath}` : '',
    episodes,
  };
});

handle("winApi:showScreenshotFolder", (filePath) => {
  if (typeof filePath === 'string' && fs.existsSync(filePath)) {
    const resolvedFile = path.resolve(filePath).toLowerCase();
    const resolvedDir = path.resolve(screenshotsDir).toLowerCase();
    if (resolvedFile.startsWith(resolvedDir)) {
      shell.showItemInFolder(filePath);
      return true;
    }
  }
  fs.mkdirSync(screenshotsDir, { recursive: true });
  shell.openPath(screenshotsDir);
  return true;
});

// Custom background image or animated video (MP4/WebM/GIF) stored in userData
const bgMetaPath = path.join(app.getPath("userData"), "custom-bg.meta.json");
const mimeByExt = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};
const videoBgExts = new Set(['.mp4', '.webm']);

function clearStoredBackgroundFiles() {
  for (const ext of Object.keys(mimeByExt)) {
    const p = path.join(app.getPath("userData"), `custom-bg${ext}`);
    try { if (fs.existsSync(p)) fs.rmSync(p, { force: true }); } catch {}
  }
  try { if (fs.existsSync(bgMetaPath)) fs.rmSync(bgMetaPath, { force: true }); } catch {}
}

handle("appearance:pickBackground", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: "Выберите фон (картинку, GIF или видео) для AnixartMet",
    properties: ['openFile'],
    filters: [
      { name: "Фоны (фото и видео)", extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'] },
      { name: "Изображения и GIF", extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
      { name: "Видео", extensions: ['mp4', 'webm'] },
    ],
  });
  if (canceled || !filePaths?.length) return { canceled: true };
  const srcPath = filePaths[0];
  const ext = path.extname(srcPath).toLowerCase();
  const mime = mimeByExt[ext];
  if (!mime) throw new Error("Неподдерживаемый формат файла");
  const isVideo = videoBgExts.has(ext);
  const stat = fs.statSync(srcPath);
  const maxBytes = isVideo ? 80 * 1024 * 1024 : 20 * 1024 * 1024;
  if (stat.size > maxBytes) {
    throw new Error(isVideo ? "Видео слишком большое (максимум 80 МБ)" : "Файл слишком большой (максимум 20 МБ)");
  }

  clearStoredBackgroundFiles();
  const destPath = path.join(app.getPath("userData"), `custom-bg${ext}`);
  fs.copyFileSync(srcPath, destPath);
  fs.writeFileSync(bgMetaPath, JSON.stringify({ ext, mime, isVideo, name: path.basename(srcPath) }), 'utf8');
  return {
    canceled: false,
    url: `anixbg://bg/file?v=${Date.now()}`,
    isVideo,
    mime,
    name: path.basename(srcPath),
  };
});

handle("appearance:loadBackground", () => {
  try {
    if (!fs.existsSync(bgMetaPath)) return null;
    const meta = JSON.parse(fs.readFileSync(bgMetaPath, 'utf8'));
    if (!meta?.ext || !mimeByExt[meta.ext]) return null;
    const filePath = path.join(app.getPath("userData"), `custom-bg${meta.ext}`);
    if (!fs.existsSync(filePath)) return null;
    const isVideo = Boolean(meta.isVideo || videoBgExts.has(meta.ext));
    return {
      url: `anixbg://bg/file?v=${fs.statSync(filePath).mtimeMs}`,
      isVideo,
      mime: mimeByExt[meta.ext],
      name: meta.name || '',
    };
  } catch {
    return null;
  }
});

handle("appearance:clearBackground", () => {
  clearStoredBackgroundFiles();
  return true;
});

// Profile avatar upload / delete (syncs directly with official Anixart)
function ensureAnixartClient(host, token) {
  const cleanHost = typeof host === "string" ? host.trim().replace(/^"|"$/g, "") : "";
  if (!apiHosts.includes(cleanHost) || (token != null && !isText(token, 4096))) {
    throw new Error("Invalid Anixart session");
  }
  const sessionToken = token ?? undefined;
  return getAnixartClient(cleanHost, sessionToken);
}

handle("profile:pickAvatarFile", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: "Выберите новую аватарку для Anixart",
    properties: ['openFile'],
    filters: [{ name: "Изображения", extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
  });
  if (canceled || !filePaths?.length) return { canceled: true };

  const srcPath = filePaths[0];
  const ext = path.extname(srcPath).toLowerCase();
  const mime = mimeByExt[ext];
  if (!mime) return { ok: false, error: "Неподдерживаемый формат изображения" };

  const stat = fs.statSync(srcPath);
  if (stat.size > 10 * 1024 * 1024) return { ok: false, error: "Файл слишком большой (максимум 10 МБ)" };

  try {
    const buffer = fs.readFileSync(srcPath);
    return {
      ok: true,
      name: path.basename(srcPath),
      mime,
      dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Не удалось прочитать файл" };
  }
});

handle("profile:uploadAvatarData", async (host, token, payload) => {
  if (!token) return { ok: false, error: "Нужно войти в аккаунт" };
  const dataUrl = payload?.dataUrl;
  if (typeof dataUrl !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) {
    return { ok: false, error: "Некорректные данные изображения" };
  }
  const client = ensureAnixartClient(host, token);
  const commaIdx = dataUrl.indexOf(',');
  const mime = dataUrl.slice(5, dataUrl.indexOf(';'));
  const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  const baseName = String(payload?.name || 'avatar').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'avatar';
  const fileName = `${baseName}${ext}`;
  const buffer = Buffer.from(dataUrl.slice(commaIdx + 1), 'base64');
  if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
    return { ok: false, error: "Недопустимый размер изображения" };
  }

  try {
    const res = await client.endpoints.profilePreference.avatarEdit(buffer, fileName);
    if (res?.code === 0) {
      const profileRes = await client.endpoints.profilePreference.my().catch(() => null);
      const avatarUrl = profileRes?.avatar || null;
      return {
        ok: true,
        avatarUrl,
        previewDataUrl: dataUrl,
      };
    }
    return { ok: false, error: `Anixart отклонил загрузку (код ${res?.code ?? "unknown"})` };
  } catch (err) {
    return { ok: false, error: err?.message || "Ошибка при загрузке аватарки" };
  }
});

handle("profile:deleteAvatar", async (host, token) => {
  if (!token) return { ok: false, error: "Нужно войти в аккаунт" };
  const client = ensureAnixartClient(host, token);
  try {
    const res = await client.endpoints.profilePreference.avatarDelete();
    return res?.code === 0
      ? { ok: true }
      : { ok: false, error: `Не удалось удалить (код ${res?.code ?? "unknown"})` };
  } catch (err) {
    return { ok: false, error: err?.message || "Ошибка при удалении аватарки" };
  }
});

// Mobile timestamp sync server
handle("mobileSync:getStatus", () => mobileSync.getStatus());
handle("mobileSync:start", async (port) => {
  const status = await mobileSync.start(port || DEFAULT_MOBILE_PORT);
  const next = { ...settings, MobileSyncEnabled: true, MobileSyncPort: status.port };
  try { writeSettings(next); settings = next; } catch {}
  return status;
});
handle("mobileSync:stop", async () => {
  const status = await mobileSync.stop();
  const next = { ...settings, MobileSyncEnabled: false };
  try { writeSettings(next); settings = next; } catch {}
  return status;
});
handle("mobileSync:setPositions", (positions) => {
  if (isRecord(positions)) {
    mobileSync.writePositions(positions, false);
    return true;
  }
  return false;
});

// GitHub Releases updater
handle("updater:getInfo", () => ({
  repo: githubUpdater.GITHUB_REPO,
  currentVersion: githubUpdater.CURRENT_VERSION_LABEL,
  version: githubUpdater.CURRENT_VERSION,
}));
handle("updater:check", () => githubUpdater.checkForUpdates());
handle("updater:downloadAndInstall", (downloadUrl) =>
  githubUpdater.downloadAndInstallUpdate(downloadUrl, (progress) => {
    const contents = mainWindow?.webContents;
    if (contents && !contents.isDestroyed()) {
      contents.send('updater:progress', progress);
    }
  })
);
handle("updater:openReleases", () => githubUpdater.openReleasesPage());

// External anime list import (Shikimori / MyAnimeList / AniList / AnimeLib / MangaLib / AnimeGO)
handle("listImport:fetchProfile", async (source, input) => {
  try {
    const res = await listImport.fetchProfileList(source, input);
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: err?.message || "Не удалось загрузить список" };
  }
});

handle("listImport:pickFile", async (defaultStatus) => {
  try {
    const res = await listImport.pickAndReadImportFile(mainWindow, Number(defaultStatus) || 3);
    if (res?.canceled) return { canceled: true };
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: err?.message || "Не удалось прочитать файл" };
  }
});

handle("listImport:parseText", (rawText, defaultStatus, fileName) => {
  try {
    const safeName = typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 120) : "pasted.txt";
    const res = listImport.parseImportContent(rawText, safeName, Number(defaultStatus) || 3);
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: err?.message || "Не удалось распознать список" };
  }
});

handle("listImport:saveReport", async (lines) => {
  try {
    const res = await listImport.saveUnmatchedReport(mainWindow, lines);
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: err?.message || "Не удалось сохранить файл" };
  }
});

handle("listImport:enrichLib", async (slug, libKind) => {
  try {
    const data = await listImport.enrichLibMetadata(slug, libKind);
    return data ? { ok: true, ...data } : { ok: false };
  } catch {
    return { ok: false };
  }
});

// Anime screenshot search via trace.moe (free, zero-auth)
const SCREENSHOT_MAX_BYTES = 25 * 1024 * 1024;
const screenshotMimeByExt = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
};

function mapTraceMoeResults(json) {
  if (json?.error) {
    throw new Error(String(json.error));
  }
  const raw = Array.isArray(json?.result) ? json.result : [];
  const seen = new Set();
  const out = [];
  for (const r of raw) {
    const anilist = r?.anilist && typeof r.anilist === 'object' ? r.anilist : null;
    const key = `${anilist?.id || r?.filename || ''}|${r?.episode ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const t = anilist?.title || {};
    const year = anilist?.seasonYear || anilist?.startDate?.year || null;
    out.push({
      anilistId: anilist?.id || null,
      idMal: anilist?.idMal || null,
      titleEnglish: t.english || '',
      titleRomaji: t.romaji || '',
      titleNative: t.native || '',
      synonyms: Array.isArray(anilist?.synonyms) ? anilist.synonyms.slice(0, 5) : [],
      year,
      episodesTotal: anilist?.episodes || null,
      format: anilist?.format || '',
      isAdult: Boolean(anilist?.isAdult),
      cover: anilist?.coverImage?.large || anilist?.coverImage?.medium || '',
      filename: r?.filename || '',
      episode: r?.episode ?? null,
      from: Number.isFinite(r?.from) ? r.from : null,
      to: Number.isFinite(r?.to) ? r.to : null,
      similarity: Number.isFinite(r?.similarity) ? r.similarity : 0,
      previewImage: typeof r?.image === 'string' && r.image.startsWith('https://') ? r.image : '',
      previewVideo: typeof r?.video === 'string' && r.video.startsWith('https://') ? r.video : '',
    });
    if (out.length >= 8) break;
  }
  return out;
}

function traceMoeErrorMessage(status, fallback) {
  if (status === 429) return 'Слишком много запросов к trace.moe — подожди минуту и попробуй снова.';
  if (status === 400 || status === 413) return 'Изображение не подходит или слишком большое (макс. 25 МБ).';
  if (status === 402) return 'Исчерпан дневной лимит trace.moe — попробуй позже.';
  if (status >= 500) return `Сервер trace.moe временно недоступен (HTTP ${status}).`;
  return fallback || 'Не удалось выполнить поиск по скриншоту.';
}

handle("wt:consumePendingInvite", () => {
  const invite = pendingWtInvite;
  pendingWtInvite = null;
  return invite;
});

handle("screenshotSearch:pickFile", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: "Выберите скриншот из аниме",
    properties: ['openFile'],
    filters: [{ name: "Изображения", extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
  });
  if (canceled || !filePaths?.length) return { canceled: true };
  try {
    const filePath = filePaths[0];
    const ext = path.extname(filePath).toLowerCase();
    const mime = screenshotMimeByExt[ext];
    if (!mime) return { ok: false, error: "Неподдерживаемый формат изображения" };
    const stat = fs.statSync(filePath);
    if (stat.size > SCREENSHOT_MAX_BYTES) {
      return { ok: false, error: "Файл слишком большой (максимум 25 МБ)" };
    }
    const buf = fs.readFileSync(filePath);
    return {
      ok: true,
      name: path.basename(filePath),
      mime,
      dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Не удалось прочитать файл" };
  }
});

handle("screenshotSearch:searchDataUrl", async (dataUrl) => {
  if (typeof dataUrl !== 'string') {
    return { ok: false, error: "Некорректные данные изображения" };
  }
  const m = /^data:(image\/(?:png|jpeg|webp|gif|bmp));base64,([\s\S]+)$/i.exec(dataUrl);
  if (!m) {
    return { ok: false, error: "Поддерживаются PNG, JPG, WebP, GIF и BMP" };
  }
  const mime = m[1].toLowerCase();
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > SCREENSHOT_MAX_BYTES) {
    return { ok: false, error: "Недопустимый размер изображения (макс. 25 МБ)" };
  }
  try {
    const res = await fetch('https://api.trace.moe/search?anilistInfo&cutBorders', {
      method: 'POST',
      headers: { 'Content-Type': mime, 'User-Agent': 'AnixartMet/1.3.8' },
      body: buf,
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) {
      return { ok: false, error: traceMoeErrorMessage(res.status) };
    }
    const json = await res.json();
    return { ok: true, results: mapTraceMoeResults(json) };
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return { ok: false, error: "Сервер trace.moe не ответил вовремя — попробуй ещё раз." };
    }
    return { ok: false, error: err?.message || "Не удалось связаться с trace.moe" };
  }
});

handle("screenshotSearch:searchUrl", async (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error();
  } catch {
    return { ok: false, error: "Введите корректную ссылку http:// или https:// на картинку" };
  }
  try {
    const res = await fetch(`https://api.trace.moe/search?anilistInfo&cutBorders&url=${encodeURIComponent(parsed.href)}`, {
      headers: { 'User-Agent': 'AnixartMet/1.3.8' },
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) {
      return { ok: false, error: traceMoeErrorMessage(res.status) };
    }
    const json = await res.json();
    return { ok: true, results: mapTraceMoeResults(json) };
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return { ok: false, error: "Сервер trace.moe не ответил вовремя — попробуй ещё раз." };
    }
    return { ok: false, error: err?.message || "Не удалось связаться с trace.moe" };
  }
});
