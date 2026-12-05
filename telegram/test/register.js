/**
 * Lets Node run the bot's modules locally: resolves `sdk` to a stand-in and,
 * unless REAL_KEYS is set, replaces the git-ignored secrets with dummies.
 * @module register
 */
import { registerHooks } from 'node:module';

registerHooks({
  /**
   * Redirect the platform-only imports.
   *
   * @param {string} specifier - Import being resolved.
   * @param {object} context - Resolution context from Node.
   * @param {Function} next - The default resolver.
   * @returns {object} The resolution result.
   */
  resolve(specifier, context, next) {
    if (specifier === 'sdk' || specifier === 'sdk/db') {
      return { url: new URL('./sdk.js', import.meta.url).href, shortCircuit: true };
    }
    if (specifier.endsWith('/secrets.js') && !process.env.REAL_KEYS) {
      return { url: new URL('../secrets.example.js', import.meta.url).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
