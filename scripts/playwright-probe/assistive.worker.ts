import { renderRoot } from '../../packages/framework/src/index.ts';
import { assistive } from './Assistive.tsx';

/** The render worker behind `/?assistive`. */
renderRoot(assistive);
