export function buildCsv<T extends object>(rows: readonly T[], columns: ReadonlyArray<{ key: keyof T; label: string }>): string;
