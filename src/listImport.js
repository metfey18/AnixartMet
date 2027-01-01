const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { dialog } = require('electron');

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12000;
const USER_AGENT = 'AnixartMet/1.3.5 (https://github.com/metfey18/AnixartMet)';

const STATUS_LABELS = {
  0: 'Избранное',
  1: 'Смотрю',
  2: 'В планах',
  3: 'Просмотрено',
  4: 'Отложено',
  5: 'Брошено',
};

function normalizeStatus(raw, scheme = 'auto', defaultStatus = 3) {
  if (raw == null || raw === '') {
    return { code: defaultStatus, favorite: false, label: STATUS_LABELS[defaultStatus] };
  }

  if (typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw.trim()))) {
    const num = Number(raw);
    if (scheme === 'mal') {
      const malMap = { 1: 1, 2: 3, 3: 4, 4: 5, 6: 2 };
      const code = malMap[num] || defaultStatus;
      return { code, favorite: false, label: STATUS_LABELS[code] };
    }
    if (scheme === 'lib') {
      if (num === 5) return { code: 0, favorite: true, label: STATUS_LABELS[0] };
      const libMap = { 1: 1, 2: 2, 3: 3, 4: 5, 6: 1, 7: 4 };
      const code = libMap[num] || defaultStatus;
      return { code, favorite: false, label: STATUS_LABELS[code] };
    }
    if (scheme === 'anixart' && num >= 1 && num <= 5) {
      return { code: num, favorite: false, label: STATUS_LABELS[num] };
    }
    // Generic fallback assumes MAL-style if 6 appears, else standard 1..5
    const fallbackMap = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 2, 7: 4 };
    const code = fallbackMap[num] || defaultStatus;
    return { code, favorite: false, label: STATUS_LABELS[code] };
  }

  const s = String(raw).toLowerCase().replace(/ё/g, 'е').trim();
  // Check planned/future/negative patterns BEFORE "смотр"/"просмотр"
  // so "Буду смотреть", "Посмотреть позже", "Не просмотрено" never misclassify.
  if (/заплан|в планах|буду|позже|потом|хочу|планир|не просмотрен|не смотрю|plan|ptw|ptr|will watch|want to|planned|planning/.test(s)) {
    return { code: 2, favorite: false, label: STATUS_LABELS[2] };
  }
  if (/отложен|пауз|на пауз|hold|paused/.test(s)) {
    return { code: 4, favorite: false, label: STATUS_LABELS[4] };
  }
  if (/брошен|дроп|dropped/.test(s)) {
    return { code: 5, favorite: false, label: STATUS_LABELS[5] };
  }
  if (/любим|избран|favou?rite/.test(s)) {
    return { code: 0, favorite: true, label: STATUS_LABELS[0] };
  }
  if (/просмотр|прочитан|завершен|completed|finished|watched|\bread\b/.test(s)) {
    return { code: 3, favorite: false, label: STATUS_LABELS[3] };
  }
  if (/пересматр|перечит|rewatch|reread|repeating/.test(s)) {
    return { code: 1, favorite: false, label: STATUS_LABELS[1] };
  }
  if (/смотр|читаю|в процессе|watching|reading|current/.test(s)) {
    return { code: 1, favorite: false, label: STATUS_LABELS[1] };
  }

  return { code: defaultStatus, favorite: false, label: STATUS_LABELS[defaultStatus] };
}

function normalizeScore(raw, scale = 'auto') {
  if (raw == null || raw === '') return { score10: null, score5: null };
  let n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.').replace(/\/.*$/, '').trim());
  if (!Number.isFinite(n) || n <= 0) return { score10: null, score5: null };

  // Handle 100-point scale (e.g. AniList POINT_100)
  if (n > 10 && n <= 100) {
    n = n / 10;
  }

  if (scale === '5' || (scale === 'auto' && n > 0 && n <= 5 && /star/i.test(String(raw)))) {
    const score5 = Math.max(1, Math.min(5, Math.round(n)));
    return { score10: score5 * 2, score5 };
  }

  const score10 = Math.max(1, Math.min(10, Math.round(n)));
  const score5 = Math.max(1, Math.min(5, Math.round(score10 / 2)));
  return { score10, score5 };
}

