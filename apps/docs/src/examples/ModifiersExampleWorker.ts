import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { AssignTeam } from './ModifiersExample';

/** The render worker behind `<LiveExample id="modifiers" />`. */
renderRoot(exampleRoot(createComponent(AssignTeam, {})));
