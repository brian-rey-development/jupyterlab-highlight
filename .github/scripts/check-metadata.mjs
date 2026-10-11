import { readFileSync } from 'node:fs';

const BOUNDARY = /^([/#?].*)?$/;

export function repositoryMatches(url, expected) {
  return [expected, `${expected}.git`, `git+${expected}.git`].includes(url);
}

export function prefixMatches(url, expected) {
  return (
    typeof url === 'string' &&
    url.startsWith(expected) &&
    BOUNDARY.test(url.slice(expected.length))
  );
}

export function metadataErrors(pkg, expected) {
  if (typeof expected !== 'string' || expected.includes('OWNER')) {
    return ['expected repository'];
  }
  const checks = [
    ['homepage', prefixMatches(pkg.homepage, expected)],
    ['bugs.url', prefixMatches(pkg.bugs && pkg.bugs.url, expected)],
    [
      'repository.url',
      repositoryMatches(pkg.repository && pkg.repository.url, expected)
    ]
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => name);
}

if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].split('/').pop())
) {
  const expected = process.env.EXPECTED;
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const bad = metadataErrors(pkg, expected);
  if (bad.length > 0) {
    console.error(`${bad.join(', ')} must point at ${expected}`);
    process.exit(1);
  }
}
