import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const MAP_FILE = path.join(ROOT_DIR, 'public', 'data', 'korea-hex-map.json');
const OUT_FILE = path.join(ROOT_DIR, 'public', 'data', 'city-media.json');

const USER_AGENT = 'AtlasCivilKoreanGeoGame/1.0 (https://github.com/taehyeonglim/atlas-civil; educational)';

const BAD_NAME_RE =
  /(map|locator|location|flag|logo|emblem|seal|symbol|coat_of_arms|coat-of-arms|ci_|bi_|mark|icon|chart|graph|diagram|blank|signature|stub|badge|crest|banner|poster|flyer|leaflet|screenshot|plan|blueprint|administrative|districts|divisions|subdivisions|in_south_korea|south_korea_.*location|kor_|emblem_of|flag_of|seal_of|wordmark|signboard|exit_sign|route_sign|korea_national_route|expressway_sign|\.svg$|\.pdf$|\.tif$|\.tiff$|\.gif$|\.ogg$|\.ogv$|\.webm$)/i;

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGoodPhoto(title, info) {
  if (!info || !info.thumburl) return false;
  if (info.mime !== 'image/jpeg' && info.mime !== 'image/png') return false;
  const checkStr = `${title} ${info.url || ''}`;
  if (BAD_NAME_RE.test(checkStr)) return false;
  const w = info.width || 0;
  const h = info.height || 0;
  if (w < 450 || h < 280) return false;
  const ratio = w / h;
  if (ratio < 0.65 || ratio > 2.65) return false;
  return true;
}

function extractMeta(title, info) {
  const ext = info.extmetadata || {};
  const license = stripHtml(ext.LicenseShortName?.value || 'Creative Commons').slice(0, 40);
  let artist = stripHtml(ext.Artist?.value || 'Wikimedia Commons');
  if (artist.length > 48) artist = artist.slice(0, 45) + '...';
  return {
    url: info.thumburl,
    credit: artist ? `Wikimedia Commons · ${artist}` : 'Wikimedia Commons',
    license: license || 'CC BY-SA',
    sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
  };
}

async function fetchJson(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
}

async function loadTraitsMap() {
  const files = ['capital.ts', 'gangwon.ts', 'chungcheong.ts', 'honam.ts', 'yeongnamJeju.ts'];
  const map = new Map();
  for (const f of files) {
    const text = await fs.readFile(path.join(ROOT_DIR, 'src', 'data', 'cityTraits', f), 'utf8');
    const blocks = text.split(/\{\s*cityId:/g).slice(1);
    for (const blk of blocks) {
      const id = blk.match(/^\s*'([^']+)'/)?.[1];
      const nickname = blk.match(/nickname:\s*'([^']+)'/)?.[1] || '';
      const specialty = blk.match(/specialty:\s*'([^']+)'/)?.[1] || '';
      const story = blk.match(/story:\s*'([^']+)'/)?.[1] || '';
      if (id) map.set(id, { id, nickname, specialty, story });
    }
  }
  return map;
}

/**
 * Batch-resolve Korean Wikipedia pageimages for a list of Korean titles.
 * Returns Map<requestedTitle, { fileTitle, extract }>
 */
async function resolveKoWikiTitles(titles) {
  const unique = [...new Set(titles.filter(Boolean))];
  const result = new Map();

  const BATCH = 32;
  for (let i = 0; i < unique.length; i += BATCH) {
    const chunk = unique.slice(i, i + BATCH);
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      redirects: '1',
      prop: 'pageimages|extracts',
      piprop: 'name',
      exintro: '1',
      explaintext: '1',
      exsentences: '1',
      titles: chunk.join('|'),
    });
    const data = await fetchJson(`https://ko.wikipedia.org/w/api.php?${params}`);
    const query = data?.query || {};

    const normMap = new Map();
    for (const n of query.normalized || []) normMap.set(n.from, n.to);
    const redirMap = new Map();
    for (const r of query.redirects || []) redirMap.set(r.from, r.to);

    const pageByTitle = new Map();
    for (const p of Object.values(query.pages || {})) {
      if (p.pageid && p.pageimage) {
        pageByTitle.set(p.title, {
          fileTitle: `File:${p.pageimage}`,
          extract: (p.extract || '').trim(),
          resolvedTitle: p.title,
        });
      }
    }

    for (const orig of chunk) {
      let cur = normMap.get(orig) || orig;
      cur = redirMap.get(cur) || cur;
      const found = pageByTitle.get(cur);
      if (found) result.set(orig, found);
    }
  }
  return result;
}

/**
 * Batch-fetch Wikimedia Commons imageinfo (thumbnail URL + license + author) for File: titles.
 */
async function fetchCommonsImageInfos(fileTitles) {
  const unique = [...new Set(fileTitles.filter(Boolean))];
  const infoMap = new Map();

  const BATCH = 35;
  for (let i = 0; i < unique.length; i += BATCH) {
    const chunk = unique.slice(i, i + BATCH);
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiurlwidth: '900',
      titles: chunk.join('|'),
    });
    const data = await fetchJson(`https://commons.wikimedia.org/w/api.php?${params}`);
    const query = data?.query || {};
    const normMap = new Map();
    for (const n of query.normalized || []) normMap.set(n.from, n.to);

    const byTitle = new Map();
    for (const p of Object.values(query.pages || {})) {
      const ii = p.imageinfo?.[0];
      if (ii && isGoodPhoto(p.title, ii)) {
        byTitle.set(p.title, extractMeta(p.title, ii));
      }
    }
    for (const orig of chunk) {
      const norm = normMap.get(orig) || orig;
      const found = byTitle.get(norm) || byTitle.get(orig);
      if (found) infoMap.set(orig, found);
    }
  }
  return infoMap;
}

