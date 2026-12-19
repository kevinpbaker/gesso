import { createComponent, renderRoot } from 'gesso-framework';
import { CatalogueTrail } from './BreadcrumbExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="breadcrumb" />`. */
renderRoot(exampleRoot(createComponent(CatalogueTrail, {})));
