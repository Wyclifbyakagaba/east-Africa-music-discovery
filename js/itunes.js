// itunes.js - requests to the Apple iTunes Search API and result normalising.

import { CONFIG } from "./data.js";

/** Turn a raw iTunes record into the shape the rest of the app uses. */
function normalise(raw) {
  return {
    id: String(raw.trackId),
    name: raw.trackName || "Untitled",
    artist: raw.artistName || "Unknown artist",
    artistId: raw.artistId ?? null,
    album: raw.collectionName || "",
    genre: raw.primaryGenreName || "",
    released: raw.releaseDate || "",
    durationMs: raw.trackTimeMillis || 0,
    trackNumber: raw.trackNumber || null,
    explicit: raw.trackExplicitness === "explicit",
    // iTunes returns a 100x100 image; the same URL pattern serves larger sizes.
    artwork: raw.artworkUrl100
      ? raw.artworkUrl100.replace("100x100bb", "300x300bb")
      : "",
    previewUrl: raw.previewUrl || "",
    url: raw.trackViewUrl || "",
  };
}

/**
 * Search songs by artist name or song title.
 * Throws an Error with `kind` set to "network" or "http" on failure.
 */
export async function searchSongs(term, signal) {
  const url = new URL(CONFIG.itunes.endpoint);
  url.search = new URLSearchParams({
    term,
    media: "music",
    entity: "song",
    limit: String(CONFIG.itunes.limit),
  }).toString();

  let response;
  try {
    response = await fetch(url, { signal });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    const e = new Error("Could not reach the iTunes Search API.");
    e.kind = "network";
    throw e;
  }

  if (!response.ok) {
    const e = new Error(`iTunes Search API returned ${response.status}.`);
    e.kind = "http";
    e.status = response.status;
    throw e;
  }

  const data = await response.json();
  const seen = new Set();
  const songs = [];
  for (const raw of data.results || []) {
    if (raw.wrapperType !== "track" || raw.kind !== "song" || !raw.trackId) continue;
    if (seen.has(raw.trackId)) continue;
    seen.add(raw.trackId);
    songs.push(normalise(raw));
  }
  return songs;
}
