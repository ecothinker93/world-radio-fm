'use strict';

const USER_AGENT = 'WorldRadioFM/1.0.0 (Electron Desktop FM Receiver)';
const FALLBACK_SERVERS = [
  'https://de1.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info'
];

// Curated world regions mapped to ISO-3166-1 alpha-2 country codes
const REGIONS = [
  {
    id: 'all',
    label: 'All Regions',
    codes: null
  },
  {
    id: 'north-america',
    label: 'North America',
    codes: ['US', 'CA', 'MX', 'PR', 'JM', 'CU', 'DO', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'BS', 'BB', 'TT']
  },
  {
    id: 'europe',
    label: 'Europe',
    codes: [
      'GB', 'DE', 'FR', 'IT', 'ES', 'NL', 'PL', 'SE', 'NO', 'DK', 'FI', 'IE',
      'BE', 'CH', 'AT', 'PT', 'CZ', 'GR', 'HU', 'RO', 'BG', 'HR', 'RS', 'SK',
      'SI', 'UA', 'RU', 'LT', 'LV', 'EE', 'IS', 'LU', 'CY', 'MT', 'AL', 'BA',
      'MK', 'ME', 'MD', 'BY'
    ]
  },
  {
    id: 'asia',
    label: 'Asia',
    codes: [
      'IN', 'JP', 'KR', 'CN', 'TW', 'HK', 'SG', 'TH', 'VN', 'ID', 'MY', 'PH',
      'PK', 'BD', 'LK', 'NP', 'KZ', 'UZ', 'MM', 'KH', 'LA', 'MN'
    ]
  },
  {
    id: 'south-america',
    label: 'South America',
    codes: ['BR', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'UY', 'PY', 'BO', 'GY', 'SR']
  },
  {
    id: 'oceania',
    label: 'Oceania',
    codes: ['AU', 'NZ', 'FJ', 'PG', 'NC', 'PF', 'WS', 'GU']
  },
  {
    id: 'middle-east',
    label: 'Middle East',
    codes: ['AE', 'SA', 'IL', 'TR', 'QA', 'KW', 'OM', 'BH', 'JO', 'LB', 'EG', 'IQ', 'IR']
  },
  {
    id: 'africa',
    label: 'Africa',
    codes: ['ZA', 'NG', 'KE', 'MA', 'GH', 'TN', 'DZ', 'TZ', 'UG', 'ET', 'SN', 'CM', 'CI', 'ZW', 'MU', 'NA', 'BW']
  }
];

const CURATED_GENRES = [
  'pop', 'rock', 'jazz', 'classical', 'electronic', 'news',
  'hip hop', 'lofi', '80s', 'ambient', 'chillout', 'talk',
  'indie', 'dance', 'soul', 'blues', 'country', 'metal',
  'reggae', 'latin', 'bollywood', 'folk', 'house', 'techno'
];

let activeServers = [...FALLBACK_SERVERS];
let serverDiscovered = false;
let countriesCache = null;
let genresCache = null;

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'application/json'
      }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function discoverServers() {
  if (serverDiscovered) return;
  serverDiscovered = true;
  try {
    const servers = await fetchJsonWithTimeout('https://all.api.radio-browser.info/json/servers', 4000);
    if (Array.isArray(servers) && servers.length > 0) {
      const discovered = [...new Set(servers.map(s => s && s.name).filter(Boolean))]
        .map(name => `https://${name}`);
      activeServers = [...new Set([...discovered, ...FALLBACK_SERVERS])];
    }
  } catch {
    // Keep fallback mirrors
  }
}

