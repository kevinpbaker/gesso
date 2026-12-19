import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { MugGallery, shopPhotoResolver } from './MediaImagesExample';

/**
 * The render worker behind `<LiveExample id="mediaimages" />`. The
 * resolver is declared in the worker entry: it is a function, and no
 * function crosses a `postMessage`.
 */
renderRoot(exampleRoot(createComponent(MugGallery, {}))).useMedia({ resolver: shopPhotoResolver() });
