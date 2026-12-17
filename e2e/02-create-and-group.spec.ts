import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createLinkInUi } from "./e2e-helper";
import { expect, test } from "./fixtures";

test("创建 Junction 并按同 Source 合并为一组", async ({ slot }) => {
  const { page } = slot;
  const source = join(slot.base, "source-a");
  const linksDir = join(slot.base, "links");
  mkdirSync(source, { recursive: true });
  mkdirSync(linksDir, { recursive: true });

  await createLinkInUi(page, source, linksDir, "link-a");
  await expect(page.getByTestId("link-row")).toHaveCount(1);
  const firstRow = page.getByTestId("link-row").first();
  await expect(firstRow.getByText("正常", { exact: true })).toBeVisible();
  await expect(firstRow).toContainText("目录联接");
  const headerAlignments = await page
    .getByRole("columnheader")
    .evaluateAll((headers) => headers.map((header) => getComputedStyle(header).textAlign));
  expect(headerAlignments).toEqual(["center", "center", "center", "center", "center"]);
  const sourceCell = page.getByTestId("source-cell");
  await expect(sourceCell).toHaveCount(1);
  await expect(sourceCell).toHaveAttribute("rowspan", "1");
  await expect(sourceCell).not.toContainText("条链接");
  await expect(sourceCell.getByTestId("path-leaf")).toHaveText("source-a");
  const targetCell = firstRow.getByTestId("target-cell");
  await expect(targetCell.getByTestId("path-leaf")).toHaveText("link-a");
  await expect(sourceCell.locator("span[title]")).toHaveAttribute("title", source);
  await expect(targetCell.locator("div[title]")).toHaveAttribute("title", join(linksDir, "link-a"));

  await sourceCell.hover();
  await page.getByRole("button", { name: "添加同源链接", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "添加链接", exact: true });
  await expect(dialog.getByLabel("Source 路径", { exact: true })).toHaveValue(source);
  await dialog.getByLabel("Target 父文件夹", { exact: true }).fill(linksDir);
  await dialog.getByLabel("链接名称", { exact: true }).fill("link-b");
  await dialog.getByRole("button", { name: "创建", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await expect(page.getByTestId("link-row")).toHaveCount(2);
  await expect(page.getByTestId("source-cell")).toHaveCount(1);
  await expect(page.getByTestId("source-cell")).toHaveAttribute("rowspan", "2");
  await expect(page.getByTestId("source-cell")).not.toContainText("条链接");
  await expect(page.getByTestId("source-cell")).toContainText(source);
  await expect(page.getByTestId("status-bar")).toContainText("共 1 个 Source · 2 条链接");

  const rows = page.getByTestId("link-row");
  await expect(rows.nth(0)).toContainText(join(linksDir, "link-a"));
  await expect(rows.nth(1)).toContainText(join(linksDir, "link-b"));
  await expect(rows.nth(1).getByTestId("path-leaf")).toHaveText("link-b");

  await rows.nth(0).click({ button: "right" });
  const menu = page.getByRole("menu", { name: "链接操作", exact: true });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText([
    "编辑链接",
    "打开 Target",
    "打开 Source",
    "复制 Target（链接路径）",
    "复制 Source（源路径）",
    "校验 / 刷新",
    "移除条目",
    "删除链接",
  ]);
  await expect(
    menu.getByRole("menuitem", { name: "在资源管理器中显示链接", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await rows.first().click();
  await page.keyboard.press("Delete");
  await expect(page.getByRole("alertdialog", { name: "确认删除", exact: true })).toHaveCount(0);
});
