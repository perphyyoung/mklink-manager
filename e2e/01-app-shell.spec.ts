import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./fixtures";

function appVersionLabel(): string {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
    version: string;
  };
  return `v${pkg.version}`;
}

test("窗口骨架与空态", async ({ slot }) => {
  const { page } = slot;

  await expect(page.getByRole("heading", { name: "符号链接管理器", exact: true })).toBeVisible();
  await expect(page.getByTestId("app-version")).toHaveText(appVersionLabel());
  await expect(page.getByText("暂无链接记录，点击“添加链接”创建", { exact: true })).toBeVisible();

  const isAdmin = await page.evaluate(async () => (await window.api.info()).isAdmin);
  const adminStatus = page.getByTestId("admin-status");
  await expect(adminStatus).toContainText(
    isAdmin ? "已以管理员身份运行" : "未以管理员运行：目录联接可用，其他类型链接可能需要提升",
  );
  await expect(page.getByRole("button", { name: "以管理员身份重启", exact: true })).toHaveCount(
    isAdmin ? 0 : 1,
  );

  await expect(page.getByRole("button", { name: "添加链接", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "打开链接", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "校验 / 刷新", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "删除链接", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "使用说明", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "全量导出", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "增量导入", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "导入旧配置", exact: true })).toHaveCount(0);

  const statusBar = page.getByTestId("status-bar");
  await expect(statusBar).toContainText("共 0 个 Source · 0 条链接");
  await expect(statusBar).toContainText("正常 0");
  await expect(statusBar).toContainText("异常 0");
});

test("添加链接：快捷填入 Source 最后一段", async ({ slot }) => {
  const { page } = slot;
  await page.getByRole("button", { name: "添加链接", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "添加链接", exact: true });
  const sourceInput = dialog.getByLabel("Source 路径", { exact: true });
  const nameInput = dialog.getByLabel("链接名称", { exact: true });
  const fillButton = dialog.getByRole("button", { name: "填入最后一段", exact: true });

  await expect(fillButton).toBeDisabled();
  await sourceInput.fill("D:\\skills-hub\\modern-web-guidance\\skills\\modern-web-guidance");
  await dialog.getByLabel("Target 父文件夹", { exact: true }).fill("C:\\Links");
  await expect(fillButton).toBeEnabled();
  await fillButton.click();
  await expect(nameInput).toHaveValue("modern-web-guidance");
  await expect(dialog.getByTestId("target-preview")).toContainText(
    "C:\\Links\\modern-web-guidance",
  );

  await nameInput.fill("old-name");
  await fillButton.click();
  await expect(nameInput).toHaveValue("modern-web-guidance");

  await nameInput.fill("placeholder");
  await sourceInput.fill('"D:/skills-hub/modern-web-guidance/"');
  await fillButton.click();
  await expect(nameInput).toHaveValue("modern-web-guidance");

  await sourceInput.fill("D:\\");
  await expect(fillButton).toBeDisabled();
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("使用说明弹窗页签开合", async ({ slot }) => {
  const { page } = slot;

  await page.getByRole("button", { name: "使用说明", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "使用说明", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("tab", { name: "快速上手", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const tablist = dialog.getByRole("tablist", { name: "使用说明章节", exact: true });
  const initialBox = await dialog.boundingBox();
  const initialTabBox = await tablist.boundingBox();
  if (!initialBox || !initialTabBox) throw new Error("使用说明弹窗不可见");

  const expectLayoutStable = async (): Promise<void> => {
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        const tabs = await tablist.boundingBox();
        if (!box || !tabs) return Number.POSITIVE_INFINITY;
        return Math.max(
          Math.abs(box.x - initialBox.x),
          Math.abs(box.y - initialBox.y),
          Math.abs(box.width - initialBox.width),
          Math.abs(box.height - initialBox.height),
          Math.abs(tabs.y - initialTabBox.y),
        );
      })
      .toBeLessThanOrEqual(1);
  };

  const checkTab = async (name: string): Promise<void> => {
    const tab = dialog.getByRole("tab", { name, exact: true });
    await expect(tab).toBeVisible();
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(dialog.getByRole("tabpanel", { name, exact: true })).toBeVisible();
    await expectLayoutStable();
  };
  await checkTab("快速上手");
  await checkTab("创建链接");
  await checkTab("链接类型");
  await checkTab("注意事项");
  await checkTab("状态说明");
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      const innerWidth = await page.evaluate(() => window.innerWidth);
      if (!box) return Number.POSITIVE_INFINITY;
      return Math.abs(box.width - (innerWidth - 32) * 0.9);
    })
    .toBeLessThanOrEqual(1.5);
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("添加链接对话框宽度为可用宽度的 90% 并随窗口变化", async ({ slot }) => {
  const { app, page } = slot;
  /* 固定初始窗口尺寸，避免环境恢复的旧窗口尺寸影响断言 */
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(1000, 680);
  });
  await expect.poll(async () => page.evaluate(() => window.innerWidth)).toBeLessThan(1100);

  await page.getByRole("button", { name: "添加链接", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "添加链接", exact: true });
  await expect(dialog).toBeVisible();

  const widthError = async (): Promise<number> => {
    const box = await dialog.boundingBox();
    const innerWidth = await page.evaluate(() => window.innerWidth);
    if (!box) return Number.POSITIVE_INFINITY;
    return Math.abs(box.width - (innerWidth - 32) * 0.9);
  };
  await expect.poll(widthError).toBeLessThanOrEqual(1.5);

  const before = await dialog.boundingBox();
  if (!before) throw new Error("添加链接对话框不可见");
  const initialInnerWidth = await page.evaluate(() => window.innerWidth);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(1300, 700);
  });
  await expect
    .poll(async () => page.evaluate(() => window.innerWidth))
    .toBeGreaterThan(initialInnerWidth + 100);
  await expect.poll(widthError).toBeLessThanOrEqual(1.5);
  const after = await dialog.boundingBox();
  if (!after) throw new Error("添加链接对话框不可见");
  expect(after.width).toBeGreaterThan(before.width);

  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(1000, 680);
  });
});

test("添加链接对话框点击遮罩与 Esc 不关闭，只能点按钮关闭", async ({ slot }) => {
  const { page } = slot;
  await page.getByRole("button", { name: "添加链接", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "添加链接", exact: true });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  if (!box) throw new Error("添加链接对话框不可见");
  await page.mouse.click(Math.max(1, box.x - 8), Math.max(1, box.y + 8));
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
