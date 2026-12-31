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
    ' poster { mainAltUrl previewAltUrl originalUrl previewUrl } } }';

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
      var primary = poster.mainAltUrl || poster.previewAltUrl || poster.originalUrl || poster.previewUrl || '';
      var fallback = poster.previewAltUrl || poster.previewUrl || poster.originalUrl || poster.mainAltUrl || '';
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

  function tmdbResultYear(item) {
    var date = item && (item.first_air_date || item.release_date || item.air_date || '');
    return date ? parseInt(String(date).slice(0, 4), 10) || 0 : 0;
  }

  function pickTmdbSearchResult(results, anime) {
    if (!Array.isArray(results) || !anime) return null;
    var wanted = [];
    var rawTitles = [anime.name, anime.english, anime.russian, anime.japanese];
    var i;
    for (i = 0; i < rawTitles.length; i++) {
      if (!rawTitles[i]) continue;
      var normalized = normalizeTitle(rawTitles[i]);
      if (normalized && wanted.indexOf(normalized) === -1) wanted.push(normalized);
      var cleaned = normalizeTitle(cleanName(rawTitles[i]));
      if (cleaned && wanted.indexOf(cleaned) === -1) wanted.push(cleaned);
    }
    if (!wanted.length) return null;
    var preferredType = anime.kind === 'movie' ? 'movie' : 'tv';
    var animeYear = Number(anime.year) || 0;
    var best = null;
    var bestScore = -1;
    for (i = 0; i < results.length; i++) {
      var item = results[i];
      if (!item || (item.media_type !== 'tv' && item.media_type !== 'movie')) continue;
      var names = [item.name, item.title, item.original_name, item.original_title];
      var exact = false;
      for (var n = 0; n < names.length; n++) {
        if (names[n] && wanted.indexOf(normalizeTitle(names[n])) !== -1) {
          exact = true;
          break;
        }
      }
      if (!exact) continue;
      var year = tmdbResultYear(item);
      if (animeYear && year && Math.abs(animeYear - year) > 1) continue;
      var score = 10;
      if (animeYear && year === animeYear) score += 4;
      else if (animeYear && year) score += 2;
      if (item.media_type === preferredType) score += 3;
      if (item.original_language === 'ja') score += 1;
      score += Math.min(Number(item.popularity) || 0, 10000) / 100000;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  function animeYear(item) {
    if (!item) return 0;
    if (item.year) return Number(item.year) || 0;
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

  function qualityRank(value) {
    var text = cleanString(value);
    if (!text) return 0;
    var match = text.match(/(\d{3,4})\s*p/i) || text.match(/\b(\d{3,4})\b/);
    return match ? parseInt(match[1], 10) || 0 : 0;
  }

  function findDefaultSeasonIndex(seasons) {
    if (!Array.isArray(seasons) || !seasons.length) return 0;
    for (var i = 0; i < seasons.length; i++) {
      if (Number(seasons[i] && seasons[i].season) > 0) return i;
    }
    return 0;
  }

  function ensureHttpsLink(link) {
    var value = cleanString(link);
    if (!value) return '';
    if (value.indexOf('//') === 0) return 'https:' + value;
    return value;
  }

  function padEpisode(value) {
    var num = parseInt(value, 10) || 0;
    return num < 10 ? '0' + num : String(num);
  }

  function formatCoverage(first, last, total, complete, contiguous, count) {
    if (!first) return '';
    if (complete === false && contiguous === false) return padEpisode(count) + ' из ' + padEpisode(total);
    var range = first === last ? padEpisode(first) : padEpisode(first) + '–' + padEpisode(last);
    return complete ? range : range + ' из ' + padEpisode(total);
  }

  function getKodikSeasons(voices) {
    if (!Array.isArray(voices)) return [];
    var found = {};
    for (var i = 0; i < voices.length; i++) {
      var voice = voices[i] || {};
      var seasons = Array.isArray(voice.seasons) ? voice.seasons : [];
      for (var s = 0; s < seasons.length; s++) {
        var season = seasons[s] || {};
        var seasonNum = Number(season.season);
        if (!isFinite(seasonNum)) continue;
        var episodes = Array.isArray(season.episodes) ? season.episodes : [];
        for (var e = 0; e < episodes.length; e++) {
          var episode = episodes[e] || {};
          if (Number(episode.episode) > 0 && episode.link) {
            found[seasonNum] = true;
            break;
          }
        }
      }
    }
    var all = Object.keys(found).map(Number).sort(function (a, b) { return a - b; });
    var positive = all.filter(function (n) { return n > 0; });
    return positive.length ? positive : all;
  }

  function buildKodikSelection(voices, requestedSeason) {
    if (!Array.isArray(voices) || !voices.length) {
      return { season: 0, totalEpisodes: 0, episodes: [], voices: [] };
    }
    var seasonCounts = {};
    var voiceMaps = [];
    var i;

    for (i = 0; i < voices.length; i++) {
      var voice = voices[i] || {};
      var seasonMap = {};
      var seasons = Array.isArray(voice.seasons) ? voice.seasons : [];
      for (var s = 0; s < seasons.length; s++) {
        var season = seasons[s] || {};
        var seasonNum = Number(season.season);
        if (!isFinite(seasonNum)) seasonNum = 0;
        var episodes = Array.isArray(season.episodes) ? season.episodes : [];
        var map = seasonMap[seasonNum] || {};
        for (var e = 0; e < episodes.length; e++) {
          var episode = episodes[e] || {};
          var episodeNum = Number(episode.episode);
          if (!isFinite(episodeNum) || episodeNum <= 0 || !episode.link) continue;
          map[episodeNum] = episode.link;
          seasonCounts[seasonNum] = (seasonCounts[seasonNum] || 0) + 1;
        }
        if (Object.keys(map).length) seasonMap[seasonNum] = map;
      }
      voiceMaps.push(seasonMap);
    }

    var seasonKeys = Object.keys(seasonCounts).map(Number);
    var positive = seasonKeys.filter(function (num) { return num > 0; });
    var candidates = positive.length ? positive : seasonKeys;
    var mainSeason = -1;
    var bestCount = -1;
    for (i = 0; i < candidates.length; i++) {
      var key = candidates[i];
      var countForSeason = 0;
      var seenEpisodes = {};
      for (var v = 0; v < voiceMaps.length; v++) {
        var epMap = voiceMaps[v][key] || {};
        var epKeys = Object.keys(epMap);
        for (var k = 0; k < epKeys.length; k++) {
          if (!seenEpisodes[epKeys[k]]) {
            seenEpisodes[epKeys[k]] = true;
            countForSeason++;
          }
        }
      }
      if (countForSeason > bestCount || (countForSeason === bestCount && (mainSeason < 0 || key < mainSeason))) {
        bestCount = countForSeason;
        mainSeason = key;
      }
    }
    if (requestedSeason !== undefined && requestedSeason !== null && hasOwn(seasonCounts, Number(requestedSeason))) {
      mainSeason = Number(requestedSeason);
    }
    if (mainSeason < 0) mainSeason = 0;

    var union = {};
    var entries = [];
    var airedEpisodes = 0;
    for (i = 0; i < voices.length; i++) {
      var item = voices[i] || {};
      var links = voiceMaps[i][mainSeason] || {};
      var nums = Object.keys(links).map(Number).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
      var n;
      for (n = 0; n < nums.length; n++) union[nums[n]] = true;
      if (Number(item.airedEpisodes) > airedEpisodes) airedEpisodes = Number(item.airedEpisodes);
    }
    var episodeNumbers = Object.keys(union).map(Number).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
    var totalEpisodes = episodeNumbers.length ? episodeNumbers[episodeNumbers.length - 1] : 0;
    if (airedEpisodes > totalEpisodes) totalEpisodes = airedEpisodes;

    for (i = 0; i < voices.length; i++) {
      var src = voices[i] || {};
      var sourceLinks = voiceMaps[i][mainSeason] || {};
      var numbers = Object.keys(sourceLinks).map(Number).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
      if (!numbers.length) continue;
      var first = numbers[0];
      var last = numbers[numbers.length - 1];
      var complete = totalEpisodes > 0 && numbers.length === totalEpisodes && first === 1 && last === totalEpisodes;
      var finished = src.singleEpisode ? true : complete;
      var contiguous = numbers.length === last - first + 1;
      entries.push({
        id: src.id || '',
        title: src.title || '',
        type: src.type || 'voice',
        quality: src.quality || '',
        originalIndex: i,
        episodes: numbers,
        episodeLinks: sourceLinks,
        count: numbers.length,
        first: first,
        last: last,
        complete: complete,
        finished: finished,
        coverageLabel: formatCoverage(first, last, totalEpisodes, complete, contiguous, numbers.length)
      });
    }

    entries.sort(function (a, b) {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.complete !== b.complete) return a.complete ? -1 : 1;
      if (a.count !== b.count) return b.count - a.count;
      return a.originalIndex - b.originalIndex;
    });

    return {
      season: mainSeason,
      totalEpisodes: totalEpisodes,
      episodes: episodeNumbers,
      voices: entries
    };
  }

  function voicesForEpisode(selection, episode) {
    if (!selection || !Array.isArray(selection.voices)) return [];
    var key = String(episode);
    return selection.voices.filter(function (voice) {
      return voice && voice.episodeLinks && voice.episodeLinks[key] !== undefined;
    });
  }

  function normalizeKodikResults(results) {
    if (!Array.isArray(results)) return [];
    var voices = [];
    var voiceIndexes = {};
    var i;
    for (i = 0; i < results.length; i++) {
      var item = results[i];
      if (!item || typeof item !== 'object') continue;
      var translation = item.translation || {};
      var title = cleanString(translation.title) || 'Оригинал';
      var type = translation.type === 'subtitles' ? 'subtitles' : 'voice';
      if (type !== 'subtitles') {
        if (/\(Без перевода\)/i.test(title)) continue;
        if (/(^|[\s·|(])EN($|[\s)·|])/i.test(title)) continue;
      }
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
      var voice = {
        id: translation.id !== undefined && translation.id !== null ? String(translation.id) : '',
        title: type === 'subtitles' ? title + ' (субтитры)' : title,
        type: type,
        quality: cleanString(item.quality) || '',
        seasons: seasons
      };
      var voiceKey = (voice.id ? 'id:' + voice.id : title) + '|' + type;
      if (hasOwn(voiceIndexes, voiceKey)) {
        var existingIndex = voiceIndexes[voiceKey];
        if (qualityRank(voice.quality) > qualityRank(voices[existingIndex].quality)) {
          voices[existingIndex] = voice;
        }
      } else {
        voiceIndexes[voiceKey] = voices.length;
        voices.push(voice);
      }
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

  function isKodikPlayUrl(value) {
    return /^https:\/\/([a-z0-9-]+\.)?kodikplayer\.com\//i.test(String(value || ''));
  }

  function findPreferredVoiceIndex(voices, saved) {
    if (!Array.isArray(voices) || !voices.length || !saved) return 0;
    var wanted = String(saved);
    for (var i = 0; i < voices.length; i++) {
      var voice = voices[i] || {};
      if (String(voice.id || '') === wanted || String(voice.title || '') === wanted) return i;
    }
    return 0;
  }

  function decodeKodikUrl(src) {
    if (!src) return '';
    try {
      var rotated = '';
      for (var i = 0; i < src.length; i++) {
        var ch = src.charAt(i);
        if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
          var code = ch.charCodeAt(0) + 18;
          var limit = ch >= 'a' && ch <= 'z' ? 122 : 90;
          if (code > limit) code -= 26;
          rotated += String.fromCharCode(code);
        } else {
          rotated += ch;
        }
      }
      while (rotated.length % 4) rotated += '=';
      var decoded = atob(rotated);
      if (decoded.indexOf('//') === 0) decoded = 'https:' + decoded;
      return decoded;
    } catch (e) {
      return '';
    }
  }

  function isAllowedStreamUrl(url) {
    return /^https:\/\/([a-z0-9-]+\.)*(solodcdn\.com|kodik-cdn\.com|kodik-cdn\.net)\//i.test(String(url || ''));
  }

  function parseJsonpPayload(text) {
    if (!text || typeof text !== 'string') return null;
    var start = text.indexOf('(');
    var end = text.lastIndexOf(')');
    if (start < 0 || end <= start) return null;
    try {
      var parsed = JSON.parse(text.slice(start + 1, end));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function pickBestKodikLink(links) {
    if (!links || typeof links !== 'object') return null;
    var qualities = Object.keys(links).filter(function (key) {
      return /^\d+$/.test(key);
    }).map(Number).sort(function (a, b) { return b - a; });
    for (var i = 0; i < qualities.length; i++) {
      var quality = qualities[i];
      var list = links[String(quality)];
      if (!Array.isArray(list)) continue;
      for (var j = 0; j < list.length; j++) {
        var src = list[j] && list[j].src;
        var url = decodeKodikUrl(src);
        if (isAllowedStreamUrl(url)) return { url: url, quality: String(quality) };
      }
    }
    return null;
  }

  function buildKodikFtorUrl(link) {
    var match = String(link || '').match(/^https:\/\/([a-z0-9-]+\.)?kodikplayer\.com\/(seria|serial|video|episode)\/(\d+)\/([a-zA-Z0-9]+)(?:\/|$)/i);
    if (!match) return '';
    return 'https://kodikplayer.com/ftor?type=' + match[2] + '&hash=' + match[4] + '&id=' + match[3];
  }

  function buildJsonpProxyUrl(target) {
    return 'https://json2jsonp.com/?url=' + encodeURIComponent(target) + '&callback=shikimori_kodik_cb';
  }

  function resolveKodikStream(link, callback) {
    var target = buildKodikFtorUrl(link);
    if (!target) {
      callback('link', null);
      return { abort: function () {} };
    }
    var finished = false;
    var active = xhrRequest('GET', buildJsonpProxyUrl(target), null, { timeout: 9000 }, function (err, text, status) {
      if (finished) return;
      finished = true;
      if (err) {
        callback(err, null);
        return;
      }
      if (status < 200 || status >= 300) {
        callback('http:' + status, null);
        return;
      }
      var json = parseJsonpPayload(text);
      var best = json && json.links ? pickBestKodikLink(json.links) : null;
      if (!best) {
        callback('links', null);
        return;
      }
      callback(null, best);
    });
    return {
      abort: function () {
        finished = true;
        if (active) active.abort();
      }
    };
  }

  var ADD_PLAYER_RE = /^https:\/\/player\.animedlyadolboebov\.ru\/\d+\/?$/i;
  var ADD_STREAM_RE = /^https:\/\/([a-z0-9-]+\.)*quantum-phantom-moon\.ru\//i;
  var ADD_MIRROR_URL = 'https://sakura.shikimori.site/animes/';

  function isAddPlayerUrl(value) {
    return ADD_PLAYER_RE.test(String(value || ''));
  }

  function isAllowedAddStreamUrl(value) {
    return ADD_STREAM_RE.test(String(value || ''));
  }

  function decodeHtmlEntities(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&quot;|&#34;/gi, '"')
      .replace(/&#39;|&#x27;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&');
  }

  function parseAddSources(html) {
    if (!html || typeof html !== 'string') return [];
    var match = html.match(/var\s+sources\s*=\s*(\[[\s\S]*?\])\s*;/i);
    if (!match) return [];
    try {
      var parsed = JSON.parse(match[1]);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function getAddSourceCandidates(sources) {
    if (!Array.isArray(sources)) return [];
    var list = [];
    var seen = {};
    for (var i = 0; i < sources.length; i++) {
      var item = sources[i] || {};
      var url = String(item.src || '');
      if (!isAllowedAddStreamUrl(url) || seen[url]) continue;
      seen[url] = true;
      var label = String(item.label || '');
      var score = parseInt(label, 10);
      if (!isFinite(score) || score < 0) score = 0;
      list.push({ url: url, quality: label || String(score), score: score, index: i });
    }
    list.sort(function (a, b) {
      if (a.score !== b.score) return b.score - a.score;
      return a.index - b.index;
    });
    return list.map(function (entry) {
      return { url: entry.url, quality: entry.quality };
    });
  }

  function pickBestAddSource(sources) {
    var candidates = getAddSourceCandidates(sources);
    return candidates.length ? candidates[0] : null;
  }

  function normalizeAddVoices(html) {
    if (!html || typeof html !== 'string') return [];
    var voices = [];
    var order = 0;
    var airedEpisodes = 0;
    var singleEpisode = /data-single-episode\s*=\s*"true"/i.test(html);
    var preRe = /<option\b([^>]*)>/gi;
    var preMatch;
    while ((preMatch = preRe.exec(html))) {
      var preAttrs = preMatch[1] || '';
      var preKey = preAttrs.match(/data-key\s*=\s*"([^"]*)"/i);
      if (!preKey || decodeHtmlEntities(preKey[1]).replace(/^\s+|\s+$/g, '').indexOf('ADD|') !== 0) continue;
      var preEps = preAttrs.match(/data-episodes\s*=\s*"([^"]*)"/i);
      if (!preEps) continue;
      try {
        var preMap = JSON.parse(decodeHtmlEntities(preEps[1])) || {};
        for (var preNum in preMap) {
          if (!hasOwn(preMap, preNum)) continue;
          var preVal = parseInt(preNum, 10);
          if (preVal > airedEpisodes) airedEpisodes = preVal;
        }
      } catch (e) {}
    }
    if (singleEpisode && !airedEpisodes) airedEpisodes = 1;
    var optionRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
    var match;
    while ((match = optionRe.exec(html))) {
      var attrs = match[1] || '';
      var keyMatch = attrs.match(/data-key\s*=\s*"([^"]*)"/i);
      if (!keyMatch) continue;
      var key = decodeHtmlEntities(keyMatch[1]).replace(/^\s+|\s+$/g, '');
      if (key.indexOf('ADD|') !== 0) continue;
      var parts = key.split('|');
      var kind = parts[1] || '';
      var lang = parts[2] || '';
      var author = parts.length > 3 ? parts.slice(3).join('|') : '';
      if (kind === 'Без перевода') continue;
      if (kind !== 'Субтитры' && /(^|[^A-Z])EN([^A-Z]|$)/i.test(lang)) continue;
      var title;
      if (kind === 'Субтитры' && !author) {
        title = 'Субтитры' + (lang && lang !== '—' ? ' ' + lang : '');
      } else if (!author) {
        title = kind || 'ADD';
      } else {
        title = author;
      }
      if (kind === 'Субтитры' && author) {
        title += ' (субтитры' + (lang && lang !== '—' ? ' ' + lang : '') + ')';
      } else if (kind === 'Озвучка' && lang && lang !== 'RU' && lang !== '—') {
        title += ' · ' + lang;
      } else if (kind && kind !== 'Озвучка' && kind !== 'Субтитры') {
        title += ' (' + kind + (lang && lang !== '—' ? ' · ' + lang : '') + ')';
      }
      var episodesMap = {};
      var episodesMatch = attrs.match(/data-episodes\s*=\s*"([^"]*)"/i);
      if (episodesMatch) {
        try {
          episodesMap = JSON.parse(decodeHtmlEntities(episodesMatch[1])) || {};
        } catch (e) {
          episodesMap = {};
        }
      }
      var episodes = [];
      for (var epKey in episodesMap) {
        if (!hasOwn(episodesMap, epKey)) continue;
        var episodeNumber = parseInt(epKey, 10);
        var episodeLink = String(episodesMap[epKey] || '');
        if (episodeNumber > 0 && isAddPlayerUrl(episodeLink)) {
          episodes.push({ episode: episodeNumber, link: episodeLink });
        }
      }
      if (!episodes.length) {
        var directMatch = attrs.match(/data-url\s*=\s*"([^"]*)"/i);
        var directLink = directMatch ? decodeHtmlEntities(directMatch[1]) : '';
        if (isAddPlayerUrl(directLink)) episodes.push({ episode: 1, link: directLink });
      }
      if (!episodes.length) continue;
      episodes.sort(function (a, b) { return a.episode - b.episode; });
      var priority = 4;
      if (kind === 'Озвучка' && lang === 'RU') priority = 0;
      else if (kind === 'Озвучка') priority = 1;
      else if (kind === 'Субтитры' && lang === 'RU') priority = 2;
      else if (kind === 'Субтитры') priority = 3;
      voices.push({
        id: 'add:' + key,
        title: title,
        type: kind === 'Субтитры' ? 'subtitles' : 'voice',
        quality: '',
        seasons: [{ season: 1, episodes: episodes }],
        provider: 'add',
        priority: priority,
        order: order++,
        airedEpisodes: airedEpisodes,
        singleEpisode: singleEpisode
      });
    }
    voices.sort(function (a, b) {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.order - b.order;
    });
    return voices;
  }

  function fetchAddVoices(shikimoriId, callback) {
    var id = shikimoriId ? String(shikimoriId) : '';
    if (!/^\d+$/.test(id)) {
      callback('noid', []);
      return { abort: function () {} };
    }
    var finished = false;
    var active = xhrRequest('GET', ADD_MIRROR_URL + id + '/players', null, { timeout: 15000 }, function (err, text, status) {
      if (finished) return;
      finished = true;
      if (err) {
        callback(err, []);
        return;
      }
      if (status < 200 || status >= 300) {
        callback('http:' + status, []);
        return;
      }
      var voices = normalizeAddVoices(text);
      if (!voices.length) {
        callback('empty', []);
        return;
      }
      callback(null, voices);
    });
    return {
      abort: function () {
        finished = true;
        if (active) active.abort();
      }
    };
  }

  function resolveAddStream(link, callback) {
    if (!isAddPlayerUrl(link)) {
      callback('link', null);
      return { abort: function () {} };
    }
    var finished = false;
    var active = null;
    function finish(err, result) {
      if (finished) return;
      finished = true;
      callback(err, result);
    }
    function probe(candidates, index) {
      if (finished) return;
      if (index >= candidates.length) {
        finish('sources', null);
        return;
      }
      var candidate = candidates[index];
      active = xhrRequest('GET', candidate.url, null, {
        timeout: 4000,
        headers: { Range: 'bytes=0-0' }
      }, function (err, text, status) {
        if (finished) return;
        active = null;
        if (!err && status >= 200 && status < 300) {
          finish(null, candidate);
          return;
        }
        probe(candidates, index + 1);
      });
    }
    active = xhrRequest('GET', 'https://r.jina.ai/' + link, null, {
      timeout: 20000,
      headers: { 'x-return-format': 'html', 'x-no-cache': 'true' }
    }, function (err, text, status) {
      if (finished) return;
      active = null;
      if (err) {
        finish(err, null);
        return;
      }
      if (status < 200 || status >= 300) {
        finish('http:' + status, null);
        return;
      }
      var candidates = getAddSourceCandidates(parseAddSources(text));
      if (!candidates.length) {
        finish('sources', null);
        return;
      }
      probe(candidates, 0);
    });
    return {
      abort: function () {
        finished = true;
        if (active) active.abort();
      }
    };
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
    pickTmdbSearchResult: pickTmdbSearchResult,
    compatibleKind: compatibleKind,
    findConfidentMatch: findConfidentMatch,
    isAnimeMetadata: isAnimeMetadata,
    normalizeDetail: normalizeDetail,
    normalizeGenreList: normalizeGenreList,
    readCacheJson: readCacheJson,
    pruneCache: pruneCache,
    normalizeKodikResults: normalizeKodikResults,
    buildKodikSelection: buildKodikSelection,
    getKodikSeasons: getKodikSeasons,
    voicesForEpisode: voicesForEpisode,
    padEpisode: padEpisode,
    formatCoverage: formatCoverage,
    decodeKodikUrl: decodeKodikUrl,
    isAllowedStreamUrl: isAllowedStreamUrl,
    parseJsonpPayload: parseJsonpPayload,
    pickBestKodikLink: pickBestKodikLink,
    buildKodikFtorUrl: buildKodikFtorUrl,
    buildJsonpProxyUrl: buildJsonpProxyUrl,
    isAddPlayerUrl: isAddPlayerUrl,
    isAllowedAddStreamUrl: isAllowedAddStreamUrl,
    parseAddSources: parseAddSources,
    getAddSourceCandidates: getAddSourceCandidates,
    pickBestAddSource: pickBestAddSource,
    normalizeAddVoices: normalizeAddVoices,
    buildKodikSearchUrl: buildKodikSearchUrl,
    kodikCommand: kodikCommand,
    isKodikPlayUrl: isKodikPlayUrl,
    findPreferredVoiceIndex: findPreferredVoiceIndex,
    qualityRank: qualityRank,
    findDefaultSeasonIndex: findDefaultSeasonIndex,
    formatTime: formatTime,
    escapeHtml: escapeHtml
  };

  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') {
    module.exports = core;
    return;
  }

  if (typeof window === 'undefined' || !window.Lampa) return;

  var $ = window.jQuery || window.$;
  var Lampa = window.Lampa;
  var PLUGIN_GUARD = 'plugin_lme_shikimori_v3_ready';
  var LEGACY_PLUGIN_GUARD = 'plugin_lme_shikimori_v2_ready';
  var SHIKIMORI_ICON = '<svg fill="currentColor" viewBox="0 0 24 24" role="img" xmlns="http://www.w3.org/2000/svg"><title>Shikimori</title><path d="M2.8025.0025C2.7779.03 2.8332.1223 2.9834.3c.0981.1134.1594.2328.233.4444.0551.1594.1198.3157.1443.3464.0368.049.0396.037.0427-.1102V.8181l.218.3004c.331.4568.5365.6992.6744.7973.0706.046.1136.0919.0952.098-.049.0153-.4785-.2208-.6778-.374-.1012-.0767-.196-.1411-.2114-.1411-.0153 0-.0644-.0461-.1073-.1013-.0399-.0552-.1348-.1408-.2053-.1898-.1717-.1196-.3527-.2913-.3957-.374C2.763.7721 2.668.7323 2.668.7814c0 .049.245.377.435.5793.5825.6224 1.1776.932 2.7688 1.4287.3373.1043.6347.2085.6623.233.0246.0215.0737.0398.1074.0398.0306 0 .0795.0152.104.0305.0399.0245.0367.031-.0093.031-.0368 0-.0521.018-.046.0548.0092.0552.1595.1045.4477.1444.1287.0184.1593.0124.1593-.0244 0-.049-.0889-.083-.2207-.083-.049 0-.0858-.0151-.0858-.0304 0-.0184.031-.025.0708-.0188.0368.0092.1652.0306.2817.052.276.046.353.0768.353.135 0 .0644.0826.092.1377.046.0307-.0276.046-.0274.046-.0028 0 .0183.0151.0337.0304.0337.0184 0 .031-.0214.031-.046 0-.0582-.0309-.0586.4842.0212.3066.046.42.077.374.0923-.098.0368-.0428.0858.0952.0858.0705 0 .1195.0153.1195.0337 0 .0276.0704.0306.2452.0183.1594-.0123.2516-.0093.2639.0122.0122.0184.0643.0275.1195.0183.0521-.0092.1961.0034.3126.0248.3066.0583 1.1313.1044 2.977.1688 2.983.1042 5.157.3277 5.9726.6159.3617.1287.9075.4048 1.0087.509.1594.1686.2082.3066.1898.5334-.0092.1135-.0092.2149 0 .2241.089.089.2855-.0859.2855-.2545 0-.0338.0639-.1165.1467-.187.331-.2913.3803-.454.3436-1.1194-.0246-.4476-.031-.4782-.2302-1.1343-.2606-.8585-.3215-.9903-.6342-1.3214-.3679-.3863-.7023-.6072-1.1592-.7635-.1103-.0368-.3434-.1224-.5212-.1899-.2483-.098-.4262-.141-.788-.1931-.512-.0736-1.6126-.1256-1.956-.0919-.1226.0123-.6132 0-1.1498-.0337-.61-.0337-.984-.046-1.0729-.0277-.0766.0154-.2085.0274-.2944.0305-.1257 0-.1837.0187-.291.0984-.1257.092-.2149.1194-.5644.1777-.5641.092-.929.1653-1.0823.2175-.1196.0429-.3157.0706-.6192.089-.8309.0521-1.3029.0952-1.4071.129-.0706.0214-.3406.0274-.7913.0182-.5488-.0123-.6895-.006-.7171.0277-.0276.0306-.0155.0398.0581.0398.1809 0 1.7968.1258 1.8121.141.0154.0154-.273.003-1.0977-.0491-.2423-.0154-.4567-.0186-.472-.0094-.0583.0368-.4939.0307-.9108-.0122-.515-.0521-1.0115-.138-1.4714-.2545-.2146-.0521-.4662-.0916-.644-.1008-.328-.0153-.6778-.129-1.1714-.3773-.325-.1625-.3614-.1684-.3614-.0366v.1008L3.244.5331c-.0552-.0644-.1224-.1689-.15-.2302-.0552-.1165-.2609-.328-.2915-.3004zm.4584 3.1887c-.5697.0269-1.0938.4707-1.47 1.2628-.2238.4752-.2635.6593-.2789 1.291-.0122.4966-.0063.598.0642 1.0119.1503.8615.19.9625.5058 1.2721.3342.3312 1.1654.785 1.6284.8892.1594.0338.3464.0768.4139.0952.2575.0644.61.0885 1.4868.1008.8431.0153.9136.0125 1.027-.0427.0797-.0398.2486-.0707.4908-.089.2023-.0184.4165-.0459.4748-.0643.0582-.0153.1841-.0309.276-.0309.0951 0 .1903-.0182.2087-.0366.0735-.0735.4228-.1503.757-.1687.187-.0092.3621-.0273.3928-.0427.1011-.0551.052-.0859-.1135-.0675-.095.0092-.187.003-.2207-.0154-.0491-.0307-.034-.0335.0825-.0366.0766 0 .2269-.0093.3342-.0216.1655-.0153.1842-.0248.1382-.0585-.1134-.0828-.0153-.1041.4936-.1041.4568 0 .5886-.0215.4537-.0736-.0275-.0092-.1413-.0216-.2517-.0216-.1134-.003-.1624-.0119-.1134-.015.0521-.006.1628-.0277.2517-.043.0859-.0185.6255-.0399 1.1958-.046.5702-.0061 1.0542-.0124 1.0757-.0155.0276 0 .0338-.0215.0216-.0614-.0123-.043-.0061-.061.0276-.061.0245 0 .083-.049.129-.1073.0919-.1195.1161-.1137.156.0427l.0277.1012.2207.0094c.1748.0061.2333-.003.2916-.046.0398-.0306.1224-.0645.1837-.0768l.1135-.0216-.0183.1782c-.0184.144-.0152.1716.0215.1593.0246-.0092.1222-.0338.2203-.0553l.1749-.0337-.0675-.089c-.043-.0491-.1226-.098-.1931-.1163l-.1224-.031.1838-.006a4.812 4.812 0 0 1 .3004 0c.0644.003.1135-.0089.1135-.0272 0-.0184-.0182-.034-.0366-.037-.0215-.0031-.089-.0064-.1472-.0095-.0582-.006-.1564-.0398-.2147-.0735-.0582-.0368-.1317-.067-.1593-.067-.0307 0-.0553-.0157-.0553-.031 0-.0215.092-.0305.2545-.0244.2483.0092.2514.0091.2606.0919.0123.095.0122.095.0797.0675a.0498.0498 0 0 0 .0305-.0581c-.0184-.049.037-.0893.083-.0586.0183.0092.0918.0215.1593.0276.1655.0092.9718.0737 1.1803.0952.1103.0122.1593.0307.1593.0614 0 .0521.037.0549.083.0089.0245-.0245.1442-.021.4354.0066.3557.0337.4017.0425.4017.0946 0 .0368.0213.0556.0704.0586.0368 0 .1656.0121.2821.0244.1196.0123.2329.0181.2513.009.0214-.0062.0891-.0979.1504-.2021.1196-.1993.2208-.3253.2607-.3253.0153 0 .018.0219.0089.0464-.0123.0245-.003.046.0154.046.0215 0 .0338.0244.0277.052-.0061.0367.0213.0582.0919.0735.1134.0246.1657.0582.089.0582-.0276 0-.0525.0183-.0525.0398 0 .0215.1812.0984.4448.1842.2821.095.4444.1623.4444.1899 0 .0306-.095.0092-.3586-.0797-.6254-.2146-.898-.2606-.898-.1533 0 .046.0488.0676.285.1228.1532.0368.3002.0642.3248.0642.0214 0 .0798.0338.1289.0736.049.043.294.144.5638.233.273.092.5153.19.5644.233.049.0398.1349.0952.1931.1166.1932.0828.4693.3309.6778.6099.3005.4047.2973.3895.1317.3895-.0766 0-.2946-.0214-.4847-.046-.19-.0245-.429-.0461-.53-.0492-.2147-.0061-1.9684.0278-2.6245.0493l-.4449.0154-.0703-.1504c-.0398-.0828-.1533-.2298-.2545-.331-.1747-.1717-.1837-.175-.2236-.1167-.0245.0337-.1168.1626-.2057.2822l-.1622.2236-.1992.0065c-.1104 0-.2242.0031-.2517 0-.0675-.006-.0703.0305-.009.144l.0427.0857-.3126.0216c-.8524.0582-2.661.282-3.268.4078-.135.0276-.4203.049-.6778.052-.46.0061-.5028.0184-.794.187-.0522.0276-.0922.0339-.129.0155-.0337-.0215-.0643-.0154-.0858.0122-.0337.0398-.144.058-.9534.1439-.1778.0184-.475.0584-.665.089-.3312.0552-.3499.0552-.5246 0-.184-.0582-.7572-.135-1.2478-.1687l-.276-.0216-.1622.1472c-.092.0797-.218.2177-.2855.3066-.092.1257-.141.166-.1992.166-.1257 0-1.2448.1743-2.0573.3215-.8768.1594-1.2077.1904-1.4652.1382-.2668-.0551-.2701-.0583-.2578-.3956.0122-.2851.0093-.2941-.0643-.3309-.1686-.0858-.331-.0371-.5517.1622-.052.046-.1133.0675-.1992.0675-.0705-.003-.1993.0306-.3004.0797l-.181.083.009.1593c.006.0858-.0032.1868-.0216.2175-.0245.0368-.0306.1994-.0183.4692.0123.328.003.4476-.0398.607l-.052.1964.1471.2086c.2943.4139.503.7294.503.763 0 .0185.0916.1169.208.218.506.4446.7207.5642 1.2174.6685.5273.1134.6131.1072.9412-.0675.1502-.0828.3251-.1965.3895-.2578.0797-.0736.3067-.1931.742-.3863.6776-.3004.7631-.3342.7631-.2943 0 .0122.043.426.0952.9135.1073 1.024.1411 2.0052.0951 2.7595-.0368.5917-.0644.6743-.4814 1.4591-.6469 1.2172-1.4224 2.3947-2.008 3.0477-.1043.1196-.2636.325-.3525.4599-.1686.2544-.4815.595-.871.9445-.1317.1195-.2177.2206-.2085.2451.0092.0245.1046.0734.2119.1102.1042.0398.2052.083.2236.0984.049.049.1101.0303.337-.0924l.2207-.1223.0891.0614c.1073.0705.3006.0763.4631.015.0644-.0245.1932-.052.2883-.0581.19-.0184.3126-.0703.5118-.2236.0736-.0552.1687-.1073.2147-.1195.089-.0184.8585-.7976 1.2694-1.2881.1287-.1502.4506-.4905.7204-.7542.3771-.374.5457-.5148.7603-.6436.3096-.184.5548-.4076.5854-.5395.0123-.046.052-.1413.0919-.2118.095-.1625.2024-.5792.1748-.6835-.0092-.0429-.0552-.147-.1012-.233-.0797-.141-.0855-.1901-.1008-.5826-.0276-.6898-.138-1.0515-.4875-1.5941-.2023-.3127-.2516-.4231-.3773-.8278-.2085-.696-.2697-1.3493-.1655-1.8613.049-.2545.0735-.2883.279-.4078.1072-.0644.2484-.1656.3159-.227l.1256-.1162.5948-.0675c.328-.0398.6958-.0889.8123-.1134.1196-.0245.3831-.0797.5855-.1195.2054-.043.497-.1164.6473-.1655.1502-.0521.3616-.1137.472-.1383.2146-.049.9472-.1192.9717-.0946.0092.0092.0185.4476.0155.975 0 .8277-.0092 1.0515-.0797 1.6616-.1196 1.0455-.1442 1.3732-.1749 2.526-.0276 1.1466-.0365 1.1986-.2236 1.3335-.1349.0981-.2728.0802-.6806-.1007-.2023-.089-.6286-.264-.9505-.3928-.3189-.1288-.7727-.3277-1.0027-.4411-.233-.1165-.4232-.2028-.4232-.1936 0 .0092.1165.1595.2606.3342.144.1748.2606.325.2606.3342 0 .0092-.0274.0188-.0642.0188-.0552 0-.0584.006-.0155.0642.0276.0398.0369.101.0277.1654-.0123.0828-.0032.1106.058.1505.04.0276.1046.1041.1445.1716.0368.0643.1012.147.141.1776.04.0307.098.1044.1318.1627.0306.0582.1348.1654.233.239.098.0736.193.1687.2113.2086.0184.046.1077.1133.2119.1655.2422.1226.5975.4353.6557.5732.0338.0859.1015.1534.2977.2822.1564.1042.4321.3433.7387.6469.558.5518.5887.5703 1.0425.5427.2943-.0214.4416-.0768.6164-.2362.0705-.0644.1563-.1316.187-.15.0306-.0184.1072-.1072.1655-.1992.0582-.095.147-.1932.193-.2208.1288-.0766.3587-.402.3587-.5062 0-.1533.0582-.251.2606-.441.1778-.1656.2149-.2213.3253-.4941.1717-.417.2326-.6864.2878-1.223.0674-.6622.0616-1.4623-.015-1.962-.1257-.8156-.604-3.0876-.7481-3.5414-.1196-.377-.233-.8676-.233-1.0087 0-.0337.064-.0369.3155-.0215.23.0153.4108.0094.6745-.0305.3127-.046.4202-.049.7514-.0183.2115.0184.3923.0396.3984.0488.0245.0214.4968 1.5575.5765 1.8702.1656.6408.1688.687.2025 2.2996.0153.8431.0304 1.8426.0366 2.2228.0061.6407.0124.7111.089.9932.0981.3587.2054.5919.4261.9108.089.1257.2238.3464.3005.4874.1533.2852.3527.521.6103.7172.3372.2606.6652.4724.8676.5644.2422.1103.4382.2849.6314.5577.0797.1104.1932.2609.2545.3375.0613.0767.1378.1932.1716.2607.0582.1226.0766.1348.4078.233.1532.0459.5762.0548.8123.015.1318-.0216.1812-.052.3928-.2574.285-.276.42-.469.42-.607 0-.2146.0303-.279.156-.3281.0798-.0307.1196-.0673.1196-.1041 0-.1932-.2023-.9723-.3066-1.1747-.0674-.1349-.9471-1.324-1.686-2.2836-.7849-1.0148-1.061-1.4567-1.2234-1.935-.0521-.1624-.2481-1.2754-.3708-2.143-.0889-.6224-.2608-1.2386-.5306-1.9223-.092-.233-.1564-.4228-.141-.4228.0735 0 1.6526.4415 1.7445.4875.0583.0307.2974.159.5274.2878.23.1318.4537.2363.4935.2363.046 0 .239.1073.466.2606l.3895.2606.2025-.0155c.2912-.0276.346-.0398.4687-.1256.1748-.1196.2792-.138.4172-.0736.2667.1257.4507.1472.2883.0338-.2422-.1687-.2667-.2516-.1257-.4632.1687-.2575.1867-.2757.3614-.3646.279-.141.2976-.1745.3895-.6774.043-.2452.1011-.4848.1257-.5338.0705-.1472.0553-.2419-.0642-.3553-.0614-.0583-.1627-.1904-.2302-.2916-.095-.1472-.1223-.2175-.1223-.3248 0-.1196-.0124-.144-.1013-.1992a1.3114 1.3114 0 0 0-.218-.1074c-.1318-.046-.3369-.2635-.3093-.3248a2.3155 2.3155 0 0 0 .0337-.083c.0246-.0613-.2239-.1962-.4692-.2545-.2452-.0582-.2421-.0583-.1992-.1073.0215-.0276.0212-.1227.0028-.3005-.092-.84-.4321-1.4285-.9993-1.7259-.1226-.0644-.2299-.1288-.239-.1471-.0583-.089-.7818-.365-1.1803-.4477-.1257-.0245-.3744-.0857-.5522-.1378-.1778-.049-.4504-.1016-.6098-.12-.4568-.043-1.073-.147-1.2754-.2114-.1012-.0307-.3403-.0858-.5335-.1195-.1931-.0368-.3587-.0766-.368-.0919-.0122-.0184-.0858-.0156-.187.0028-.1164.0215-.2912.0217-.5671-.0028-.2177-.0215-.7573-.034-1.1957-.031-.6745.0031-.8585-.0057-1.2019-.0609-.2207-.0368-.518-.0646-.659-.0646-.3373-.0031-1.331-.1042-1.1531-.1196.0276 0 .1195-.0181.2053-.0365.141-.0307.1504-.0372.1228-.0985-.0306-.0644-.0458-.0673-.478-.0642-.368 0-.4539.0094-.4815.0492-.0306.0399-.0615.0428-.1964.0183-.144-.0306-.1533-.0368-.1073-.0736.049-.0368.0492-.046.0094-.0736-.0246-.0153-.0676-.031-.0952-.031-.0399 0-1.9562-.19-2.7533-.2727-.1564-.0184-.2941-.0365-.3033-.0488-.0092-.0092.0061-.0154.0337-.0154.0307 0 .052-.0124.052-.0277 0-.046-.156-.058-.3707-.0244-.1502.0215-.2303.0213-.2794-.0032-.0582-.0246-.0395-.0273.0924-.015.2912.0306.1683-.0401-.1383-.077-.1656-.0214-.3372-.043-.3801-.0491a.486.486 0 0 1-.1379-.046c-.0306-.0184-.3679-.0763-.748-.1284-.3802-.0521-.8065-.1291-.9506-.172-.4967-.141-.9532-.371-1.2169-.607l-.1382-.1224.0492-.1167c.1011-.2422.2299-.3832.4598-.4936.3158-.1533.46-.178 1.0762-.1964.561-.0122.693-.0365.6286-.1101-.0307-.043-.472-.1106-.6928-.1106-.138 0-.4815-.0674-.7973-.1594a1.2257 1.2257 0 0 0-.4003-.0488zm8.8497 2.9503a.3051.3051 0 0 0-.0675.0051c-.181.0307-.285.0734-.3769.15l-.0919.0736.1472.0033c.1564 0 .239-.0306.3525-.1317.0713-.0644.0838-.0963.0366-.1003zm5.7762.951c.0383-.0023.0814.0089.1626.0319.092.0276.193.0401.2236.031.0307-.0093.0674-.0033.0797.0182.0153.0276-.0305.0308-.1838.0155-.1349-.0154-.2025-.0126-.2025.0089 0 .0184.0368.04.0858.0492.2238.049.2607.0737.0675.0553-.1103-.0123-.276-.0213-.368-.0244-.1594 0-.1684.003-.1776.0797-.0092.0705-.0307.0856-.181.1163-.2053.0398-.1775.0428-.3308-.0277-.138-.0674-.4418-.141-.819-.1992-.141-.0215-.2112-.0396-.1621-.0427.0521 0 .3342.0307.6286.0736.5457.0767.6988.0919.6651.0582-.0092-.0092-.2483-.0644-.5334-.1196l-.5151-.1012.3004-.0033c.2637-.003.3098.0064.3895.0647.0675.049.1011.0583.1256.0337.0215-.0214.1133-.028.2574-.0187.1931.0153.2452.0095.3525-.0488.0628-.0322.0966-.0483.135-.0506zm-4.3466.5128c.0152-.0005.0284.0022.036.0099.0124.0092.0002.0306-.0243.0459-.0582.0368-.0828.037-.1073.0033-.0138-.0253.0499-.0575.0956-.059zm4.9869.09c.0057-.002.0158.0105.0342.0366.0214.0276.0673.052.098.052.049 0 .0524.006.0126.0305-.0245.0153-.0522.0276-.0614.0276-.0613-.0061-.0919-.0428-.0919-.098.0015-.0306.0027-.0468.0085-.0487zm-3.9515.1805c-.0613 0-.104.052-.104.1256 0 .0153.0702.0276.156.0276.1472 0 .1536-.003.1168-.052-.0613-.0797-.0983-.1012-.1688-.1012zm6.1901 1.8304c.0215-.0092.0738.012.1167.0426.0675.0521.0674.0584.0122.0553-.0858 0-.184-.0765-.1289-.098Z"></path></svg>';

  var MAPPING_KEY = 'shikimori_mapping_v1';
  var REVERSE_MAPPING_KEY = 'shikimori_reverse_mapping_v1';
  var FULL_CACHE_KEY = 'shikimori_full_cache_v1';
  var TTL_30_DAYS = 30 * 24 * 60 * 60 * 1000;
  var TTL_7_DAYS = 7 * 24 * 60 * 60 * 1000;
  var activeHostIndex = 0;
  var genresCache = null;
  var genresLoading = false;
  var genresWaiters = [];
  var fullMemoryCache = {};
  var fullLoading = {};
  var kodikMemoryCache = {};

  function getLang() {
    try {
      if (Lampa.Storage && typeof Lampa.Storage.field === 'function') {
        return Lampa.Storage.field('language') || 'ru';
      }
    } catch (e) {}
    return 'ru';
  }

  function storageGet(key) {
    try {
      return Lampa.Storage.get(key, '');
    } catch (e) {
      return '';
    }
  }

  function storageSet(key, value) {
    try {
      Lampa.Storage.set(key, value);
    } catch (e) {}
  }

  function loadFilters() {
    return parseSavedFilters(storageGet(FILTERS_KEY));
  }

  function saveFilters(filters) {
    storageSet(FILTERS_KEY, JSON.stringify(sanitizeFilters(filters)));
  }

  function resetStoredFilters() {
    storageSet(FILTERS_KEY, JSON.stringify(defaultFilters()));
  }

  function loadCacheMap(key) {
    return readCacheJson(storageGet(key));
  }

  function cacheEntry(key, entryKey, ttl) {
    var map = loadCacheMap(key);
    var entry = map[entryKey];
    if (!entry || typeof entry !== 'object') return null;
    var now = Date.now();
    if (typeof entry.savedAt !== 'number' || now - entry.savedAt > ttl || now - entry.savedAt < 0) {
      delete map[entryKey];
      storageSet(key, JSON.stringify(map));
      return null;
    }
    return entry;
  }

  function cachePut(key, entryKey, entry, ttl, limit) {
    var map = loadCacheMap(key);
    var copy = {};
    for (var k in entry) {
      if (hasOwn(entry, k)) copy[k] = entry[k];
    }
    copy.savedAt = Date.now();
    map[entryKey] = copy;
    map = pruneCache(map, Date.now(), ttl, limit);
    storageSet(key, JSON.stringify(map));
  }

  function cacheDelete(key, entryKey) {
    var map = loadCacheMap(key);
    if (hasOwn(map, entryKey)) {
      delete map[entryKey];
      storageSet(key, JSON.stringify(map));
    }
  }

  function friendlyError(err) {
    if (err === 'timeout') return 'Сервер Shikimori не ответил вовремя';
    if (err === 'network') return 'Нет связи с Shikimori';
    if (err === 'parse') return 'Некорректный ответ Shikimori';
    if (err === 'abort') return '';
    if (String(err || '').indexOf('http:') === 0) return 'Ошибка сервера Shikimori (' + String(err).slice(5) + ')';
    return String(err || 'Не удалось загрузить данные Shikimori');
  }

  function xhrRequest(method, url, body, options, callback) {
    var opts = options || {};
    var xhr = new XMLHttpRequest();
    var finished = false;
    function finish(err, text, status) {
      if (finished) return;
      finished = true;
      callback(err, text || '', status || 0);
    }
    try {
      xhr.open(method, url, true);
    } catch (e) {
      finish('network', '', 0);
      return { abort: function () {} };
    }
    try {
      xhr.timeout = opts.timeout || 12000;
    } catch (e) {}
    xhr.onload = function () {
      finish(null, xhr.responseText || '', xhr.status || 0);
    };
    xhr.onerror = function () { finish('network', '', 0); };
    xhr.ontimeout = function () { finish('timeout', '', 0); };
    xhr.onabort = function () { finish('abort', '', 0); };
    if (opts.contentType) {
      try { xhr.setRequestHeader('Content-Type', opts.contentType); } catch (e) {}
    }
    if (opts.headers) {
      for (var headerName in opts.headers) {
        if (!hasOwn(opts.headers, headerName)) continue;
        try { xhr.setRequestHeader(headerName, opts.headers[headerName]); } catch (e) {}
      }
    }
    try {
      xhr.send(body === undefined ? null : body);
    } catch (e) {
      finish('network', '', 0);
    }
    return {
      abort: function () {
        if (!finished) {
          try { xhr.abort(); } catch (e) {}
        }
      }
    };
  }

  function requestJson(method, url, body, options, callback) {
    return xhrRequest(method, url, body, options, function (err, text, status) {
      if (err) {
        callback(err, null, status);
        return;
      }
      var json;
      try {
        json = JSON.parse(text);
      } catch (e) {
        callback('parse', null, status);
        return;
      }
      callback(null, json, status);
    });
  }

  function graphqlRequest(query, variables, callback) {
    var attempts = 0;
    var active = null;
    var aborted = false;
    var lastError = 'network';
    var payload = JSON.stringify({ query: query, variables: variables || {} });

    function tryNext() {
      if (aborted) return;
      if (attempts >= SHIKIMORI_HOSTS.length) {
        callback(lastError, null, '');
        return;
      }
      var hostIndex = (activeHostIndex + attempts) % SHIKIMORI_HOSTS.length;
      attempts++;
      var host = SHIKIMORI_HOSTS[hostIndex];
      active = xhrRequest('POST', host + '/api/graphql', payload, {
        contentType: 'application/json',
        timeout: 12000
      }, function (err, text, status) {
        if (aborted) return;
        if (err) {
          lastError = err;
          tryNext();
          return;
        }
        var json;
        try {
          json = JSON.parse(text);
        } catch (e) {
          lastError = 'parse';
          tryNext();
          return;
        }
        if (json && typeof json === 'object') {
          var gqlError = extractGraphQLError(json);
          if (gqlError) {
            callback(gqlError, null, host);
            return;
          }
          if (status >= 500) {
            lastError = 'http:' + status;
            tryNext();
            return;
          }
          if (status < 200 || status >= 300) {
            callback('http:' + status, null, host);
            return;
          }
          if (json.data && typeof json.data === 'object') {
            activeHostIndex = hostIndex;
            callback(null, json.data, host);
            return;
          }
        }
        lastError = 'parse';
        tryNext();
      });
    }

    tryNext();
    return {
      abort: function () {
        aborted = true;
        if (active) active.abort();
      }
    };
  }

  function getJsonFromHosts(path, callback) {
    var attempts = 0;
    var active = null;
    var aborted = false;
    var lastError = 'network';

    function tryNext() {
      if (aborted) return;
      if (attempts >= SHIKIMORI_HOSTS.length) {
        callback(lastError);
        return;
      }
      var hostIndex = (activeHostIndex + attempts) % SHIKIMORI_HOSTS.length;
      attempts++;
      var host = SHIKIMORI_HOSTS[hostIndex];
      active = requestJson('GET', host + path, null, { timeout: 10000 }, function (err, json, status) {
        if (aborted) return;
        if (err) {
          lastError = err;
          tryNext();
          return;
        }
        if (status >= 500) {
          lastError = 'http:' + status;
          tryNext();
          return;
        }
        if (status < 200 || status >= 300) {
          callback('http:' + status);
          return;
        }
        activeHostIndex = hostIndex;
        callback(null, json);
      });
    }

    tryNext();
    return {
      abort: function () {
        aborted = true;
        if (active) active.abort();
      }
    };
  }

  function fetchCatalog(params, callback) {
    return graphqlRequest(CATALOG_QUERY, buildCatalogVariables(params), function (err, data, host) {
      if (err) {
        callback(err);
        return;
      }
      callback(null, normalizeCatalogResponse({ data: data }, host, getLang()), host);
    });
  }

  function fetchDetail(id, callback) {
    return graphqlRequest(DETAIL_QUERY, { ids: String(id), limit: 1 }, function (err, data, host) {
      if (err) {
        callback(err);
        return;
      }
      if (!data || !Array.isArray(data.animes) || !data.animes.length) {
        callback(null, null);
        return;
      }
      callback(null, normalizeDetail({ data: data }, id), host);
    });
  }

  function ensureGenres(callback) {
    if (genresCache) {
      callback(null, genresCache);
      return;
    }
    genresWaiters.push(callback);
    if (genresLoading) return;
    genresLoading = true;
    getJsonFromHosts('/api/genres', function (err, payload) {
      genresLoading = false;
      if (!err) genresCache = normalizeGenreList(payload);
      var waiters = genresWaiters;
      genresWaiters = [];
      for (var i = 0; i < waiters.length; i++) waiters[i](err, genresCache || []);
    });
  }

  function tmdbRequest(path, callback) {
    var key = Lampa.TMDB && typeof Lampa.TMDB.key === 'function'
      ? Lampa.TMDB.key()
      : '4ef0d7355d9ffb5151e987764708ce96';
    var lang = getLang();
    var url = Lampa.TMDB && typeof Lampa.TMDB.api === 'function'
      ? Lampa.TMDB.api(path)
      : 'https://api.themoviedb.org/3/' + path;
    url += (url.indexOf('?') === -1 ? '?' : '&') + 'api_key=' + encodeURIComponent(key) +
      '&language=' + encodeURIComponent(lang);
    return requestJson('GET', url, null, { timeout: 10000 }, function (err, json, status) {
      if (err) {
        callback(err);
        return;
      }
      if (status < 200 || status >= 300 || !json || json.success === false || json.status_code) {
        callback('tmdb');
        return;
      }
      callback(null, json);
    });
  }

  function armLookup(url, callback) {
    return requestJson('GET', url, null, { timeout: 3500 }, function (err, json, status) {
      if (err) {
        callback(err);
        return;
      }
      if (status < 200 || status >= 300) {
        callback('http:' + status);
        return;
      }
      callback(null, json);
    });
  }

  function openAnimeInTmdb(anime, onFinish) {
    var cancelled = false;
    var settled = false;
    var loading = true;
    var handles = [];

    function track(handle) {
      if (handle) handles.push(handle);
      return handle;
    }

    function abortHandles() {
      var list = handles;
      handles = [];
      for (var i = 0; i < list.length; i++) {
        try { if (list[i] && list[i].abort) list[i].abort(); } catch (e) {}
      }
    }

    function stopLoading() {
      if (!loading) return;
      loading = false;
      try { Lampa.Loading.stop(); } catch (e) {}
    }

    function finish() {
      if (settled) return;
      settled = true;
      abortHandles();
      stopLoading();
      if (typeof onFinish === 'function') onFinish();
    }

    function cancel() {
      if (settled) return;
      cancelled = true;
      finish();
    }

    function fail(message) {
      if (settled || cancelled) return;
      finish();
      if (message && Lampa.Noty) Lampa.Noty.show(message);
    }

    function defaultMethod() {
      return anime.kind === 'movie' ? 'movie' : 'tv';
    }

    function openCard(card, method) {
      if (cancelled || settled || !card || !card.id) return;
      method = method || card.media_type || (card.first_air_date ? 'tv' : 'movie');
      card.media_type = method;
      card.source = 'tmdb';
      card.shikimori_id = anime.id;
      card.shikimori_score = anime.score;
      card.shikimori_title = anime.title || anime.name || '';
      cachePut(MAPPING_KEY, String(anime.id), {
        tmdbId: card.id,
        method: method,
        title: card.name || card.title || anime.title || ''
      }, TTL_30_DAYS, 300);
      cachePut(REVERSE_MAPPING_KEY, method + ':' + card.id, { shikimoriId: String(anime.id) }, TTL_30_DAYS, 300);
      stopLoading();
      settled = true;
      abortHandles();
      Lampa.Activity.push({
        url: '',
        component: 'full',
        source: 'tmdb',
        id: card.id,
        method: method,
        card: card,
        shikimori_id: anime.id,
        shikimori_score: anime.score,
        shikimori_title: anime.title || anime.name || ''
      });
      if (typeof onFinish === 'function') onFinish();
    }

    function lookupArm() {
      if (cancelled || settled) return;
      track(armLookup('https://arm.haglund.dev/api/v2/ids?source=myanimelist&id=' + encodeURIComponent(anime.id), function (err, mapping) {
        if (cancelled || settled) return;
        var forward = err ? null : pickForwardTmdbMapping(mapping);
        if (!forward) {
          fail('Не удалось найти это аниме в TMDB');
          return;
        }
        var method = mapping && String(mapping.media || '').toUpperCase() === 'MOVIE'
          ? 'movie'
          : defaultMethod();
        openCard({
          id: forward.tmdbId,
          title: anime.title || anime.name || '',
          name: anime.name || anime.title || '',
          media_type: method,
          source: 'tmdb'
        }, method);
      }));
    }

    function searchTmdb() {
      var rawTitles = [anime.name, anime.english, anime.russian, anime.japanese];
      var titles = [];
      var i;
      for (i = 0; i < rawTitles.length; i++) {
        var title = cleanName(rawTitles[i]);
        if (title && titles.indexOf(title) === -1) titles.push(title);
      }

      function next(index) {
        if (cancelled || settled) return;
        if (index >= titles.length) {
          lookupArm();
          return;
        }
        track(tmdbRequest('search/multi?query=' + encodeURIComponent(titles[index]), function (err, json) {
          if (cancelled || settled) return;
          if (err) {
            lookupArm();
            return;
          }
          if (!json || !Array.isArray(json.results)) {
            next(index + 1);
            return;
          }
          var match = pickTmdbSearchResult(json.results, anime);
          if (match) {
            openCard(match, match.media_type);
          } else {
            next(index + 1);
          }
        }));
      }

      next(0);
    }

    Lampa.Loading.start(cancel, 'Открываем карточку…');

    var cached = cacheEntry(MAPPING_KEY, String(anime.id), TTL_30_DAYS);
    if (cached && cached.tmdbId) {
      var cachedMethod = cached.method || defaultMethod();
      openCard({
        id: cached.tmdbId,
        title: cached.title || anime.title || anime.name || '',
        name: anime.name || cached.title || '',
        media_type: cachedMethod,
        source: 'tmdb'
      }, cachedMethod);
    } else {
      searchTmdb();
    }

    return {
      cancel: cancel
    };
  }

  function openCatalogActivity(fromFilters, filters) {
    var params = {
      url: '',
      title: 'Shikimori',
      component: 'LMEShikimori',
      page: 1
    };
    if (fromFilters) {
      var clean = sanitizeFilters(filters);
      params.filters_state = 1;
      params.sort = clean.sort;
      if (clean.kind) params.kind = clean.kind;
      if (clean.status) params.status = clean.status;
      if (clean.genre) params.genre = clean.genre;
      if (clean.seasons) params.seasons = clean.seasons;
    }
    Lampa.Activity.push(params);
  }

  function createShikimoriCard(item, userLang, onEnter, onFocus) {
    var typeLabel = translateKind(item.kind) || String(item.kind || '').toUpperCase();
    var statusLabel = translateStatus(item.status);
    var seasonLabel = formatSeason(item.season) || (item.year ? String(item.year) : '');
    var scoreLabel = formatScore(item.score);

    var card = $('<div class="LMEShikimori card selector layer--visible layer--render"></div>');
    var view = $('<div class="LMEShikimori card__view"></div>');

    var img = $('<img class="LMEShikimori card__img" alt="" />');
    if (item.img) {
      img.attr('src', item.img);
      if (item.imgFallback && item.imgFallback !== item.img) {
        img.attr('data-fallback', item.imgFallback);
        img.on('error', function () {
          var fallback = img.attr('data-fallback');
          if (fallback) {
            img.removeAttr('data-fallback');
            img.attr('src', fallback);
          } else {
            img.off('error').addClass('hide');
          }
        });
      }
    }
    view.append(img);
    view.append($('<div class="LMEShikimori card__type"></div>').text(typeLabel));
    if (scoreLabel) view.append($('<div class="LMEShikimori card__vote"></div>').text(scoreLabel));
    if (seasonLabel) view.append($('<div class="LMEShikimori card__season"></div>').text(seasonLabel));
    if (statusLabel) {
      view.append($('<div class="LMEShikimori card__status"></div>')
        .addClass('card__status--' + (item.status || 'unknown'))
        .text(statusLabel));
    }
    card.append(view);
    card.append($('<div class="LMEShikimori card__title"></div>').text(item.title || item.name || ''));
    card.append($('<div class="LMEShikimori card__age">&nbsp;</div>'));

    card.on('hover:focus', function () {
      if (onFocus) onFocus(card);
    });
    card.on('hover:enter', function () {
      if (onEnter) onEnter(item);
    });
    return card;
  }

  function CatalogComponent(object) {
    var self = this;
    var userLang = getLang();
    var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
    var html = $("<div class='LMEShikimori-module'></div>");
    var head = $(
      "<div class='LMEShikimori-head torrent-filter'>" +
      "<div class='LMEShikimori__home simple-button simple-button--filter selector'>Главная</div>" +
      "<div class='LMEShikimori__search simple-button simple-button--filter selector'>Фильтры</div>" +
      "</div>"
    );
    var body = $('<div class="LMEShikimori-catalog--list category-full"></div>');
    var items = [];
    var last = null;
    var opening = false;
    var currentMapping = null;
    var filters = object.filters_state ? sanitizeFilters(object) : loadFilters();
    var page = parseInt(object.page, 10) || 1;
    var loading = false;
    var ended = false;
    var destroyed = false;
    var catalogRequest = null;
    var prefetched = null;
    var prefetchJob = null;
    var prefetchRequest = null;
    var prefetchWaiters = [];
    var prefetchTimer = null;
    var preloaded = [];
    var genresLoaded = false;
    var genresError = false;
    var genres = [];

    function hasActiveFilters() {
      return !!(filters.kind || filters.status || filters.genre || filters.seasons ||
        (filters.sort && filters.sort !== 'popularity'));
    }

    function selectedOption(itemsList, code) {
      var result = [];
      for (var i = 0; i < itemsList.length; i++) {
        var copy = { title: itemsList[i].title, code: itemsList[i].code };
        copy.selected = String(itemsList[i].code) === String(code);
        result.push(copy);
      }
      return result;
    }

    function showError(message) {
      var empty = new Lampa.Empty({
        title: 'Не удалось загрузить Shikimori',
        descr: message || 'Проверьте подключение и попробуйте открыть раздел ещё раз'
      });
      var rendered = $(empty.render(true));
      html.empty();
      html.append(rendered);
      self.start = empty.start.bind(empty);
      if (self.activity && self.activity.loader) self.activity.loader(false);
      if (self.activity && self.activity.toggle) self.activity.toggle();
    }

    function showFilteredEmpty() {
      html.empty();
      var panel = $(
        "<div class='LMEShikimori-empty'>" +
        "<div class='LMEShikimori-empty__title'>По выбранным фильтрам ничего не найдено</div>" +
        "<div class='simple-button selector'>Сбросить фильтры</div>" +
        "</div>"
      );
      var button = panel.find('.selector');
      button.on('hover:enter', function () {
        resetStoredFilters();
        openCatalogActivity(true, defaultFilters());
      });
      html.append(panel);
      self.start = function () {
        var active = Lampa.Activity.active();
        if (!active || active.activity !== self.activity) return;
        Lampa.Controller.add('content', {
          link: self,
          toggle: function () {
            Lampa.Controller.collectionSet(panel);
            Lampa.Controller.collectionFocus(button[0], panel);
          },
          left: function () { Lampa.Controller.toggle('menu'); },
          back: self.back
        });
        Lampa.Controller.toggle('content');
      };
      if (self.activity && self.activity.loader) self.activity.loader(false);
      if (self.activity && self.activity.toggle) self.activity.toggle();
    }

    function pushFilters(nextFilters) {
      var clean = sanitizeFilters(nextFilters);
      saveFilters(clean);
      openCatalogActivity(true, clean);
    }

    function openFiltersMenu(draft) {
      if (!genresLoaded && !genresError) {
        ensureGenres(function (err, list) {
          genresLoaded = !err;
          genresError = !!err;
          genres = list || [];
          openFiltersMenu(draft);
        });
        return;
      }
      var current = draft ? sanitizeFilters(draft) : sanitizeFilters(filters);
      var filterItems = [
        { title: 'Показать', applyShikimori: true },
        { title: 'Сбросить фильтры', resetShikimori: true }
      ];
      var kindItems = selectedOption(KIND_OPTIONS, current.kind);
      kindItems.unshift({ title: 'Любой', code: '', selected: !current.kind });
      filterItems.push({ title: 'Тип', filter_group: 'kind', items: kindItems });
      var statusItems = selectedOption(STATUS_OPTIONS, current.status);
      statusItems.unshift({ title: 'Любой', code: '', selected: !current.status });
      filterItems.push({ title: 'Статус', filter_group: 'status', items: statusItems });
      if (genres.length) {
        var genreItems = [];
        for (var i = 0; i < genres.length; i++) {
          genreItems.push({
            title: genres[i].title,
            code: genres[i].id,
            selected: String(genres[i].id) === String(current.genre)
          });
        }
        genreItems.unshift({ title: 'Любой', code: '', selected: !current.genre });
        filterItems.push({ title: 'Жанр', filter_group: 'genre', items: genreItems });
      }
      var sortItems = selectedOption(ORDER_OPTIONS, current.sort);
      filterItems.push({ title: 'Сортировка', filter_group: 'sort', items: sortItems });
      var seasonItems = selectedOption(seasonOptions(new Date()), current.seasons);
      seasonItems.unshift({ title: 'Любой', code: '', selected: !current.seasons });
      filterItems.push({ title: 'Сезон', filter_group: 'seasons', items: seasonItems });

      Lampa.Select.show({
        title: 'Фильтры',
        items: filterItems,
        onBack: function () {
          Lampa.Controller.toggle('content');
        },
        onSelect: function (item) {
          if (item.applyShikimori) {
            pushFilters(current);
          } else if (item.resetShikimori) {
            resetStoredFilters();
            openCatalogActivity(true, defaultFilters());
          } else if (item.filter_group) {
            Lampa.Select.show({
              title: item.title,
              items: item.items,
              onBack: function () {
                openFiltersMenu(current);
              },
              onSelect: function (option) {
                var next = sanitizeFilters(current);
                next[item.filter_group] = option.code || '';
                openFiltersMenu(next);
              }
            });
          }
        }
      });
    }

    function openAnime(item) {
      if (opening) return;
      opening = true;
      currentMapping = openAnimeInTmdb(item, function () {
        opening = false;
        currentMapping = null;
      });
    }

    function appendItems(list) {
      var added = [];
      for (var i = 0; i < list.length; i++) {
        (function (anime) {
          var card = createShikimoriCard(anime, userLang, openAnime, function (focusedCard) {
            last = focusedCard[0];
            try { scroll.update(focusedCard, true); } catch (e) {}
          });
          body.append(card);
          items.push(card);
          added.push(card[0]);
        })(list[i]);
      }
      return added;
    }

    function catalogParams(pageNumber) {
      return {
        page: pageNumber,
        sort: filters.sort,
        kind: filters.kind,
        status: filters.status,
        genre: filters.genre,
        seasons: filters.seasons
      };
    }

    function preloadListImages(list) {
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        if (!list[i].img) continue;
        try {
          var image = new Image();
          image.src = list[i].img;
          preloaded.push(image);
        } catch (e) {}
      }
      if (preloaded.length > 80) preloaded = preloaded.slice(preloaded.length - 40);
    }

    function notifyPrefetchWaiters(err, pageNumber) {
      var waiters = prefetchWaiters;
      prefetchWaiters = [];
      for (var i = 0; i < waiters.length; i++) waiters[i](err, pageNumber);
    }

    function schedulePrefetch() {
      if (destroyed || ended) return;
      if (prefetchTimer) clearTimeout(prefetchTimer);
      prefetchTimer = setTimeout(function () {
        prefetchTimer = null;
        prefetchNext();
      }, 300);
    }

    function consumePrefetched(pageNumber) {
      var pageData = prefetched;
      prefetched = null;
      loading = false;
      if (!pageData) return false;
      if (pageData.list.length < PAGE_SIZE) ended = true;
      object.page = pageNumber;
      self.build(pageData.list);
      schedulePrefetch();
      return true;
    }

    function prefetchNext() {
      if (destroyed || ended || loading || prefetched || prefetchJob) return;
      var nextPage = (parseInt(object.page, 10) || 1) + 1;
      var job = { page: nextPage };
      prefetchJob = job;
      prefetchRequest = fetchCatalog(catalogParams(nextPage), function (err, list) {
        prefetchRequest = null;
        if (prefetchJob === job) prefetchJob = null;
        if (destroyed) return;
        if (err) {
          notifyPrefetchWaiters(err, nextPage);
          return;
        }
        if (!list || !list.length) {
          ended = true;
          notifyPrefetchWaiters(null, nextPage);
          return;
        }
        prefetched = { page: nextPage, list: list };
        preloadListImages(list);
        notifyPrefetchWaiters(null, nextPage);
      });
    }

    function finishPage(nextPage, err, list) {
      loading = false;
      if (destroyed) return;
      if (err) {
        if (nextPage === 1) {
          showError(friendlyError(err));
        } else if (Lampa.Noty) {
          Lampa.Noty.show(friendlyError(err));
        }
        return;
      }
      if (nextPage > 1 && (!list || !list.length)) {
        ended = true;
        return;
      }
      if (list.length < PAGE_SIZE) ended = true;
      object.page = nextPage;
      self.build(list);
      schedulePrefetch();
    }

    function loadPage(nextPage) {
      if (loading || ended || destroyed) return;
      if (prefetched && prefetched.page === nextPage) {
        consumePrefetched(nextPage);
        return;
      }
      if (prefetchJob && prefetchJob.page === nextPage) {
        loading = true;
        prefetchWaiters.push(function (err) {
          if (destroyed) return;
          if (err) {
            loading = false;
            if (Lampa.Noty) Lampa.Noty.show(friendlyError(err));
            return;
          }
          if (prefetched && prefetched.page === nextPage) {
            consumePrefetched(nextPage);
          } else {
            loading = false;
          }
        });
        return;
      }
      loading = true;
      catalogRequest = fetchCatalog(catalogParams(nextPage), function (err, list) {
        catalogRequest = null;
        finishPage(nextPage, err, list);
      });
    }

    this.create = function () {
      ensureGenres(function (err, list) {
        genresLoaded = !err;
        genresError = !!err;
        genres = list || [];
      });
      loadPage(page);
    };

    this.build = function (list) {
      if (destroyed) return;
      if (items.length) {
        var added = appendItems(list || []);
        if (Lampa.Controller.own(self)) Lampa.Controller.collectionAppend(added);
        return;
      }
      if ((!list || !list.length) && page === 1) {
        if (hasActiveFilters()) showFilteredEmpty();
        else showError('');
        return;
      }
      scroll.minus();
      scroll.onWheel = function (step) {
        if (!Lampa.Controller.own(self)) self.start();
        if (step > 0) Navigator.move('down');
        else Navigator.move('up');
      };
      scroll.onEnd = function () {
        loadPage((parseInt(object.page, 10) || 1) + 1);
      };
      this.headeraction();
      appendItems(list || []);
      scroll.append(head);
      scroll.append(body);
      html.append(scroll.render(true));
      if (self.activity && self.activity.loader) self.activity.loader(false);
      if (self.activity && self.activity.toggle) self.activity.toggle();
    };

    this.empty = function () {
      showError('');
    };

    this.headeraction = function () {
      head.find('.LMEShikimori__home').on('hover:enter', function () {
        resetStoredFilters();
        openCatalogActivity(true, defaultFilters());
      });
      head.find('.LMEShikimori__search').on('hover:enter', function () {
        openFiltersMenu();
      });
    };

    this.start = function () {
      var active = Lampa.Activity.active();
      if (!active || active.activity !== this.activity) return;
      opening = false;
      currentMapping = null;
      if (this.activity && this.activity.loader) this.activity.loader(false);
      Lampa.Controller.add('content', {
        link: this,
        toggle: function () {
          Lampa.Controller.collectionSet(scroll.render());
          Lampa.Controller.collectionFocus(last || false, scroll.render());
        },
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        right: function () {
          if (Navigator.canmove('right')) Navigator.move('right');
        },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
          else Lampa.Controller.toggle('head');
        },
        down: function () {
          if (Navigator.canmove('down')) Navigator.move('down');
        },
        back: this.back
      });
      Lampa.Controller.toggle('content');
    };

    this.back = function () {
      if (currentMapping) currentMapping.cancel();
      Lampa.Activity.backward();
    };

    this.pause = function () {};
    this.stop = function () {};

    this.render = function (js) {
      return js ? html : $(html);
    };

    this.destroy = function () {
      destroyed = true;
      if (currentMapping) currentMapping.cancel();
      if (catalogRequest) catalogRequest.abort();
      if (prefetchRequest) prefetchRequest.abort();
      if (prefetchTimer) clearTimeout(prefetchTimer);
      prefetchWaiters = [];
      preloaded = [];
      items = [];
      try { scroll.destroy(); } catch (e) {}
      html.remove();
      html = null;
    };
  }

  function getFullSource(e) {
    return (e.object && (e.object.movie || e.object.card)) || e.object || {};
  }

  function getFullValue(e, key) {
    var candidates = [e.object && e.object.card, e.object && e.object.movie, e.object];
    for (var i = 0; i < candidates.length; i++) {
      var item = candidates[i];
      if (!item) continue;
      if (item[key] !== undefined && item[key] !== null && item[key] !== '') return item[key];
    }
    return '';
  }

  function insertShikimoriRate(e, score) {
    if (!e.object || !e.object.activity) return;
    var root = e.object.activity.render();
    var rateLine = root.find('.full-start-new__rate-line').first();
    if (!rateLine.length) return;
    rateLine.find('.rate--shikimori').remove();
    var formatted = formatScore(score);
    if (!formatted) return;
    var block = $('<div class="full-start__rate rate--shikimori"><div></div><div>Shikimori</div></div>');
    block.children().eq(0).text(formatted);
    var firstMeta = rateLine.find('.full-start__pg, .full-start__status').first();
    if (firstMeta.length) block.insertBefore(firstMeta);
    else rateLine.append(block);
  }

  function addInfoBlock(details, className, label, values, anchor) {
    if (!values || !values.length) return anchor;
    var block = $('<div class="full-descr__info"></div>').addClass(className);
    block.append($('<div class="full-descr__info-name"></div>').text(label));
    block.append($('<div class="full-descr__info-body"></div>').text(values.join(', ')));
    if (anchor && anchor.length) block.insertAfter(anchor);
    else details.append(block);
    return block;
  }

  function insertShikimoriTeams(e, payload) {
    if (!e.object || !e.object.activity) return;
    var root = e.object.activity.render();
    var details = root.find('.full-descr__details').first();
    if (!details.length) details = root.find('.full-descr__left').first();
    if (!details.length) return;
    details.find('.shikimori-dubbers, .shikimori-subbers').remove();

    var anchor = details.find('.full--countries').first();
    if (!anchor.length) {
      var baseInfo = details.find('.full-descr__info').not('.shikimori-dubbers, .shikimori-subbers');
      if (baseInfo.length >= 2) anchor = baseInfo.eq(1);
      else if (baseInfo.length) anchor = baseInfo.last();
    }
    var afterDubbers = addInfoBlock(details, 'shikimori-dubbers', 'Fan Dubbers', payload.fandubbers, anchor);
    addInfoBlock(details, 'shikimori-subbers', 'Fan Subbers', payload.fansubbers, afterDubbers);
  }

  function applyFullData(e, payload) {
    if (!payload) return;
    insertShikimoriRate(e, payload.score);
    insertShikimoriTeams(e, payload);
  }

  function loadFullDetail(e, shikimoriId, cacheKey, method) {
    if (!shikimoriId) return;
    addShikiPlayerButton(e, shikimoriId);
    fetchDetail(shikimoriId, function (err, detail) {
      if (err) {
        if (window.console && console.warn) console.warn('Shikimori detail error:', err);
        return;
      }
      if (!detail) return;
      var payload = {
        shikimoriId: String(shikimoriId),
        score: detail.score,
        fandubbers: detail.fandubbers,
        fansubbers: detail.fansubbers
      };
      fullMemoryCache[cacheKey] = payload;
      cachePut(FULL_CACHE_KEY, cacheKey, payload, TTL_7_DAYS, 200);
      cachePut(REVERSE_MAPPING_KEY, cacheKey, { shikimoriId: String(shikimoriId) }, TTL_30_DAYS, 300);
      applyFullData(e, payload);
    });
  }

  function fallbackShikimoriByTitle(e, cacheKey, method) {
    if (fullLoading[cacheKey]) return;
    fullLoading[cacheKey] = true;
    var source = getFullSource(e);
    var date = source.first_air_date || source.release_date || source.air_date || '';
    var titles = [];
    var raw = [
      getFullValue(e, 'shikimori_title'),
      source.original_name,
      source.original_title,
      source.name,
      source.title
    ];
    for (var i = 0; i < raw.length; i++) {
      if (raw[i] && titles.indexOf(String(raw[i])) === -1) titles.push(String(raw[i]));
    }
    var cardData = {
      titles: titles,
      year: date ? parseInt(String(date).slice(0, 4), 10) || 0 : 0,
      method: method
    };

    function next(index) {
      if (index >= titles.length) {
        delete fullLoading[cacheKey];
        return;
      }
      fetchCatalog({ page: 1, search: cleanName(titles[index]) }, function (err, items) {
        if (err) {
          next(index + 1);
          return;
        }
        var match = findConfidentMatch(items, cardData);
        if (match) {
          delete fullLoading[cacheKey];
          loadFullDetail(e, match.id, cacheKey, method);
        } else {
          next(index + 1);
        }
      });
    }

    next(0);
  }

  function onFullEvent(e) {
    if (!e || e.type !== 'complite' || !e.object || !e.object.id) return;
    var source = getFullSource(e);
    var method = e.object.method || source.media_type || (source.first_air_date ? 'tv' : 'movie');
    var cacheKey = method + ':' + e.object.id;
    var directId = getFullValue(e, 'shikimori_id');
    var directScore = getFullValue(e, 'shikimori_score');

    if (directScore !== '') insertShikimoriRate(e, directScore);

    if (hasOwn(fullMemoryCache, cacheKey)) {
      var memoryPayload = fullMemoryCache[cacheKey];
      applyFullData(e, memoryPayload);
      if (memoryPayload && memoryPayload.shikimoriId) addShikiPlayerButton(e, memoryPayload.shikimoriId);
      return;
    }

    var persistent = cacheEntry(FULL_CACHE_KEY, cacheKey, TTL_7_DAYS);
    if (persistent) {
      fullMemoryCache[cacheKey] = persistent;
      applyFullData(e, persistent);
      if (persistent.shikimoriId) addShikiPlayerButton(e, persistent.shikimoriId);
      return;
    }

    var likely = !!directId || isAnimeMetadata(source) ||
      (e.object.card && isAnimeMetadata(e.object.card)) ||
      (e.object.movie && isAnimeMetadata(e.object.movie));
    if (!likely) return;

    addShikiPlayerButton(e, directId || '');
    if (fullLoading[cacheKey]) return;

    if (directId) {
      loadFullDetail(e, directId, cacheKey, method);
      return;
    }

    var reverse = cacheEntry(REVERSE_MAPPING_KEY, cacheKey, TTL_30_DAYS);
    if (reverse && reverse.shikimoriId) {
      loadFullDetail(e, reverse.shikimoriId, cacheKey, method);
      return;
    }

    fullLoading[cacheKey] = true;
    armLookup('https://arm.haglund.dev/api/v2/themoviedb?id=' + encodeURIComponent(e.object.id), function (err, mapping) {
      delete fullLoading[cacheKey];
      if (err) {
        fallbackShikimoriByTitle(e, cacheKey, method);
        return;
      }
      var shikimoriId = pickReverseTmdbMapping(mapping, method);
      if (!shikimoriId) {
        fallbackShikimoriByTitle(e, cacheKey, method);
        return;
      }
      cachePut(REVERSE_MAPPING_KEY, cacheKey, { shikimoriId: String(shikimoriId) }, TTL_30_DAYS, 300);
      loadFullDetail(e, shikimoriId, cacheKey, method);
    });
  }

  function kodikRequestWithTokens(urlBuilder, callback) {
    var index = 0;
    var active = null;
    var cancelled = false;
    var lastError = 'network';

    function next() {
      if (cancelled) return;
      if (index >= KODIK_TOKENS.length) {
        callback(lastError);
        return;
      }
      var token = KODIK_TOKENS[index++];
      active = requestJson('GET', urlBuilder(token), null, { timeout: 10000 }, function (err, json, status) {
        if (cancelled) return;
        if (err) {
          lastError = err;
          next();
          return;
        }
        if (status < 200 || status >= 300) {
          lastError = 'http:' + status;
          next();
          return;
        }
        if (!json || !Array.isArray(json.results)) {
          lastError = json && json.error ? String(json.error) : 'parse';
          next();
          return;
        }
        callback(null, normalizeKodikResults(json.results));
      });
    }

    next();
    return {
      abort: function () {
        cancelled = true;
        if (active) active.abort();
      }
    };
  }

  function fetchKodikVoices(info, callback) {
    var data = info || {};
    var id = data.shikimoriId ? String(data.shikimoriId) : '';
    var titles = [];
    var rawTitles = [data.animeTitle, data.animeName];
    var i;
    for (i = 0; i < rawTitles.length; i++) {
      var title = cleanString(rawTitles[i]);
      if (title && titles.indexOf(title) === -1) titles.push(title);
    }
    var cacheKey = id ? 'id:' + id : '';
    if (cacheKey && kodikMemoryCache[cacheKey] &&
      Date.now() - kodikMemoryCache[cacheKey].savedAt < 10 * 60 * 1000) {
      callback(null, kodikMemoryCache[cacheKey].voices);
      return { abort: function () {} };
    }

    var cancelled = false;
    var active = null;

    function finish(err, voices) {
      if (cancelled) return;
      if (!err && voices && voices.length && cacheKey) {
        kodikMemoryCache[cacheKey] = { savedAt: Date.now(), voices: voices };
      }
      callback(err, voices || []);
    }

    function searchTitles(index, previousError) {
      if (cancelled) return;
      if (index >= titles.length) {
        finish(previousError || null, []);
        return;
      }
      active = kodikRequestWithTokens(function (token) {
        return buildKodikSearchUrl(token, { title: titles[index] });
      }, function (err, voices) {
        if (cancelled) return;
        if (!err && voices && voices.length) {
          finish(null, voices);
          return;
        }
        searchTitles(index + 1, err || previousError);
      });
    }

    function searchById() {
      if (cancelled) return;
      active = kodikRequestWithTokens(function (token) {
        return buildKodikSearchUrl(token, { shikimoriId: id });
      }, function (err, voices) {
        if (cancelled) return;
        if (!err && voices && voices.length) {
          finish(null, voices);
          return;
        }
        searchTitles(0, err);
      });
    }

    if (id) searchById();
    else searchTitles(0, null);

    return {
      abort: function () {
        cancelled = true;
        if (active) active.abort();
      }
    };
  }

  function ShikiPlayerComponent(object) {
    var self = this;
    var html = $('<div class="shikimori-player"></div>');
    var scroll = new Lampa.Scroll({ mask: true, over: true, step: 200 });
    var content = $('<div class="shikimori-player__content"></div>');
    var titleText = object.anime_title || object.anime_name || 'ShikiPlayer';
    var subtitleEl = $('<div class="shikimori-player__subtitle"></div>').text('ShikiPlayer');
    var body = $('<div class="shikimori-player__body"></div>');
    var request = null;
    var destroyed = false;
    var last = null;
    var voices = [];
    var seasons = [];
    var selection = null;
    var selectedSeason = 0;
    var selectedEpisode = 1;
    var chosenVoiceKey = '';
    var selectedVoiceKey = '';
    var loaded = false;
    var resolveRequest = null;
    var loadingShown = false;
    var sourceLabel = '';
    var VOICE_MAP_KEY = 'shikimori_voice_map_v1';

    var head = $('<div class="shikimori-player__head"></div>');
    head.append($('<div class="shikimori-player__title"></div>').text(titleText));
    head.append(subtitleEl);
    content.append(head);
    content.append(body);

    function animeVoiceKey() {
      if (object.shikimori_id) return 'id:' + String(object.shikimori_id);
      return 'title:' + (object.anime_title || object.anime_name || titleText);
    }

    function loadSavedVoice() {
      var map = readCacheJson(storageGet(VOICE_MAP_KEY));
      return map[animeVoiceKey()] || '';
    }

    function saveVoice(value) {
      var map = readCacheJson(storageGet(VOICE_MAP_KEY));
      var key = animeVoiceKey();
      var valueText = String(value || '');
      if (hasOwn(map, key)) delete map[key];
      map[key] = valueText;
      var keys = Object.keys(map);
      while (keys.length > 100) delete map[keys.shift()];
      storageSet(VOICE_MAP_KEY, JSON.stringify(map));
    }

    function hideLoading() {
      if (!loadingShown) return;
      loadingShown = false;
      try { Lampa.Loading.stop(); } catch (e) {}
    }

    function abortResolve() {
      if (resolveRequest) {
        try { resolveRequest.abort(); } catch (e) {}
        resolveRequest = null;
      }
      hideLoading();
    }

    function voiceKey(voice) {
      if (!voice) return '';
      return voice.id ? String(voice.id) : String(voice.title || '');
    }

    function findVoice(entries, key) {
      if (!key || !Array.isArray(entries)) return null;
      for (var i = 0; i < entries.length; i++) {
        if (voiceKey(entries[i]) === String(key) || entries[i].title === String(key)) return entries[i];
      }
      return null;
    }

    function updateSubtitle() {
      if (!selection || !selection.voices.length) return;
      var seasonLabel = selection.season > 0 ? 'Сезон ' + selection.season : 'Спецвыпуски';
      var text = seasonLabel + ' · серий: ' + selection.totalEpisodes;
      if (sourceLabel) text += ' · ' + sourceLabel;
      subtitleEl.text(text);
    }

    function refreshController() {
      if (destroyed || !Lampa.Controller.own(self)) return;
      Lampa.Controller.collectionSet(scroll.render());
      Lampa.Controller.collectionFocus(last || false, scroll.render());
      if (last) {
        try { scroll.update($(last), true); } catch (e) {}
      }
      try { Lampa.Layer.update(scroll.render()); } catch (e) {}
    }

    function renderMessage(message) {
      body.empty();
      body.append($('<div class="shikimori-player__message"></div>').text(message));
      last = null;
      refreshController();
    }

    function buildEpisodesColumn() {
      var column = $('<div class="shikimori-player__col shikimori-player__col-episodes"></div>');
      var header = $('<div class="shikimori-player__section-head"></div>');
      header.append($('<div class="shikimori-player__label"></div>').text('Серии'));
      header.append($('<div class="shikimori-player__meta"></div>').text('Всего: ' + selection.totalEpisodes));
      column.append(header);
      var grid = $('<div class="shikimori-player__episodes"></div>');
      for (var i = 0; i < selection.episodes.length; i++) {
        (function (episodeNumber) {
          var button = $('<div class="shikimori-player__episode selector"></div>');
          button.attr('data-episode', String(episodeNumber));
          button.text(padEpisode(episodeNumber));
          if (episodeNumber === selectedEpisode) button.addClass('active');
          button.on('hover:focus', function () {
            last = button[0];
            try { scroll.update(button, true); } catch (e) {}
          });
          button.on('hover:enter', function () {
            selectedEpisode = episodeNumber;
            renderAll('voice');
          });
          grid.append(button);
        })(selection.episodes[i]);
      }
      column.append(grid);
      return column;
    }

    function buildVoicesColumn() {
      var available = voicesForEpisode(selection, selectedEpisode);
      var savedKey = chosenVoiceKey || loadSavedVoice();
      var activeVoice = findVoice(available, chosenVoiceKey) ||
        findVoice(available, savedKey) ||
        available[0] || null;
      selectedVoiceKey = voiceKey(activeVoice);

      var column = $('<div class="shikimori-player__col shikimori-player__col-voices"></div>');
      var header = $('<div class="shikimori-player__section-head"></div>');
      header.append($('<div class="shikimori-player__label shikimori-player__label--main"></div>').text('Локализация'));
      header.append($('<div class="shikimori-player__meta"></div>').text('Доступно: ' + available.length));
      column.append(header);

      var list = $('<div class="shikimori-player__voice-list"></div>');
      if (!available.length) {
        list.append($('<div class="shikimori-player__message"></div>').text('Для этой серии пока нет перевода'));
      }
      var dubsFin = [];
      var dubsWip = [];
      var subsFin = [];
      var subsWip = [];
      for (var i = 0; i < available.length; i++) {
        var entry = available[i];
        var isFin = entry.finished === true || (entry.finished === undefined && entry.complete === true);
        if (entry.type === 'subtitles') {
          if (isFin) subsFin.push(entry);
          else subsWip.push(entry);
        } else {
          if (isFin) dubsFin.push(entry);
          else dubsWip.push(entry);
        }
      }
      function appendGroup(title, entries) {
        if (!entries.length) return;
        var group = $('<div class="shikimori-player__group"></div>');
        group.append($('<div class="shikimori-player__group-label"></div>').text(title));
        var groupList = $('<div class="shikimori-player__voice-list"></div>');
        for (var j = 0; j < entries.length; j++) {
          (function (entry) {
            var row = $('<div class="shikimori-player__voice selector"></div>');
            var key = voiceKey(entry);
            row.attr('data-voice-key', key);
            if (key === selectedVoiceKey) row.addClass('active');
            row.append($('<span class="shikimori-player__voice-name"></span>').text(entry.title));
            var coverage = $('<span class="shikimori-player__voice-coverage"></span>').text(entry.coverageLabel);
            if (entry.complete) coverage.addClass('is-complete');
            row.append(coverage);
            row.on('hover:focus', function () {
              last = row[0];
              try { scroll.update(row, true); } catch (e) {}
            });
            row.on('hover:enter', function () {
              chosenVoiceKey = key;
              selectedVoiceKey = key;
              saveVoice(key);
              renderAll('watch');
            });
            groupList.append(row);
          })(entries[j]);
        }
        group.append(groupList);
        list.append(group);
      }
      appendGroup('Озвучка (fin)', dubsFin);
      appendGroup('Озвучка (wip)', dubsWip);
      appendGroup('Субтитры (fin)', subsFin);
      appendGroup('Субтитры (wip)', subsWip);
      column.append(list);

      var actions = $('<div class="shikimori-player__actions"></div>');
      var watch = $('<div class="shikimori-player__watch selector"></div>').text('Смотреть');
      if (!available.length) watch.addClass('disabled');
      watch.on('hover:focus', function () {
        last = watch[0];
        try { scroll.update(watch, true); } catch (e) {}
      });
      watch.on('hover:enter', function () { playSelected(); });
      actions.append(watch);
      column.append(actions);
      return column;
    }

    function buildSeasonsBar() {
      if (seasons.length <= 1) return null;
      var bar = $('<div class="shikimori-player__seasons"></div>');
      for (var i = 0; i < seasons.length; i++) {
        (function (seasonNumber) {
          var button = $('<div class="shikimori-player__season selector"></div>');
          button.attr('data-season', String(seasonNumber));
          button.text(seasonNumber > 0 ? 'Сезон ' + seasonNumber : 'Спецвыпуски');
          if (seasonNumber === selectedSeason) button.addClass('active');
          button.on('hover:focus', function () {
            last = button[0];
            try { scroll.update(button, true); } catch (e) {}
          });
          button.on('hover:enter', function () {
            selectedSeason = seasonNumber;
            selection = buildKodikSelection(voices, selectedSeason);
            if (selection.episodes.indexOf(selectedEpisode) === -1) selectedEpisode = selection.episodes[0] || 1;
            updateSubtitle();
            renderAll('episode');
          });
          bar.append(button);
        })(seasons[i]);
      }
      return bar;
    }

    function renderAll(focusMode) {
      if (destroyed) return;
      body.empty();
      if (!selection || !selection.voices.length) {
        renderMessage('Видео для этого аниме не найдено');
        return;
      }
      var seasonsBar = buildSeasonsBar();
      if (seasonsBar) body.append(seasonsBar);
      var grid = $('<div class="shikimori-player__grid"></div>');
      var episodesColumn = buildEpisodesColumn();
      var voicesColumn = buildVoicesColumn();
      grid.append(episodesColumn);
      grid.append(voicesColumn);
      body.append(grid);

      var target = null;
      if (focusMode === 'episode') {
        target = episodesColumn.find('[data-episode="' + selectedEpisode + '"]').first();
      } else if (focusMode === 'watch') {
        target = voicesColumn.find('.shikimori-player__watch').first();
      } else {
        target = voicesColumn.find('.shikimori-player__voice').filter(function () {
          return $(this).attr('data-voice-key') === selectedVoiceKey;
        }).first();
        if (!target.length) target = voicesColumn.find('.shikimori-player__voice').first();
      }
      if (target && target.length) last = target[0];
      else if (last && !document.contains(last)) last = null;
      refreshController();
    }

    function playFallback(link, voice) {
      if (destroyed) return;
      Lampa.Activity.push({
        url: '',
        title: titleText,
        component: 'ShikiPlayerPlay',
        shikimori_play_url: link,
        shikimori_play_title: titleText,
        shikimori_play_voice: voice.title || '',
        shikimori_play_season: selection.season,
        shikimori_play_episode: selectedEpisode
      });
    }

    function playNative(stream, voice) {
      var idPart = object.shikimori_id ? String(object.shikimori_id) : cleanString(titleText).replace(/\s+/g, '_');
      var hash = 'shikimori_' + idPart + '_s' + selection.season + '_e' + selectedEpisode;
      var safeTitle = String(titleText || '').replace(/<[^>]*>/g, '');
      var safeVoice = String(voice.title || '').replace(/<[^>]*>/g, '');
      var label = safeTitle + ' — ' + safeVoice + ' (' + padEpisode(selectedEpisode) + ')';
      var item = {
        title: label,
        url: stream.url,
        timeline: { hash: hash },
        season: selection.season,
        episode: selectedEpisode
      };
      try {
        if (Lampa.PlayerPlaylist && Lampa.PlayerPlaylist.set) Lampa.PlayerPlaylist.set([item]);
        item.continue_play = true;
        Lampa.Player.play(item);
      } catch (e) {
        var fallbackLink = voice.episodeLinks[String(selectedEpisode)];
        if (isKodikPlayUrl(fallbackLink)) playFallback(fallbackLink, voice);
        else Lampa.Noty.show('Не удалось открыть плеер');
      }
    }

    function playSelected() {
      if (!selection || !selection.voices.length) return;
      var available = voicesForEpisode(selection, selectedEpisode);
      var voice = findVoice(available, selectedVoiceKey) ||
        findVoice(available, chosenVoiceKey) ||
        available[0] || null;
      if (!voice) {
        Lampa.Noty.show('Для этой серии нет перевода');
        return;
      }
      var link = voice.episodeLinks[String(selectedEpisode)];
      var addLink = isAddPlayerUrl(link);
      if (!addLink && !isKodikPlayUrl(link)) {
        Lampa.Noty.show('Некорректная ссылка плеера');
        return;
      }
      if (!loadSavedVoice()) saveVoice(voiceKey(voice));
      abortResolve();
      loadingShown = true;
      try {
        Lampa.Loading.start(function () {
          abortResolve();
          refreshController();
        }, addLink ? 'Загружаем видео…' : 'Выбираем лучшее качество…');
      } catch (e) {
        loadingShown = false;
      }
      var onResolved = function (err, stream) {
        resolveRequest = null;
        hideLoading();
        if (destroyed) return;
        if (err || !stream || !stream.url) {
          if (addLink) {
            Lampa.Noty.show('Не удалось получить видеопоток');
            return;
          }
          playFallback(link, voice);
          return;
        }
        playNative(stream, voice);
      };
      if (addLink) resolveRequest = resolveAddStream(link, onResolved);
      else resolveRequest = resolveKodikStream(link, onResolved);
    }

    function finishLoad(list) {
      if (self.activity && self.activity.loader) self.activity.loader(false);
      voices = list || [];
      sourceLabel = voices.length && voices[0].provider === 'add' ? 'ADD' : 'Kodik';
      seasons = getKodikSeasons(voices);
      selection = buildKodikSelection(voices);
      selectedSeason = selection.season;
      loaded = true;
      if (!selection.voices.length || !selection.episodes.length) {
        renderMessage('Видео для этого аниме не найдено');
        return;
      }
      chosenVoiceKey = loadSavedVoice();
      selectedEpisode = selection.episodes[0];
      updateSubtitle();
      renderAll('episode');
    }

    function loadKodikVoices() {
      request = fetchKodikVoices({
        shikimoriId: object.shikimori_id,
        animeTitle: object.anime_title,
        animeName: object.anime_name
      }, function (err, list) {
        if (destroyed) return;
        if (self.activity && self.activity.loader) self.activity.loader(false);
        if (err) {
          renderMessage('Не удалось подключиться к Kodik. Проверьте соединение');
          return;
        }
        finishLoad(list);
      });
    }

    this.create = function () {
      scroll.minus();
      scroll.append(content);
      html.append(scroll.render(true));
      body.append($('<div class="shikimori-player__message"></div>').text('Загрузка озвучек и серий…'));
      if (self.activity && self.activity.loader) self.activity.loader(true);
      request = fetchAddVoices(object.shikimori_id, function (err, list) {
        if (destroyed) return;
        if (!err && list && list.length) {
          finishLoad(list);
          return;
        }
        loadKodikVoices();
      });
    };

    this.start = function () {
      if (Lampa.Activity.active() && Lampa.Activity.active().activity !== this.activity) return;
      Lampa.Controller.add('content', {
        link: this,
        toggle: function () {
          Lampa.Controller.collectionSet(scroll.render());
          Lampa.Controller.collectionFocus(last || false, scroll.render());
        },
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
        },
        right: function () {
          if (Navigator.canmove('right')) Navigator.move('right');
        },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
        },
        down: function () {
          if (Navigator.canmove('down')) Navigator.move('down');
        },
        back: this.back
      });
      Lampa.Controller.toggle('content');
    };

    this.back = function () {
      if (request) request.abort();
      abortResolve();
      Lampa.Activity.backward();
    };

    this.pause = function () {};
    this.stop = function () {};

    this.render = function (js) {
      return js ? html : $(html);
    };

    this.destroy = function () {
      destroyed = true;
      if (request) request.abort();
      abortResolve();
      try { scroll.destroy(); } catch (e) {}
      html.remove();
      html = null;
    };
  }

  function ShikiPlayerPlayComponent(object) {
    var self = this;
    var html = $('<div class="shikimori-player-play"></div>');
    var frame = null;
    var messageHandler = null;
    var timers = [];
    var destroyed = false;
    var started = false;
    var autoplayAttempts = 0;
    var playing = false;
    var ended = false;
    var currentTime = 0;
    var duration = 0;
    var stateEl = null;
    var timeEl = null;
    var url = String(object.shikimori_play_url || '');
    var title = object.shikimori_play_title || 'ShikiPlayer';
    var voice = object.shikimori_play_voice || '';
    var episode = object.shikimori_play_episode || '';
    var season = object.shikimori_play_season || '';

    function schedule(fn, delay) {
      var timer = setTimeout(function () {
        if (!destroyed) fn();
      }, delay);
      timers.push(timer);
    }

    function clearTimers() {
      for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
      timers = [];
    }

    function post(message) {
      if (!frame || !frame[0] || !frame[0].contentWindow) return;
      try { frame[0].contentWindow.postMessage(message, '*'); } catch (e) {}
    }

    function updateOsd() {
      if (!stateEl || !timeEl) return;
      var state = 'Загрузка…';
      if (ended) state = 'Завершено';
      else if (playing) state = 'Играет';
      else if (started) state = 'Пауза';
      stateEl.text(state);
      timeEl.text(formatTime(currentTime) + ' / ' + (duration > 0 ? formatTime(duration) : '--:--'));
    }

    function ensureAutoplay() {
      if (destroyed || started || !frame) return;
      post({ title: 'updateIframe' });
      post(kodikCommand('play'));
      if (autoplayAttempts < 22) {
        autoplayAttempts++;
        schedule(ensureAutoplay, 700);
      }
    }

    function onMessage(event) {
      if (!frame || event.source !== frame[0].contentWindow) return;
      var data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.key === 'kodik_player_play') {
        playing = true;
        started = true;
        ended = false;
        updateOsd();
      } else if (data.key === 'kodik_player_pause') {
        playing = false;
        updateOsd();
      } else if (data.key === 'kodik_player_time_update') {
        currentTime = Number(data.value) || 0;
        updateOsd();
      } else if (data.key === 'kodik_player_duration_update') {
        duration = Number(data.value) || 0;
        updateOsd();
      } else if (data.key === 'kodik_player_video_started') {
        playing = true;
        started = true;
        ended = false;
        updateOsd();
      } else if (data.key === 'kodik_player_video_ended' || data.key === 'video_ended') {
        ended = true;
        playing = false;
        started = true;
        updateOsd();
      } else if ((data.title === 'player-rendered' || data.key === 'kodik_player_current_episode') && !started) {
        post({ title: 'updateIframe' });
        post(kodikCommand('play'));
      }
    }

    function togglePlay() {
      if (!frame) return;
      if (ended) {
        ended = false;
        currentTime = 0;
        post(kodikCommand('seek', { seconds: 0 }));
        post(kodikCommand('play'));
        playing = true;
      } else if (playing) {
        post(kodikCommand('pause'));
        playing = false;
      } else {
        post(kodikCommand('play'));
        playing = true;
      }
      updateOsd();
    }

    function seek(delta) {
      if (!frame) return;
      var target = currentTime + delta;
      if (target < 0) target = 0;
      if (duration > 0 && target > duration - 1) target = Math.max(0, duration - 1);
      currentTime = target;
      post(kodikCommand('seek', { seconds: Math.floor(target) }));
      updateOsd();
    }

    this.create = function () {
      var top = $('<div class="shikimori-player-play__top"></div>');
      top.append($('<div class="shikimori-player-play__title"></div>').text(title));
      var subParts = [];
      if (season) subParts.push('Сезон ' + season);
      if (episode) subParts.push('Серия ' + episode);
      if (voice) subParts.push(voice);
      top.append($('<div class="shikimori-player-play__sub"></div>').text(subParts.join(' · ')));
      html.append(top);

      var osd = $('<div class="shikimori-player-play__osd"></div>');
      stateEl = $('<div class="shikimori-player-play__state"></div>');
      timeEl = $('<div class="shikimori-player-play__time"></div>');
      osd.append(stateEl);
      osd.append(timeEl);
      osd.append($('<div class="shikimori-player-play__hint"></div>').text('OK — пауза · ←/→ — ±10 сек · Назад — выход'));
      html.append(osd);

      if (!isKodikPlayUrl(url)) {
        stateEl.text('Некорректная ссылка плеера');
        timeEl.text('');
        return;
      }

      frame = $('<iframe class="shikimori-player-play__frame" frameborder="0" allowfullscreen></iframe>');
      frame.attr('allow', 'autoplay; fullscreen');
      frame.attr('src', url);
      html.append(frame);

      frame.on('load', function () {
        if (destroyed) return;
        schedule(ensureAutoplay, 600);
      });

      messageHandler = function (event) { onMessage(event); };
      window.addEventListener('message', messageHandler, false);
      html.on('click', function () { togglePlay(); });
      updateOsd();
    };

    this.start = function () {
      if (Lampa.Activity.active() && Lampa.Activity.active().activity !== this.activity) return;
      if (html && html[0] && html[0].parentNode !== document.body) $('body').append(html);
      Lampa.Controller.add('content', {
        link: this,
        toggle: function () {},
        enter: function () { togglePlay(); },
        left: function () { seek(-10); },
        right: function () { seek(10); },
        up: function () {},
        down: function () {},
        back: this.back
      });
      Lampa.Controller.toggle('content');
    };

    this.back = function () {
      Lampa.Activity.backward();
    };

    this.pause = function () {};
    this.stop = function () {};

    this.render = function (js) {
      return js ? html : $(html);
    };

    this.destroy = function () {
      destroyed = true;
      clearTimers();
      if (messageHandler) {
        try { window.removeEventListener('message', messageHandler, false); } catch (e) {}
        messageHandler = null;
      }
      if (frame) {
        frame.off('load');
        try { frame.attr('src', 'about:blank'); } catch (e) {}
      }
      html.remove();
      html = null;
    };
  }

  function openShikiPlayer(info) {
    if (!info || (!info.shikimoriId && !info.title && !info.name)) return;
    Lampa.Activity.push({
      url: '',
      title: 'ShikiPlayer',
      component: 'ShikiPlayer',
      shikimori_id: info.shikimoriId ? String(info.shikimoriId) : '',
      anime_title: info.title || '',
      anime_name: info.name || ''
    });
  }

  var SHIKIPLAYER_BUTTON_VISIBLE = true;

  function addShikiPlayerButton(e, shikimoriId) {
    if (!SHIKIPLAYER_BUTTON_VISIBLE) return;
    if (!e.object || !e.object.activity) return;
    var root = e.object.activity.render();
    if (!root || !root.length) return;
    var container = root.find('.full-start-new__buttons, .full-start__buttons').first();
    if (!container.length) return;
    var source = getFullSource(e);
    var title = getFullValue(e, 'shikimori_title') || source.name || source.title ||
      source.original_name || source.original_title || '';
    var name = source.original_name || source.original_title || source.name || source.title || title;
    if (!shikimoriId && !title && !name) return;
    var existing = container.find('.view--shikiplayer');
    var button;
    if (existing.length) {
      button = existing.first();
      button.off('hover:enter');
    } else {
      button = $(
        '<div class="full-start__button selector view--shikiplayer">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
        '<path d="M8 5v14l11-7z"></path></svg>' +
        '<span>ShikiPlayer</span></div>'
      );
      var playBtn = container.find('.button--play').first();
      if (playBtn.length) playBtn.after(button);
      else {
        var torrentBtn = container.find('.view--torrent').first();
        if (torrentBtn.length) torrentBtn.after(button);
        else container.append(button);
      }
    }
    button.attr('data-shikimori-id', shikimoriId ? String(shikimoriId) : '');
    button.on('hover:enter', function () {
      openShikiPlayer({
        shikimoriId: button.attr('data-shikimori-id'),
        title: title,
        name: name
      });
    });
    if (!existing.length) {
      try { Lampa.Controller.collectionAppend(button); } catch (err) {}
    }
  }

  var CSS =
    ".LMEShikimori-catalog--list{display:flex;flex-wrap:wrap;align-content:flex-start}" +
    ".LMEShikimori-catalog--list .LMEShikimori.card{box-sizing:border-box;position:relative;flex:0 0 33.333333%;width:33.333333%;max-width:33.333333%;margin:0 0 1.5em 0;padding-left:.5em;padding-right:.5em;z-index:1}" +
    ".LMEShikimori-catalog--list .LMEShikimori.card.focus,.LMEShikimori-catalog--list .LMEShikimori.card.hover{z-index:10}" +
    ".LMEShikimori-catalog--list .LMEShikimori .card__view{position:relative;width:100%;padding-bottom:150%;margin-bottom:1em}" +
    ".LMEShikimori-catalog--list .LMEShikimori .card__img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;object-position:center;display:block;border-radius:1em;background:#3e3e3e}" +
    ".LMEShikimori-catalog--list .LMEShikimori .card__title{display:-webkit-box;height:3.6em;min-height:3.6em;max-height:3.6em;line-height:1.2;-webkit-box-orient:vertical;-webkit-line-clamp:3;line-clamp:3;overflow:hidden;text-overflow:ellipsis}" +
    ".LMEShikimori-catalog--list .LMEShikimori.card__age{height:1.08em;visibility:hidden}" +
    ".LMEShikimori-head.torrent-filter{margin-left:1.5em;display:flex;flex-wrap:wrap;align-items:center}" +
    ".LMEShikimori-head.torrent-filter .simple-button{margin-right:.5em;display:inline-block;padding:.45em 1em;border-radius:2em;background:rgba(255,255,255,.08)}" +
    ".LMEShikimori-head.torrent-filter .simple-button.focus,.LMEShikimori-head.torrent-filter .simple-button.hover{background:#fff;color:#1d1f20}" +
    ".LMEShikimori-empty{padding:3em 1.5em}.LMEShikimori-empty__title{font-size:1.4em;margin-bottom:1.2em}.LMEShikimori-empty .simple-button{display:inline-block}" +
    ".LMEShikimori .card__type{position:absolute;left:-.3em;top:-.4em;padding:.4em;background:#ff4242;color:#fff;font-size:.8em;border-radius:.3em;max-width:85%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;z-index:2}" +
    ".LMEShikimori .card__vote{position:absolute;right:.2em;top:-.4em;bottom:auto;height:auto;padding:.4em;background:#0a0a0a;color:#fff;font-size:.8em;border-radius:.3em;z-index:2}" +
    ".LMEShikimori .card__season{position:absolute;left:-.3em;top:3.4em;padding:.4em;background:#05f;color:#fff;font-size:.8em;border-radius:.3em;max-width:85%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;z-index:2}" +
    ".LMEShikimori .card__status{position:absolute;left:-.3em;bottom:1em;padding:.4em;color:#000;font-size:.8em;border-radius:.3em;max-width:85%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;z-index:2}" +
    ".LMEShikimori .card__status--ongoing{background:#57f570;color:#17491c}" +
    ".LMEShikimori .card__status--released{background:#ffe216;color:#000}" +
    ".LMEShikimori .card__status--anons{background:#9b6dff;color:#fff}" +
    ".LMEShikimori .card__status--unknown{background:#777;color:#fff}" +
    "@media screen and (min-width:768px){.LMEShikimori-catalog--list .LMEShikimori.card{flex-basis:16.666666%;width:16.666666%;max-width:16.666666%}}" +
    ".shikimori-player{overflow:hidden}" +
    ".shikimori-player__content{padding:1.2em 1.6em 2.5em}" +
    ".shikimori-player__title{font-size:1.7em;font-weight:600;color:#fff;line-height:1.2}" +
    ".shikimori-player__subtitle{font-size:1em;color:rgba(255,255,255,.5);margin:.35em 0 1.2em}" +
    ".shikimori-player__seasons{display:flex;flex-wrap:wrap;margin:0 0 1em}" +
    ".shikimori-player__season{display:inline-block;margin:.2em .4em .2em 0;padding:.45em 1em;background:rgba(255,255,255,.08);border-radius:2em;color:rgba(255,255,255,.85);font-size:.95em}" +
    ".shikimori-player__season.active{background:#05f;color:#fff}" +
    ".shikimori-player__season.focus{box-shadow:0 0 0 .12em #fff;background-color:rgba(255,255,255,.22);color:#fff}" +
    ".shikimori-player__season.active.focus{background-color:#05f;color:#fff}" +
    ".shikimori-player__grid{display:flex;align-items:flex-start}" +
    ".shikimori-player__col{box-sizing:border-box}" +
    ".shikimori-player__col-episodes{flex:0 0 42%;max-width:42%;padding-right:1.5em}" +
    ".shikimori-player__col-voices{flex:1 1 0;min-width:0}" +
    ".shikimori-player__section-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:.6em}" +
    ".shikimori-player__label{font-size:1.05em;color:rgba(255,255,255,.65);font-weight:500}" +
    ".shikimori-player__label--main{font-size:1.45em;color:#fff;font-weight:700;letter-spacing:.01em}" +
    ".shikimori-player__meta{font-size:.85em;color:rgba(255,255,255,.4)}" +
    ".shikimori-player__episodes{display:flex;flex-wrap:wrap;margin:-.2em}" +
    ".shikimori-player__episode{display:inline-block;min-width:2.7em;text-align:center;margin:.2em;padding:.5em .4em;background:rgba(255,255,255,.08);border-radius:.4em;color:rgba(255,255,255,.85);font-size:1em}" +
    ".shikimori-player__episode.active{background:#05f;color:#fff}" +
    ".shikimori-player__episode.focus{box-shadow:0 0 0 .12em #fff;background-color:rgba(255,255,255,.22);color:#fff}" +
    ".shikimori-player__episode.active.focus{background-color:#05f;color:#fff}" +
    ".shikimori-player__voice-list{display:flex;flex-direction:column}" +
    ".shikimori-player__group{margin-bottom:1.1em}" +
    ".shikimori-player__group:last-child{margin-bottom:0}" +
    ".shikimori-player__group-label{font-size:.78em;color:rgba(255,255,255,.45);font-weight:700;margin:0 0 .35em;padding-bottom:.25em;border-bottom:1px solid rgba(255,255,255,.08);text-transform:uppercase;letter-spacing:.08em}" +
    ".shikimori-player__voice{display:flex;justify-content:space-between;align-items:center;padding:.55em .8em;margin:.18em 0;background:rgba(255,255,255,.06);border-radius:.4em;color:rgba(255,255,255,.88);font-size:1em}" +
    ".shikimori-player__voice.active{background:#ff4242;color:#fff}" +
    ".shikimori-player__voice.focus{background-color:rgba(255,255,255,.16);box-shadow:0 0 0 .1em rgba(255,255,255,.9)}" +
    ".shikimori-player__voice.active.focus{background-color:#ff4242;color:#fff}" +
    ".shikimori-player__voice-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:1em}" +
    ".shikimori-player__voice-coverage{flex-shrink:0;font-size:.8em;color:rgba(255,255,255,.42);white-space:nowrap}" +
    ".shikimori-player__voice-coverage.is-complete{color:rgba(255,255,255,.62)}" +
    ".shikimori-player__voice.active .shikimori-player__voice-coverage{color:rgba(255,255,255,.8)}" +
    ".shikimori-player__actions{margin-top:1.1em;display:flex}" +
    ".shikimori-player__watch{display:inline-flex;align-items:center;padding:.65em 1.5em;background:#ff4242;color:#fff;border-radius:.5em;font-size:1.05em;font-weight:600}" +
    ".shikimori-player__watch::before{content:'▶';margin-right:.55em;font-size:.85em}" +
    ".shikimori-player__watch.focus{background:#fff;color:#1d1f20;box-shadow:0 0 0 .12em #fff}" +
    ".shikimori-player__watch.disabled{opacity:.4}" +
    ".shikimori-player__message{padding:1.2em 0;color:rgba(255,255,255,.7);font-size:1.05em}" +
    "@media screen and (max-width:767px){.shikimori-player__grid{display:block}.shikimori-player__col-episodes{max-width:none;padding-right:0;margin-bottom:1.2em}}" +
    ".shikimori-player-play{position:fixed;top:0;left:0;right:0;bottom:0;z-index:100000;background:#000;overflow:hidden}" +
    ".shikimori-player-play__frame{position:absolute;top:0;left:0;width:100%;height:100%;border:0;background:#000;pointer-events:none}" +
    ".shikimori-player-play__top{position:absolute;left:0;right:0;top:0;z-index:2;padding:1em 1.5em 1.6em;background:linear-gradient(to bottom,rgba(0,0,0,.9),rgba(0,0,0,.55) 65%,rgba(0,0,0,0));color:#fff;pointer-events:none}" +
    ".shikimori-player-play__title{font-size:1.25em;font-weight:600;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".shikimori-player-play__sub{font-size:.95em;color:rgba(255,255,255,.75);margin-top:.25em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".shikimori-player-play__osd{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:1em 1.5em 1.1em;background:linear-gradient(to top,rgba(0,0,0,.95),rgba(0,0,0,.82));color:#fff;pointer-events:none;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap}" +
    ".shikimori-player-play__state{font-size:1.05em;font-weight:600}" +
    ".shikimori-player-play__time{font-size:1.05em;font-variant-numeric:tabular-nums}" +
    ".shikimori-player-play__hint{flex-basis:100%;margin-top:.35em;font-size:.88em;color:rgba(255,255,255,.55)}" +
    ".full-start__button.view--shikiplayer svg{width:1.15em;height:1.15em;margin-right:.35em}";

  function addPluginStyles() {
    var style = $('#lme-shikimori-style');
    if (style.length) {
      style.text(CSS);
      return;
    }
    $('body').append($('<style id="lme-shikimori-style"></style>').text(CSS));
  }

  function addMenuItem() {
    if ($('.menu .menu__list [data-action="lme_shikimori"]').length) return;
    var list = $('.menu .menu__list').eq(0);
    if (!list.length) return;
    var button = $(
      '<li class="menu__item selector" data-action="lme_shikimori">' +
      '<div class="menu__ico">' + SHIKIMORI_ICON + '</div>' +
      '<div class="menu__text">Shikimori</div>' +
      '</li>'
    );
    button.on('hover:enter', function () {
      openCatalogActivity(false);
    });
    list.append(button);
  }

  function startPlugin() {
    window[PLUGIN_GUARD] = true;
    window[LEGACY_PLUGIN_GUARD] = true;
    var manifest = {
      type: 'other',
      version: '1.0.0',
      name: 'LME Shikimori',
      description: 'Shikimori catalog, rating and ShikiPlayer for Lampa'
    };
    try { Lampa.Manifest.plugins = manifest; } catch (e) {}
    addPluginStyles();
    Lampa.Component.add('LMEShikimori', CatalogComponent);
    Lampa.Component.add('ShikiPlayer', ShikiPlayerComponent);
    Lampa.Component.add('ShikiPlayerPlay', ShikiPlayerPlayComponent);
    Lampa.Listener.follow('full', onFullEvent);
    if (window.appready) addMenuItem();
    else {
      Lampa.Listener.follow('app', function (e) {
        if (e.type === 'ready') addMenuItem();
      });
    }
  }

  if (!window[PLUGIN_GUARD]) startPlugin();
})();
