import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { launchApp, makeWorkdir } from "./e2e-helper";
import { expect, test } from "./fixtures";

function transferFile(links: unknown[]): string {
  return JSON.stringify({
    format: "mklink-manager-links",
    version: 1,
    exportedAt: "2026-12-16 22:40:00",
    links,
  });
}

test("增量导入合并与全量导出", async () => {
  const workdir = await makeWorkdir("mkl-transfer-");
  const appData = join(workdir, "appdata");
  const importFile = join(workdir, "import.json");
  const exportFile = join(workdir, "export.json");
  mkdirSync(appData, { recursive: true });

  const source1 = join(workdir, "src", "demo");
  const source2 = join(workdir, "src", "other");
  const targetA = join(workdir, "links", "a");
  const targetB = join(workdir, "links", "b");
  const targetD = join(workdir, "links", "d");
  const targetE = join(workdir, "links", "e");

  const baseEntry = {
    sourcePath: source1,
    type: "Directory",
    linkKind: "Junction",
    createTime: "2026-12-15 15:34:33",
  };
  writeFileSync(
    importFile,
    transferFile([
      { ...baseEntry, targetPath: targetA },
      { ...baseEntry, targetPath: targetB },
      { ...baseEntry, targetPath: targetD },
    ]),
    "utf8",
  );

  const { app, page } = await launchApp(appData, {
    MKL_IMPORT_FILE: importFile,
    MKL_EXPORT_FILE: exportFile,
  });
  try {
    await page.getByRole("button", { name: "增量导入", exact: true }).click();
    await expect(page.getByTestId("link-row")).toHaveCount(3);
    await expect(page.getByTestId("source-cell")).toHaveAttribute("rowspan", "3");
    await expect(page.getByTestId("status-bar")).toContainText("共 1 个 Source · 3 条链接");

    await page.getByRole("button", { name: "全量导出", exact: true }).click();
    await expect
      .poll(() => {
        try {
          return JSON.parse(readFileSync(exportFile, "utf8")) as unknown;
        } catch {
          return null;
        }
      })
      .toMatchObject({ format: "mklink-manager-links", version: 1 });
    const exported = JSON.parse(readFileSync(exportFile, "utf8")) as {
      links: Array<Record<string, unknown>>;
    };
    expect(exported.links).toHaveLength(3);
    expect(exported.links[0]).toEqual({ ...baseEntry, targetPath: targetA });
    expect(exported.links[0]).not.toHaveProperty("id");

    writeFileSync(
      importFile,
      transferFile([
        { ...baseEntry, targetPath: targetA },
        {
          sourcePath: source1,
          targetPath: targetB,
          type: "File",
          linkKind: "SymbolicLink",
          createTime: "2026-12-16 09:00:00",
        },
        { ...baseEntry, targetPath: targetD, sourcePath: source2 },
        { ...baseEntry, targetPath: targetE, sourcePath: source2 },
        { sourcePath: source2, targetPath: "", type: "Directory", linkKind: "Junction" },
      ]),
      "utf8",
    );
    await page.getByRole("button", { name: "增量导入", exact: true }).click();
    await expect(page.getByTestId("link-row")).toHaveCount(4);
    await expect(page.getByTestId("status-bar")).toContainText("共 2 个 Source · 4 条链接");
    await expect(page.getByRole("alert").filter({ hasText: targetD })).toBeVisible();
    await expect(page.getByTestId("link-row").filter({ hasText: targetB })).toContainText(
      "文件符号链接",
    );
    await expect(page.getByTestId("source-cell").filter({ hasText: source1 })).toHaveAttribute(
      "rowspan",
      "3",
    );
    await expect(page.getByTestId("source-cell").filter({ hasText: source2 })).toBeVisible();
  } finally {
    await app.close().catch(() => undefined);
    await rm(workdir, { recursive: true, force: true }).catch(() => undefined);
  }
});

test("旧 symlinks.json 格式被拒绝且不影响现有数据", async () => {
  const workdir = await makeWorkdir("mkl-transfer-legacy-");
  const appData = join(workdir, "appdata");
  const importFile = join(workdir, "symlinks.json");
  mkdirSync(appData, { recursive: true });
  writeFileSync(
    importFile,
    JSON.stringify({
      symlinks: [
        {
          sourcePath: "D:\\src",
          targetPath: "C:\\Links\\x",
          type: "Directory",
          linkKind: "Junction",
        },
      ],
    }),
    "utf8",
  );

  const { app, page } = await launchApp(appData, { MKL_IMPORT_FILE: importFile });
  try {
    await page.getByRole("button", { name: "增量导入", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("文件格式不受支持");
    await expect(page.getByTestId("link-row")).toHaveCount(0);
  } finally {
    await app.close().catch(() => undefined);
    await rm(workdir, { recursive: true, force: true }).catch(() => undefined);
  }
});

test("打开 Source：记录无 Source 时给出提示", async () => {
  const workdir = await makeWorkdir("mkl-open-source-");
  const appData = join(workdir, "appdata");
  const importFile = join(workdir, "import.json");
  const target = join(workdir, "links", "no-source");
  mkdirSync(appData, { recursive: true });
  writeFileSync(
    importFile,
    transferFile([
      {
        sourcePath: "",
        targetPath: target,
        type: "Directory",
        linkKind: "Junction",
        createTime: "2026-12-15 15:34:33",
      },
    ]),
    "utf8",
  );

  const { app, page } = await launchApp(appData, { MKL_IMPORT_FILE: importFile });
  try {
    await page.getByRole("button", { name: "增量导入", exact: true }).click();
    await expect(page.getByTestId("link-row")).toHaveCount(1);
    await expect(page.getByTestId("source-cell")).toContainText("（未记录 Source）");
    await expect(page.getByTestId("source-cell").getByTestId("path-leaf")).toHaveCount(0);
    await page.getByTestId("link-row").click({ button: "right" });
    await page.getByRole("menuitem", { name: "打开 Source", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("没有记录 Source 路径");
  } finally {
    await app.close().catch(() => undefined);
    await rm(workdir, { recursive: true, force: true }).catch(() => undefined);
  }
});
