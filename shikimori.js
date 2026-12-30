(function () {
  'use strict';

  var SHIKIMORI_HOSTS = ['https://shikimori.rip', 'https://shikimori.io'];
  var KODIK_API = 'https://kodik-api.com';
  var KODIK_TOKENS = [
    '56a768d08f43091901c44b54fe970049',
    '41dd95f84c21719b09d6c71182237a25',
    '77b567ec164db6ca9162d2f3dc4948c3'
  ];
  var PAGE_SIZE = 12;
  var FILTERS_KEY = 'shikimori_filters_v1';

  var KIND_OPTIONS = [
    { code: 'tv', title: 'ТВ-сериал' },
    { code: 'movie', title: 'Фильм' },
    { code: 'ova', title: 'OVA' },
    { code: 'ona', title: 'ONA' },
    { code: 'special', title: 'Спешл' },
    { code: 'tv_special', title: 'ТВ-спешл' },
    { code: 'music', title: 'Музыкальное видео' },
    { code: 'pv', title: 'Проморолик' },
    { code: 'cm', title: 'Рекламный ролик' }
  ];
  var STATUS_OPTIONS = [
    { code: 'anons', title: 'Анонс' },
    { code: 'ongoing', title: 'Выходит' },
    { code: 'released', title: 'Завершено' }
  ];
  var ORDER_OPTIONS = [
    { code: 'popularity', title: 'По популярности' },
    { code: 'aired_on', title: 'По дате выхода' },
    { code: 'ranked', title: 'По рейтингу' },
    { code: 'ranked_shiki', title: 'По рейтингу Shikimori' },
    { code: 'name', title: 'По алфавиту' },
    { code: 'id', title: 'По ID' },
    { code: 'id_desc', title: 'По ID, сначала новые' },
    { code: 'kind', title: 'По типу' },
    { code: 'episodes', title: 'По числу серий' },
    { code: 'status', title: 'По статусу' },
    { code: 'random', title: 'В случайном порядке' },
    { code: 'ranked_random', title: 'Случайно из рейтинговых' },
    { code: 'created_at', title: 'По дате добавления' },
    { code: 'created_at_desc', title: 'По дате добавления, сначала новые' }
  ];

  var KIND_LABELS = {
    tv: 'ТВ',
    movie: 'Фильм',
    ova: 'OVA',
    ona: 'ONA',
    special: 'Спешл',
    tv_special: 'ТВ-спешл',
    music: 'Музыка',
    pv: 'PV',
    cm: 'CM'
  };
  var STATUS_LABELS = {
    anons: 'Анонс',
    ongoing: 'Выходит',
    released: 'Завершено'
  };
  var SEASON_LABELS = {
    winter: 'Зима',
    spring: 'Весна',
    summer: 'Лето',
    fall: 'Осень'
  };

  var CATALOG_QUERY =
    'query Catalog($page: Int, $limit: Int, $order: OrderEnum, $kind: AnimeKindString, ' +
    '$status: AnimeStatusString, $genre: String, $season: SeasonString, $search: String) {' +
    ' animes(page: $page, limit: $limit, order: $order, kind: $kind, status: $status, ' +
    'genre: $genre, season: $season, search: $search) {' +
    ' id name russian english japanese kind score status season airedOn { year } ' +
    ' poster { originalUrl previewUrl } } }';

  var DETAIL_QUERY =
    'query AnimeDetail($ids: String, $limit: Int) {' +
    ' animes(ids: $ids, limit: $limit) { id score fandubbers fansubbers } }';

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function toMap(list) {
    var map = {};
    var i;
    for (i = 0; i < list.length; i++) map[list[i].code] = list[i];
    return map;
  }

  var KIND_MAP = toMap(KIND_OPTIONS);
  var STATUS_MAP = toMap(STATUS_OPTIONS);
  var ORDER_MAP = toMap(ORDER_OPTIONS);

  function defaultFilters() {
    return { kind: '', status: '', genre: '', seasons: '', sort: 'popularity' };
  }

  function isValidGenre(value) {
    return /^\d+$/.test(String(value));
  }

  function isValidSeason(value) {
    return /^(winter|spring|summer|fall)_\d{4}$/.test(String(value)) ||
      /^\d{4}_\d{4}$/.test(String(value)) ||
      /^(199|198)x$/.test(String(value)) ||
      String(value) === 'ancient';
  }

  function cleanString(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/^\s+|\s+$/g, '');
  }

  function sanitizeFilters(raw) {
    var input = raw && typeof raw === 'object' ? raw : {};
    var result = defaultFilters();

    if (hasOwn(KIND_MAP, String(input.kind))) result.kind = String(input.kind);
    if (hasOwn(STATUS_MAP, String(input.status))) result.status = String(input.status);
    if (input.genre !== undefined && input.genre !== null && isValidGenre(input.genre)) {
      result.genre = String(input.genre);
    }
    if (input.seasons !== undefined && input.seasons !== null && isValidSeason(input.seasons)) {
      result.seasons = String(input.seasons);
    }
    if (input.season !== undefined && input.season !== null && isValidSeason(input.season)) {
      result.seasons = String(input.season);
    }
    if (hasOwn(ORDER_MAP, String(input.sort))) result.sort = String(input.sort);
    return result;
  }

  function parseSavedFilters(raw) {
    if (!raw) return defaultFilters();
    try {
      var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return sanitizeFilters(parsed);
    } catch (e) {
      return defaultFilters();
    }
  }

  function formatScore(value) {
    var score = Number(value);
    if (!isFinite(score) || score <= 0) return '';
    return (Math.round(score * 10) / 10).toFixed(1);
  }

  function resolveUrl(path, host) {
    if (!path) return '';
    var value = String(path);
    if (/^https?:\/\//i.test(value)) return value;
    if (value.indexOf('//') === 0) return 'https:' + value;
    var base = String(host || SHIKIMORI_HOSTS[0]).replace(/\/+$/, '');
    if (value.charAt(0) === '/') return base + value;
    return base + '/' + value;
  }

  function pickTitle(item, lang) {
    var data = item || {};
    var language = String(lang || 'ru').toLowerCase();
    if (language.indexOf('ru') === 0 || language.indexOf('uk') === 0) {
      return data.russian || data.name || data.english || data.japanese || '';
    }
    return data.name || data.english || data.russian || data.japanese || '';
  }

  function translateKind(kind) {
    return KIND_LABELS[kind] || kind || '';
  }

  function translateStatus(status) {
    return STATUS_LABELS[status] || status || '';
  }

  function capFirst(value) {
    var text = String(value || '');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  function formatSeason(season) {
    if (!season) return '';
    var parts = String(season).split('_');
    var name = SEASON_LABELS[parts[0]] || capFirst(parts[0]);
    return parts[1] ? name + ' ' + parts[1] : name;
  }

  function getSeasonForDate(date) {
    var month = date.getMonth();
    var season = ['winter', 'winter', 'winter', 'spring', 'spring', 'spring',
      'summer', 'summer', 'summer', 'fall', 'fall', 'fall'][month];
    return season + '_' + date.getFullYear();
  }

  function seasonOptions(now) {
    var current = now instanceof Date ? now : new Date();
    var base = new Date(current.getFullYear(), current.getMonth(), 1);
    var result = [];
    var seen = {};
    var i;
    var code;

    for (i = 0; i < 4; i++) {
      var next = new Date(base.getFullYear(), base.getMonth() + i * 3, 1);
      code = getSeasonForDate(next);
      if (!seen[code]) {
        seen[code] = true;
        result.push({ code: code, title: formatSeason(code) });
      }
    }

    var year = current.getFullYear();
    for (var start = year; start >= 2000; start -= 10) {
      var end = Math.max(start - 9, 2000);
      code = end + '_' + start;
      if (!seen[code]) {
        seen[code] = true;
        result.push({ code: code, title: end + '–' + start });
      }
    }

    var tail = [
      { code: '199x', title: '1990-е' },
      { code: '198x', title: '1980-е' },
      { code: 'ancient', title: 'Древность' }
    ];
    for (i = 0; i < tail.length; i++) {
      if (!seen[tail[i].code]) result.push(tail[i]);
    }
    return result;
  }

  function buildCatalogVariables(params) {
    var input = params || {};
    var page = parseInt(input.page, 10);
    if (!isFinite(page) || page < 1) page = 1;

    var sort = hasOwn(ORDER_MAP, String(input.sort)) ? String(input.sort) : 'popularity';
    var variables = { page: page, limit: PAGE_SIZE, order: sort };

    if (hasOwn(KIND_MAP, String(input.kind))) variables.kind = String(input.kind);
    if (hasOwn(STATUS_MAP, String(input.status))) variables.status = String(input.status);
    if (input.genre !== undefined && input.genre !== null && isValidGenre(input.genre)) {
      variables.genre = String(input.genre);
    }
    var season = input.seasons !== undefined && input.seasons !== null ? input.seasons : input.season;
    if (season !== undefined && season !== null && isValidSeason(season)) {
      variables.season = String(season);
    }
    var search = cleanString(input.search);
    if (search) variables.search = search;
    return variables;
  }

  function extractGraphQLError(payload) {
    if (!payload || !payload.errors || !payload.errors.length) return '';
    var messages = [];
    var i;
    for (i = 0; i < payload.errors.length; i++) {
      if (payload.errors[i] && payload.errors[i].message) messages.push(payload.errors[i].message);
    }
    return messages.join('; ');
  }

  function normalizeCatalogResponse(payload, host, lang) {
    var list = payload && payload.data && payload.data.animes;
    if (!Array.isArray(list)) return [];
    var result = [];
    var i;
    for (i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var poster = item.poster || {};
      var primary = poster.previewUrl || poster.originalUrl || '';
      var fallback = poster.originalUrl || poster.previewUrl || '';
      result.push({
        id: String(item.id),
        name: item.name || '',
        russian: item.russian || '',
        english: item.english || '',
        japanese: item.japanese || '',
        title: pickTitle(item, lang),
        kind: item.kind || '',
        status: item.status || '',
        season: item.season || '',
        score: item.score,
        year: item.airedOn && item.airedOn.year ? item.airedOn.year : null,
        img: resolveUrl(primary, host),
        imgFallback: resolveUrl(fallback, host)
      });
    }
    return result;
  }

  function normalizeTitle(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^\s+|\s+$/g, '');
  }

  function cleanName(value) {
    if (!value) return '';
    return String(value)
      .replace(/\b(Season|Part)\s*\d*\.?\d*\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/^\s+|\s+$/g, '');
  }

  function pickForwardTmdbMapping(mapping) {
    if (!mapping || typeof mapping !== 'object') return null;
    var id = Number(mapping.themoviedb);
    if (!isFinite(id) || id <= 0) return null;
    var season = mapping['themoviedb-season'];
    return {
      tmdbId: id,
      season: season === null || season === undefined || season === '' ? null : Number(season)
    };
  }

  function pickReverseTmdbMapping(mapping, method) {
    if (!Array.isArray(mapping) || !mapping.length) return '';
    var wanted = method === 'movie' ? 'MOVIE' : 'TV';
    var candidates = [];
    var i;
    for (i = 0; i < mapping.length; i++) {
      var item = mapping[i];
      if (!item || !item.myanimelist) continue;
      if (String(item.media || '').toUpperCase() !== wanted) continue;
      candidates.push(item);
    }
    if (!candidates.length) return '';
    candidates.sort(function (a, b) {
      var sa = Number(a['themoviedb-season'] || 0);
      var sb = Number(b['themoviedb-season'] || 0);
      return sa - sb;
    });
    return String(candidates[0].myanimelist);
  }

  function animeYear(item) {
    if (!item) return 0;
    if (item.airedOn && item.airedOn.year) return Number(item.airedOn.year) || 0;
    if (item.aired_on) return parseInt(String(item.aired_on).slice(0, 4), 10) || 0;
    return 0;
  }

  function compatibleKind(kind, method) {
    if (!method) return true;
    if (method === 'movie') return kind === 'movie';
    return ['tv', 'ova', 'ona', 'special', 'tv_special'].indexOf(kind) !== -1;
  }

  function findConfidentMatch(items, cardData) {
    if (!Array.isArray(items) || !cardData) return null;
    var wanted = [];
    var rawTitles = Array.isArray(cardData.titles) ? cardData.titles : [];
    var i;
    for (i = 0; i < rawTitles.length; i++) {
      var normalized = normalizeTitle(rawTitles[i]);
      if (normalized && wanted.indexOf(normalized) === -1) wanted.push(normalized);
    }
    var matches = [];
    for (i = 0; i < items.length; i++) {
      var item = items[i] || {};
      var names = [item.name, item.russian, item.english];
      var sameTitle = false;
      var j;
      for (j = 0; j < names.length; j++) {
        var name = normalizeTitle(names[j]);
        if (name && wanted.indexOf(name) !== -1) {
          sameTitle = true;
          break;
        }
      }
      if (!sameTitle) continue;
      var year = animeYear(item);
      var sameYear = !cardData.year || !year || Math.abs(cardData.year - year) <= 1;
      if (!sameYear) continue;
      if (!compatibleKind(item.kind, cardData.method)) continue;
      matches.push(item);
    }
    return matches.length === 1 ? matches[0] : null;
  }

  function isAnimeMetadata(source) {
    if (!source || typeof source !== 'object') return false;
    var genreIds = Array.isArray(source.genre_ids) ? source.genre_ids : [];
    var genres = Array.isArray(source.genres) ? source.genres : [];
    var isAnimation = genreIds.indexOf(16) !== -1 || genres.some(function (genre) {
      return genre && Number(genre.id) === 16;
    });
    return isAnimation && source.original_language === 'ja';
  }

  function cleanList(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (list[i] === null || list[i] === undefined) continue;
      var value = cleanString(list[i]);
      if (value) out.push(value);
    }
    return out;
  }

  function normalizeDetail(payload, fallbackId) {
    var item = payload;
    if (payload && payload.data && Array.isArray(payload.data.animes)) {
      item = payload.data.animes[0] || null;
    }
    if (!item) {
      return { id: String(fallbackId || ''), score: 0, fandubbers: [], fansubbers: [] };
    }
    var score = Number(item.score);
    return {
      id: String(item.id || fallbackId || ''),
      score: isFinite(score) && score > 0 ? score : 0,
      fandubbers: cleanList(item.fandubbers),
      fansubbers: cleanList(item.fansubbers)
    };
  }

  function normalizeGenreList(payload) {
    if (!Array.isArray(payload)) return [];
    var result = [];
    var i;
    for (i = 0; i < payload.length; i++) {
      var item = payload[i];
      if (!item || item.entry_type !== 'Anime') continue;
      result.push({ id: String(item.id), title: item.russian || item.name || String(item.id) });
    }
    return result;
  }

  function readCacheJson(raw) {
    if (!raw) return {};
    try {
      var value = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
      return value;
    } catch (e) {
      return {};
    }
  }

  function pruneCache(value, now, ttl, limit) {
    var current = typeof now === 'number' ? now : Date.now();
    var source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    var keys = [];
    var key;
    for (key in source) {
      if (!hasOwn(source, key)) continue;
      var entry = source[key];
      if (!entry || typeof entry !== 'object') continue;
      if (typeof entry.savedAt !== 'number') continue;
      if (current - entry.savedAt > ttl || current - entry.savedAt < 0) continue;
      keys.push(key);
    }
    keys.sort(function (a, b) {
      return source[b].savedAt - source[a].savedAt;
    });
    var result = {};
    var i;
    for (i = 0; i < keys.length && i < limit; i++) result[keys[i]] = source[keys[i]];
    return result;
  }

  function ensureHttpsLink(link) {
    var value = cleanString(link);
    if (!value) return '';
    if (value.indexOf('//') === 0) return 'https:' + value;
    return value;
  }

  function normalizeKodikResults(results) {
    if (!Array.isArray(results)) return [];
    var voices = [];
    var i;
    for (i = 0; i < results.length; i++) {
      var item = results[i];
      if (!item || typeof item !== 'object') continue;
      var translation = item.translation || {};
      var title = cleanString(translation.title) || 'Оригинал';
      var type = translation.type === 'subtitles' ? 'subtitles' : 'voice';
      var seasons = [];
      var seasonsSource = item.seasons && typeof item.seasons === 'object' ? item.seasons : null;
      var seasonNum;
      if (seasonsSource) {
        for (seasonNum in seasonsSource) {
          if (!hasOwn(seasonsSource, seasonNum)) continue;
          var seasonData = seasonsSource[seasonNum] || {};
          var episodesSource = seasonData.episodes || {};
          var episodes = [];
          var epNum;
          for (epNum in episodesSource) {
            if (!hasOwn(episodesSource, epNum)) continue;
            var link = ensureHttpsLink(episodesSource[epNum]);
            if (!link) continue;
            episodes.push({ episode: parseInt(epNum, 10) || 0, link: link });
          }
          episodes.sort(function (a, b) { return a.episode - b.episode; });
          if (episodes.length) {
            seasons.push({ season: parseInt(seasonNum, 10) || 0, episodes: episodes });
          }
        }
      }
      if (!seasons.length && item.link) {
        var fallbackLink = ensureHttpsLink(item.link);
        if (fallbackLink) {
          seasons.push({ season: 1, episodes: [{ episode: 1, link: fallbackLink }] });
        }
      }
      if (!seasons.length) continue;
      seasons.sort(function (a, b) { return a.season - b.season; });
      voices.push({
        id: translation.id !== undefined && translation.id !== null ? String(translation.id) : '',
        title: type === 'subtitles' ? title + ' (субтитры)' : title,
        type: type,
        quality: cleanString(item.quality) || '',
        seasons: seasons
      });
    }
    return voices;
  }

  function buildKodikSearchUrl(token, params) {
    var input = params || {};
    var parts = ['token=' + encodeURIComponent(token || '')];
    if (input.shikimoriId !== undefined && input.shikimoriId !== null && String(input.shikimoriId)) {
      parts.push('shikimori_id=' + encodeURIComponent(String(input.shikimoriId)));
    } else {
      parts.push('title=' + encodeURIComponent(String(input.title || '')));
    }
    parts.push('with_episodes=true');
    parts.push('with_material_data=true');
    return KODIK_API + '/search?' + parts.join('&');
  }

  function kodikCommand(method, extra) {
    var value = { method: method };
    if (extra && typeof extra === 'object') {
      for (var key in extra) {
        if (hasOwn(extra, key)) value[key] = extra[key];
      }
    }
    return { key: 'kodik_player_api', value: value };
  }

  function formatTime(seconds) {
    var total = Math.floor(Number(seconds) || 0);
    if (total < 0) total = 0;
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    function pad(num) { return num < 10 ? '0' + num : String(num); }
    if (hours > 0) return hours + ':' + pad(minutes) + ':' + pad(secs);
    return pad(minutes) + ':' + pad(secs);
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  var core = {
    SHIKIMORI_HOSTS: SHIKIMORI_HOSTS,
    KODIK_API: KODIK_API,
    KODIK_TOKENS: KODIK_TOKENS,
    PAGE_SIZE: PAGE_SIZE,
    FILTERS_KEY: FILTERS_KEY,
    KIND_OPTIONS: KIND_OPTIONS,
    STATUS_OPTIONS: STATUS_OPTIONS,
    ORDER_OPTIONS: ORDER_OPTIONS,
    CATALOG_QUERY: CATALOG_QUERY,
    DETAIL_QUERY: DETAIL_QUERY,
    defaultFilters: defaultFilters,
    sanitizeFilters: sanitizeFilters,
    parseSavedFilters: parseSavedFilters,
    formatScore: formatScore,
    resolveUrl: resolveUrl,
    pickTitle: pickTitle,
    translateKind: translateKind,
    translateStatus: translateStatus,
    formatSeason: formatSeason,
    getSeasonForDate: getSeasonForDate,
    seasonOptions: seasonOptions,
    buildCatalogVariables: buildCatalogVariables,
    extractGraphQLError: extractGraphQLError,
    normalizeCatalogResponse: normalizeCatalogResponse,
    normalizeTitle: normalizeTitle,
    cleanName: cleanName,
    pickForwardTmdbMapping: pickForwardTmdbMapping,
    pickReverseTmdbMapping: pickReverseTmdbMapping,
    compatibleKind: compatibleKind,
    findConfidentMatch: findConfidentMatch,
    isAnimeMetadata: isAnimeMetadata,
    normalizeDetail: normalizeDetail,
    normalizeGenreList: normalizeGenreList,
    readCacheJson: readCacheJson,
    pruneCache: pruneCache,
    normalizeKodikResults: normalizeKodikResults,
    buildKodikSearchUrl: buildKodikSearchUrl,
    kodikCommand: kodikCommand,
    formatTime: formatTime,
    escapeHtml: escapeHtml
  };

  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') {
    module.exports = core;
    return;
  }
})();
