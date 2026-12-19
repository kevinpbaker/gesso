import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { AppDetails } from './RenderersExample';

/** The render worker behind `<LiveExample id="renderers" />`. */
renderRoot(exampleRoot(createComponent(AppDetails, {})));
