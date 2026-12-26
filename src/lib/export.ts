import { AnalysisResponse, StaticFinding } from '../types/repo';

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function findingsToCsv(findings: StaticFinding[]): string {
  const header = ['Severity', 'Category', 'Rule', 'CWE', 'File', 'Line', 'Title', 'Snippet', 'Recommendation'];
  const rows = findings.map((f) => [
    f.severity,
    f.category,
    f.rule,
    f.cwe ?? '',
    f.file,
    f.line,
    f.title,
    f.snippet,
    f.recommendation,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function dependenciesToCsv(analysis: AnalysisResponse): string {
  const header = ['Package', 'Version', 'Scope', 'Ecosystem', 'Manifest', 'Flags'];
  const rows = analysis.dependencies.items.map((d) => [
    d.name,
    d.version,
    d.scope,
    d.ecosystem,
    d.manifest,
    d.flags.join('; '),
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

export function safeSlug(fullName: string): string {
  return fullName.replace(/[^A-Za-z0-9._-]+/g, '-').toLowerCase();
}