async function apiRequest(pathWithQuery) {
  await discoverServers();
  let lastErr = null;
  for (let i = 0; i < activeServers.length; i++) {
    const base = activeServers[i];
    try {
      const data = await fetchJsonWithTimeout(`${base}${pathWithQuery}`, 9000);
      // Promote healthy server to front
      if (i > 0) {
        activeServers = [base, ...activeServers.filter(s => s !== base)];
      }
      return data;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Unable to reach Radio Browser servers');
}

function hashToFmFreq(seedStr) {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Map deterministically into 87.5 .. 107.9 MHz (205 steps of 0.1 MHz)
  const step = Math.abs(hash) % 205;
  return Number((87.5 + step * 0.1).toFixed(1));
}

function cleanStationName(rawName) {
  let name = (rawName || 'Unknown Station').trim().replace(/\s+/g, ' ');
  if (name.length > 56) {
    // Trim keyword-stuffed suffixes after separators when names are overly long
    const sepMatch = name.match(/^(.{8,54}?)(?:\s+(?:\|\||\|+|->|—|–|-)\s+|,\s+)/);
    if (sepMatch && sepMatch[1]) {
      name = sepMatch[1].trim();
    } else {
      name = `${name.slice(0, 56).trim()}…`;
    }
  }
  return name;
}

function normalizeStation(raw) {
  const name = cleanStationName(raw.name);
  const streamUrl = (raw.url_resolved || raw.url || '').trim();
  const tags = (raw.tags || '')
    .split(',')
    .map(t => t.trim())
    .filter(Boolean)
    .slice(0, 6);

  return {
    id: raw.stationuuid || `${name}-${streamUrl}`,
    name,
    url: streamUrl,
    fallbackUrl: raw.url && raw.url !== streamUrl ? raw.url.trim() : '',
    homepage: (raw.homepage || '').trim(),
    favicon: (raw.favicon || '').trim(),
    tags,
    country: (raw.country || '').trim(),
    countrycode: (raw.countrycode || '').trim().toUpperCase(),
    state: (raw.state || '').trim(),
    language: (raw.language || '').trim(),
    codec: (raw.codec || 'STREAM').trim().toUpperCase(),
    bitrate: Number(raw.bitrate) || 0,
    hls: Number(raw.hls) === 1 || /\.m3u8(\?|$)/i.test(streamUrl),
    votes: Number(raw.votes) || 0,
    clickcount: Number(raw.clickcount) || 0,
    lastcheckok: Number(raw.lastcheckok) === 1,
    freq: hashToFmFreq(raw.stationuuid || name)
  };
}

function deduplicateStations(stations) {
  const seenUrls = new Set();
  const seenNames = new Set();
  const out = [];
  for (const st of stations) {
    if (!st.url || !/^https?:\/\//i.test(st.url)) continue;
    const urlKey = st.url.toLowerCase();
    const nameKey = `${st.name.toLowerCase()}|${st.countrycode}`;
    if (seenUrls.has(urlKey) || seenNames.has(nameKey)) continue;
    seenUrls.add(urlKey);
    seenNames.add(nameKey);
    out.push(st);
  }
  return out;
}

function getRegions() {
  return REGIONS;
}

async function getCountries() {
  if (countriesCache) return countriesCache;
  const raw = await apiRequest('/json/countries?order=stationcount&reverse=true&hidebroken=true');
  const byCode = new Map();
  for (const item of raw) {
    const code = (item.iso_3166_1 || '').trim().toUpperCase();
    const name = (item.name || '').trim();
    const count = Number(item.stationcount) || 0;
    if (!code || !name || count < 1) continue;
    if (!byCode.has(code) || byCode.get(code).stationcount < count) {
      byCode.set(code, { code, name, stationcount: count });
    }
  }
  countriesCache = [...byCode.values()].sort((a, b) => b.stationcount - a.stationcount);
  return countriesCache;
}

async function getGenres() {
  if (genresCache) return genresCache;
  const raw = await apiRequest('/json/tags?order=stationcount&reverse=true&hidebroken=true&limit=250');
  const cleaned = [];
  const seen = new Set();
  for (const item of raw) {
    const name = (item.name || '').trim().toLowerCase();
    const count = Number(item.stationcount) || 0;
    if (!name || name.length < 2 || name.length > 28 || count < 10) continue;
    if (/^https?:|^\d{4,}$|[^a-z0-9\s\-&+#']/i.test(name)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    cleaned.push({ name, stationcount: count });
  }
  genresCache = {
    curated: CURATED_GENRES,
    all: cleaned.slice(0, 140)
  };
  return genresCache;
}

async function searchStations({
  query = '',
  region = 'all',
  countrycode = '',
  tag = '',
  sort = 'clickcount',
  limit = 60,
  offset = 0
} = {}) {
  const regionObj = REGIONS.find(r => r.id === region);
  const regionCodes = regionObj && regionObj.codes ? new Set(regionObj.codes) : null;

  const orderField = ['clickcount', 'votes', 'bitrate', 'name'].includes(sort) ? sort : 'clickcount';
  const reverse = orderField !== 'name';

  const buildParams = (customCountryCode, fetchLimit, fetchOffset) => {
    const params = new URLSearchParams();
    params.set('hidebroken', 'true');
    params.set('order', orderField);
    params.set('reverse', String(reverse));
    params.set('limit', String(fetchLimit));
    params.set('offset', String(fetchOffset));
    if (query.trim()) params.set('name', query.trim());
    if (tag.trim()) params.set('tag', tag.trim());
    if (customCountryCode) params.set('countrycode', customCountryCode);
    return params.toString();
  };

  let results = [];

  if (countrycode) {
    const raw = await apiRequest(`/json/stations/search?${buildParams(countrycode, limit, offset)}`);
    results = raw.map(normalizeStation);
  } else if (regionCodes) {
    // Query broadly and filter by region's country codes
    const raw = await apiRequest(`/json/stations/search?${buildParams('', 350, offset)}`);
    results = raw
      .map(normalizeStation)
      .filter(st => regionCodes.has(st.countrycode));

    // If broad query returned few stations for a specific region (e.g. Asia/Oceania/Africa),
    // supplement by querying top countries in that region in parallel.
    if (results.length < 20 && offset === 0) {
      const topRegionalCodes = regionObj.codes.slice(0, 6);
      const settled = await Promise.allSettled(
        topRegionalCodes.map(code =>
          apiRequest(`/json/stations/search?${buildParams(code, 15, 0)}`)
        )
      );
      for (const res of settled) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          results.push(...res.value.map(normalizeStation));
        }
      }
    }
  } else {
    const raw = await apiRequest(`/json/stations/search?${buildParams('', limit, offset)}`);
    results = raw.map(normalizeStation);
  }

  let clean = deduplicateStations(results);

  // Prefer verified healthy stations first while preserving sort order within groups
  clean.sort((a, b) => {
    if (a.lastcheckok !== b.lastcheckok) return a.lastcheckok ? -1 : 1;
    if (orderField === 'name') return a.name.localeCompare(b.name);
    return (b[orderField] || 0) - (a[orderField] || 0);
  });

  return clean.slice(0, limit);
}

async function resolveStreamUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return { url, isHls: false };

  // HLS playlists are handled natively by hls.js
  if (/\.m3u8(\?|$)/i.test(url)) {
    return { url, isHls: true };
  }

  // Only inspect .pls or plain .m3u wrappers
  if (!/\.(pls|m3u)(\?|$)/i.test(url)) {
    return { url, isHls: false };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT }
    });
    if (!res.ok) return { url, isHls: false };
    const text = (await res.text()).slice(0, 16384);

    if (/^#EXTM3U/i.test(text) && /#EXT-X-/i.test(text)) {
      return { url, isHls: true };
    }

    // Parse .pls (File1=http...)
    const plsMatch = text.match(/^\s*File\d+\s*=\s*(https?:\/\/\S+)/im);
    if (plsMatch && plsMatch[1]) {
      const resolved = plsMatch[1].trim();
      return { url: resolved, isHls: /\.m3u8(\?|$)/i.test(resolved) };
    }

    // Parse .m3u lines
    const lines = text.split(/\r?\n/).map(l => l.trim());
    const httpLine = lines.find(l => l && !l.startsWith('#') && /^https?:\/\//i.test(l));
    if (httpLine) {
      return { url: httpLine, isHls: /\.m3u8(\?|$)/i.test(httpLine) };
    }
  } catch {
    // Return original URL on playlist fetch error
  } finally {
    clearTimeout(timer);
  }
  return { url, isHls: false };
}

async function registerClick(stationuuid) {
  if (!stationuuid) return;
  try {
    await apiRequest(`/json/url/${encodeURIComponent(stationuuid)}`);
  } catch {
    // Non-critical telemetry
  }
}

module.exports = {
  getRegions,
  getCountries,
  getGenres,
  searchStations,
  resolveStreamUrl,
  registerClick
};
