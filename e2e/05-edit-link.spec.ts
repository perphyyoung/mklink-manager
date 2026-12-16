import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createLinkInUi } from "./e2e-helper";
import { expect, test } from "./fixtures";

test("右键编辑链接：预填、改名与改 Source、目标占用校验", async ({ slot }) => {
  const { page } = slot;
  const sourceA = join(slot.base, "source-edit-a");
  const sourceB = join(slot.base, "source-edit-b");
  const linksDir = join(slot.base, "links-edit");
  mkdirSync(sourceA, { recursive: true });
  mkdirSync(sourceB, { recursive: true });
  mkdirSync(linksDir, { recursive: true });
  const oldTarget = join(linksDir, "edit-a");
  const newTarget = join(linksDir, "edit-b");
  mkdirSync(join(linksDir, "occupied"));

  await createLinkInUi(page, sourceA, linksDir, "edit-a");
  const row = page.getByTestId("link-row");
  await expect(row).toHaveCount(1);

  await row.dblclick();
  const dialog = page.getByRole("dialog", { name: "编辑链接", exact: true });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  if (!box) throw new Error("编辑链接对话框不可见");
  await page.mouse.click(Math.max(1, box.x - 8), Math.max(1, box.y + 8));
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Source 路径", { exact: true })).toHaveValue(sourceA);
  await expect(dialog.getByLabel("Target 父文件夹", { exact: true })).toHaveValue(linksDir);
  await expect(dialog.getByLabel("链接名称", { exact: true })).toHaveValue("edit-a");
  await expect(dialog.getByLabel("链接类型", { exact: true })).toHaveValue("junction");
  await expect(dialog.getByTestId("target-preview")).toContainText(oldTarget);

  await dialog.getByLabel("Source 路径", { exact: true }).fill(sourceB);
  await dialog.getByLabel("链接名称", { exact: true }).fill("edit-b");
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(newTarget);
  await expect(row).toContainText("正常");
  await expect(row).not.toContainText(oldTarget);
  expect(existsSync(oldTarget)).toBe(false);
  expect(existsSync(newTarget)).toBe(true);
  await expect(page.getByTestId("source-cell")).toContainText(sourceB);

  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "编辑链接", exact: true }).click();
  const dialog2 = page.getByRole("dialog", { name: "编辑链接", exact: true });
  await expect(dialog2).toBeVisible();
  await dialog2.getByLabel("链接名称", { exact: true }).fill("occupied");
  await dialog2.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog2).toBeVisible();
  await expect(dialog2.getByRole("alert")).toContainText("Target 已存在");
  await dialog2.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog2).toHaveCount(0);
  await expect(row).toContainText(newTarget);
  await expect(row).toContainText("正常");
});
