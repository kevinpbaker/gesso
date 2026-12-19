import { createComponent, renderRoot } from 'gesso-framework';
import { ClassKeys } from './ClassKeysExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="classkeys" />`. */
renderRoot(exampleRoot(createComponent(ClassKeys, {})));
