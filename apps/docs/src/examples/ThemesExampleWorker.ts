import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ShopThemes } from './ThemesExample';

/** The render worker behind `<LiveExample id="themes" />`. */
renderRoot(exampleRoot(createComponent(ShopThemes, {})));
