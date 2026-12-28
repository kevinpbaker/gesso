import { renderRoot } from '../../packages/framework/src/index.ts';
import { rows } from './Rows.tsx';

/** The render worker behind `/?rows`: a grid that scrolls a million rows has to be tried where an application runs one. */
renderRoot(rows);
