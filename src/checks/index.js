import security from './security.js';
import discover from './discover.js';
import social from './social.js';
import tracking from './tracking.js';
import trust from './trust.js';
import reliability from './reliability.js';
import copy from './copy.js';
import { profileChecks } from './profiles.js';

export const coreChecks = [...reliability, ...security, ...discover, ...social, ...tracking, ...trust, ...copy];
export const allChecks = [...coreChecks, ...profileChecks];

export function checksFor(profileKey, { only, skip } = {}) {
  let list = allChecks.filter((c) => !c.profiles || c.profiles.includes(profileKey));
  if (only && only.length) list = list.filter((c) => only.includes(c.id) || only.includes(c.category));
  if (skip && skip.length) list = list.filter((c) => !skip.includes(c.id) && !skip.includes(c.category));
  return list;
}
