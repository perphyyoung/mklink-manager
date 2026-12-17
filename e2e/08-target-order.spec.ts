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

test("同 Source 内 Target 悬停上下移排序，跨组不可移动且重启保留", async () => {
  const workdir = await makeWorkdir("mkl-target-order-");
  const appData = join(workdir, "appdata");
  const importFile = join(workdir, "import.json");
  mkdirSync(appData, { recursive: true });

  const sourceA = "D:\\order\\source-a";
  const sourceB = "D:\\order\\source-b";
  const target = (name: string): string => join(workdir, "links", name);
  const baseEntry = {
    type: "Directory",
    linkKind: "Junction",
    createTime: "2026-12-15 10:00:00",
  };
  const entry = (sourcePath: string, name: string) => ({
    ...baseEntry,
    sourcePath,
    targetPath: target(name),
  });
  writeFileSync(
    importFile,
    transferFile([
      entry(sourceA, "alpha"),
      entry(sourceA, "beta"),
      entry(sourceA, "gamma"),
      entry(sourceB, "zeta"),
    ]),
    "utf8",
  );

  let launched = await launchApp(appData, { MKL_IMPORT_FILE: importFile });
  try {
    let { page } = launched;
    await page.getByRole("button", { name: "增量导入", exact: true }).click();
    await expect(page.getByTestId("link-row")).toHaveCount(4);
    await expect(page.getByTestId("source-cell")).toHaveCount(2);
    await expect(page.getByTestId("source-cell").first()).toHaveAttribute("rowspan", "3");

    const expectOrder = async (names: string[]): Promise<void> => {
      await expect(page.getByTestId("target-cell")).toHaveText(names.map(target));
    };
    const rowOf = (name: string) => page.getByTestId("link-row").filter({ hasText: target(name) });
    await expectOrder(["alpha", "beta", "gamma", "zeta"]);

    await expect(rowOf("zeta").getByTestId("target-actions")).toHaveCount(0);

    const alphaActions = rowOf("alpha").getByTestId("target-actions");
    await expect(alphaActions).toHaveCSS("opacity", "0");
    await rowOf("alpha").getByTestId("target-cell").hover();
    await expect(alphaActions).toHaveCSS("opacity", "1");
    await expect(rowOf("alpha").getByTestId("move-target-up")).toBeDisabled();
    await expect(rowOf("alpha").getByTestId("move-target-down")).toBeEnabled();
    await rowOf("alpha").getByTestId("move-target-down").click();
    await expectOrder(["beta", "alpha", "gamma", "zeta"]);
    await expect(page.getByRole("dialog", { name: "编辑链接", exact: true })).toHaveCount(0);

    await rowOf("gamma").getByTestId("target-cell").hover();
    await expect(rowOf("gamma").getByTestId("target-actions")).toHaveCSS("opacity", "1");
    await expect(rowOf("gamma").getByTestId("move-target-down")).toBeDisabled();
    await expect(rowOf("gamma").getByTestId("move-target-up")).toBeEnabled();
    await rowOf("gamma").getByTestId("move-target-up").click();
    await expectOrder(["beta", "gamma", "alpha", "zeta"]);
    await expect(page.getByTestId("source-cell").first()).toHaveAttribute("rowspan", "3");
    await expect(page.getByTestId("source-cell").nth(1)).toHaveAttribute("rowspan", "1");
    await expect(rowOf("zeta").getByTestId("target-actions")).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "编辑链接", exact: true })).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("mkl.targetOrder")))
      .toBe('{"d:\\\\order\\\\source-a":[2,3,1]}');

    await launched.app.close();
    launched = await launchApp(appData);
    page = launched.page;
    await expect(page.getByTestId("link-row")).toHaveCount(4);
    await expectOrder(["beta", "gamma", "alpha", "zeta"]);
    await rowOf("beta").getByTestId("target-cell").hover();
    await expect(rowOf("beta").getByTestId("move-target-up")).toBeDisabled();
    await expect(rowOf("beta").getByTestId("move-target-down")).toBeEnabled();
    await expect(rowOf("zeta").getByTestId("target-actions")).toHaveCount(0);
  } finally {
    await launched.app.close().catch(() => undefined);
    await rm(workdir, { recursive: true, force: true }).catch(() => undefined);
  }
});
