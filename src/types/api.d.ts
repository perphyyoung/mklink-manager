import type {
  AppInfo,
  CreateCheckResult,
  CreateInput,
  DeleteResult,
  ExportLinksResult,
  ImportLinksResult,
  LinkView,
  PickMode,
  UpdateInput,
} from "../lib/types";

export interface Api {
  info(): Promise<AppInfo>;
  refreshLinks(): Promise<LinkView[]>;
  checkCreate(input: CreateInput): Promise<CreateCheckResult>;
  createLink(input: CreateInput): Promise<LinkView>;
  checkUpdate(input: UpdateInput): Promise<CreateCheckResult>;
  updateLink(input: UpdateInput): Promise<LinkView>;
  deleteLink(id: number): Promise<DeleteResult>;
  removeRecord(id: number): Promise<void>;
  openLink(id: number): Promise<void>;
  openSourceLink(id: number): Promise<void>;
  copyText(text: string): Promise<void>;
  pickPath(mode: PickMode): Promise<string | null>;
  exportLinks(): Promise<ExportLinksResult>;
  importLinks(): Promise<ImportLinksResult>;
  elevate(): Promise<void>;
  log(level: string, message: string): Promise<void>;
}

declare global {
  interface Window {
    api: Api;
  }
}
