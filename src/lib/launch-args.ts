const DATA_DIR_FLAG = "--mkl-data-dir=";

function readFlagValue(argv: readonly string[], flag: string): string | undefined {
  for (const arg of argv) {
    if (arg.startsWith(flag)) {
      const value = arg.slice(flag.length).trim();
      if (value !== "") return value;
    }
  }
  return undefined;
}

/** 按 Windows 命令行规则给参数值加引号（仅在含空白或引号时加；尾部反斜杠成倍以避免转义结束引号） */
export function quoteArg(value: string): string {
  if (value === "") return '""';
  if (!/[\s"]/.test(value)) return value;
  const escaped = value.replace(/(\\*)"/g, '$1$1\\"');
  const trailing = escaped.replace(/(\\+)$/, "$1$1");
  return `"${trailing}"`;
}

/** 提权重启转发的数据目录：只接受 Windows 绝对路径（盘符或 UNC） */
export function dataDirFromArgs(argv: readonly string[]): string | undefined {
  const value = readFlagValue(argv, DATA_DIR_FLAG);
  if (value === undefined) return undefined;
  if (!/^(?:[A-Za-z]:[\\/]|\\\\)/.test(value)) return undefined;
  return value;
}

export function dataDirArg(dir: string): string {
  return `${DATA_DIR_FLAG}${quoteArg(dir)}`;
}
