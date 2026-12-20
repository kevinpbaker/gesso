import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { GlazeNotes } from './RichTextMarkdownExample';

/** The render worker behind `<LiveExample id="richtextmarkdown" />`. */
renderRoot(exampleRoot(createComponent(GlazeNotes, {})));
