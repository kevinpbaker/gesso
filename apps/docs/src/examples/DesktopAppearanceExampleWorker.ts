import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { DesktopAppearanceExample } from './DesktopAppearanceExample';

/** The render worker behind `<LiveExample id="desktopappearance" />`. */
renderRoot(exampleRoot(createComponent(DesktopAppearanceExample, {})));
