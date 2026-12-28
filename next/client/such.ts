import type { Such } from "../protocol/v1-first.ts";
import { language } from "./words.ts";

export const WORDS = {
  en: { such: "Go on allowing such things in this conversation", files: "change files", inside: (folder: string, what: string) => `In ${folder} and below it: ${what}`, back: "Take back", all: "Take back all of it" },
  ja: { such: "この会話ではこの種の操作を許可し続ける", files: "ファイルの変更", inside: (folder: string, what: string) => `${folder} とその下で: ${what}`, back: "取り消す", all: "すべて取り消す" },
  zh: { such: "在此对话中继续允许这类操作", files: "修改文件", inside: (folder: string, what: string) => `在 ${folder} 及其子文件夹中：${what}`, back: "收回", all: "全部收回" },
  ko: { such: "이 대화에서는 이런 일 계속 허용", files: "파일 고치기", inside: (folder: string, what: string) => `${folder} 폴더와 그 아래에서: ${what}`, back: "거두기", all: "모두 거두기" },
}[language];

/** What is allowed with these, each folder by itself, as a person reads it before they allow it. */
export const insideOf = (all: readonly Such[]): string => [...new Set(all.map(({ folder }) => folder))].map((folder) => WORDS.inside(folder, all.filter((one) => one.folder === folder).map(({ of, does }) => of === "files" ? WORDS.files : does ?? "").join(", "))).join("\n");
