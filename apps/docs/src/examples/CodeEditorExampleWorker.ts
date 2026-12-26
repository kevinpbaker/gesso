import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ShopCode } from './CodeEditorExample';

/** The render worker behind `<LiveExample id="codeeditor" />`. */
renderRoot(exampleRoot(createComponent(ShopCode, {})));