function cleanTitle(value) {
  if (value == null) return '';
  return String(value)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

function extractYear(value) {
  if (value == null || value === '') return null;
  const m = /(19\d{2}|20\d{2})/.exec(String(value));
  return m ? Number(m[1]) : null;
}

function cleanAltTitles(raw, excludeSet) {
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string' && raw.trim()) list = raw.split(/\r?\n|\s*\|\s*/);
  const out = [];
  const seen = new Set(excludeSet);
  for (const val of list) {
    const cleaned = cleanTitle(val);
    if (!cleaned || cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 10) break;
  }
  return out;
}

function makeItem({ titleRu, titleEng, titleOrig, altTitles, slug, libKind, year, status, favorite, score10, score5, episodes, source, scheme, defaultStatus }) {
  const cleanRu = cleanTitle(titleRu);
  const cleanEng = cleanTitle(titleEng);
  const cleanOrig = cleanTitle(titleOrig);
  const primaryTitle = cleanRu || cleanEng || cleanOrig;
  if (!primaryTitle || primaryTitle.length < 2) return null;

  const dedupOrig = cleanOrig && cleanOrig.toLowerCase() !== cleanRu.toLowerCase() ? cleanOrig : '';
  const dedupEng = cleanEng && cleanEng.toLowerCase() !== cleanRu.toLowerCase() && cleanEng.toLowerCase() !== dedupOrig.toLowerCase()
    ? cleanEng
    : '';
  const excludeSet = new Set([cleanRu, dedupOrig, dedupEng].filter(Boolean).map((x) => x.toLowerCase()));
  const cleanAlts = cleanAltTitles(altTitles, excludeSet);

  const st = normalizeStatus(status, scheme, defaultStatus);
  const sc = (score10 != null || score5 != null)
    ? { score10: score10 ?? (score5 != null ? score5 * 2 : null), score5: score5 ?? (score10 != null ? Math.max(1, Math.min(5, Math.round(score10 / 2))) : null) }
    : { score10: null, score5: null };

  const epNum = episodes != null && Number.isFinite(Number(episodes)) && Number(episodes) > 0
    ? Math.floor(Number(episodes))
    : null;

  return {
    titleRu: cleanRu,
    titleEng: dedupEng,
    titleOrig: dedupOrig,
    altTitles: cleanAlts,
    slug: cleanTitle(slug).slice(0, 180),
    libKind: libKind === 'manga' || libKind === 'anime' ? libKind : '',
    displayTitle: cleanRu || cleanEng || cleanOrig,
    year: extractYear(year),
    status: st.code,
    statusLabel: st.label,
    favorite: Boolean(favorite || st.favorite),
    score10: sc.score10,
    score5: sc.score5,
    episodes: epNum,
    source: source || 'file',
  };
}

function dedupeItems(items) {
  const seen = new Map();
  for (const item of items) {
    if (!item) continue;
    const baseName = item.slug || (item.titleRu || item.titleEng || item.titleOrig).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, '');
    const key = `${baseName}|${item.year || ''}`;
    if (!key || key === '|') continue;
    const prev = seen.get(key);
    if (!prev) {
      seen.set(key, item);
    } else {
      // Merge richer info (favorite/score/English/original/alt titles)
      // Prefer any real list status (1..5) over favorite-only (0)
      prev.favorite = prev.favorite || item.favorite;
      if (prev.status === 0 && item.status >= 1 && item.status <= 5) {
        prev.status = item.status;
        prev.statusLabel = item.statusLabel;
      }
      if (!prev.titleEng && item.titleEng) prev.titleEng = item.titleEng;
      if (!prev.titleOrig && item.titleOrig) prev.titleOrig = item.titleOrig;
      if (!prev.titleRu && item.titleRu) { prev.titleRu = item.titleRu; prev.displayTitle = item.titleRu; }
      if (!prev.slug && item.slug) prev.slug = item.slug;
      if (!prev.libKind && item.libKind) prev.libKind = item.libKind;
      if (item.altTitles?.length) {
        const merged = new Set([...(prev.altTitles || []), ...item.altTitles]);
        prev.altTitles = Array.from(merged).slice(0, 10);
      }
      if (!prev.score5 && item.score5) { prev.score5 = item.score5; prev.score10 = item.score10; }
      if (!prev.year && item.year) prev.year = item.year;
      if (!prev.episodes && item.episodes) prev.episodes = item.episodes;
    }
  }
  return Array.from(seen.values());
}

function decodeXmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#0?39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

function getXmlTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'i');
  const m = re.exec(block);
  return m ? decodeXmlEntities(m[1]).trim() : '';
}

