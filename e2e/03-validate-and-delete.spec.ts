import { existsSync, mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { createLinkInUi } from "./e2e-helper";

async function openDeleteConfirm(page: Page, row: Locator): Promise<void> {
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "删除链接", exact: true }).click();
}

test("状态校验：目标失效 / 恢复正常 / 链接不存在只删记录", async ({ slot }) => {
  const { page } = slot;
  const source = join(slot.base, "source-state");
  const linksDir = join(slot.base, "links-state");
  mkdirSync(source, { recursive: true });
  mkdirSync(linksDir, { recursive: true });
  const target = join(linksDir, "state-link");

  await createLinkInUi(page, source, linksDir, "state-link");
  const row = page.getByTestId("link-row");
  await expect(row).toHaveCount(1);

  rmSync(source, { recursive: true, force: true });
  await page.getByRole("button", { name: "校验 / 刷新", exact: true }).click();
  await expect(row).toContainText("目标失效");

  mkdirSync(source, { recursive: true });
  await page.getByRole("button", { name: "校验 / 刷新", exact: true }).click();
  await expect(row).toContainText("正常");

  rmdirSync(target);
  await page.getByRole("button", { name: "校验 / 刷新", exact: true }).click();
  await expect(row).toContainText("链接不存在");

  await openDeleteConfirm(page, row);
  const bubble = page.getByRole("alertdialog", { name: "确认删除", exact: true });
  await expect(bubble).toContainText("是否只删除这条记录？");
  await bubble.getByRole("button", { name: "删除记录", exact: true }).click();
  await expect(page.getByTestId("link-row")).toHaveCount(0);
});

test("普通目录替换 Target 后显示不是链接并拒绝删除", async ({ slot }) => {
  const { page } = slot;
  const source = join(slot.base, "source-notlink");
  const linksDir = join(slot.base, "links-notlink");
  mkdirSync(source, { recursive: true });
  mkdirSync(linksDir, { recursive: true });
  const target = join(linksDir, "notlink");

  await createLinkInUi(page, source, linksDir, "notlink");
  const row = page.getByTestId("link-row");
  await expect(row).toHaveCount(1);

  rmdirSync(target);
  mkdirSync(target, { recursive: true });
  await page.getByRole("button", { name: "校验 / 刷新", exact: true }).click();
  await expect(row).toContainText("不是链接");

  await openDeleteConfirm(page, row);
  const bubble = page.getByRole("alertdialog", { name: "确认删除", exact: true });
  await bubble.getByRole("button", { name: "删除链接", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("安全保护");
  await expect(page.getByTestId("link-row")).toHaveCount(1);

  rmSync(target, { recursive: true, force: true });
  await page.getByRole("button", { name: "校验 / 刷新", exact: true }).click();
  await expect(row).toContainText("链接不存在");
  await openDeleteConfirm(page, row);
  const bubble2 = page.getByRole("alertdialog", { name: "确认删除", exact: true });
  await bubble2.getByRole("button", { name: "删除记录", exact: true }).click();
  await expect(page.getByTestId("link-row")).toHaveCount(0);
});

test("删除链接不影响 Source 内容", async ({ slot }) => {
  const { page } = slot;
  const source = join(slot.base, "source-keep");
  const linksDir = join(slot.base, "links-keep");
  mkdirSync(source, { recursive: true });
  mkdirSync(linksDir, { recursive: true });
  const keepFile = join(source, "keep.txt");
  writeFileSync(keepFile, "keep", "utf8");
  const target = join(linksDir, "keep-link");

  await createLinkInUi(page, source, linksDir, "keep-link");
  const row = page.getByTestId("link-row");
  await expect(row).toHaveCount(1);

  await openDeleteConfirm(page, row);
  const bubble = page.getByRole("alertdialog", { name: "确认删除", exact: true });
  await bubble.getByRole("button", { name: "删除链接", exact: true }).click();
  await expect(page.getByTestId("link-row")).toHaveCount(0);
  expect(existsSync(target)).toBe(false);
  expect(readFileSync(keepFile, "utf8")).toBe("keep");
});
