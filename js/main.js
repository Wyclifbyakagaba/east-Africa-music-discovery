
// main.js - coordinates the app: form events, rendering and user interactions.

import { COUNTRIES, GENRES, CONFIG } from "./data.js";
import { searchSongs } from "./itunes.js";
import {
  artistKey,
  regionName,
  getCachedArtistInfo,
  lookupArtist,
  cancelPending,
} from "./musicbrainz.js";
import * as favorites from "./favorites.js";

/* ------------------------------------------------------------------ */
/* State and element references                                        */
/* ------------------------------------------------------------------ */

const $ = (selector, root = document) => root.querySelector(selector);

const els = {
  form: $("#search-form"),
  query: $("#query"),
  country: $("#country"),
  genre: $("#genre"),
  searchBtn: $("#search-btn"),
  suggestions: $("#suggestions"),
  status: $("#status"),
  resultsTitle: $("#results-title"),
  count: $("#result-count"),
  grid: $("#results-grid"),
  results: $("#results"),
  navDiscover: $("#nav-discover"),
  navFavorites: $("#nav-favorites"),
  favCount: $("#fav-count"),
  modal: $("#detail-modal"),
  modalBody: $("#detail-body"),
};

const state = {
  view: "discover",
  songs: [],
  query: "",
  artistInfo: new Map(),
  verifying: false,
  verifyDone: 0,
  verifyTotal: 0,
  verifyRun: 0,
  verifyFailed: false,
  showUnverified: false,
  playingId: null,
  searchController: null,
  modalSongId: null,
  lastFocus: null,
};

const audio = new Audio();
audio.preload = "none";

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

/** Build a DOM element. Text is always inserted as text, never as HTML. */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;

    if (key === "class") {
      node.className = value;
    } else if (key === "text") {
      node.textContent = value;
    } else if (key === "dataset") {
      Object.assign(node.dataset, value);
    } else if (key.startsWith("on")) {
      node.addEventListener(key.slice(2), value);
    } else {
      node.setAttribute(key, value === true ? "" : value);
    }
  }

  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(child));
  }

  return node;
}

const ICONS = {
  play: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',

  pause:
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>',

  heart:
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6 5c2 0 3.4 1.1 4 2.2h4C14.6 6.1 16 5 18 5c3.3 0 5.1 3.4 3.6 6.8C19.5 16.4 12 21 12 21z" fill="currentColor"/></svg>',

  external:
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  note: '<svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true"><path d="M9 18V6l10-2v12" fill="none" stroke="#cfe3ec" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="18" r="2.5" fill="#cfe3ec"/><circle cx="17" cy="16" r="2.5" fill="#cfe3ec"/></svg>',
};

function icon(name) {
  const span = document.createElement("span");
  span.className = "icon";
  span.innerHTML = ICONS[name];
  return span;
}

