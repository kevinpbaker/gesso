import { SHOP_FONTS } from '../../apps/docs/src/examples/FontsExample.tsx';
import { renderRoot } from '../../packages/framework/src/index.ts';
import { spelling } from './Spelling.tsx';

/** The render worker behind `/?spelling`: the marks have to come in time though the text goes to a worker and back. */
renderRoot(spelling).useFonts(SHOP_FONTS);
