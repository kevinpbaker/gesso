import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ReplyBox } from './MirrorExample';

/** The render worker behind `<LiveExample id="mirror" />`. */
renderRoot(exampleRoot(createComponent(ReplyBox, {})));
