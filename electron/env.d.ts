/** electron-vite 的 raw 文本导入（用于内嵌 PowerShell 脚本） */
declare module "*?raw" {
  const content: string;
  export default content;
}
