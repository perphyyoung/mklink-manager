export type LinkType = "Directory" | "File";

export type LinkKind = "Junction" | "SymbolicLink";

/** 添加链接对话框的选择：目录 / 文件符号链接在 IPC 层都映射为 SymbolicLink */
export type LinkKindChoice = "auto" | "Junction" | "SymbolicLink";

export type LinkStateCode =
  | "Ok"
  | "Broken"
  | "Missing"
  | "NotLink"
  | "BadLink"
  | "Mismatch"
  | "Invalid";

export interface LinkRecord {
  id: number;
  sourcePath: string;
  targetPath: string;
  type: LinkType;
  linkKind: LinkKind;
  createTime: string;
}

export interface LinkView extends LinkRecord {
  state: LinkStateCode;
  stateText: string;
  message: string;
  actualTarget: string;
}

export interface CreateWarning {
  code: string;
  message: string;
}

export interface CreateInput {
  sourcePath: string;
  targetPath: string;
  kind: LinkKindChoice;
}

export interface UpdateInput extends CreateInput {
  id: number;
}

export interface CreateCheckResult {
  ok: boolean;
  errors: string[];
  warnings: CreateWarning[];
  resolvedKind?: LinkKind;
  sourceType?: LinkType;
  sourcePath?: string;
  targetPath?: string;
}

export type PickMode = "sourceDir" | "sourceFile" | "targetParent";

export type ExportLinksResult = { cancelled: true } | { exported: number; path: string };

export type ImportLinksResult =
  | { cancelled: true }
  | {
      added: number;
      updated: number;
      unchanged: number;
      conflicts: number;
      invalid: number;
      warnings: string[];
    };

export interface AppInfo {
  isAdmin: boolean;
  dataDir: string;
  dbPath: string;
  logPath: string;
  version: string;
  startupWarning: string | null;
}

export interface DeleteResult {
  removed: "link" | "record";
}
