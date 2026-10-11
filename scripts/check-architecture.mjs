// Checks docs/architecture.md against the source tree. Every module table is
// introduced by a marker comment naming its directory. A module must be
// listed exactly once, and the "Imports from" column must equal the areas
// (or other directories) that its modules really import.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';

const DOC = 'docs/architecture.md';
const SOURCE_FILE = /\.tsx?$/;
const TABLE_MARKER = /<!-- modules (src(?:\/[a-z]+)?) -->/;
const IMPORT_SPEC = /(?:from|import)\s*['"](\.[^'"]*)['"]/g;
const MODULE_NAME = /`([A-Za-z0-9/-]+\.tsx?)`/g;
const NAME_LIST = /[A-Za-z][A-Za-z ]*[A-Za-z]/g;
const NONE = 'none';
const HEADER_ROWS = 2;

function listFiles(dir, recurse) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const skip = !recurse || entry.name === '__tests__';
      return skip ? [] : listFiles(full, recurse);
    }
    return SOURCE_FILE.test(entry.name) ? [full] : [];
  });
}

function parseTables(text) {
  const tables = [];
  let current = null;
  for (const line of text.split('\n')) {
    const marker = TABLE_MARKER.exec(line);
    if (marker) {
      current = { dir: marker[1], rows: [] };
      tables.push(current);
    } else if (current && line.startsWith('|')) {
      current.rows.push(
        line
          .split('|')
          .slice(1, -1)
          .map(c => c.trim())
      );
    } else if (current && current.rows.length > 0) {
      current = null;
    }
  }
  return tables;
}

function areasOf(tables) {
  return tables.flatMap(({ dir, rows }) =>
    rows.slice(HEADER_ROWS).map(([name, modules, , imports]) => ({
      dir,
      name,
      modules: new Set([...modules.matchAll(MODULE_NAME)].map(m => m[1])),
      stated: [...(imports ?? '').matchAll(NAME_LIST)]
        .map(m => m[0])
        .filter(n => n !== NONE)
        .sort()
    }))
  );
}

function checkFiles(areas, errors) {
  for (const dir of new Set(areas.map(a => a.dir))) {
    const recurse = dir !== 'src';
    const real = listFiles(dir, recurse).map(f => relative(dir, f));
    const named = areas.filter(a => a.dir === dir).flatMap(a => [...a.modules]);
    real
      .filter(f => !named.includes(f))
      .forEach(f => errors.push(`${dir}/${f} is not documented`));
    named
      .filter(f => !real.includes(f))
      .forEach(f => errors.push(`${dir}/${f} is documented but missing`));
    const twice = named.filter((f, i) => named.indexOf(f) !== i);
    twice.forEach(f => errors.push(`${dir}/${f} is listed twice`));
  }
}

function resolveImport(from, spec, files) {
  const base = normalize(join(dirname(from), spec));
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts')
  ];
  return candidates.find(c => files.has(c)) ?? null;
}

function labelOf(target, from) {
  if (target.dir === from.dir) {
    return target.name;
  }
  return target.dir === 'src' ? target.name : target.dir.replace('src/', '');
}

function realImports(areas) {
  const owner = new Map(
    areas.flatMap(a => [...a.modules].map(m => [join(a.dir, m), a]))
  );
  const files = new Set(owner.keys());
  const found = new Map(areas.map(a => [a, new Set()]));
  for (const [file, area] of owner) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMPORT_SPEC)) {
      const target = owner.get(resolveImport(file, match[1], files));
      if (target && target !== area) {
        found.get(area).add(labelOf(target, area));
      }
    }
  }
  return found;
}

function checkImports(areas, errors) {
  for (const [area, imports] of realImports(areas)) {
    const real = [...imports].sort();
    console.log(`${area.dir} / ${area.name}: ${real.join(', ') || NONE}`);
    if (JSON.stringify(real) !== JSON.stringify(area.stated)) {
      errors.push(
        `${area.dir} / ${area.name} imports ${real.join(', ') || NONE}, the doc says ${area.stated.join(', ') || NONE}`
      );
    }
  }
}

const areas = areasOf(parseTables(readFileSync(DOC, 'utf8')));
const errors = [];
checkFiles(areas, errors);
checkImports(areas, errors);
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`${DOC} matches ${areas.length} areas`);