function formatDuration(ms) {
  if (!ms) return "";

  const total = Math.round(ms / 1000);

  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const formatDate = (iso) => (iso ? iso.slice(0, 10) : "");

function infoFor(song) {
  const key = artistKey(song.artist);

  if (state.artistInfo.has(key)) {
    return state.artistInfo.get(key);
  }

  return getCachedArtistInfo(song.artist);
}

/* ------------------------------------------------------------------ */
/* Status messages                                                     */
/* ------------------------------------------------------------------ */

function clearStatus() {
  els.status.replaceChildren();
}

/** type: "loading" | "error" | "empty" | "info". */
function setStatus(type, text, action) {
  const msg = h("div", { class: `msg ${type}` });

  if (type === "loading") {
    msg.append(h("span", { class: "spinner", "aria-hidden": "true" }));
  }

  msg.append(h("span", { text }));

  if (action) {
    msg.append(
      h("button", {
        type: "button",
        class: "link-btn",
        text: action.label,
        onclick: action.onClick,
      })
    );
  }

  els.status.replaceChildren(msg);
}

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

function fallbackArt() {
  const box = h("div", {
    class: "art-fallback",
    role: "img",
    "aria-label": "No artwork available",
  });

  box.innerHTML = ICONS.note;

  return box;
}

function createCard(song) {
  const art = song.artwork
    ? h("img", {
        class: "art",
        src: song.artwork,
        alt: `Album artwork for ${song.album || song.name} by ${song.artist}`,
        width: 92,
        height: 92,
        loading: "lazy",
        onerror: (e) => e.target.replaceWith(fallbackArt()),
      })
    : fallbackArt();

  const playBtn = song.previewUrl
    ? h(
        "button",
        {
          type: "button",
          class: "icon-btn play",
          "data-action": "play",
          "aria-pressed": "false",
          "aria-label": `Play preview of ${song.name}`,
        },
        icon("play"),
        h("span", { text: "Preview" })
      )
    : h(
        "button",
        {
          type: "button",
          class: "icon-btn",
          disabled: true,
        },
        h("span", { text: "No preview" })
      );

  const saved = favorites.isFavorite(song.id);

  const favBtn = h(
    "button",
    {
      type: "button",
      class: "icon-btn fav",
      "data-action": "fav",
      "aria-pressed": String(saved),
     "aria-label": `${saved ? "Remove" : "Save"} ${song.name} ${saved ? "from" : "to"} favorites`,
    },
    icon("heart"),
    h("span", {
      class: "fav-label",
      text: saved ? "Saved" : "Save",
    })
  );

  const meta = h(
    "div",
    { class: "meta" },
    song.genre && h("span", {
      class: "chip genre",
      text: song.genre,
    }),
    h("span", {
      class: "chip country",
      hidden: true,
    }),
    song.released && h("span", {
      class: "chip",
      text: formatDate(song.released),
    }),
    song.durationMs && h("span", {
      class: "chip",
      text: formatDuration(song.durationMs),
    }),
    song.explicit && h("span", {
      class: "chip",
      text: "Explicit",
    })
  );

  const li = h(
    "li",
    {
      class: "card",
      dataset: { id: song.id },
    },

    h(
      "div",
      { class: "card-top" },
      art,

      h(
        "div",
        { class: "card-info" },
        h("h3", {
          class: "track",
          text: song.name,
        }),
        h("p", {
          class: "artist",
          text: song.artist,
        }),
        song.album && h("p", {
          class: "album",
          text: song.album,
        })
      )
    ),

    meta,

    h(
      "div",
      { class: "card-actions" },
      playBtn,
      favBtn,

      h("button", {
        type: "button",
        class: "icon-btn",
        "data-action": "details",
        text: "Details",
      }),

      h("span", { class: "spacer" }),

      song.url &&
        h(
          "a",
          {
            class: "link-btn",
            href: song.url,
            target: "_blank",
            rel: "noopener noreferrer",
            "aria-label": `Open ${song.name} in Apple Music (opens in a new tab)`,
            title: "Open in Apple Music",
          },
          icon("external")
        )
    )
  );

  li._song = song;

  refreshCountryChip(li);

  return li;
}

function refreshCountryChip(li) {
  const chip = $(".chip.country", li);
  const info = infoFor(li._song);

  if (info === "pending") {
    chip.hidden = false;
    chip.textContent = "Checking country…";
    chip.classList.add("pending");
  } else if (info && info.country) {
    chip.hidden = false;
    chip.textContent = regionName(info.country);
    chip.classList.remove("pending");
    chip.title = "Country from MusicBrainz";
  } else {
    chip.hidden = true;
  }
}

function renderGrid(songs) {
  els.grid.replaceChildren(...songs.map(createCard));

  syncPlayButtons();
  applyFilters();
}

/* ------------------------------------------------------------------ */
/* Filtering (genre + verified country)                                */
/* ------------------------------------------------------------------ */

function applyFilters() {
  const genre =
    GENRES.find((g) => g.value === els.genre.value) || GENRES[0];

  const country = els.country.value;

  const countryLabel =
    COUNTRIES.find((c) => c.code === country)?.name || "";

  const isFavoritesView = state.view === "favorites";

  const cards = [...els.grid.children];

  let shown = 0;
  let hiddenUnconfirmed = 0;
  let hiddenByGenre = 0;

  for (const li of cards) {
    const song = li._song;

    // Always show every saved song in the Favorites view.
    const genreOk =
      isFavoritesView ||
      !genre.match ||
      genre.match.some((m) =>
        song.genre.toLowerCase().includes(m)
      );

    let countryOk = true;
    let unconfirmed = false;

    if (country && !isFavoritesView) {
      const info = infoFor(song);

      const stillChecking =
        info === "pending" ||
        (info === undefined && state.verifying);

      if (info && info !== "pending" && info.country === country) {
        countryOk = true;
      } else if (stillChecking) {
        countryOk = true;
      } else {
        countryOk = state.showUnverified;
        unconfirmed = true;
      }
    }

    const visible = genreOk && countryOk;

    li.hidden = !visible;

    if (visible) {
      shown++;
    } else if (!genreOk) {
      hiddenByGenre++;
    } else if (unconfirmed) {
      hiddenUnconfirmed++;
    }
  }

  updateCount(shown, cards.length);

  updateFilterMessage({
    shown,
    total: cards.length,
    hiddenUnconfirmed,
    hiddenByGenre,
    country,
    countryLabel,
  });
}

/* ------------------------------------------------------------------ */
/* Result count and filter messages                                    */
/* ------------------------------------------------------------------ */

function updateCount(shown, total) {
  let text = total ? `${shown} of ${total} songs` : "";

  if (state.verifying) {
    text += ` · checking countries ${state.verifyDone}/${state.verifyTotal}`;
  }

  els.count.textContent = text;
}

function updateFilterMessage({
  shown,
  total,
  hiddenUnconfirmed,
  country,
  countryLabel,
}) {
  // Don't overwrite a loading/error message that belongs to a running search.
  if (els.status.querySelector(".msg.loading, .msg.error")) {
    return;
  }

  if (state.view === "favorites" && total === 0) {
    setStatus(
      "empty",
      "You have no favorites yet. Tap Save on any song to keep it here."
    );
    return;
  }

  if (total === 0) return;

  if (
    country &&
    !state.showUnverified &&
    hiddenUnconfirmed > 0 &&
    !state.verifying
  ) {
    const base =
      shown > 0
        ? `Showing ${shown} song${shown === 1 ? "" : "s"} by artists confirmed as from ${countryLabel}. `
        : `No artists confirmed as from ${countryLabel} in these results. `;

    setStatus(
      "info",
      `${base}${hiddenUnconfirmed} hidden because their country could not be confirmed.`,
      {
        label: "Show them anyway",
        onClick: () => {
          state.showUnverified = true;
          applyFilters();
        },
      }
    );

    return;
  }

  if (shown === 0 && !state.verifying) {
    setStatus(
      "empty",
      "No songs match the selected filters.",
      {
        label: "Clear filters",
        onClick: clearFilters,
      }
    );

    return;
  }

  if (state.verifyFailed && !state.verifying && country) {
    setStatus(
      "info",
      "Country checks are unavailable right now, so some artists may be missing a country."
    );

    return;
  }

  clearStatus();
}

function clearFilters() {
  els.country.value = "";
  els.genre.value = "";
  state.showUnverified = false;

  renderSuggestions();
  applyFilters();
}

/* ------------------------------------------------------------------ */
/* Country verification (MusicBrainz)                                  */
/* ------------------------------------------------------------------ */

function startVerification(songs) {
  const run = ++state.verifyRun;

  state.verifyDone = 0;
  state.verifyTotal = 0;
  state.verifyFailed = false;
  state.artistInfo = new Map();

  const names = new Map();

  for (const song of songs) {
    if (!names.has(artistKey(song.artist))) {
      names.set(artistKey(song.artist), song.artist);
    }
  }

  const toFetch = [];
  let index = 0;

  for (const [key, name] of names) {
    const cached = getCachedArtistInfo(name);

    if (cached !== undefined) {
      state.artistInfo.set(key, cached);
    } else if (index++ < CONFIG.musicbrainz.maxLookups) {
      state.artistInfo.set(key, "pending");
      toFetch.push({ key, name });
    } else {
      state.artistInfo.set(key, null);
    }
  }

  state.verifyTotal = toFetch.length;
  state.verifying = toFetch.length > 0;

  refreshAllChips();
  applyFilters();

  if (!toFetch.length) return;

  let failures = 0;

  const finish = () => {
    if (run !== state.verifyRun) return;

    state.verifyDone++;

    if (state.verifyDone >= state.verifyTotal) {
      state.verifying = false;
    }

    refreshAllChips();
    applyFilters();
  };

  for (const { key, name } of toFetch) {
    lookupArtist(name)
      .then((info) => {
        if (run !== state.verifyRun) return;

        state.artistInfo.set(key, info);
      })
      .catch((err) => {
        if (err.name === "AbortError" || run !== state.verifyRun) {
          return;
        }

        failures++;
        state.verifyFailed = true;
        state.artistInfo.set(key, null);

        if (failures >= 3) {
          cancelPending();
        }
      })
      .finally(() => {
        if (run === state.verifyRun) {
          finish();
        }
      });
  }
}

function refreshAllChips() {
  for (const li of els.grid.children) {
    refreshCountryChip(li);
  }
}

/* ------------------------------------------------------------------ */
/* Searching                                                           */
/* ------------------------------------------------------------------ */

async function runSearch(term) {
  state.query = term;
  state.showUnverified = false;

  setView("discover", { render: false });

  state.searchController?.abort();

  const controller = new AbortController();
  state.searchController = controller;

  cancelPending();

  state.verifyRun++;
  state.verifying = false;

  stopAudio();

  els.grid.replaceChildren();
  els.count.textContent = "";
  els.resultsTitle.textContent = `Results for “${term}”`;

  els.searchBtn.disabled = true;

  setStatus("loading", "Searching the music catalog…");

  try {
    if (!navigator.onLine) {
      const e = new Error("offline");
      e.kind = "network";
      throw e;
    }

    const songs = await searchSongs(term, controller.signal);

    if (controller !== state.searchController) return;

    state.songs = songs;

    clearStatus();

    if (songs.length === 0) {
      setStatus(
        "empty",
        `No songs found for “${term}”. Check the spelling or try another artist or title.`
      );

      return;
    }

    renderGrid(songs);
    startVerification(songs);

    els.results.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  } catch (err) {
    if (err.name === "AbortError") return;

    const message =
      err.kind === "network"
        ? "Can't reach the music service. Check your internet connection and try again."
        : "The music service had a problem answering that search. Please try again in a moment.";

    setStatus("error", message, {
      label: "Try again",
      onClick: () => runSearch(term),
    });
  } finally {
    if (controller === state.searchController) {
      els.searchBtn.disabled = false;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Views (Discover / Favorites)                                        */
/* ------------------------------------------------------------------ */

function setView(view, { render = true } = {}) {
  state.view = view;

  els.navDiscover.classList.toggle("is-active", view === "discover");
  els.navFavorites.classList.toggle("is-active", view === "favorites");

  els.navDiscover.setAttribute(
    "aria-pressed",
    String(view === "discover")
  );

  els.navFavorites.setAttribute(
    "aria-pressed",
    String(view === "favorites")
  );

  if (!render) return;

  clearStatus();
  stopAudio();

  if (view === "favorites") {
    els.resultsTitle.textContent = "Your favorites";

    renderGrid(favorites.getAll());

    if (favorites.count() === 0) {
      applyFilters();
    }
  } else {
    els.resultsTitle.textContent = state.query
      ? `Results for “${state.query}”`
      : "Results";

    renderGrid(state.songs);

    if (!state.songs.length) {
      els.count.textContent = "";
    }
  }

  els.results.scrollIntoView({
    behavior: "smooth",
    block: "start",
  });
}

/* ------------------------------------------------------------------ */
/* Audio previews                                                      */
/* ------------------------------------------------------------------ */

function syncPlayButtons() {
  for (const li of els.grid.children) {
    const btn = $(".play", li);

    if (!btn) continue;

    const playing = li.dataset.id === state.playingId;

    btn.setAttribute("aria-pressed", String(playing));

    btn.replaceChildren(
      icon(playing ? "pause" : "play"),
      h("span", {
        text: playing ? "Pause" : "Preview",
      })
    );

    btn.setAttribute(
      "aria-label",
      `${playing ? "Pause" : "Play"} preview of ${li._song.name}`
    );
  }
}

function stopAudio() {
  audio.pause();
  state.playingId = null;

  syncPlayButtons();
}

function togglePlay(song) {
  if (state.playingId === song.id) {
    return stopAudio();
  }

  audio.src = song.previewUrl;
  state.playingId = song.id;

  syncPlayButtons();

  audio.play().catch(() => {
    stopAudio();

    setStatus(
      "error",
      "That preview couldn't be played. It may be unavailable in your region."
    );
  });
}

audio.addEventListener("ended", stopAudio);
audio.addEventListener("error", () => {
  console.error("AUDIO ERROR:", audio.error);
});

audio.addEventListener("playing", () => {
  console.log("AUDIO IS PLAYING");
});

audio.addEventListener("canplay", () => {
  console.log("AUDIO CAN PLAY");
});

/* ------------------------------------------------------------------ */
/* Favorites                                                           */
/* ------------------------------------------------------------------ */

function updateFavCount() {
  els.favCount.textContent = String(favorites.count());
}

function toggleFavorite(song, li) {
  const { saved, ok } = favorites.toggle(song);

  if (!ok) {
    setStatus(
      "error",
      "Your browser blocked saving favorites (private mode or full storage)."
    );

    return;
  }

  const btn = $(".fav", li);

  btn.setAttribute("aria-pressed", String(saved));
  btn.setAttribute(
  "aria-label",
  `${saved ? "Remove" : "Save"} ${song.name} ${saved ? "from" : "to"} favorites`
);

  if (state.view === "favorites" && !saved) {
    if (state.playingId === song.id) {
      stopAudio();
    }

    li.remove();
    applyFilters();
  }
}

window.addEventListener("favorites:changed", updateFavCount);

/* ------------------------------------------------------------------ */
/* Details dialog                                                      */
/* ------------------------------------------------------------------ */

function detailRows(song, info) {
  const rows = [
    ["Album", song.album],
    ["Track no.", song.trackNumber],
    ["Genre", song.genre],
    ["Released", formatDate(song.released)],
    ["Duration", formatDuration(song.durationMs)],
  ];

  if (info && typeof info === "object") {
    rows.push(
      ["Country", info.country ? regionName(info.country) : ""],
      ["Area", info.area],
      ["Artist type", info.type],
      ["Active since", info.begin]
    );
  }

  return rows.filter(([, value]) => value);
}

function renderDetails(song) {
  const info = infoFor(song);

  const dl = h("dl", { class: "detail-list" });

  for (const [label, value] of detailRows(song, info)) {
    dl.append(
      h("dt", { text: label }),
      h("dd", { text: String(value) })
    );
  }

  let note;

  if (info === "pending" || info === undefined) {
    note = "Looking up artist details on MusicBrainz…";
  } else if (info === null) {
    note = "No single confident MusicBrainz match for this artist, so no country is shown.";
  } else {
    note = h(
      "span",
      {},
      "Artist details from ",
      h("a", {
        href: info.url,
        target: "_blank",
        rel: "noopener noreferrer",
        text: "MusicBrainz",
      }),
      info.disambiguation
        ? ` (${info.disambiguation}).`
        : "."
    );
  }

  els.modalBody.replaceChildren(
    song.artwork &&
      h("img", {
        class: "detail-art",
        src: song.artwork.replace("300x300bb", "600x600bb"),
        alt: `Artwork for ${song.album || song.name}`,
      }),

    h("h3", {
      id: "detail-title",
      text: song.name,
    }),

    h("p", {
      class: "artist",
      text: song.artist,
    }),

    dl,

    h(
      "p",
      {
        class: "mb-note",
        "aria-live": "polite",
      },
      note
    ),

    song.url &&
      h(
        "p",
        {},
        h(
          "a",
          {
            class: "link-btn",
            href: song.url,
            target: "_blank",
            rel: "noopener noreferrer",
          },
          h("span", { text: "Open in Apple Music" }),
          icon("external")
        )
      )
  );
}

function openDetails(song) {
  state.lastFocus = document.activeElement;
  state.modalSongId = song.id;

  renderDetails(song);

  els.modal.hidden = false;
  document.body.style.overflow = "hidden";

  $(".modal-close", els.modal).focus();

  const key = artistKey(song.artist);
  const existing = infoFor(song);

  if (existing === undefined) {
    state.artistInfo.set(key, "pending");

    lookupArtist(song.artist, { priority: true })
      .then((info) => state.artistInfo.set(key, info))
      .catch(() => state.artistInfo.set(key, null))
      .finally(() => {
        refreshAllChips();
        applyFilters();

        if (
          state.modalSongId === song.id &&
          !els.modal.hidden
        ) {
          renderDetails(song);
        }
      });
  }
}

function closeDetails() {
  els.modal.hidden = true;
  state.modalSongId = null;

  document.body.style.overflow = "";

  state.lastFocus?.focus?.();
}

els.modal.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) {
    closeDetails();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.modal.hidden) {
    closeDetails();
  }
});

/* ------------------------------------------------------------------ */
/* Form, filters, navigation                                           */
/* ------------------------------------------------------------------ */

function renderSuggestions() {
  const country = COUNTRIES.find(
    (c) => c.code === els.country.value
  );

  els.suggestions.replaceChildren();

  if (!country || !country.suggestions.length) {
    return;
  }

  els.suggestions.append(
    h("span", {
      class: "suggest-label",
      text: `Try a ${country.name} artist:`,
    }),

    ...country.suggestions.map((name) =>
      h("button", {
        type: "button",
        class: "chip-btn",
        text: name,
        onclick: () => {
          els.query.value = name;
          runSearch(name);
        },
      })
    )
  );
}

function fillSelect(select, options, valueKey, labelKey) {
  select.replaceChildren(
    ...options.map((option) =>
      h("option", {
        value: option[valueKey],
        text: option[labelKey],
      })
    )
  );
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();

  const term = els.query.value.trim();

  if (!term) {
    els.query.focus();
    return;
  }

  runSearch(term);
});

els.country.addEventListener("change", () => {
  state.showUnverified = false;

  renderSuggestions();
  applyFilters();
});

els.genre.addEventListener("change", applyFilters);

els.navDiscover.addEventListener("click", () => {
  setView("discover");
});

els.navFavorites.addEventListener("click", () => {
  setView("favorites");
});

// One click handler for every card button (event delegation).
els.grid.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");

  if (!btn) return;

  const li = btn.closest(".card");
  const song = li._song;
  const action = btn.dataset.action;

  if (action === "play") {
    togglePlay(song);
  } else if (action === "fav") {
    toggleFavorite(song, li);
  } else if (action === "details") {
    openDetails(song);
  }
});

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

fillSelect(els.country, COUNTRIES, "code", "name");
fillSelect(els.genre, GENRES, "value", "label");

updateFavCount();

els.resultsTitle.textContent = "Results";

setStatus(
  "info",
  "Search for an artist or song, or pick a country to see artists to try."
);
