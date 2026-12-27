// The pinned shared router imports both implementations via relative paths.
// Replace them at the module boundary, including imports inside shared routes.
// No changes to node_modules or production-only differences in tests.
export function replacement(specifier, importer) {
  if (!importer?.replaceAll('\\', '/').includes('/@internetderdinge/api/')) return;
  if (/(^|\/)middlewares\/auth(?:\.js)?$/.test(specifier)) return 'middleware';
  if (/(^|\/)auth0\.service(?:\.js)?$/.test(specifier)) return 'directory';
}

export async function resolve(specifier, context, next) {
  const name = replacement(specifier, context.parentURL);
  return next(name ? new URL('./' + name + '.js', import.meta.url).href : specifier, context);
}