function parseMalXml(rawText, defaultStatus = 3) {
  const items = [];
  const blockRe = /<anime\b[^>]*>([\s\S]*?)<\/anime>/gi;
  let m;
  while ((m = blockRe.exec(rawText)) !== null) {
    const block = m[1];
    const title = getXmlTag(block, 'series_title') || getXmlTag(block, 'title');
    const titleRu = getXmlTag(block, 'series_title_ru') || getXmlTag(block, 'russian');
    const status = getXmlTag(block, 'my_status') || getXmlTag(block, 'status');
    const score = normalizeScore(getXmlTag(block, 'my_score') || getXmlTag(block, 'score'));
    const episodes = getXmlTag(block, 'my_watched_episodes') || getXmlTag(block, 'episodes');
    const year = getXmlTag(block, 'series_start') || getXmlTag(block, 'year');

    const item = makeItem({
      titleRu,
      titleOrig: title,
      year,
      status,
      favorite: false,
      score10: score.score10,
      score5: score.score5,
      episodes,
      source: 'xml',
      scheme: 'mal',
      defaultStatus,
    });
    if (item) items.push(item);
  }
  return { format: 'XML (MAL / Shikimori)', items: dedupeItems(items) };
}

function mapGenericObject(entry, defaultStatus = 3, sourceHint = 'json') {
  if (!entry || typeof entry !== 'object') return null;

  // Nested AniList entry format
  if (entry.media && typeof entry.media === 'object') {
    const media = entry.media;
    const sc = normalizeScore(entry.score);
    return makeItem({
      titleRu: media.title?.russian || '',
      titleEng: media.title?.english || '',
      titleOrig: media.title?.romaji || media.title?.native || '',
      altTitles: media.synonyms,
      year: media.seasonYear || media.startDate?.year,
      status: entry.status,
      favorite: Boolean(entry.favorite || entry.isFavorite),
      score10: sc.score10,
      score5: sc.score5,
      episodes: entry.progress,
      source: 'anilist',
      scheme: 'auto',
      defaultStatus,
    });
  }

  // Nested Shikimori GraphQL rate
  const nested = entry.anime && typeof entry.anime === 'object' ? entry.anime : entry.manga && typeof entry.manga === 'object' ? entry.manga : null;
  const ru = entry.target_title_ru ?? entry.title_ru ?? entry.rus_name ?? entry.ru_name ?? entry.russian ?? nested?.russian ?? '';
  const eng = entry.title_eng ?? entry.eng_name ?? entry.en_name ?? entry.english ?? entry.anime_title_eng ?? nested?.english ?? '';
  const orig = entry.target_title ?? entry.title_orig ?? entry.original_title ?? entry.romaji ?? entry.anime_title ?? nested?.name ?? '';
  const altTitles = entry.alt_titles ?? entry.otherNames ?? entry.other_names ?? entry.synonyms ?? nested?.otherNames ?? [];
  const slug = entry.slug_url ?? entry.slug ?? nested?.slug_url ?? '';
  const rawKind = String(entry.lib_kind ?? entry.kind ?? entry.media_type ?? '').toLowerCase();
  const libKind = rawKind.includes('manga') || rawKind.includes('ranobe') ? 'manga' : rawKind.includes('anime') ? 'anime' : '';
  const genericTitle = entry.title ?? entry.name ?? '';

  let titleRu = ru;
  let titleEng = eng;
  let titleOrig = orig;
  if (!titleRu && !titleOrig && !titleEng && genericTitle) {
    if (/[а-яё]/i.test(String(genericTitle))) titleRu = genericTitle;
    else titleOrig = genericTitle;
  } else if (!titleRu && genericTitle && /[а-яё]/i.test(String(genericTitle))) {
    titleRu = genericTitle;
  } else if (!titleOrig && genericTitle && String(genericTitle) !== String(titleRu) && String(genericTitle) !== String(titleEng)) {
    titleOrig = genericTitle;
  }

  const rawStatus = entry.status ?? entry.my_status ?? entry.folder ?? entry.folder_name ?? entry.category ?? entry.list_status ?? entry.list;
  const isLib = sourceHint === 'lib' || entry.site_id != null || entry.rus_name != null || entry.folder_name != null || Boolean(slug);
  const isMal = entry.anime_title != null || entry.anime_id != null;
  const scheme = isMal ? 'mal' : isLib ? 'lib' : 'auto';
  const rawScore = entry.score ?? entry.rating ?? entry.user_score ?? entry.my_score ?? entry.vote;
  const sc = normalizeScore(rawScore, entry.score_scale === 5 ? '5' : 'auto');
  const favorite = Boolean(entry.favorite || entry.is_favorite || entry.isFavorite || /любим|избран/i.test(String(rawStatus || '')));

  return makeItem({
    titleRu,
    titleEng,
    titleOrig,
    altTitles,
    slug,
    libKind,
    year: entry.year ?? entry.release_year ?? entry.seasonYear ?? entry.anime_start_date_string ?? entry.releaseDateString ?? nested?.airedOn?.year,
    status: rawStatus,
    favorite,
    score10: sc.score10,
    score5: sc.score5,
    episodes: entry.episodes ?? entry.num_watched_episodes ?? entry.watched_episodes ?? entry.progress ?? entry.chapters,
    source: isMal ? 'mal' : isLib ? 'lib' : sourceHint,
    scheme,
    defaultStatus,
  });
}

