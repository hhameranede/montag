const RULES = [
  { intent: "transactional", pattern: /\b(buy|purchase|order|book|hire|subscribe|sign\s?up|download|coupon|discount|deal|checkout)\b|\bnear me\b/i },
  { intent: "commercial", pattern: /\b(best|top|review|reviews|vs|versus|comparison|compare|alternative|alternatives|pricing|price|cost|cheap|affordable)\b/i },
  { intent: "navigational", pattern: /\b(login|log in|sign in|official|website|support|contact|docs|documentation|dashboard)\b/i },
  { intent: "informational", pattern: /\b(how|what|why|when|where|who|guide|tutorial|examples?|meaning|definition|tips|learn)\b/i },
];

/** Rule-based query intent hints; these are not definitive user-intent labels. */
export function classifySearchIntent(rows = []) {
  const groups = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const query = String(row?.name || "").trim();
    if (!query) continue;
    const match = RULES.find((rule) => rule.pattern.test(query));
    const intent = match?.intent || "unknown";
    const group = groups.get(intent) || { intent, queryCount: 0, clicks: 0, impressions: 0, weightedPosition: 0, examples: [] };
    const clicks = Math.max(0, Number(row.clicks) || 0);
    const impressions = Math.max(0, Number(row.impressions) || 0);
    group.queryCount += 1;
    group.clicks += clicks;
    group.impressions += impressions;
    group.weightedPosition += Math.max(0, Number(row.position) || 0) * impressions;
    if (group.examples.length < 5) group.examples.push(query);
    groups.set(intent, group);
  }
  return [...groups.values()]
    .map(({ weightedPosition, ...group }) => ({
      ...group,
      averagePosition: group.impressions ? weightedPosition / group.impressions : 0,
    }))
    .sort((a, b) => b.impressions - a.impressions || a.intent.localeCompare(b.intent));
}
