// src/worker.ts
import { agentConfirmDialog } from 'gesso-components';
import { renderRoot } from 'gesso-framework';

import { App } from './App';
import { GlazeList } from './GlazeList';
import { GlazePage } from './GlazePage';
import { Glazes } from './glazes';
import { NewGlaze } from './NewGlaze';

renderRoot(App)
  .useChannel(Glazes)
  .useRoutes({ routes: [GlazeList, GlazePage, NewGlaze], notFound: GlazeList })
  .useAgentConfirm(agentConfirmDialog());
