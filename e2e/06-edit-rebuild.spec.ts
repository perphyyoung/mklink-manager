import { mkdirSync, readFileSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createLinkInUi } from "./e2e-helper";
import { expect, test } from "./fixtures";

test("记录不一致时直接编辑保存会按记录重建链接", async ({ slot }) => {
  const { page } = slot;
  const sourceA = join(slot.base, "source-rebuild-a");
  const sourceB = join(slot.base, "source-rebuild-b");
  const linksDir = join(slot.base, "links-rebuild-a");
  mkdirSync(sourceA, { recursive: true });
  mkdirSync(sourceB, { recursive: true });
  mkdirSync(linksDir, { recursive: true });
  writeFileSync(join(sourceA, "marker.txt"), "A", "utf8");
  writeFileSync(join(sourceB, "marker.txt"), "B", "utf8");
  const target = join(linksDir, "repointed");

  await createLinkInUi(page, sourceA, linksDir, "repointed");
  const row = page.getByTestId("link-row").filter({ hasText: target });
  await expect(row).toContainText("正常");

  rmdirSync(target);
  symlinkSync(sourceB, target, "junction");
  await page.getByRole("button", { name: "校验 / 刷新", exact: true }).click();
  await expect(row).toContainText("记录不一致");

  await row.dblclick();
  const dialog = page.getByRole("dialog", { name: "编辑链接", exact: true });
  await expect(dialog.getByLabel("Source 路径", { exact: true })).toHaveValue(sourceA);
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("正常");
  expect(readFileSync(join(target, "marker.txt"), "utf8")).toBe("A");
  expect(readFileSync(join(sourceB, "marker.txt"), "utf8")).toBe("B");
});

test("Target 不变只改 Source 时重建链接", async ({ slot }) => {
  const { page } = slot;
  const sourceA = join(slot.base, "source-only-a");
  const sourceB = join(slot.base, "source-only-b");
  const linksDir = join(slot.base, "links-rebuild-b");
  mkdirSync(sourceA, { recursive: true });
  mkdirSync(sourceB, { recursive: true });
  mkdirSync(linksDir, { recursive: true });
  writeFileSync(join(sourceA, "marker.txt"), "A", "utf8");
  writeFileSync(join(sourceB, "marker.txt"), "B", "utf8");
  const target = join(linksDir, "only-source");

  await createLinkInUi(page, sourceA, linksDir, "only-source");
  const row = page.getByTestId("link-row").filter({ hasText: target });
  await expect(row).toContainText("正常");

  await row.dblclick();
  const dialog = page.getByRole("dialog", { name: "编辑链接", exact: true });
  await dialog.getByLabel("Source 路径", { exact: true }).fill(sourceB);
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText(target);
  await expect(row).toContainText("正常");
  expect(readFileSync(join(target, "marker.txt"), "utf8")).toBe("B");
  expect(readFileSync(join(sourceA, "marker.txt"), "utf8")).toBe("A");
});
