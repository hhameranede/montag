export const previewMetrics = [
  { label: "Total clicks", value: "642", change: "↑ 8.4% vs prior period", tone: "positive" },
  { label: "Impressions", value: "18.4k", change: "↑ 12.1% vs prior period", tone: "positive" },
  { label: "Average CTR", value: "3.5%", change: "↓ 0.3 pts vs prior period", tone: "negative" },
  { label: "Average position", value: "11.2", change: "↑ 1.6 positions", tone: "positive" },
] as const;

export const chartPoints = [
  { x: 0, y: 128 }, { x: 46, y: 117 }, { x: 92, y: 121 }, { x: 138, y: 105 },
  { x: 184, y: 111 }, { x: 230, y: 91 }, { x: 276, y: 100 }, { x: 322, y: 82 },
  { x: 368, y: 88 }, { x: 414, y: 68 }, { x: 460, y: 75 }, { x: 506, y: 58 },
  { x: 560, y: 48 },
] as const;

export const previewOpportunities = [
  { title: "Review a high-visibility page", detail: "Strong impressions · CTR worth reviewing", mark: "↗", color: "green" },
  { title: "Improve a near-page-one query", detail: "A query with room to move up", mark: "◎", color: "blue" },
  { title: "Investigate a recent change", detail: "A meaningful shift in organic clicks", mark: "⌁", color: "orange" },
] as const;