function parseJsonImport(rawText, fileName = '', defaultStatus = 3) {
  const data = JSON.parse(rawText);
  const lowerFile = String(fileName || '').toLowerCase();
  const sourceHint = /anilib|mangalib|ranobelib|lib[-_]/i.test(lowerFile)
    ? 'lib'
    : /animego/i.test(lowerFile)
      ? 'animego'
      : /shiki/i.test(lowerFile)
        ? 'shikimori'
        : 'json';

  // AniList MediaListCollection
  const lists = data?.data?.MediaListCollection?.lists || data?.MediaListCollection?.lists || (Array.isArray(data?.lists) ? data.lists : null);
  if (Array.isArray(lists)) {
    const items = [];
    for (const list of lists) {
      const entries = Array.isArray(list?.entries) ? list.entries : [];
      for (const entry of entries) {
        const mapped = mapGenericObject({ ...entry, status: entry.status || list.status || list.name }, defaultStatus, 'anilist');
        if (mapped) items.push(mapped);
      }
    }
    return { format: 'AniList JSON', items: dedupeItems(items) };
  }

  // Array or wrapper object
  let arr = null;
  if (Array.isArray(data)) {
    arr = data;
  } else if (data && typeof data === 'object') {
    for (const key of ['items', 'list', 'data', 'bookmarks', 'releases', 'anime', 'animes', 'rates', 'user_rates']) {
      if (Array.isArray(data[key])) {
        arr = data[key];
        break;
      }
    }
    // Grouped object by status name: { "Смотрю": [...], "Просмотрено": [...] }
    if (!arr) {
      const grouped = [];
      for (const [k, v] of Object.entries(data)) {
        if (Array.isArray(v)) {
          for (const entry of v) {
            if (typeof entry === 'string') {
              grouped.push(makeItem({ titleRu: /[а-яё]/i.test(entry) ? entry : '', titleOrig: /[а-яё]/i.test(entry) ? '' : entry, status: k, source: sourceHint, scheme: sourceHint === 'lib' ? 'lib' : 'auto', defaultStatus }));
            } else if (entry && typeof entry === 'object') {
              grouped.push(mapGenericObject({ ...entry, status: entry.status ?? k }, defaultStatus, sourceHint));
            }
          }
        }
      }
      if (grouped.length > 0) {
        return { format: 'JSON (по статусам)', items: dedupeItems(grouped) };
      }
    }
  }

  if (!arr) {
    throw new Error('Не удалось найти список тайтлов в этом JSON.');
  }

  const detectedSource = data?.source || sourceHint;
  const items = arr.map((entry) => {
    if (typeof entry === 'string') {
      return makeItem({
        titleRu: /[а-яё]/i.test(entry) ? entry : '',
        titleOrig: /[а-яё]/i.test(entry) ? '' : entry,
        status: defaultStatus,
        source: detectedSource,
        defaultStatus,
      });
    }
    return mapGenericObject(entry, defaultStatus, detectedSource);
  });

  const label = detectedSource === 'lib'
    ? 'AnimeLib / MangaLib JSON'
    : detectedSource === 'animego'
      ? 'AnimeGO JSON'
      : detectedSource === 'shikimori'
        ? 'Shikimori JSON'
        : 'JSON';
  return { format: label, items: dedupeItems(items) };
}

