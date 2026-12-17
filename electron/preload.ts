import { contextBridge, ipcRenderer } from "electron";
import type { Api } from "../src/types/api";
import type { CreateInput, PickMode, UpdateInput } from "../src/lib/types";

const api: Api = {
  info: () => ipcRenderer.invoke("app:info"),
  refreshLinks: () => ipcRenderer.invoke("links:refresh"),
  checkCreate: (input: CreateInput) => ipcRenderer.invoke("links:checkCreate", input),
  createLink: (input: CreateInput) => ipcRenderer.invoke("links:create", input),
  checkUpdate: (input: UpdateInput) => ipcRenderer.invoke("links:checkUpdate", input),
  updateLink: (input: UpdateInput) => ipcRenderer.invoke("links:update", input),
  deleteLink: (id: number) => ipcRenderer.invoke("links:delete", { id }),
  removeRecord: (id: number) => ipcRenderer.invoke("links:remove-record", { id }),
  openLink: (id: number) => ipcRenderer.invoke("links:open", { id }),
  openSourceLink: (id: number) => ipcRenderer.invoke("links:open-source", { id }),
  copyText: (text: string) => ipcRenderer.invoke("clipboard:write", text),
  pickPath: (mode: PickMode) => ipcRenderer.invoke("dialog:pick", mode),
  exportLinks: () => ipcRenderer.invoke("links:export"),
  importLinks: () => ipcRenderer.invoke("links:import"),
  elevate: () => ipcRenderer.invoke("app:elevate"),
  log: (level: string, message: string) => ipcRenderer.invoke("log:renderer", level, message),
};

contextBridge.exposeInMainWorld("api", api);
