import { en } from './locales/en.js';
import { it } from './locales/it.js';

const LANG_KEY = 'pubradar_lang_v1';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN', locale: 'en-US' },
  { code: 'it', label: 'Italiano', short: 'IT', locale: 'it-IT' },
];

const PACKS = { en, it };
let currentLang = 'en';

export function hasSavedLanguage() {
  try {
    const val = localStorage.getItem(LANG_KEY);
    return Boolean(val && PACKS[val]);
  } catch {
    return false;
  }
}

export function getLanguage() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && PACKS[saved]) {
      currentLang = saved;
    }
  } catch {
    // ignore storage errors
  }
  return currentLang;
}

export function setLanguage(code) {
  const next = PACKS[code] ? code : 'en';
  currentLang = next;
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
    document.title = t('app.title');
  }
  return currentLang;
}

export function getDateLocale() {
  const entry = SUPPORTED_LANGUAGES.find((l) => l.code === getLanguage());
  return entry ? entry.locale : 'en-US';
}

export function getQueryAliases() {
  const pack = PACKS[getLanguage()] || en;
  return pack.queryAliases || {};
}

export function t(key, vars = {}) {
  const parts = String(key).split('.');
  const resolve = (obj) => {
    let cur = obj;
    for (const p of parts) {
      if (cur && typeof cur === 'object' && p in cur) cur = cur[p];
      else return undefined;
    }
    return cur;
  };
  let val = resolve(PACKS[getLanguage()] || en);
  if (val === undefined) val = resolve(en);
  if (typeof val !== 'string') return key;
  return val.replace(/\{(\w+)\}/g, (_, name) => (vars[name] !== undefined ? String(vars[name]) : `{${name}}`));
}
