// favorites.js - save, read and remove favourite songs in localStorage.

import { CONFIG } from "./data.js";

const KEY = CONFIG.storage.favorites;

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false; // private mode or storage full
  }
}

function announce() {
  window.dispatchEvent(new CustomEvent("favorites:changed"));
}

export const getAll = () => read();
export const count = () => read().length;
export const isFavorite = (id) => read().some((s) => s.id === id);

export function add(song) {
  const list = read();
  if (list.some((s) => s.id === song.id)) return true;
  list.unshift({ ...song, savedAt: Date.now() });
  const ok = write(list);
  if (ok) announce();
  return ok;
}

export function remove(id) {
  const list = read().filter((s) => s.id !== id);
  const ok = write(list);
  if (ok) announce();
  return ok;
}

/** Returns { saved: boolean, ok: boolean } - `saved` is the new state. */
export function toggle(song) {
  if (isFavorite(song.id)) return { saved: false, ok: remove(song.id) };
  return { saved: true, ok: add(song) };
}
