'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../shikimori.js');

test('formatScore rounds to one decimal and hides empty scores', () => {
  assert.equal(core.formatScore('9.24'), '9.2');
  assert.equal(core.formatScore(8), '8.0');
  assert.equal(core.formatScore('0.0'), '');
  assert.equal(core.formatScore(0), '');
  assert.equal(core.formatScore(null), '');
  assert.equal(core.formatScore('abc'), '');
});

test('resolveUrl resolves relative and protocol-relative paths against API host', () => {
  assert.equal(
    core.resolveUrl('/uploads/poster/a.jpeg', 'https://shikimori.rip'),
    'https://shikimori.rip/uploads/poster/a.jpeg'
  );
  assert.equal(
    core.resolveUrl('https://shikimori.io/uploads/a.jpeg', 'https://shikimori.rip'),
    'https://shikimori.io/uploads/a.jpeg'
  );
  assert.equal(
    core.resolveUrl('//kodikplayer.com/seria/1/hash/720p', 'https://shikimori.rip'),
    'https://kodikplayer.com/seria/1/hash/720p'
  );
  assert.equal(core.resolveUrl('', 'https://shikimori.rip'), '');
});

test('title, kind, status and season labels are normalized', () => {
  assert.equal(core.pickTitle({ name: 'Name', russian: 'Русское', english: 'English' }, 'ru'), 'Русское');
  assert.equal(core.pickTitle({ name: 'Name', russian: '', english: 'English' }, 'ru'), 'Name');
  assert.equal(core.pickTitle({ name: 'Name', russian: 'Русское' }, 'en'), 'Name');
  assert.equal(core.translateKind('tv'), 'ТВ');
  assert.equal(core.translateKind('movie'), 'Фильм');
  assert.equal(core.translateStatus('ongoing'), 'Выходит');
  assert.equal(core.translateStatus('released'), 'Завершено');
  assert.equal(core.formatSeason('fall_2023'), 'Осень 2023');
  assert.equal(core.formatSeason('unknown_2020'), 'Unknown 2020');
  assert.equal(core.formatSeason(''), '');
});

test('seasonOptions starts with current and next three seasons and includes archive ranges', () => {
  const options = core.seasonOptions(new Date(2026, 11, 31));
  assert.deepEqual(
    options.slice(0, 4).map((item) => item.code),
    ['fall_2026', 'winter_2027', 'spring_2027', 'summer_2027']
  );
  const codes = options.map((item) => item.code);
  assert.ok(codes.includes('2017_2026'));
  assert.ok(codes.includes('199x'));
  assert.ok(codes.includes('ancient'));
  assert.equal(new Set(codes).size, codes.length);
});

test('filters are sanitized, parsed and round-tripped safely', () => {
  const defaults = core.defaultFilters();
  assert.equal(defaults.sort, 'popularity');
  assert.equal(defaults.kind, '');

  const valid = core.sanitizeFilters({
    kind: 'tv',
    status: 'ongoing',
    genre: 42,
    seasons: 'fall_2026',
    sort: 'aired_on',
    junk: true
  });
  assert.deepEqual(valid, {
    kind: 'tv',
    status: 'ongoing',
    genre: '42',
    seasons: 'fall_2026',
    sort: 'aired_on'
  });
  assert.equal('junk' in valid, false);

  const invalid = core.sanitizeFilters({
    kind: 'bad',
    status: 'also-bad',
    genre: 'x1',
    seasons: '2026_fall',
    sort: 'nope'
  });
  assert.deepEqual(invalid, defaults);

  assert.deepEqual(core.parseSavedFilters(JSON.stringify(valid)), valid);
  assert.deepEqual(core.parseSavedFilters('{broken'), defaults);
  assert.deepEqual(core.parseSavedFilters(null), defaults);
});

test('catalog variables use whitelists and omit empty filters', () => {
  assert.deepEqual(core.buildCatalogVariables({}), {
    page: 1,
    limit: 12,
    order: 'popularity'
  });

  assert.deepEqual(
    core.buildCatalogVariables({
      page: '3',
      sort: 'aired_on',
      kind: 'movie',
      status: 'released',
      genre: '1',
      seasons: 'fall_2026',
      search: '  Frieren  '
    }),
    {
      page: 3,
      limit: 12,
      order: 'aired_on',
      kind: 'movie',
      status: 'released',
      genre: '1',
      season: 'fall_2026',
      search: 'Frieren'
    }
  );

  assert.deepEqual(core.buildCatalogVariables({ page: -5, sort: 'bad', kind: 'bad', status: 'bad' }), {
    page: 1,
    limit: 12,
    order: 'popularity'
  });
});

