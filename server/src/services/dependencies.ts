import { DependencyItem, ManifestSummary } from '../types.js';

function flagVersion(version: string): string[] {
  const flags: string[] = [];
  const v = version.trim().toLowerCase();
  if (!v || v === '*' || v === 'latest' || v === 'x') {
    flags.push('unpinned');
  }
  if (v.startsWith('http://') || v.startsWith('git+http://')) {
    flags.push('insecure-url');
  }
  if (v.startsWith('file:') || v.startsWith('link:')) {
    flags.push('local-path');
  }
  return flags;
}

function parsePackageJson(path: string, content: string): DependencyItem[] {
  try {
    const pkg = JSON.parse(content) as Record<string, Record<string, string>>;
    const items: DependencyItem[] = [];
    const groups: Array<{ key: string; scope: DependencyItem['scope'] }> = [
      { key: 'dependencies', scope: 'production' },
      { key: 'devDependencies', scope: 'development' },
      { key: 'peerDependencies', scope: 'peer' },
      { key: 'optionalDependencies', scope: 'optional' },
    ];
    for (const g of groups) {
      const map = pkg[g.key];
      if (!map || typeof map !== 'object') continue;
      for (const [name, version] of Object.entries(map)) {
        const ver = typeof version === 'string' ? version : String(version);
        items.push({
          name,
          version: ver,
          scope: g.scope,
          manifest: path,
          ecosystem: 'npm',
          flags: flagVersion(ver),
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

function parseRequirementsTxt(path: string, content: string): DependencyItem[] {
  const items: DependencyItem[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split('#')[0]?.trim() ?? '';
    if (!line || line.startsWith('-') || line.startsWith('--')) continue;
    const match = line.match(/^([A-Za-z0-9_.-]+(?:\[[^\]]+\])?)\s*([<>=!~]+.+)?$/);
    if (!match) continue;
    const name = match[1];
    const version = (match[2] ?? '').split(';')[0]?.trim() || 'unspecified';
    items.push({
      name,
      version,
      scope: /dev|test/i.test(path) ? 'development' : 'production',
      manifest: path,
      ecosystem: 'python',
      flags: version === 'unspecified' ? ['unpinned'] : flagVersion(version),
    });
  }
  return items;
}

function parsePyprojectToml(path: string, content: string): DependencyItem[] {
  const items: DependencyItem[] = [];
  const seen = new Set<string>();

  // Match PEP 621 dependencies = [ ... ]
  const depsBlock = content.match(/dependencies\s*=\s*\[([\s\S]*?)\]/);
  if (depsBlock) {
    const matches = depsBlock[1].matchAll(/["']([A-Za-z0-9_.-]+(?:\[[^\]]+\])?)\s*([^"']*)["']/g);
    for (const m of matches) {
      const name = m[1];
      const version = m[2].split(';')[0]?.trim() || 'unspecified';
      if (!seen.has(name)) {
        seen.add(name);
        items.push({
          name,
          version,
          scope: 'production',
          manifest: path,
          ecosystem: 'python',
          flags: version === 'unspecified' ? ['unpinned'] : flagVersion(version),
        });
      }
    }
  }

  // Match Poetry [tool.poetry.dependencies] and dev-dependencies
  const poetrySections: Array<{ re: RegExp; scope: DependencyItem['scope'] }> = [
    { re: /\[tool\.poetry\.dependencies\]([\s\S]*?)(?:\n\[|$)/, scope: 'production' },
    { re: /\[tool\.poetry\.group\.dev\.dependencies\]([\s\S]*?)(?:\n\[|$)/, scope: 'development' },
    { re: /\[tool\.poetry\.dev-dependencies\]([\s\S]*?)(?:\n\[|$)/, scope: 'development' },
  ];
  for (const section of poetrySections) {
    const secMatch = content.match(section.re);
    if (!secMatch) continue;
    for (const rawLine of secMatch[1].split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const kv = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/);
      if (!kv) continue;
      const name = kv[1];
      if (name.toLowerCase() === 'python' || seen.has(name)) continue;
      seen.add(name);
      const val = kv[2].replace(/["']/g, '').trim();
      const versionMatch = val.match(/version\s*=\s*([^,}]+)/);
      const version = versionMatch ? versionMatch[1].trim() : val.split(',')[0].trim();
      items.push({
        name,
        version: version || 'unspecified',
        scope: section.scope,
        manifest: path,
        ecosystem: 'python',
        flags: flagVersion(version),
      });
    }
  }

  return items;
}

function parseGoMod(path: string, content: string): DependencyItem[] {
  const items: DependencyItem[] = [];
  let inRequireBlock = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split('//')[0]?.trim() ?? '';
    if (!line) continue;
    if (line.startsWith('require (')) {
      inRequireBlock = true;
      continue;
    }
    if (inRequireBlock && line === ')') {
      inRequireBlock = false;
      continue;
    }
    const candidate = inRequireBlock ? line : line.startsWith('require ') ? line.slice(8).trim() : '';
    if (!candidate) continue;
    const parts = candidate.split(/\s+/);
    if (parts.length < 2) continue;
    const indirect = /\/\/\s*indirect/.test(rawLine);
    items.push({
      name: parts[0],
      version: parts[1],
      scope: indirect ? 'optional' : 'production',
      manifest: path,
      ecosystem: 'go',
      flags: flagVersion(parts[1]),
    });
  }
  return items;
}

function parseCargoToml(path: string, content: string): DependencyItem[] {
  const items: DependencyItem[] = [];
  const sections: Array<{ re: RegExp; scope: DependencyItem['scope'] }> = [
    { re: /\[dependencies\]([\s\S]*?)(?:\n\[|$)/, scope: 'production' },
    { re: /\[dev-dependencies\]([\s\S]*?)(?:\n\[|$)/, scope: 'development' },
    { re: /\[build-dependencies\]([\s\S]*?)(?:\n\[|$)/, scope: 'development' },
  ];
  for (const section of sections) {
    const match = content.match(section.re);
    if (!match) continue;
    for (const rawLine of match[1].split(/\r?\n/)) {
      const line = rawLine.split('#')[0]?.trim() ?? '';
      if (!line) continue;
      const kv = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.+)$/);
      if (!kv) continue;
      const name = kv[1];
      const rawVal = kv[2].trim();
      const verMatch = rawVal.match(/version\s*=\s*["']([^"']+)["']/);
      const version = verMatch ? verMatch[1] : rawVal.replace(/["']/g, '');
      items.push({
        name,
        version: version || 'unspecified',
        scope: section.scope,
        manifest: path,
        ecosystem: 'rust',
        flags: flagVersion(version),
      });
    }
  }
  return items;
}

function parseGemfile(path: string, content: string): DependencyItem[] {
  const items: DependencyItem[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split('#')[0]?.trim() ?? '';
    const match = line.match(/^gem\s+["']([^"']+)["'](?:\s*,\s*["']([^"']+)["'])?/);
    if (!match) continue;
    const version = match[2] ?? 'unspecified';
    items.push({
      name: match[1],
      version,
      scope: 'production',
      manifest: path,
      ecosystem: 'ruby',
      flags: version === 'unspecified' ? ['unpinned'] : flagVersion(version),
    });
  }
  return items;
}

export function parseDependencies(fileContents: Record<string, string>): {
  manifests: ManifestSummary[];
  items: DependencyItem[];
} {
  const allItems: DependencyItem[] = [];
  const manifests: ManifestSummary[] = [];

  for (const [filePath, content] of Object.entries(fileContents)) {
    const base = (filePath.split('/').pop() || '').toLowerCase();
    let parsed: DependencyItem[] = [];
    let ecosystem: ManifestSummary['ecosystem'] = 'other';

    if (base === 'package.json') {
      parsed = parsePackageJson(filePath, content);
      ecosystem = 'npm';
    } else if (base === 'requirements.txt' || base === 'requirements-dev.txt') {
      parsed = parseRequirementsTxt(filePath, content);
      ecosystem = 'python';
    } else if (base === 'pyproject.toml') {
      parsed = parsePyprojectToml(filePath, content);
      ecosystem = 'python';
    } else if (base === 'go.mod') {
      parsed = parseGoMod(filePath, content);
      ecosystem = 'go';
    } else if (base === 'cargo.toml') {
      parsed = parseCargoToml(filePath, content);
      ecosystem = 'rust';
    } else if (base === 'gemfile') {
      parsed = parseGemfile(filePath, content);
      ecosystem = 'ruby';
    } else {
      continue;
    }

    if (parsed.length > 0) {
      manifests.push({
        path: filePath,
        ecosystem,
        totalCount: parsed.length,
        productionCount: parsed.filter((i) => i.scope === 'production').length,
        devCount: parsed.filter((i) => i.scope === 'development').length,
      });
      allItems.push(...parsed);
    }
  }

  return { manifests, items: allItems };
}
