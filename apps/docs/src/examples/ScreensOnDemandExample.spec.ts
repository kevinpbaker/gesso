import { describe, expect, it } from 'vitest';

import { createComponent, RouterService } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { Stocktake, STUDIO_ROUTES, StudioScreens } from './ScreensOnDemandExample';

function mount(): Rendered {
  return renderTest(createComponent(StudioScreens, {}), { width: 480, height: 320, routes: STUDIO_ROUTES });
}

describe('the docs screens on demand example', () => {
  // First, while nothing has loaded the screen: a file loads once in a spec file, as it does in an app.
  it('says the stocktake is opening while its file is fetched', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Stocktake' }));
    ui.frame();
    expect(ui.getByRole('status', { name: 'Opening the stocktake' })).toBeDefined();
    expect(ui.queryByText('Running low')).toBeNull();
  });

  // #region preload-spec
  it('opens the stocktake', async () => {
    const ui = mount();
    await ui.runtime.services.get(RouterService).preload(Stocktake);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Stocktake' }));
    ui.frame();

    expect(ui.getByText('Running low')).toBeDefined();
  });
  // #endregion preload-spec
});
