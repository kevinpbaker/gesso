import type { UiChild } from 'gesso-core';

// #region app
// App.tsx
export const App: UiChild = (
  <column gap={4} padding={24}>
    <text text="Juniper Ceramics" textStyle="title" />
    <text text="Drawn in a worker" textStyle="body" color="textMuted" />
  </column>
);
// #endregion app