test('catalog GraphQL query declares exact scalar types and needs only shallow depth', () => {
  const q = core.CATALOG_QUERY;
  assert.match(q, /query Catalog/);
  assert.match(q, /\$order: OrderEnum/);
  assert.match(q, /\$kind: AnimeKindString/);
  assert.match(q, /\$status: AnimeStatusString/);
  assert.match(q, /\$season: SeasonString/);
  assert.match(q, /poster\s*\{[^}]*mainAltUrl[^}]*previewAltUrl[^}]*\}/);
  assert.match(q, /airedOn\s*\{\s*year\s*\}/);
  assert.equal(core.DETAIL_QUERY.includes('fandubbers'), true);
  assert.equal(core.DETAIL_QUERY.includes('fansubbers'), true);
  assert.equal(core.DETAIL_QUERY.includes('studios'), false);
});

test('catalog normalization handles relative posters, scores and missing fields', () => {
  const items = core.normalizeCatalogResponse(
    {
      data: {
        animes: [
          {
            id: '52991',
            name: 'Sousou no Frieren',
            russian: 'Фрирен',
            kind: 'tv',
            status: 'released',
            season: 'fall_2023',
            score: 9.24,
            airedOn: { year: 2023 },
            poster: {
              originalUrl: '/uploads/poster/original.jpeg',
              previewUrl: '/uploads/poster/preview.webp',
              mainAltUrl: '/uploads/poster/main_alt.jpeg',
              previewAltUrl: '/uploads/poster/preview_alt.jpeg'
            }
          },
          {
            id: '2',
            name: 'Second',
            russian: '',
            kind: 'movie',
            status: 'anons',
            season: null,
            score: '0.0',
            airedOn: { year: 2026 },
            poster: { originalUrl: '/uploads/poster/only.jpeg' }
          },
          {
            id: '3',
            name: 'Third',
            russian: '',
            kind: 'tv',
            status: 'released',
            season: null,
            score: 7,
            airedOn: { year: 2020 },
            poster: { originalUrl: '/uploads/poster/orig.jpeg', previewUrl: '/uploads/poster/prev.webp' }
          }
        ]
      }
    },
    'https://shikimori.rip',
    'ru'
  );
  assert.equal(items.length, 3);
  assert.equal(items[0].id, '52991');
  assert.equal(items[0].title, 'Фрирен');
  assert.equal(items[0].img, 'https://shikimori.rip/uploads/poster/main_alt.jpeg');
  assert.equal(items[0].imgFallback, 'https://shikimori.rip/uploads/poster/preview_alt.jpeg');
  assert.equal(items[0].year, 2023);
  assert.equal(items[1].title, 'Second');
  assert.equal(items[1].img, 'https://shikimori.rip/uploads/poster/only.jpeg');
  assert.equal(items[1].imgFallback, 'https://shikimori.rip/uploads/poster/only.jpeg');
  assert.equal(items[2].img, 'https://shikimori.rip/uploads/poster/orig.jpeg');
  assert.equal(items[2].imgFallback, 'https://shikimori.rip/uploads/poster/prev.webp');
  assert.deepEqual(core.normalizeCatalogResponse({ data: { animes: null } }, 'https://shikimori.rip', 'ru'), []);
});

test('GraphQL errors are surfaced and missing data is empty', () => {
  assert.equal(core.extractGraphQLError({ data: null, errors: [{ message: 'boom' }] }), 'boom');
  assert.equal(core.extractGraphQLError({ data: { animes: [] } }), '');
  assert.equal(core.extractGraphQLError(null), '');
});

test('TMDB mappings pick the right direction, media type and MAL id', () => {
  assert.deepEqual(
    core.pickForwardTmdbMapping({ themoviedb: 209867, 'themoviedb-season': 1, media: 'TV' }),
    { tmdbId: 209867, season: 1 }
  );
  assert.equal(core.pickForwardTmdbMapping(null), null);
  assert.equal(core.pickForwardTmdbMapping({ themoviedb: null }), null);

  const reverse = [
    { myanimelist: 500, media: 'MOVIE', themoviedb: 10, 'themoviedb-season': null },
    { myanimelist: 600, media: 'TV', themoviedb: 10, 'themoviedb-season': 2 },
    { myanimelist: 52991, media: 'TV', themoviedb: 10, 'themoviedb-season': 1 }
  ];
  assert.equal(core.pickReverseTmdbMapping(reverse, 'tv'), '52991');
  assert.equal(core.pickReverseTmdbMapping(reverse, 'movie'), '500');
  assert.equal(core.pickReverseTmdbMapping([], 'tv'), '');
  assert.equal(core.pickReverseTmdbMapping([{ media: 'TV' }], 'tv'), '');
});

