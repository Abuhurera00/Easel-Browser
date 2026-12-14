import { contextBridge } from 'electron';
import type { EaselApi } from '../shared/ipc';

const versionArg = process.argv.find((arg) => arg.startsWith('--easel-version='));

const api: EaselApi = {
  platform: process.platform,
  versions: {
    app: versionArg?.split('=')[1] ?? '0.0.0',
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node,
  },
};

contextBridge.exposeInMainWorld('easel', api);