/**
 * Search Wikimedia Commons for scenic photos of a Korean municipality or landmark.
 */
async function searchCommonsPhotos(queryText, limit = 8) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6',
    gsrlimit: String(limit),
    gsrsearch: `${queryText} filetype:bitmap`,
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '900',
  });
  const data = await fetchJson(`https://commons.wikimedia.org/w/api.php?${params}`);
  const pages = Object.values(data?.query?.pages || {});
  // Sort by search index order
  pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));

  const out = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (ii && isGoodPhoto(p.title, ii)) {
      out.push({
        fileTitle: p.title,
        ...extractMeta(p.title, ii),
      });
    }
  }
  return out;
}

async function main() {
  const mapData = JSON.parse(await fs.readFile(MAP_FILE, 'utf8'));
  const traitsMap = await loadTraitsMap();
  const cities = mapData.cities;

  // Step 1: Collect candidate Korean Wikipedia article titles (specialties + city names)
  const cityCandidates = new Map();
  const allWikiTitles = [];

  for (const city of cities) {
    const tr = traitsMap.get(city.id);
    const specList = (tr?.specialty || '')
      .split('·')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);

    const candidates = [...specList, city.name];
    cityCandidates.set(city.id, { specList, candidates, tr });
    allWikiTitles.push(...candidates);
  }

  console.log(`Querying ko.wikipedia.org for ${allWikiTitles.length} landmark & city titles...`);
  const wikiMap = await resolveKoWikiTitles(allWikiTitles);
  console.log(`Resolved ${wikiMap.size} Korean Wikipedia pageimages.`);

  // Step 2: Batch-fetch Commons imageinfo for all resolved pageimages
  const fileTitles = [...wikiMap.values()].map((v) => v.fileTitle);
  const commonsInfo = await fetchCommonsImageInfos(fileTitles);
  console.log(`Verified ${commonsInfo.size} clean scenic CC photos from Wikipedia.`);

  // Step 3: Assemble initial media per city
  const mediaByCity = {};
  const needMore = [];

  for (const city of cities) {
    const { candidates, tr } = cityCandidates.get(city.id);
    const items = [];
    const seenUrls = new Set();

    for (const term of candidates) {
      if (items.length >= 3) break;
      const w = wikiMap.get(term);
      if (!w) continue;
      const info = commonsInfo.get(w.fileTitle);
      if (!info || seenUrls.has(info.url)) continue;
      seenUrls.add(info.url);

      const isCityItself = term === city.name;
      items.push({
        url: info.url,
        title: isCityItself ? `${city.name} 풍경` : term,
        caption: isCityItself
          ? `${tr?.nickname || city.name}의 실제 모습이에요.`
          : `${city.shortName}을(를) 대표하는 '${term}'의 실제 모습이에요.`,
        credit: info.credit,
        license: info.license,
        sourceUrl: info.sourceUrl,
      });
    }

    mediaByCity[city.id] = items;
    if (items.length < 2) {
      needMore.push(city);
    }
  }

  console.log(`Cities needing Wikimedia Commons search supplement (< 2 photos): ${needMore.length}`);

  // Step 4: Supplement remaining cities via Wikimedia Commons Search (controlled concurrency)
  const CONCURRENCY = 6;
  for (let i = 0; i < needMore.length; i += CONCURRENCY) {
    const batch = needMore.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (city) => {
        const items = mediaByCity[city.id];
        const seen = new Set(items.map((x) => x.url));
        const { specList, tr } = cityCandidates.get(city.id);

        const queries = [
          specList[0] ? `${city.shortName} ${specList[0]}` : '',
          city.name,
          specList[0] || '',
          specList[1] || '',
        ].filter(Boolean);

        for (const q of queries) {
          if (items.length >= 3) break;
          try {
            const hits = await searchCommonsPhotos(q, 6);
            for (const h of hits) {
              if (items.length >= 3) break;
              if (seen.has(h.url)) continue;
              seen.add(h.url);
              const label = q === city.name ? `${city.name} 풍경` : q.replace(city.shortName, '').trim() || city.name;
              items.push({
                url: h.url,
                title: label,
                caption: `${tr?.nickname || city.name} — ${label}의 모습이에요.`,
                credit: h.credit,
                license: h.license,
                sourceUrl: h.sourceUrl,
              });
            }
          } catch {
            // continue to next query
          }
        }
      })
    );
  }

  // Summary report
  let totalPhotos = 0;
  const zeroCities = [];
  const oneCities = [];
  for (const city of cities) {
    const n = mediaByCity[city.id].length;
    totalPhotos += n;
    if (n === 0) zeroCities.push(city.id);
    else if (n === 1) oneCities.push(city.id);
  }

  await fs.writeFile(OUT_FILE, JSON.stringify(mediaByCity, null, 0));
  console.log('--- City Media Generation Summary ---');
  console.log(`Cities covered : ${cities.length - zeroCities.length} / ${cities.length}`);
  console.log(`Total CC photos: ${totalPhotos} (avg ${(totalPhotos / cities.length).toFixed(2)}/city)`);
  console.log(`0-photo cities : ${zeroCities.length}`, zeroCities);
  console.log(`1-photo cities : ${oneCities.length}`, oneCities);
  console.log(`Output file    : ${OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
