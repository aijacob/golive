// Shared vocabulary: categories, severities, stakes and the result shape every check returns.

export const CATEGORIES = {
  security: { label: 'Security', weight: 25 },
  discover: { label: 'Search & AI', weight: 20 },
  social: { label: 'Social & Brand', weight: 15 },
  tracking: { label: 'Tracking', weight: 15 },
  trust: { label: 'Trust & Legal', weight: 10 },
  reliability: { label: 'Reliability', weight: 10 },
  copy: { label: 'Copy', weight: 5 },
};

export const SEVERITY = {
  critical: 10,
  high: 6,
  medium: 3,
  low: 1,
};

// How much a problem in each area tends to cost you. Used to rank fixes by money at risk.
export const STAKES = {
  security: { label: 'breach risk', mult: 1.3 },
  ads: { label: 'wasted ad spend', mult: 1.25 },
  revenue: { label: 'lost revenue', mult: 1.2 },
  reach: { label: 'lost reach', mult: 1.0 },
  trust: { label: 'lost trust', mult: 1.0 },
};

export const STATUS_FACTOR = { pass: 1, warn: 0.5, fail: 0 };

/**
 * Define a check. `run(ctx, r)` returns r.pass(...), r.warn(...), r.fail(...) or r.skip(...).
 * def: { id, category, title, severity, stake, risk, fix, docs?, profiles? }
 */
export function defineCheck(def) {
  if (!def.id || !def.category || !def.run) throw new Error(`check is missing id, category or run: ${def.id}`);
  return {
    severity: 'medium',
    stake: 'reach',
    ...def,
  };
}

export function resultFactory(def) {
  const base = {
    id: def.id,
    category: def.category,
    title: def.title,
    severity: def.severity,
    stake: def.stake,
    risk: def.risk || '',
    fix: def.fix || '',
  };
  const make = (status) => (detail = '', extra = {}) => ({ ...base, status, detail, ...extra });
  return {
    pass: make('pass'),
    warn: make('warn'),
    fail: make('fail'),
    skip: make('skip'),
  };
}