test('title matching rejects ambiguity, wrong year and incompatible kind', () => {
  assert.equal(core.cleanName('Frieren Season 2'), 'Frieren');
  assert.equal(core.cleanName('Frieren Part 1.5'), 'Frieren');
  assert.equal(core.normalizeTitle('Ёжик — Part 1!'), 'ежик part 1');

  const items = [
    { id: '1', name: 'Frieren', russian: 'Фрирен', english: 'Frieren', kind: 'tv', airedOn: { year: 2023 } },
    { id: '2', name: 'Frieren', russian: 'Фрирен', english: 'Frieren', kind: 'movie', airedOn: { year: 2023 } }
  ];
  const match = core.findConfidentMatch(
    items,
    { titles: ['Frieren'], year: 2023, method: 'tv' }
  );
  assert.equal(match.id, '1');
  assert.equal(
    core.findConfidentMatch(
      [{ id: '4', name: 'Frieren', kind: 'tv', year: 2023 }],
      { titles: ['Frieren'], year: 2023, method: 'tv' }
    ).id,
    '4'
  );
  assert.equal(
    core.findConfidentMatch(
      [{ id: '5', name: 'Frieren', kind: 'tv', year: 2010 }],
      { titles: ['Frieren'], year: 2023, method: 'tv' }
    ),
    null
  );

  assert.equal(
    core.findConfidentMatch(items, { titles: ['Frieren'], year: 2010, method: 'tv' }),
    null
  );
  assert.equal(
    core.findConfidentMatch(items, { titles: ['Unknown'], year: 2023, method: 'tv' }),
    null
  );
  assert.equal(
    core.findConfidentMatch([items[0], { ...items[0], id: '3' }], {
      titles: ['Frieren'],
      year: 2023,
      method: 'tv'
    }),
    null
  );
});

test('isAnimeMetadata detects Japanese animation only', () => {
  assert.equal(core.isAnimeMetadata({ genre_ids: [16, 18], original_language: 'ja' }), true);
  assert.equal(core.isAnimeMetadata({ genres: [{ id: 16 }], original_language: 'ja' }), true);
  assert.equal(core.isAnimeMetadata({ genre_ids: [16], original_language: 'en' }), false);
  assert.equal(core.isAnimeMetadata({ genre_ids: [28], original_language: 'ja' }), false);
  assert.equal(core.isAnimeMetadata(null), false);
});

test('detail normalization keeps score, fandubbers and fansubbers only', () => {
  const detail = core.normalizeDetail(
    {
      data: {
        animes: [
          {
            id: '52991',
            score: 9.24,
            fandubbers: ['AniStar', 'AniLibria'],
            fansubbers: ['Crunchyroll'],
            studios: [{ name: 'Madhouse' }]
          }
        ]
      }
    },
    '52991'
  );
  assert.deepEqual(detail, {
    id: '52991',
    score: 9.24,
    fandubbers: ['AniStar', 'AniLibria'],
    fansubbers: ['Crunchyroll']
  });
  assert.deepEqual(core.normalizeDetail({ data: { animes: [] } }, '1'), {
    id: '1',
    score: 0,
    fandubbers: [],
    fansubbers: []
  });
});

test('genres keep anime entries with russian labels and string ids', () => {
  const genres = core.normalizeGenreList([
    { id: 1, name: 'Action', russian: 'Экшен', entry_type: 'Anime' },
    { id: 2, name: 'Police', russian: 'Полиция', entry_type: 'Manga' },
    { id: 3, name: 'Drama', russian: '', entry_type: 'Anime' }
  ]);
  assert.deepEqual(genres, [
    { id: '1', title: 'Экшен' },
    { id: '3', title: 'Drama' }
  ]);
});

test('persistent cache helpers prune expired and excess entries safely', () => {
  const now = 1000000;
  const value = {
    old: { savedAt: 1 },
    a: { savedAt: now - 1000, v: 1 },
    b: { savedAt: now - 10, v: 2 },
    c: { savedAt: now - 500, v: 3 }
  };
  const pruned = core.pruneCache(value, now, 5000, 2);
  assert.deepEqual(Object.keys(pruned).sort(), ['b', 'c']);
  assert.deepEqual(core.readCacheJson('{bad'), {});
  assert.deepEqual(core.readCacheJson('{"a":1}'), { a: 1 });
  assert.deepEqual(core.readCacheJson('[]'), {});
});

