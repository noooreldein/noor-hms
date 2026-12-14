/**
 * The screens, read from the file tree.
 *
 * Both runtime gates (surface, overflow) walk the same list, and it is discovered rather than
 * written down: the hand-written list the surface gate used to carry held ten staff screens and
 * silently ignored the landing page, the review page and the whole patient portal — a list a
 * person has to remember to extend is a list that is one screen behind.
 *
 * Dynamic routes (`[id]`, `[token]`) are returned separately: a synthetic id renders a
 * not-found page, which passes every check while proving nothing, so they are reported as not
 * covered instead of being quietly included.
 */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function discoverRoutes(dir = join('src', 'app'), segments = [], out = { routes: [], dynamic: [] }) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      // `_folder` is private to Next and is not routable at all
      if (name === 'api' || name.startsWith('_') || (name.startsWith('(') && name.endsWith(')'))) continue;
      if (name.startsWith('[')) { out.dynamic.push('/' + [...segments, name].join('/')); continue; }
      discoverRoutes(path, [...segments, name], out);
      continue;
    }
    if (/^page\.(tsx|ts|jsx)$/.test(name)) out.routes.push('/' + segments.join('/'));
  }
  return out;
}