function splitCsvLine(line, delim) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvOrText(rawText, defaultStatus = 3) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'));

  if (!lines.length) {
    throw new Error('Список пуст.');
  }

  const first = lines[0];
  const delim = first.includes('\t') ? '\t' : (first.includes(';') ? ';' : (first.split(',').length >= 3 ? ',' : null));

  if (delim) {
    const headers = splitCsvLine(first, delim).map((h) => h.toLowerCase());
    const looksHeader = headers.some((h) => /title|name|назван|тайтл|status|статус|score|оценк|год|year/.test(h));
    if (looksHeader) {
      const idx = (re) => headers.findIndex((h) => re.test(h));
      const ruIdx = idx(/title_ru|ru_name|rus|russian|рус|назван|тайтл/);
      const origIdx = idx(/orig|eng|english|romaji|ориг|name/);
      const fallbackIdx = ruIdx >= 0 ? ruIdx : (origIdx >= 0 ? origIdx : 0);
      const statusIdx = idx(/status|статус|folder|папк|категор/);
      const scoreIdx = idx(/score|rating|оценк|vote/);
      const yearIdx = idx(/year|год/);

      const items = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i], delim);
        const ru = ruIdx >= 0 ? cols[ruIdx] : cols[fallbackIdx];
        const orig = origIdx >= 0 && origIdx !== ruIdx ? cols[origIdx] : '';
        const sc = scoreIdx >= 0 ? normalizeScore(cols[scoreIdx]) : { score10: null, score5: null };
        const item = makeItem({
          titleRu: /[а-яё]/i.test(ru || '') ? ru : '',
          titleOrig: /[а-яё]/i.test(ru || '') ? orig : (orig || ru),
          year: yearIdx >= 0 ? cols[yearIdx] : null,
          status: statusIdx >= 0 ? cols[statusIdx] : defaultStatus,
          score10: sc.score10,
          score5: sc.score5,
          source: 'csv',
          defaultStatus,
        });
        if (item) items.push(item);
      }
      return { format: 'CSV / TSV', items: dedupeItems(items) };
    }
  }

  // Plain text lines: "Название — Просмотрено — 8/10", "Название | watching | 9", or bare "Название"
  const items = [];
  for (const rawLine of lines) {
    // Strip leading numbering like "1. " or "- " or "• "
    const line = rawLine.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '').trim();
    if (!line) continue;

    const parts = line.split(/\s*(?:\||\t|—|–|\s-\s|;)\s*/).map((p) => p.trim()).filter(Boolean);
    let title = parts[0] || line;
    let status = defaultStatus;
    let score = { score10: null, score5: null };
    let year = null;

    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      if (/^(?:10|[1-9])(?:\s*\/\s*(?:10|5))?$/.test(part) || /(?:оценк|score|rating)/i.test(part)) {
        const scorePart = part.replace(/^(?:оценк[аи]?|score|rating)\s*:?\s*/i, '');
        score = normalizeScore(scorePart, /\/\s*5\b/.test(part) ? '5' : 'auto');
      } else if (/^(19\d{2}|20\d{2})$/.test(part)) {
        year = Number(part);
      } else if (/смотр|читаю|просмотр|прочитан|заплан|план|отложен|пауз|брошен|дроп|любим|избран|watching|completed|planned|on[_\s-]?hold|dropped|reading/i.test(part)) {
        status = part;
      } else if (i === 1 && parts.length >= 2 && !year) {
        // Might be an original title after separator
        title = `${title}`;
      }
    }

    const ym = /\((19\d{2}|20\d{2})\)\s*$/.exec(title);
    if (ym && !year) {
      year = Number(ym[1]);
      title = title.slice(0, ym.index).trim();
    }

    const isRu = /[а-яё]/i.test(title);
    const item = makeItem({
      titleRu: isRu ? title : '',
      titleOrig: isRu ? '' : title,
      year,
      status,
      score10: score.score10,
      score5: score.score5,
      source: 'text',
      defaultStatus,
    });
    if (item) items.push(item);
  }
  return { format: 'Текстовый список', items: dedupeItems(items) };
}

function parseImportContent(rawText, fileName = '', defaultStatus = 3) {
  const clean = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!clean) {
    throw new Error('Файл или текст пустой.');
  }

  if (clean.startsWith('<') || /\.xml$/i.test(fileName)) {
    const res = parseMalXml(clean, defaultStatus);
    if (!res.items.length) {
      throw new Error('В XML не найдено ни одного тега <anime>.');
    }
    return res;
  }

  if (clean.startsWith('{') || clean.startsWith('[')) {
    return parseJsonImport(clean, fileName, defaultStatus);
  }

  return parseCsvOrText(clean, defaultStatus);
}

