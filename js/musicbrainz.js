// musicbrainz.js - artist lookups used to confirm an artist's country.
//
// Rules this module follows (from the project proposal):
//  * A country is only reported when MusicBrainz returns exactly one artist whose
//    name matches the iTunes artist name. Similar names are never treated as a match.
//  * Requests are queued at no more than ~1 per second, as MusicBrainz asks.
//  * Answers (including "no confident match") are cached in localStorage.

import { CONFIG } from "./data.js";

const cfg = CONFIG.musicbrainz;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const artistKey = (name) =>
  String(name || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/** "UG" -> "Uganda" (falls back to the code if Intl can't resolve it). */
export function regionName(code) {
  if (!code) return "";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) || code;
  } catch {
    return code;
  }
}

/* ---------- cache ---------- */

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(cfg.cacheKey)) || {};
  } catch {
    return {};
  }
}

function writeCache(cache) {
  try {
    localStorage.setItem(cfg.cacheKey, JSON.stringify(cache));
  } catch {
    /* storage full or blocked - the app still works without a cache */
  }
}

/** Synchronous cache read. Returns undefined (unknown), null (no match) or an info object. */
export function getCachedArtistInfo(name) {
  const entry = readCache()[artistKey(name)];
  if (!entry || Date.now() - entry.t > cfg.cacheTtlMs) return undefined;
  return entry.v;
}

function setCached(name, value) {
  const cache = readCache();
  cache[artistKey(name)] = { t: Date.now(), v: value };
  writeCache(cache);
}

/* ---------- rate-limited queue ---------- */

const queue = [];
let pumping = false;
let lastRequestAt = 0;

async function pump() {
  if (pumping) return;
  pumping = true;
  while (queue.length) {
    const item = queue.shift();
    const wait = lastRequestAt + cfg.minIntervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    try {
      item.resolve(await item.task());
    } catch (err) {
      item.reject(err);
    }
  }
  pumping = false;
}

function schedule(task, priority) {
  return new Promise((resolve, reject) => {
    const item = { task, resolve, reject, priority };
    if (priority) queue.unshift(item);
    else queue.push(item);
    pump();
  });
}

/** Drop every waiting low-priority lookup (used when a new search starts). */
export function cancelPending() {
  for (let i = queue.length - 1; i >= 0; i--) {
    if (!queue[i].priority) {
      const [item] = queue.splice(i, 1);
      const err = new Error("Cancelled");
      err.name = "AbortError";
      item.reject(err);
    }
  }
}

/* ---------- lookup ---------- */

function pickMatch(name, artists) {
  const wanted = artistKey(name);
  const exact = artists.filter((a) => artistKey(a.name) === wanted && (a.score ?? 0) >= 90);
  if (exact.length === 0) return null;
  if (exact.length === 1) return exact[0];
  // Several artists share this exact name: only accept a single clear top score.
  exact.sort((a, b) => b.score - a.score);
  return exact[0].score === 100 && exact[1].score < 100 ? exact[0] : null;
}

async function fetchArtist(name) {
  const phrase = name.replace(/[\\"]/g, "\\$&");
  const url = new URL(cfg.endpoint);
  url.search = new URLSearchParams({
    query: `artist:"${phrase}"`,
    fmt: "json",
    limit: "5",
  }).toString();

  let response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    const e = new Error("Could not reach MusicBrainz.");
    e.kind = "network";
    throw e;
  }
  if (!response.ok) {
    const e = new Error(`MusicBrainz returned ${response.status}.`);
    e.kind = response.status === 503 || response.status === 429 ? "rate" : "http";
    throw e;
  }

  const data = await response.json();
  const match = pickMatch(name, data.artists || []);
  if (!match) return null;
  return {
    id: match.id,
    name: match.name,
    country: match.country || null,
    area: match.area?.name || null,
    type: match.type || null,
    begin: match["life-span"]?.begin || null,
    disambiguation: match.disambiguation || "",
    url: `https://musicbrainz.org/artist/${match.id}`,
  };
}

/**
 * Look an artist up (cache first). Resolves to an info object or null.
 * Rejects with kind "network" | "rate" | "http" on failure (failures are not cached).
 */
export async function lookupArtist(name, { priority = false } = {}) {
  const cached = getCachedArtistInfo(name);
  if (cached !== undefined) return cached;
  const info = await schedule(() => fetchArtist(name), priority);
  setCached(name, info);
  return info;
}
