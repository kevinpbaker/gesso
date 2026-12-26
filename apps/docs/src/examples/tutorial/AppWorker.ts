// src/AppWorker.ts
import { OpfsStorage, serveChannels } from 'gesso-framework/worker';

import { glazeBook } from './glazeBook';

serveChannels([glazeBook(new OpfsStorage({ directory: 'glaze-notes' }))]);
