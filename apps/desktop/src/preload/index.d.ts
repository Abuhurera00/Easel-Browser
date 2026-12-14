import type { EaselApi } from '../shared/ipc';

declare global {
  interface Window {
    easel: EaselApi;
  }
}

export {};
