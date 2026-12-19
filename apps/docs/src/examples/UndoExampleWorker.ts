import { createComponent, renderRoot, UndoStack } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Stocktake } from './UndoExample';

// #region register
/** The render worker behind `<LiveExample id="undo" />`: one stack for the app, as a service. */
renderRoot(exampleRoot(createComponent(Stocktake, {}))).useService(UndoStack);
// #endregion register
