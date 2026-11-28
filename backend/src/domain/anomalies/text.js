/**
 * Display name without the brand prefix, e.g. "Bandra West".
 *
 * @param {string} name
 * @returns {string}
 */
export function shortGymName(name) {
  return name.replace(/^WTF Gyms\s*—\s*/, '');
}
