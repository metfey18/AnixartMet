export const IMPORT_STATUS_META = {
    1: { label: "Смотрю", color: "#3b82f6" },
    2: { label: "В планах", color: "#a855f7" },
    3: { label: "Просмотрено", color: "#22c55e" },
    4: { label: "Отложено", color: "#f59e0b" },
    5: { label: "Брошено", color: "#ef4444" },
};

const STOP_WORDS = new Set([
    "тв", "tv", "сезон", "season", "часть", "part", "the", "a", "an", "of", "in", "on", "to", "no", "na", "wa",
]);

function romanToNumber(token) {
    const map = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
    return map[token] || token;
}

export function normalizeForMatch(raw) {
    return String(raw || "")
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[«»"'`’“”:,.;!?()[\]{}—–\-_/\\]+/g, " ")
        .replace(/\b(ii|iii|iv|v|vi)\b/g, (m) => romanToNumber(m))
        .replace(/\s+/g, " ")
        .trim();
}

function tokenize(norm) {
    return norm
        .split(" ")
        .map((t) => t.trim())
        .filter((t) => t && !STOP_WORDS.has(t));
}

function detectFormatTag(norm) {
    if (/\b(фильм|movie|film|劇場版)\b/.test(norm)) return "movie";
    if (/\b(ova|ова)\b/.test(norm)) return "ova";
    if (/\b(ona|она)\b/.test(norm)) return "ona";
    if (/\b(спешл|special|спецвыпуск)\b/.test(norm)) return "special";
    return "series";
}

function extractSeasonNumber(norm) {
    const m1 = /(\d+)\s*(?:сезон|season|часть|part|s\b)/.exec(norm);
    if (m1) return Number(m1[1]);
    const m2 = /(?:сезон|season|часть|part)\s*(\d+)/.exec(norm);
    if (m2) return Number(m2[1]);
    const tail = /\s([2-9])$/.exec(norm);
    if (tail) return Number(tail[1]);
    return 1;
}

function scorePair(wantRaw, candRaw) {
    const want = normalizeForMatch(wantRaw);
    const cand = normalizeForMatch(candRaw);
    if (!want || !cand) return 0;
    if (want === cand) return 100;

    let score = 0;
    const wantTokens = tokenize(want);
    const candTokens = tokenize(cand);
    if (!wantTokens.length || !candTokens.length) return 0;

    if (wantTokens.join(" ") === candTokens.join(" ")) {
        return 96;
    }

    const wantSet = new Set(wantTokens);
    const candSet = new Set(candTokens);
    let overlap = 0;
    for (const t of wantSet) {
        if (candSet.has(t)) overlap++;
    }
    const union = new Set([...wantSet, ...candSet]).size;
    const jaccard = union > 0 ? overlap / union : 0;
    const recall = wantSet.size > 0 ? overlap / wantSet.size : 0;
    score = jaccard * 72 + recall * 18;

    if (cand.includes(want) || want.includes(cand)) {
        const lenRatio = Math.min(want.length, cand.length) / Math.max(want.length, cand.length);
        score = Math.max(score, 50 + lenRatio * 34);
    }

    // Penalize format or season mismatch so "Наруто" doesn't pick a movie/season 2
    if (detectFormatTag(want) !== detectFormatTag(cand)) score -= 22;
    if (extractSeasonNumber(want) !== extractSeasonNumber(cand)) score -= 18;

    return score;
}

export function matchReleaseCandidate(item, candidates) {
    if (!Array.isArray(candidates) || !candidates.length) {
        return { release: null, confidence: "none", score: 0 };
    }

    const wantTitles = [item.titleRu, item.titleOrig].filter(Boolean);
    let best = null;
    let bestScore = -999;

    for (const rel of candidates) {
        const candTitles = [rel.title_ru, rel.title_original, rel.title_alt].filter(Boolean);
        let relScore = 0;
        for (const w of wantTitles) {
            for (const c of candTitles) {
                relScore = Math.max(relScore, scorePair(w, c));
            }
        }

        if (item.year && rel.year) {
            const diff = Math.abs(Number(item.year) - Number(rel.year));
            if (diff === 0) relScore += 18;
            else if (diff === 1) relScore += 8;
            else if (diff >= 3) relScore -= 14;
        }

        if (relScore > bestScore) {
            bestScore = relScore;
            best = rel;
        }
    }

    if (!best || bestScore < 42) {
        return { release: null, confidence: "none", score: Math.max(0, Math.round(bestScore)) };
    }
    return {
        release: best,
        confidence: bestScore >= 78 ? "high" : "medium",
        score: Math.round(bestScore),
    };
}

export const EXPORT_SCRIPTS = {
    lib: {
        name: "AnimeLib / MangaLib",
        steps: [
            "Откройте страницу своих закладок на anilib.me, animelib.org или mangalib.me (нужно быть авторизованным).",
            "Нажмите F12 → вкладка Console, вставьте скрипт ниже и нажмите Enter.",
            "Дождитесь окончания прохода по вкладкам — браузер сам скачает lib-export.json. Перетащите его сюда!",
        ],
        code: `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
  const normStatus = (t) => clean(t).replace(/\\d+\\s*$/, "").trim();
  const knownTabs = ["Смотрю", "Читаю", "В планах", "Запланировано", "Буду читать", "Просмотрено", "Прочитано", "Отложено", "Брошено", "Любимые", "Пересматриваю", "Перечитываю"];
  const findTabs = () => {
    const els = Array.from(document.querySelectorAll('.menu-item, .tabs-item, [role="tab"], a[href*="status="], button'));
    const found = [];
    const seen = new Set();
    for (const el of els) {
      const label = normStatus(el.querySelector('.menu-item__text, .tabs-item__inner')?.textContent || el.textContent);
      if (knownTabs.includes(label) && !seen.has(label) && el.offsetParent !== null) {
        seen.add(label);
        found.push({ el, label });
      }
    }
    return found;
  };
  const collectCards = (statusLabel) => {
    const map = new Map();
    const links = Array.from(document.querySelectorAll('a[href*="/anime/"], a[href*="/manga/"], a[href*="/ranobe/"]'));
    for (const a of links) {
      const href = a.getAttribute("href") || "";
      if (/\\/(user|team|chapter|watch|read|episodes|characters|reviews)\\b/i.test(href)) continue;
      const card = a.closest('[class*="card"], [class*="item"], [class*="row"], article, li') || a;
      const titleEl = card.querySelector('[class*="name"], [class*="title"], h3, h4') || a;
      const title = clean(titleEl?.textContent || a.getAttribute("title") || "");
      if (!title || title.length < 2) continue;
      const origEl = card.querySelector('[class*="orig"], [class*="eng"], [class*="alt"], [class*="sub"]');
      const orig = clean(origEl?.textContent || "");
      const key = href.split("?")[0] || title.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          title_ru: /[а-яё]/i.test(title) ? title : "",
          title_orig: /[а-яё]/i.test(title) ? (orig && orig !== title ? orig : "") : title,
          status: statusLabel,
          source: "lib",
        });
      }
    }
    return Array.from(map.values());
  };
  const scrollAll = async () => {
    let same = 0, last = 0;
    for (let i = 0; i < 25 && same < 3; i++) {
      window.scrollTo(0, document.body.scrollHeight);
      await sleep(750);
      const count = document.querySelectorAll('a[href*="/anime/"], a[href*="/manga/"], a[href*="/ranobe/"]').length;
      if (count === last) same++; else { same = 0; last = count; }
    }
  };
  const tabs = findTabs();
  const out = [];
  if (tabs.length) {
    for (const t of tabs) {
      console.log("[AnixartMet] Собираю вкладку:", t.label);
      t.el.click();
      await sleep(1100);
      await scrollAll();
      out.push(...collectCards(t.label));
    }
  } else {
    console.log("[AnixartMet] Вкладки не найдены, собираю текущую страницу...");
    await scrollAll();
    out.push(...collectCards("Просмотрено"));
  }
  const blob = new Blob([JSON.stringify({ source: "lib", items: out }, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "lib-export.json";
  a.click();
  console.log("[AnixartMet] Готово! Собрано записей:", out.length);
})();`,
    },
    animego: {
        name: "AnimeGO",
        steps: [
            "Откройте свой список аниме в профиле на animego.org / animego.me (вкладка «Смотрю», «Просмотрено» или весь список).",
            "Нажмите F12 → вкладка Console, вставьте скрипт ниже и нажмите Enter.",
            "Браузер сам скачает animego-export.json. Перетащите его в окно импорта!",
        ],
        code: `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
  const statusList = ["Смотрю", "В планах", "Запланировано", "Просмотрено", "Отложено", "Брошено", "Пересматриваю"];
  const collectPage = (fallbackStatus) => {
    const map = new Map();
    const rows = Array.from(document.querySelectorAll('.animes-list-item, .mylist-item, .animes-grid-item, .animes-item, tr[data-id], [class*="mylist"] [class*="item"]'));
    const targets = rows.length ? rows : Array.from(document.querySelectorAll('a[href*="/anime/"]')).map((a) => a.closest('div, li, tr') || a);
    for (const row of targets) {
      const link = row.matches?.('a[href*="/anime/"]') ? row : row.querySelector?.('a[href*="/anime/"]');
      if (!link) continue;
      const href = link.getAttribute("href") || "";
      if (/\\/(episode|comment|review)/i.test(href)) continue;
      const ru = clean(row.querySelector('.h5 a, .animes-item-title a, .media-title a, [class*="title"] a')?.textContent || link.textContent);
      if (!ru || ru.length < 2) continue;
      const orig = clean(row.querySelector('.text-gray-dark-6, .animes-item-original-title, [class*="original"]')?.textContent || "");
      const yearMatch = /(19\\d{2}|20\\d{2})/.exec(row.textContent || "");
      const scoreEl = row.querySelector('[class*="rating"], [class*="score"], .badge');
      const scoreMatch = /\\b(10|[1-9])\\b/.exec(clean(scoreEl?.textContent || ""));
      let status = fallbackStatus;
      const txt = clean(row.textContent || "");
      for (const s of statusList) { if (txt.includes(s)) { status = s; break; } }
      const key = href.split("?")[0] || ru.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          title_ru: ru,
          title_orig: orig && orig !== ru ? orig : "",
          year: yearMatch ? Number(yearMatch[1]) : null,
          status,
          score: scoreMatch ? Number(scoreMatch[1]) : null,
          source: "animego",
        });
      }
    }
    return Array.from(map.values());
  };
  let same = 0, last = 0;
  for (let i = 0; i < 20 && same < 3; i++) {
    window.scrollTo(0, document.body.scrollHeight);
    await sleep(650);
    const n = document.querySelectorAll('a[href*="/anime/"]').length;
    if (n === last) same++; else { same = 0; last = n; }
  }
  const activeTab = clean(document.querySelector('.nav-link.active, .tabs-item.is-active, [aria-selected="true"]')?.textContent || "").replace(/\\d+\\s*$/, "").trim();
  const out = collectPage(statusList.includes(activeTab) ? activeTab : "Просмотрено");
  const blob = new Blob([JSON.stringify({ source: "animego", items: out }, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "animego-export.json";
  a.click();
  console.log("[AnixartMet] Готово! Собрано записей:", out.length);
})();`,
    },
};
