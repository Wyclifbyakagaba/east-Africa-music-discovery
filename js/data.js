// data.js - configuration plus the supported country and genre options.

export const CONFIG = {
  itunes: {
    endpoint: "https://itunes.apple.com/search",
    limit: 50,
  },
  musicbrainz: {
    endpoint: "https://musicbrainz.org/ws/2/artist/",
    // MusicBrainz asks clients to stay at or below 1 request per second.
    minIntervalMs: 1100,
    // Maximum number of distinct artists checked per search.
    maxLookups: 30,
    cacheKey: "eamd:mb-cache:v1",
    cacheTtlMs: 1000 * 60 * 60 * 24 * 14, // 14 days
  },
  storage: {
    favorites: "eamd:favorites:v1",
  },
};

// `code` is the ISO 3166-1 alpha-2 code MusicBrainz uses in an artist's `country` field.
// `suggestions` are well-known artists to try. They only seed a search; the app still
// confirms each artist's country through MusicBrainz before showing it.
export const COUNTRIES = [
  { code: "", name: "Any country", suggestions: [] },
  {
    code: "UG",
    name: "Uganda",
    suggestions: ["Eddy Kenzo", "Jose Chameleone", "Sheebah", "Bobi Wine","Gravity Omutujju","Mr sooda","Julian kanyomonzi"],
  },
  {
    code: "KE",
    name: "Kenya",
    suggestions: ["Sauti Sol", "Nyashinski", "Khaligraph Jones", "Bien"],
  },
  {
    code: "TZ",
    name: "Tanzania",
    suggestions: ["Diamond Platnumz", "Harmonize", "Rayvanny", "Ali Kiba"],
  },
  {
    code: "RW",
    name: "Rwanda",
    suggestions: ["Meddy", "Bruce Melodie", "The Ben", "Knowless Butera"],
  },
  {
    code: "ET",
    name: "Ethiopia",
    suggestions: ["Teddy Afro", "Aster Aweke", "Mulatu Astatke", "Gigi"],
  },
];

// `match` lists lowercase fragments compared with the iTunes `primaryGenreName`.
export const GENRES = [
  { value: "", label: "All genres", match: null },
  { value: "afro", label: "Afrobeats / Afropop", match: ["afro"] },
  { value: "hiphop", label: "Hip-Hop / Rap", match: ["hip-hop", "rap"] },
  { value: "pop", label: "Pop", match: ["pop"] },
  { value: "rnb", label: "R&B / Soul", match: ["r&b", "soul"] },
  { value: "reggae", label: "Reggae / Dancehall", match: ["reggae", "dancehall"] },
  { value: "dance", label: "Dance / Electronic", match: ["dance", "electronic", "house"] },
  { value: "gospel", label: "Gospel / Christian", match: ["gospel", "christian"] },
  { value: "world", label: "World / Traditional", match: ["world", "african", "traditional"] },
  { value: "rock", label: "Rock / Alternative", match: ["rock", "alternative"] },
];
