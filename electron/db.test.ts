import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, type NewLinkInput } from "./db";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "mkl-db-test-"));
  tempDirs.push(dir);
  return dir;
}

function linkInput(
  partial: Partial<NewLinkInput> & Pick<NewLinkInput, "targetPath">,
): NewLinkInput {
  return {
    sourcePath: "D:\\src\\project",
    type: "Directory",
    linkKind: "Junction",
    createTime: "2026-12-15 10:00:00",
    ...partial,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("db store", () => {
  it("增删查与主键持久化", () => {
    const dir = makeTempDir();
    const dbPath = join(dir, "mkl.db");
    const { store } = openDatabase(dbPath);
    const first = store.insertLink(linkInput({ targetPath: "C:\\Links\\a" }));
    const second = store.insertLink(
      linkInput({ targetPath: "C:\\Links\\b", linkKind: "SymbolicLink", type: "File" }),
    );
    expect(first.id).toBe(1);
    expect(second.id).toBe(2);
    expect(store.listLinks().map((link) => link.targetPath)).toEqual([
      "C:\\Links\\a",
      "C:\\Links\\b",
    ]);
    expect(store.getLink(2)?.linkKind).toBe("SymbolicLink");
    expect(store.deleteLink(1)).toBe(true);
    expect(store.deleteLink(1)).toBe(false);
    store.close();

    const reopened = openDatabase(dbPath);
    expect(reopened.startupWarning).toBeUndefined();
    expect(reopened.store.listLinks().map((link) => link.id)).toEqual([2]);
    reopened.store.close();
  });

  it("target 唯一且大小写不敏感", () => {
    const { store } = openDatabase(join(makeTempDir(), "mkl.db"));
    store.insertLink(linkInput({ targetPath: "C:\\Links\\Same" }));
    expect(() => store.insertLink(linkInput({ targetPath: "c:\\links\\same" }))).toThrow(
      /已有记录/,
    );
    store.close();
  });

  it("合并导入：新增、更新、跳过、冲突与文件内重复", () => {
    const { store } = openDatabase(join(makeTempDir(), "mkl.db"));
    store.insertLink(linkInput({ targetPath: "C:\\Links\\existing" }));
    store.insertLink(linkInput({ targetPath: "C:\\Links\\meta" }));
    store.insertLink(linkInput({ targetPath: "C:\\Links\\empty", sourcePath: "" }));
    store.insertLink(linkInput({ targetPath: "C:\\Links\\conflict", sourcePath: "D:\\src\\one" }));

    const result = store.mergeLinks([
      linkInput({ targetPath: "C:\\Links\\new" }),
      linkInput({ targetPath: "c:\\links\\EXISTING", sourcePath: "d:/src/project/" }),
      linkInput({
        targetPath: "C:\\Links\\meta",
        type: "File",
        linkKind: "SymbolicLink",
        createTime: "2026-12-16 09:00:00",
      }),
      linkInput({ targetPath: "C:\\Links\\empty", sourcePath: "D:\\src\\filled" }),
      linkInput({ targetPath: "C:\\Links\\conflict", sourcePath: "D:\\src\\two" }),
      linkInput({ targetPath: "C:\\Links\\existing", sourcePath: "" }),
      linkInput({ targetPath: "C:\\Links\\dup" }),
      linkInput({ targetPath: "C:\\Links\\dup" }),
    ]);

    expect(result.added).toBe(2);
    expect(result.updated).toBe(2);
    expect(result.unchanged).toBe(3);
    expect(result.conflicts).toBe(1);
    expect(result.conflictDetails).toHaveLength(1);
    expect(result.conflictDetails[0]).toContain("C:\\Links\\conflict");
    expect(result.conflictDetails[0]).toContain("D:\\src\\one");
    expect(result.conflictDetails[0]).toContain("D:\\src\\two");

    const byTarget = new Map(store.listLinks().map((link) => [link.targetPath, link]));
    expect([...byTarget.keys()]).toEqual([
      "C:\\Links\\existing",
      "C:\\Links\\meta",
      "C:\\Links\\empty",
      "C:\\Links\\conflict",
      "C:\\Links\\new",
      "C:\\Links\\dup",
    ]);
    expect(byTarget.get("C:\\Links\\existing")?.sourcePath).toBe("D:\\src\\project");
    expect(byTarget.get("C:\\Links\\meta")).toMatchObject({
      sourcePath: "D:\\src\\project",
      type: "File",
      linkKind: "SymbolicLink",
      createTime: "2026-12-16 09:00:00",
    });
    expect(byTarget.get("C:\\Links\\empty")?.sourcePath).toBe("D:\\src\\filled");
    expect(byTarget.get("C:\\Links\\conflict")?.sourcePath).toBe("D:\\src\\one");
    store.close();
  });

  it("合并导入中途失败时整体回滚", () => {
    const { store } = openDatabase(join(makeTempDir(), "mkl.db"));
    const bad = {
      ...linkInput({ targetPath: "C:\\Links\\bad" }),
      type: "Bad",
    } as unknown as NewLinkInput;
    expect(() => store.mergeLinks([linkInput({ targetPath: "C:\\Links\\ok" }), bad])).toThrow();
    expect(store.listLinks()).toEqual([]);
    store.close();
  });

  it("编辑记录更新字段并保留创建时间，目标冲突时拒绝", () => {
    const { store } = openDatabase(join(makeTempDir(), "mkl.db"));
    const first = store.insertLink(linkInput({ targetPath: "C:\\Links\\a" }));
    store.insertLink(linkInput({ targetPath: "C:\\Links\\b" }));
    const updated = store.updateLink(first.id, {
      sourcePath: "D:\\src\\new",
      targetPath: "C:\\Links\\a2",
      type: "File",
      linkKind: "SymbolicLink",
    });
    expect(updated).toEqual({
      id: first.id,
      sourcePath: "D:\\src\\new",
      targetPath: "C:\\Links\\a2",
      type: "File",
      linkKind: "SymbolicLink",
      createTime: first.createTime,
    });
    expect(store.getLink(first.id)).toEqual(updated);
    expect(store.getLinkByTarget("c:\\links\\A2")?.id).toBe(first.id);
    expect(() =>
      store.updateLink(first.id, {
        sourcePath: "D:\\src\\new",
        targetPath: "c:\\links\\B",
        type: "Directory",
        linkKind: "Junction",
      }),
    ).toThrow(/已有记录/);
    expect(() =>
      store.updateLink(999, {
        sourcePath: "D:\\src\\new",
        targetPath: "C:\\Links\\x",
        type: "Directory",
        linkKind: "Junction",
      }),
    ).toThrow(/记录不存在/);
    store.close();
  });

  it("数据库损坏时备份为 .broken-* 并从空库启动", () => {
    const dir = makeTempDir();
    const dbPath = join(dir, "mkl.db");
    writeFileSync(dbPath, "not a sqlite database", "utf8");
    const opened = openDatabase(dbPath);
    expect(opened.startupWarning).toMatch(/数据库读取失败/);
    expect(opened.startupWarning).toMatch(/已备份到/);
    expect(existsSync(dbPath)).toBe(true);
    expect(opened.store.listLinks()).toEqual([]);
    opened.store.insertLink(linkInput({ targetPath: "C:\\Links\\after" }));
    expect(opened.store.listLinks()).toHaveLength(1);
    opened.store.close();
    expect(readdirSync(dir).some((name) => name.startsWith("mkl.db.broken-"))).toBe(true);
  });
});
