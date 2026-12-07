// Node resolve hook for tests: the app imports sibling modules without an
// extension ("./api"), which Vite resolves but Node does not. Try ".js" and
// ".jsx" before giving up.
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    const isRelative = specifier.startsWith('./') || specifier.startsWith('../');
    if (!isRelative || /\.[cm]?jsx?$/.test(specifier)) throw error;
    for (const ext of ['.js', '.jsx']) {
      try {
        return await nextResolve(specifier + ext, context);
      } catch {
        // try the next extension
      }
    }
    throw error;
  }
}