function extractUsername(input, kind) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Введите никнейм или ссылку на профиль.');

  if (kind === 'shikimori') {
    const m = /shikimori\.(?:one|io|me)\/([^/?#]+)/i.exec(raw);
    return decodeURIComponent(m ? m[1] : raw.replace(/^@/, '')).trim();
  }
  if (kind === 'mal') {
    const m = /myanimelist\.net\/(?:profile|animelist)\/([^/?#]+)/i.exec(raw);
    return decodeURIComponent(m ? m[1] : raw.replace(/^@/, '')).trim();
  }
  if (kind === 'anilist') {
    const m = /anilist\.co\/user\/([^/?#]+)/i.exec(raw);
    return decodeURIComponent(m ? m[1] : raw.replace(/^@/, '')).trim();
  }
  return raw;
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function fetchShikimoriList(input) {
  const nick = extractUsername(input, 'shikimori');
  const mirrors = ['https://shikimori.one', 'https://shikimori.io'];
  let lastErr = null;

  for (const base of mirrors) {
    try {
      const user = await fetchJson(`${base}/api/users/${encodeURIComponent(nick)}`);
      if (!user?.id) throw new Error('Пользователь не найден');
      const userId = String(user.id);
      const items = [];

      for (let page = 1; page <= 30; page++) {
        const gql = await fetchJson(`${base}/api/graphql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `query($uid: ID!, $page: PositiveInt!) {
              userRates(userId: $uid, targetType: Anime, limit: 50, page: $page) {
                status
                score
                episodes
                anime {
                  id
                  name
                  russian
                  english
                  airedOn { year }
                }
              }
            }`,
            variables: { uid: userId, page },
          }),
        });

        if (gql?.errors?.length) {
          throw new Error(gql.errors[0].message || 'Ошибка Shikimori GraphQL');
        }
        const rates = gql?.data?.userRates;
        if (!Array.isArray(rates) || !rates.length) break;

        for (const rate of rates) {
          const mapped = mapGenericObject(rate, 3, 'shikimori');
          if (mapped) items.push(mapped);
        }
        if (rates.length < 50) break;
      }

      if (!items.length) {
        throw new Error('Список аниме пуст или закрыт настройками приватности.');
      }
      return {
        format: `Shikimori (${user.nickname || nick})`,
        profileName: user.nickname || nick,
        items: dedupeItems(items),
      };
    } catch (err) {
      lastErr = err;
      if (err?.status === 404) {
        throw new Error(`Профиль «${nick}» не найден на Shikimori.`);
      }
    }
  }

  throw new Error(lastErr?.message || 'Не удалось загрузить список с Shikimori.');
}

async function fetchMalList(input) {
  const nick = extractUsername(input, 'mal');
  const items = [];

  for (let offset = 0; offset < 3000; offset += 300) {
    let page;
    try {
      page = await fetchJson(
        `https://myanimelist.net/animelist/${encodeURIComponent(nick)}/load.json?offset=${offset}&status=7`
      );
    } catch (err) {
      if (offset === 0) {
        if (err?.status === 404) throw new Error(`Профиль «${nick}» не найден на MyAnimeList.`);
        if (err?.status === 400 || err?.status === 403) {
          throw new Error('Список скрыт настройками приватности MyAnimeList.');
        }
        throw new Error(`Ошибка MyAnimeList: ${err?.message || 'сеть недоступна'}`);
      }
      break;
    }

    if (!Array.isArray(page) || !page.length) break;
    for (const entry of page) {
      const mapped = mapGenericObject(entry, 3, 'mal');
      if (mapped) items.push(mapped);
    }
    if (page.length < 300) break;
  }

  if (!items.length) {
    throw new Error('Список пуст или скрыт на MyAnimeList.');
  }
  return {
    format: `MyAnimeList (${nick})`,
    profileName: nick,
    items: dedupeItems(items),
  };
}

async function fetchAniList(input) {
  const nick = extractUsername(input, 'anilist');
  let res;
  try {
    res = await fetchJson('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query($name: String!) {
          MediaListCollection(userName: $name, type: ANIME) {
            user { name }
            lists {
              name
              status
              entries {
                status
                score(format: POINT_10)
                progress
                media {
                  seasonYear
                  startDate { year }
                  title { romaji english native }
                }
              }
            }
          }
        }`,
        variables: { name: nick },
      }),
    });
  } catch (err) {
    if (err?.status === 404) throw new Error(`Профиль «${nick}» не найден на AniList.`);
    throw new Error(`Ошибка AniList: ${err?.message || 'сеть недоступна'}`);
  }

  if (res?.errors?.length) {
    throw new Error(res.errors[0].message || 'Не удалось загрузить профиль AniList.');
  }

  const parsed = parseJsonImport(JSON.stringify(res), 'anilist.json', 3);
  if (!parsed.items.length) {
    throw new Error('Список аниме пуст или закрыт на AniList.');
  }
  return {
    format: `AniList (${res?.data?.MediaListCollection?.user?.name || nick})`,
    profileName: res?.data?.MediaListCollection?.user?.name || nick,
    items: parsed.items,
  };
}

async function fetchProfileList(source, input) {
  if (source === 'shikimori') return fetchShikimoriList(input);
  if (source === 'mal') return fetchMalList(input);
  if (source === 'anilist') return fetchAniList(input);
  throw new Error('Этот сайт не поддерживает прямой импорт по нику — используйте файл или скрипт для консоли.');
}

async function pickAndReadImportFile(win, defaultStatus = 3) {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Выберите файл со списком аниме',
    properties: ['openFile'],
    filters: [
      { name: 'Списки аниме (JSON, XML, XML.GZ, CSV, TXT)', extensions: ['json', 'xml', 'gz', 'csv', 'tsv', 'txt'] },
      { name: 'Все файлы', extensions: ['*'] },
    ],
  });
  if (canceled || !filePaths?.length) return { canceled: true };

  const filePath = filePaths[0];
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_IMPORT_BYTES) {
    throw new Error('Файл слишком большой (максимум 25 МБ).');
  }

  let buf = fs.readFileSync(filePath);
  const fileName = path.basename(filePath);
  if (/\.gz$/i.test(fileName)) {
    buf = zlib.gunzipSync(buf, { maxOutputLength: MAX_IMPORT_BYTES });
  }
  const rawText = buf.toString('utf8');
  const parsed = parseImportContent(rawText, fileName.replace(/\.gz$/i, ''), defaultStatus);
  return {
    canceled: false,
    fileName,
    ...parsed,
  };
}

async function saveUnmatchedReport(win, lines) {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Сохранить список ненайденных тайтлов',
    defaultPath: 'anixartmet-unmatched.txt',
    filters: [{ name: 'Текстовый файл', extensions: ['txt'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  const text = (Array.isArray(lines) ? lines : []).join('\r\n');
  fs.writeFileSync(filePath, '\uFEFF' + text, 'utf8');
  return { canceled: false, filePath };
}

async function enrichLibMetadata(slug, libKind) {
  const cleanSlug = String(slug || '').trim().replace(/^\/+|\/+$/g, '');
  if (!cleanSlug || !/^[a-z0-9_-]{2,180}$/i.test(cleanSlug)) return null;
  const kind = libKind === 'anime' ? 'anime' : 'manga';
  const siteId = kind === 'anime' ? '5' : '1';
  const referer = kind === 'anime' ? 'https://anilib.me/' : 'https://mangalib.me/';
  try {
    const res = await fetchJson(
      `https://api.cdnlibs.org/api/${kind}/${encodeURIComponent(cleanSlug)}?fields[]=otherNames&fields[]=eng_name`,
      { headers: { Referer: referer, 'Site-Id': siteId } }
    );
    const d = res?.data;
    if (!d) return null;
    const alt = cleanAltTitles(d.otherNames, new Set([d.rus_name, d.eng_name, d.name].filter(Boolean).map((s) => String(s).toLowerCase())));
    return {
      titleRu: cleanTitle(d.rus_name),
      titleEng: cleanTitle(d.eng_name),
      titleOrig: cleanTitle(d.name),
      altTitles: alt,
      year: extractYear(d.releaseDateString || d.releaseDate),
    };
  } catch {
    return null;
  }
}

module.exports = {
  normalizeStatus,
  normalizeScore,
  parseImportContent,
  fetchProfileList,
  enrichLibMetadata,
  pickAndReadImportFile,
  saveUnmatchedReport,
};
