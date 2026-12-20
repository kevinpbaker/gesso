import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SignInIslands } from './IslandsExample';

/** The render worker behind `<LiveExample id="islands" />`. */
renderRoot(exampleRoot(createComponent(SignInIslands, {})));