test('Kodik results normalize into voices, seasons and episodes', () => {
  const voices = core.normalizeKodikResults([
    {
      translation: { id: 923, title: 'AnimeVost', type: 'voice' },
      quality: '720p',
      seasons: {
        '2': { episodes: { '2': '//kodikplayer.com/seria/2/b/720p', '1': '//kodikplayer.com/seria/1/a/720p' } },
        '1': { episodes: { '10': '//kodikplayer.com/seria/10/c/720p' } }
      }
    },
    {
      translation: { id: 1291, title: 'Crunchyroll', type: 'subtitles' },
      quality: '720p',
      link: '//kodikplayer.com/seria/20/d/720p'
    },
    { translation: {}, quality: '480p' }
  ]);
  assert.equal(voices.length, 2);
  assert.equal(voices[0].title, 'AnimeVost');
  assert.equal(voices[0].type, 'voice');
  assert.deepEqual(voices[0].seasons, [
    { season: 1, episodes: [{ episode: 10, link: 'https://kodikplayer.com/seria/10/c/720p' }] },
    {
      season: 2,
      episodes: [
        { episode: 1, link: 'https://kodikplayer.com/seria/1/a/720p' },
        { episode: 2, link: 'https://kodikplayer.com/seria/2/b/720p' }
      ]
    }
  ]);
  assert.equal(voices[1].title, 'Crunchyroll (субтитры)');
  assert.deepEqual(voices[1].seasons, [
    { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/20/d/720p' }] }
  ]);
  assert.deepEqual(core.normalizeKodikResults(null), []);
});

test('Kodik search URL and player commands are well formed', () => {
  const byId = core.buildKodikSearchUrl('tok', { shikimoriId: '52991', title: 'Frieren' });
  assert.match(byId, /^https:\/\/kodik-api\.com\/search\?/);
  assert.match(byId, /token=tok/);
  assert.match(byId, /shikimori_id=52991/);
  assert.match(byId, /with_episodes=true/);
  assert.equal(byId.includes('title='), false);

  const byTitle = core.buildKodikSearchUrl('tok', { title: 'Фрирен / Frieren' });
  assert.match(byTitle, /title=/);
  assert.equal(byTitle.includes('shikimori_id='), false);

  assert.deepEqual(core.kodikCommand('play'), { key: 'kodik_player_api', value: { method: 'play' } });
  assert.deepEqual(core.kodikCommand('seek', { seconds: 90 }), {
    key: 'kodik_player_api',
    value: { method: 'seek', seconds: 90 }
  });
  assert.equal(core.formatTime(0), '00:00');
  assert.equal(core.formatTime(90), '01:30');
  assert.equal(core.formatTime(3661), '1:01:01');
});

test('Kodik normalization keeps best quality per translation and skips season 0 by default', () => {
  assert.equal(core.qualityRank('WEB-DLRip 720p'), 720);
  assert.equal(core.qualityRank('BDRip 1080p'), 1080);
  assert.equal(core.qualityRank('DVDRip'), 0);

  const voices = core.normalizeKodikResults([
    {
      translation: { id: 5, title: 'AniDUB', type: 'voice' },
      quality: 'WEB-DLRip 360p',
      seasons: { '0': { episodes: { '1': '//kodikplayer.com/seria/1/low/360p' } } }
    },
    {
      translation: { id: 5, title: 'AniDUB', type: 'voice' },
      quality: 'BDRip 720p',
      seasons: { '0': { episodes: { '1': '//kodikplayer.com/seria/1/hi/720p' } }, '1': { episodes: { '2': '//kodikplayer.com/seria/2/hi/720p' } } }
    }
  ]);
  assert.equal(voices.length, 1);
  assert.equal(voices[0].quality, 'BDRip 720p');
  assert.equal(voices[0].seasons[1].episodes[0].link, 'https://kodikplayer.com/seria/2/hi/720p');
  assert.equal(core.findDefaultSeasonIndex(voices[0].seasons), 1);
  assert.equal(core.findDefaultSeasonIndex([{ season: 0, episodes: [] }]), 0);
  assert.equal(core.findDefaultSeasonIndex([]), 0);
});

test('Kodik selection picks main season, ranks complete voices first and labels coverage', () => {
  const voices = [
    {
      id: '1', title: 'Partial B', type: 'voice', quality: '720p', seasons: [
        { season: 0, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/0/0/720p' }] },
        { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/1/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/1/2/720p' }] }
      ]
    },
    {
      id: '2', title: 'Complete Voice', type: 'voice', quality: '720p', seasons: [
        { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/2/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/2/2/720p' }, { episode: 3, link: 'https://kodikplayer.com/seria/2/3/720p' }] }
      ]
    },
    {
      id: '3', title: 'Complete Subs', type: 'subtitles', quality: '720p', seasons: [
        { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/3/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/3/2/720p' }, { episode: 3, link: 'https://kodikplayer.com/seria/3/3/720p' }] }
      ]
    },
    {
      id: '4', title: 'Partial D', type: 'voice', quality: '720p', seasons: [
        { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/4/1/720p' }] }
      ]
    }
  ];
  const selection = core.buildKodikSelection(voices);
  assert.equal(selection.season, 1);
  assert.equal(selection.totalEpisodes, 3);
  assert.deepEqual(selection.episodes, [1, 2, 3]);
  assert.deepEqual(selection.voices.map(v => v.title), ['Complete Voice', 'Complete Subs', 'Partial B', 'Partial D']);
  assert.deepEqual(selection.voices.map(v => v.coverageLabel), ['01–03', '01–03', '01–02 из 03', '01 из 03']);
  assert.equal(selection.voices[0].complete, true);
  assert.equal(selection.voices[2].complete, false);
  assert.equal(selection.voices[2].episodeLinks['2'], 'https://kodikplayer.com/seria/1/2/720p');
  assert.deepEqual(core.voicesForEpisode(selection, 3).map(v => v.title), ['Complete Voice', 'Complete Subs']);
  assert.deepEqual(core.voicesForEpisode(selection, 2).map(v => v.title), ['Complete Voice', 'Complete Subs', 'Partial B']);
  assert.deepEqual(core.voicesForEpisode(selection, 99), []);
});

test('Kodik selection handles empty and single-season inputs', () => {
  assert.deepEqual(core.buildKodikSelection([]), { season: 0, totalEpisodes: 0, episodes: [], voices: [] });
  const selection = core.buildKodikSelection([
    { id: '1', title: 'Only Specials', type: 'voice', quality: '480p', seasons: [{ season: 0, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/1/1/480p' }] }] }
  ]);
  assert.equal(selection.season, 0);
  assert.equal(selection.totalEpisodes, 1);
  assert.equal(selection.voices.length, 1);
  assert.equal(selection.voices[0].coverageLabel, '01');
});

test('TMDB search verdict picks exact title/year and prefers matching media type', () => {
  const results = [
    { id: 1, media_type: 'movie', title: 'Sousou no Frieren', release_date: '2023-01-01', popularity: 900 },
    { id: 2, media_type: 'tv', name: 'Sousou no Frieren', original_name: 'Sousou no Frieren', first_air_date: '2023-09-29', popularity: 200 },
    { id: 3, media_type: 'tv', name: 'Sousou no Frieren', original_name: 'Sousou no Frieren', first_air_date: '2010-01-01', popularity: 999 },
    { id: 4, media_type: 'tv', name: 'Frieren Something Else', original_name: 'Frieren Something Else', first_air_date: '2023-09-29', popularity: 500 }
  ];
  const anime = { name: 'Sousou no Frieren', russian: 'Фрирен', english: '', japanese: '', kind: 'tv', year: 2023 };
  assert.equal(core.pickTmdbSearchResult(results, anime).id, 2);
  assert.equal(core.pickTmdbSearchResult(results, { name: 'Sousou no Frieren', kind: 'tv', year: 2010 }).id, 3);
  assert.equal(core.pickTmdbSearchResult([results[3]], anime), null);
  assert.equal(core.pickTmdbSearchResult([], anime), null);
  assert.equal(core.pickTmdbSearchResult([{ id: 9, media_type: 'person', name: 'Sousou no Frieren' }], anime), null);
});

test('TMDB search verdict accepts localized Russian title and rejects far year', () => {
  const results = [
    { id: 10, media_type: 'movie', title: 'Фрирен', release_date: '2024-01-01', popularity: 5 }
  ];
  assert.equal(core.pickTmdbSearchResult(results, { name: 'Sousou no Frieren', russian: 'Фрирен', kind: 'movie', year: 2023 }).id, 10);
  assert.equal(core.pickTmdbSearchResult([{ id: 11, media_type: 'tv', name: 'Фрирен', first_air_date: '2001-01-01' }], { name: 'Фрирен', kind: 'tv', year: 2023 }), null);
});

test('Kodik selection supports multiple seasons, lowest tie-break and honest gap labels', () => {
  const voices = [
    {
      id: '1', title: 'Voice A', type: 'voice', quality: '720p', seasons: [
        { season: 2, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/21/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/21/2/720p' }] },
        { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/11/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/11/2/720p' }] }
      ]
    },
    {
      id: '2', title: 'Voice B', type: 'voice', quality: '720p', seasons: [
        { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/12/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/12/2/720p' }] },
        { season: 2, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/22/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/22/2/720p' }] }
      ]
    }
  ];
  assert.deepEqual(core.getKodikSeasons(voices), [1, 2]);
  const first = core.buildKodikSelection(voices);
  assert.equal(first.season, 1);
  assert.equal(first.voices[0].episodeLinks['1'], 'https://kodikplayer.com/seria/11/1/720p');
  const second = core.buildKodikSelection(voices, 2);
  assert.equal(second.season, 2);
  assert.equal(second.voices[0].episodeLinks['1'], 'https://kodikplayer.com/seria/21/1/720p');

  const gap = core.buildKodikSelection([
    { id: '1', title: 'Gap Voice', type: 'voice', quality: '720p', seasons: [
      { season: 1, episodes: [{ episode: 1, link: 'https://kodikplayer.com/seria/1/1/720p' }, { episode: 2, link: 'https://kodikplayer.com/seria/1/2/720p' }, { episode: 4, link: 'https://kodikplayer.com/seria/1/4/720p' }] }
    ] }
  ]);
  assert.equal(gap.totalEpisodes, 4);
  assert.equal(gap.voices[0].complete, false);
  assert.equal(gap.voices[0].coverageLabel, '03 из 04');
});

test('Kodik stream helpers decode links, parse JSONP and enforce CDN allowlist', () => {
  const encoded = 'Tg9rjO91HLQck29aj2ZrHO4cG29bT3DhHFR1kOfdGEZhThU1UBM4UuHrTECfGEUbVLCgUA1pWEChTBQ2UBUeU2C2WBG4Vg85UhI5GrRqHLZqWBQ0VBtqVONqVOU5HOG0HBMgGuDtUhwgULQ2UBQhUBMeThU2UK5bkLY6iOfhWu1pjutuHFV0Tu0hlBo';
  const decoded = core.decodeKodikUrl(encoded);
  assert.equal(decoded, 'https://cloud2.solodcdn.com/useruploads/351182fc-e1ac-4521-a9e3-261303e69687/9309b2bd4b92459b4ab4c9df4e12bee3:2026123110/360.mp4:hls:manifest.m3u8');
  assert.equal(core.isAllowedStreamUrl(decoded), true);
  assert.equal(core.isAllowedStreamUrl('https://evil.example/stream.m3u8'), false);
  assert.equal(core.isAllowedStreamUrl('http://cloud2.solodcdn.com/a.m3u8'), false);

  const parsed = core.parseJsonpPayload('cb({"links":{"720":[{"src":"' + encoded + '"}]}})');
  assert.equal(parsed.links['720'][0].src, encoded);
  assert.equal(core.parseJsonpPayload('not-jsonp'), null);
  const best = core.pickBestKodikLink(parsed.links);
  assert.equal(best.quality, '720');
  assert.match(best.url, /cloud2\.solodcdn\.com/);
  assert.equal(core.pickBestKodikLink({ '720': [{ src: 'bad' }], '480': [{ src: encoded }] }).quality, '480');

  assert.equal(
    core.buildKodikFtorUrl('https://kodikplayer.com/seria/1211977/d5a209e95d68094e346175d7357ef0c7/720p'),
    'https://kodikplayer.com/ftor?type=seria&hash=d5a209e95d68094e346175d7357ef0c7&id=1211977'
  );
  assert.equal(core.buildKodikFtorUrl('https://evil.example/seria/1/abc/720p'), '');
  assert.match(core.buildJsonpProxyUrl('https://kodikplayer.com/ftor?type=seria&hash=abc&id=1'), /^https:\/\/json2jsonp\.com\/\?url=https%3A%2F%2Fkodikplayer\.com%2Fftor%3Ftype%3Dseria%26hash%3Dabc%26id%3D1&callback=/);
});

test('ADD player list parsing builds voices and sorts Russian dubs first', () => {
  const eps = JSON.stringify({
    '1': 'https://player.animedlyadolboebov.ru/101',
    '2': 'https://player.animedlyadolboebov.ru/102'
  }).replace(/"/g, '&quot;');
  const html = [
    '<select id="player-select">',
    '<option data-key="Alloha" data-url="https://roar-as.stravers.live?x=1">Alloha</option>',
    '<option data-key="ADD|Без перевода|—|SubsPlease" data-url="https://player.animedlyadolboebov.ru/200" data-episodes="' + eps + '">ADD · Без перевода</option>',
    '<option data-key="ADD|Озвучка|EN|EnglishDub" data-url="https://player.animedlyadolboebov.ru/202" data-episodes="' + eps + '">ADD · Озвучка · EN</option>',
    '<option data-key="ADD|Озвучка|RU|AniStar" data-url="https://player.animedlyadolboebov.ru/101" data-episodes="' + eps + '">ADD · Озвучка · RU · AniStar</option>',
    '<option data-key="ADD|Субтитры|EN" data-url="https://player.animedlyadolboebov.ru/301">ADD · Субтитры · EN</option>',
    '<option data-key="ADD|Озвучка|RU|Bad" data-url="https://evil.example/1">Bad</option>',
    '</select>'
  ].join('');
  const voices = core.normalizeAddVoices(html);
  assert.equal(voices.length, 2);
  assert.equal(voices[0].title, 'AniStar');
  assert.equal(voices[0].type, 'voice');
  assert.equal(voices[0].provider, 'add');
  assert.equal(voices[0].id, 'add:ADD|Озвучка|RU|AniStar');
  assert.equal(voices[0].airedEpisodes, 2);
  assert.deepEqual(
    voices[0].seasons[0].episodes.map(e => [e.episode, e.link]),
    [[1, 'https://player.animedlyadolboebov.ru/101'], [2, 'https://player.animedlyadolboebov.ru/102']]
  );
  assert.equal(voices[1].title, 'Субтитры EN');
  assert.equal(voices[1].type, 'subtitles');
  assert.equal(voices[1].airedEpisodes, 2);
  assert.equal(voices[1].seasons[0].episodes[0].episode, 1);
  assert.deepEqual(core.normalizeAddVoices('<select></select>'), []);
  const movie = core.normalizeAddVoices('<div data-single-episode="true"><select><option data-key="ADD|Озвучка|RU|FilmDub" data-url="https://player.animedlyadolboebov.ru/401">FilmDub</option></select></div>');
  assert.equal(movie.length, 1);
  assert.equal(movie[0].singleEpisode, true);
});

test('translation completion separates fin and wip categories', () => {
  const link = n => 'https://player.animedlyadolboebov.ru/' + n;
  const voices = [
    { id: 'full', title: 'Full', type: 'voice', airedEpisodes: 3, seasons: [{ season: 1, episodes: [1, 2, 3].map(n => ({ episode: n, link: link(n) })) }] },
    { id: 'wip', title: 'Wip', type: 'voice', airedEpisodes: 3, seasons: [{ season: 1, episodes: [1, 2].map(n => ({ episode: n, link: link(n + 10) })) }] },
    { id: 'subs', title: 'Subs', type: 'subtitles', airedEpisodes: 3, seasons: [{ season: 1, episodes: [1, 2, 3].map(n => ({ episode: n, link: link(n + 20) })) }] },
    { id: 'movie', title: 'MovieDub', type: 'voice', airedEpisodes: 2, singleEpisode: true, seasons: [{ season: 1, episodes: [{ episode: 1, link: link(99) }] }] }
  ];
  const selection = core.buildKodikSelection(voices);
  const full = selection.voices.find(v => v.title === 'Full');
  const wip = selection.voices.find(v => v.title === 'Wip');
  const subs = selection.voices.find(v => v.title === 'Subs');
  const movie = selection.voices.find(v => v.title === 'MovieDub');
  assert.equal(full.finished, true);
  assert.equal(wip.finished, false);
  assert.equal(wip.coverageLabel, '01–02 из 03');
  assert.equal(subs.finished, true);
  assert.equal(movie.complete, false);
  assert.equal(movie.finished, true);
});

test('Kodik normalization drops irrelevant Без перевода and non-subtitle EN entries', () => {
  const raw = [
    { translation: { id: 1, title: 'AniStar', type: 'voice' }, link: 'https://kodikplayer.com/seria/1/a/720p' },
    { translation: { id: 2, title: 'X (Без перевода)', type: 'voice' }, link: 'https://kodikplayer.com/seria/2/b/720p' },
    { translation: { id: 3, title: 'Dub EN', type: 'voice' }, link: 'https://kodikplayer.com/seria/3/c/720p' },
    { translation: { id: 4, title: 'EN', type: 'subtitles' }, link: 'https://kodikplayer.com/seria/4/d/720p' },
    { translation: { id: 5, title: 'AniStar', type: 'subtitles' }, link: 'https://kodikplayer.com/seria/5/e/720p' }
  ];
  assert.deepEqual(core.normalizeKodikResults(raw).map(v => v.title), ['AniStar', 'EN (субтитры)', 'AniStar (субтитры)']);
});

test('ADD player sources parse and pick highest allowed quality', () => {
  const sources = [
    { label: '360p', src: 'https://ru-1.quantum-phantom-moon.ru/s/1/route/?m=1&r=2', type: 'video/mp4' },
    { label: '1080p', src: 'https://ru-2.quantum-phantom-moon.ru/s/2/route/?m=3&r=4', type: 'video/mp4' },
    { label: '720p', src: 'https://ru-3.quantum-phantom-moon.ru/s/3/route/?m=5&r=6', type: 'video/mp4' },
    { label: '2160p', src: 'https://evil.example/x.mp4', type: 'video/mp4' }
  ];
  const html = '<style>.x{}</style><script>var sources = ' + JSON.stringify(sources) + ';</script>';
  assert.equal(core.parseAddSources(html).length, 4);
  assert.deepEqual(
    core.getAddSourceCandidates(sources).map(c => [c.quality, c.url]),
    [
      ['1080p', 'https://ru-2.quantum-phantom-moon.ru/s/2/route/?m=3&r=4'],
      ['720p', 'https://ru-3.quantum-phantom-moon.ru/s/3/route/?m=5&r=6'],
      ['360p', 'https://ru-1.quantum-phantom-moon.ru/s/1/route/?m=1&r=2']
    ]
  );
  const best = core.pickBestAddSource(core.parseAddSources(html));
  assert.equal(best.quality, '1080p');
  assert.equal(best.url, 'https://ru-2.quantum-phantom-moon.ru/s/2/route/?m=3&r=4');
  assert.equal(core.isAddPlayerUrl('https://player.animedlyadolboebov.ru/5876182'), true);
  assert.equal(core.isAddPlayerUrl('https://player.animedlyadolboebov.ru/5876182?x=1'), false);
  assert.equal(core.isAddPlayerUrl('https://evil.example/5876182'), false);
  assert.equal(core.isAllowedAddStreamUrl('https://ru-1.quantum-phantom-moon.ru/s/1/route/?m=1'), true);
  assert.equal(core.isAllowedAddStreamUrl('http://ru-1.quantum-phantom-moon.ru/s/1'), false);
  assert.deepEqual(core.parseAddSources('<html>no sources</html>'), []);
  assert.equal(core.pickBestAddSource([]), null);
});

test('escapeHtml protects external Shikimori/Kodik strings', () => {
  assert.equal(core.escapeHtml('<img src=x onerror="a&\'b">'), '&lt;img src=x onerror=&quot;a&amp;&#039;b&quot;&gt;');
  assert.equal(core.escapeHtml(null), '');
});

test('Kodik playback URL allowlist and preferred voice lookup are safe', () => {
  assert.equal(core.isKodikPlayUrl('https://kodikplayer.com/seria/1/hash/720p'), true);
  assert.equal(core.isKodikPlayUrl('http://kodikplayer.com/seria/1/hash/720p'), false);
  assert.equal(core.isKodikPlayUrl('https://evil.example/seria/1/hash/720p'), false);
  assert.equal(core.isKodikPlayUrl('javascript:alert(1)'), false);

  const voices = [
    { id: '1', title: 'AnimeVost' },
    { id: '2', title: 'AniDUB' },
    { id: '3', title: 'Crunchyroll (субтитры)' }
  ];
  assert.equal(core.findPreferredVoiceIndex(voices, '2'), 1);
  assert.equal(core.findPreferredVoiceIndex(voices, 'Crunchyroll (субтитры)'), 2);
  assert.equal(core.findPreferredVoiceIndex(voices, 'missing'), 0);
  assert.equal(core.findPreferredVoiceIndex(voices, ''), 0);
  assert.equal(core.findPreferredVoiceIndex([], '2'), 0);
});
