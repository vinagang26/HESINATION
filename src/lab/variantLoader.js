import * as config from '../config.js';
import { walkConfig } from '../dev/configWalker.js';

const key = 'hesination.lab.resume';
export const fields = new Map([...walkConfig(config)].map(f => [f.path, f]));
export const at = (data, path) => path.split('.').reduce((obj, k) => obj[k], data);

function valid(field, value) {
  if (!field) return false;
  if (field.initial === null) return value === null || Number.isFinite(value);
  return typeof value === typeof field.initial && (typeof value !== 'number' || Number.isFinite(value));
}

export function loadVariants(files) {
  const ids = new Set(['baseline']);
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  return Object.entries(files).map(([file, v]) => {
    if (!object(v) || typeof v.id !== 'string' || !/^[\w-]{1,80}$/.test(v.id) || ids.has(v.id)
      || ![v.name, v.hypothesis].every(s => typeof s === 'string' && s.trim() && !/[\r\n]/.test(s))
      || !object(v.flags) || Object.keys(v.flags).length || !object(v.changes)) {
      throw new Error('Invalid or duplicate Lab preset: ' + file);
    }
    ids.add(v.id);
    const entries = Object.entries(v.changes);
    for (const [path, value] of entries) {
      if (!valid(fields.get(path), value)) throw new Error(file + ': invalid change ' + path);
    }
    return { ...v, restart: entries.some(([path]) => fields.get(path).cache) };
  });
}

// Consume a scene restart once. A normal refresh always loads file values.
export function reload(data) {
  sessionStorage.setItem(key, JSON.stringify(data));
  location.reload();
}

export function applySnapshot(data) {
  for (const field of fields.values()) {
    const value = at(data, field.path);
    if (valid(field, value)) field.object[field.key] = value;
  }
}

export let resume;
if (import.meta.env?.DEV) {
  try {
    resume = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
    if (resume) applySnapshot(resume.config);
  } catch { resume = null; }
}
