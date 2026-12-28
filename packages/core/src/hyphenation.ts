/**
 * `gesso-core/hyphenation`: a language's hyphenator from TeX patterns, for
 * a language that has no module of its own under it
 * (`gesso-core/hyphenation/en-us` and the rest, each a default export).
 */
export {
  hyphenator,
  type HyphenationPatterns,
  type HyphenationSource,
  type Hyphenator
} from './hyphenation/hyphenator';
