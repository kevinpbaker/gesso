import { renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { App } from './InstallCheckExample';

/** The render worker behind `<LiveExample id="installcheck" />`: the first screen of a new project. */
renderRoot(exampleRoot(App));
