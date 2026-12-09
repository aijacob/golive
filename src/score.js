import { CATEGORIES, SEVERITY, STAKES, STATUS_FACTOR } from './model.js';

export function scoreResults(results, { weights = {}, extraCategories = {} } = {}) {
  const cats = {};
  const allCats = { ...CATEGORIES, ...extraCategories };
  for (const [key, def] of Object.entries(allCats)) {
    cats[key] = { key, label: def.label, weight: weights[key] ?? def.weight, earned: 0, possible: 0, score: null, counts: { pass: 0, warn: 0, fail: 0, skip: 0 } };
  }
  for (const r of results) {
    const cat = cats[r.category];
    if (!cat) continue;
    cat.counts[r.status] = (cat.counts[r.status] || 0) + 1;
    if (r.status === 'skip') continue;
    const w = SEVERITY[r.severity] || 1;
    cat.possible += w;
    cat.earned += w * STATUS_FACTOR[r.status];
  }
  let num = 0;
  let den = 0;
  for (const cat of Object.values(cats)) {
    if (cat.possible > 0) {
      cat.score = Math.round((cat.earned / cat.possible) * 100);
      num += cat.score * cat.weight;
      den += cat.weight;
    }
  }
  let score = den ? Math.round(num / den) : 0;

  const criticalFails = results.filter((r) => r.status === 'fail' && r.severity === 'critical');
  // A critical failure caps the score: nobody should get an A with an exposed .env.
  if (criticalFails.length) score = Math.min(score, 59 - Math.min(20, (criticalFails.length - 1) * 8));

  const verdict = criticalFails.length || score < 65 ? 'NO-GO' : score < 85 ? 'CAUTION' : 'GO';
  const counts = { pass: 0, warn: 0, fail: 0, skip: 0 };
  for (const r of results) counts[r.status] = (counts[r.status] || 0) + 1;

  return {
    score,
    grade: grade(score),
    verdict,
    categories: Object.values(cats).filter((c) => c.score !== null),
    counts,
    criticalFails: criticalFails.map((r) => r.id),
    priorities: prioritize(results),
  };
}

export function grade(score) {
  if (score >= 95) return 'A+';
  if (score >= 88) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

// Rank problems by what they cost: severity x stake x (fail beats warn).
export function prioritize(results) {
  return results
    .filter((r) => r.status === 'fail' || r.status === 'warn')
    .map((r) => ({
      ...r,
      priority: (SEVERITY[r.severity] || 1) * (STAKES[r.stake]?.mult || 1) * (r.status === 'fail' ? 1 : 0.45),
      stakeLabel: STAKES[r.stake]?.label || '',
    }))
    .sort((a, b) => b.priority - a.priority);
}
