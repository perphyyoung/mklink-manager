import { describe, expect, it } from "vitest";
import { dataDirArg, dataDirFromArgs, quoteArg } from "./launch-args";

describe("quoteArg", () => {
  it("无空白不加引号，含空白加引号并处理尾部反斜杠", () => {
    expect(quoteArg("")).toBe('""');
    expect(quoteArg("D:\\py-code\\mkl-data")).toBe("D:\\py-code\\mkl-data");
    expect(quoteArg("D:\\py code\\mkl-data")).toBe('"D:\\py code\\mkl-data"');
    expect(quoteArg("D:\\my dir\\")).toBe('"D:\\my dir\\\\"');
    expect(quoteArg('D:\\a"b')).toBe('"D:\\a\\"b"');
  });
});

describe("dataDirFromArgs", () => {
  it("只接受盘符绝对路径与 UNC", () => {
    expect(dataDirFromArgs(["--mkl-data-dir=D:\\py-code\\mkl-data"])).toBe("D:\\py-code\\mkl-data");
    expect(
      dataDirFromArgs(["--mkl-data-dir=C:\\Users\\py\\AppData\\Roaming\\mklink-manager"]),
    ).toBe("C:\\Users\\py\\AppData\\Roaming\\mklink-manager");
    expect(dataDirFromArgs(["--mkl-data-dir=\\\\server\\share\\data"])).toBe(
      "\\\\server\\share\\data",
    );
    expect(dataDirFromArgs(["--mkl-data-dir=relative\\data"])).toBeUndefined();
    expect(dataDirFromArgs(["--mkl-data-dir="])).toBeUndefined();
    expect(dataDirFromArgs(["--other=1"])).toBeUndefined();
  });
});

describe("flag 拼接", () => {
  it("数据目录含空格时参数整体仍可被解析回原值", () => {
    const arg = dataDirArg("D:\\my data\\mkl-data");
    expect(arg).toBe('--mkl-data-dir="D:\\my data\\mkl-data"');
    /* Windows 命令行解析后引号已去掉，process.argv 里的值不再带引号 */
    expect(dataDirFromArgs(["--mkl-data-dir=D:\\my data\\mkl-data"])).toBe("D:\\my data\\mkl-data");
  });
});
