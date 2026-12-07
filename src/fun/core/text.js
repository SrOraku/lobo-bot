'use strict';

const { progress } = require('../../ui/text');
const { periods } = require('../../missions/service');
const { secure, pick } = require('./random');

// {a} = who acts, {b} = the target, {n} = a number; anything else stays untouched.
function fill(template, values = {}) {
  return String(template ?? '').replace(/\{(\w+)\}/gu, (whole, key) => (Object.hasOwn(values, key) ? String(values[key]) : whole));
}
const choose = (list, values, rng = secure) => fill(pick(list, rng), values);

const bar = (percent, size = 10) => progress(Math.max(0, Math.min(100, percent)), 100, size);
const tierOf = percent => (percent >= 95 ? 5 : percent >= 80 ? 4 : percent >= 60 ? 3 : percent >= 40 ? 2 : percent >= 20 ? 1 : 0);
const dayOf = (at = Date.now()) => periods(at).day;
const weekOf = (at = Date.now()) => periods(at).week;
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const clean = (value, limit = 80) => Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f*_~`]/g, ' ').replace(/[‎‏‪-‮⁦-⁩]/gu, '').replace(/\s+/g, ' ').trim()).slice(0, limit).join('');
const formatDay = key => String(key).split('-').reverse().join('/');
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const duration = ms => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000)), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  return days ? `${days}d${hours % 24 ? ' ' + (hours % 24) + 'h' : ''}` : hours ? `${hours}h${minutes % 60 ? ' ' + (minutes % 60) + 'min' : ''}` : `${minutes}min`;
};

module.exports = { fill, choose, bar, tierOf, dayOf, weekOf, fold, clean, formatDay, plural, duration };
