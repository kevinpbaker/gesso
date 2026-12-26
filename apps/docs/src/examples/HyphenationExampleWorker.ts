import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { CareLeaflet } from './HyphenationExample';

/** The render worker behind `<LiveExample id="hyphenation" />`. */
// #region languages
renderRoot(exampleRoot(createComponent(CareLeaflet, {}))).useHyphenation({
  en: () => import('gesso-core/hyphenation/en-us'),
  de: () => import('gesso-core/hyphenation/de')
});
// #endregion languages
