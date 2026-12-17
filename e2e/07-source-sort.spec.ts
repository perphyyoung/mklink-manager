import { mkdirSync, writeFileSync } from "node:fs";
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

const ORIGINAL_ORDER = [
  "D:\\sort\\beta",
  "D:\\sort\\alpha\\10",
  "D:\\sort\\alpha\\2",
  "（未记录 Source）",
  "D:\\sort\\gamma",
];
const ASC_ORDER = [
  "D:\\sort\\alpha\\2",
  "D:\\sort\\alpha\\10",
  "D:\\sort\\beta",
  "D:\\sort\\gamma",
  "（未记录 Source）",
];
const DESC_ORDER = [
  "D:\\sort\\gamma",
  "D:\\sort\\beta",
  "D:\\sort\\alpha\\10",
  "D:\\sort\\alpha\\2",
  "（未记录 Source）",
];

test("Source 表头三态循环排序，重启后保留且原序清除存储", async () => {
  const workdir = await makeWorkdir("mkl-source-sort-");
  const appData = join(workdir, "appdata");
  const importFile = join(workdir, "import.json");
  mkdirSync(appData, { recursive: true });

  const baseEntry = {
    type: "Directory",
    linkKind: "Junction",
    createTime: "2026-12-15 15:34:33",
  };
  const entry = (sourcePath: string, name: string) => ({
    ...baseEntry,
    sourcePath,
    targetPath: join(workdir, "links", name),
  });
  writeFileSync(
    importFile,
    transferFile([
      entry("D:\\sort\\beta", "b1"),
      entry("D:\\sort\\beta", "b2"),
      entry("D:\\sort\\alpha\\10", "a10"),
      entry("D:\\sort\\alpha\\2", "a2"),
      entry("", "empty"),
      entry("D:\\sort\\gamma", "g1"),
    ]),
    "utf8",
  );

  let launched = await launchApp(appData, { MKL_IMPORT_FILE: importFile });
  try {
    let { page } = launched;
    await page.getByRole("button", { name: "增量导入", exact: true }).click();
    await expect(page.getByTestId("link-row")).toHaveCount(6);
    const sourceCells = page.getByTestId("source-cell");
    await expect(sourceCells).toHaveCount(5);

    const sortButton = page.getByRole("button", { name: "Source 排序", exact: true });
    const sourceHeader = page.getByRole("columnheader", { name: "Source 排序", exact: true });
    const expectSourceOrder = async (expected: string[]): Promise<void> => {
      await expect(page.getByTestId("source-cell")).toHaveText(expected);
    };

    await expect(sourceHeader).toHaveAttribute("aria-sort", "none");
    await expect(sortButton).toHaveAttribute("data-sort-state", "original");
    await expect(sortButton).toHaveText("Source（源路径 / 真实数据）");
    await expect(sortButton).not.toHaveAttribute("title", /.*/);
    await expectSourceOrder(ORIGINAL_ORDER);

    await sortButton.click();
    await expect(sourceHeader).toHaveAttribute("aria-sort", "ascending");
    await expect(sortButton).toHaveAttribute("data-sort-state", "asc");
    await expectSourceOrder(ASC_ORDER);
    await expect(sourceCells.filter({ hasText: "sort\\beta" })).toHaveAttribute("rowspan", "2");
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("mkl.sourceSort")))
      .toBe("asc");

    await launched.app.close();
    launched = await launchApp(appData);
    page = launched.page;
    await expect(page.getByTestId("link-row")).toHaveCount(6);
    const resumedCells = page.getByTestId("source-cell");
    await expect(resumedCells).toHaveCount(5);
    const resumedSort = page.getByRole("button", { name: "Source 排序", exact: true });
    const resumedHeader = page.getByRole("columnheader", { name: "Source 排序", exact: true });

    await expect(resumedHeader).toHaveAttribute("aria-sort", "ascending");
    await expect(resumedSort).toHaveAttribute("data-sort-state", "asc");
    await expect(resumedCells).toHaveText(ASC_ORDER);

    await resumedSort.click();
    await expect(resumedHeader).toHaveAttribute("aria-sort", "descending");
    await expect(resumedSort).toHaveAttribute("data-sort-state", "desc");
    await expect(resumedCells).toHaveText(DESC_ORDER);

    await resumedSort.click();
    await expect(resumedHeader).toHaveAttribute("aria-sort", "none");
    await expect(resumedSort).toHaveAttribute("data-sort-state", "original");
    await expect(resumedSort).toHaveText("Source（源路径 / 真实数据）");
    await expect(resumedCells).toHaveText(ORIGINAL_ORDER);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("mkl.sourceSort"))).toBeNull();
  } finally {
    await launched.app.close().catch(() => undefined);
    await rm(workdir, { recursive: true, force: true }).catch(() => undefined);
  }
});
