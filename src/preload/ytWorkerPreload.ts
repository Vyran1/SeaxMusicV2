/**
 * Preload script para el Utility Process de YouTube
 * Expone APIs seguras al worker context
 */

import { contextBridge, ipcRenderer } from 'electron';

// Tipos para el bridge
interface YTWorkerBridge {
  onMessage: (handler: (msg: unknown) => void) => () => void;
  postMessage: (msg: unknown) => void;
  send: (channel: string, ...args: unknown[]) => void;
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
}

const bridge: YTWorkerBridge = {
  onMessage: (handler) => {
    ipcRenderer.on('yt-worker-message', (_event, msg) => handler(msg));
    return () => ipcRenderer.removeAllListeners('yt-worker-message');
  },
  postMessage: (msg) => ipcRenderer.send('yt-worker-message', msg),
  send: (channel, ...args) => ipcRenderer.send(channel, ...args),
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args)
};

contextBridge.exposeInMainWorld('ytWorkerBridge', bridge);

declare global {
  interface Window {
    ytWorkerBridge: YTWorkerBridge;
  }
}