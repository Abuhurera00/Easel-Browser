/** Data the preload script exposes to the renderer as `window.easel`. */
export interface EaselApi {
  platform: string;
  versions: {
    app: string;
    electron: string;
    chrome: string;
    node: string;
  };
}
