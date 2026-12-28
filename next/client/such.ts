import type { Such } from "../protocol/v1-first.ts";
import { language } from "./words.ts";

export const WORDS = {
  en: { later: "This goes on also once their files have changed.", other: "Something that only a newer Ovis can name", looks: "Look into files anywhere on this PC with commands, but none of keys", such: "Go on allowing such things in this conversation", files: "change files", inside: (folder: string, what: string) => `In ${folder} and below it: ${what}`, short: (what: string, folder: string) => `${what} · in ${folder}`, back: "Take back", all: "Take back all of it" },
  ja: { later: "ファイルの内容が変わったあとも許可は続きます。", other: "新しい Ovis だけが分かる操作", looks: "コマンドでこの PC のどこのファイルでも見る（鍵のある場所を除く）", such: "この会話ではこの種の操作を許可し続ける", files: "ファイルの変更", inside: (folder: string, what: string) => `${folder} とその下で: ${what}`, short: (what: string, folder: string) => `${what} · ${folder} の中`, back: "取り消す", all: "すべて取り消す" },
  zh: { later: "相关文件的内容更改后，仍会继续允许。", other: "只有较新的 Ovis 才认识的操作", looks: "用命令查看这台电脑上任何位置的文件（不含密钥所在位置）", such: "在此对话中继续允许这类操作", files: "修改文件", inside: (folder: string, what: string) => `在 ${folder} 及其子文件夹中：${what}`, short: (what: string, folder: string) => `${what} · 在 ${folder} 中`, back: "收回", all: "全部收回" },
  ko: { later: "파일 내용이 바뀐 뒤에도 계속 허용돼요.", other: "이 버전의 Ovis가 이름을 모르는 일", looks: "명령으로 이 PC의 파일 살펴보기, 어느 폴더든 (키가 있는 곳은 빼고)", such: "이 대화에서는 이런 일 계속 허용", files: "파일 고치기", inside: (folder: string, what: string) => `${folder} 폴더와 그 아래에서: ${what}`, short: (what: string, folder: string) => `${what} · ${folder} 폴더`, back: "거두기", all: "모두 거두기" },
}[language];

/** What a program is to do; a file that it runs is told by its place in the folder. */
function doesOf({ does = "", folder }: Such): string {
  // its place stands first, or right behind the program that runs it: no other word is one of a path
  const at = does.indexOf(`${folder}/`), before = does.slice(0, Math.max(at, 0));
  return at < 0 || !/^(?:[^\s"]+ )?"?$/.test(before) ? does : `${before}${/^"?$/.test(before) ? "./" : ""}${does.slice(at + folder.length + 1)}`;
}
/** What is allowed with these, each folder by itself, as a person reads it before they allow it. */
export function insideOf(all: readonly Such[]): string {
  const within = all.filter(({ of }) => of === "files" || of === "command"), folders = [...new Set(within.map(({ folder }) => folder))];
  return [...(["looks", "other"] as const).flatMap((kind) => all.some(({ of }) => of === kind) ? [WORDS[kind]] : []), ...folders.map((folder) => WORDS.inside(folder, within.filter((one) => one.folder === folder).map((one) => one.of === "files" ? WORDS.files : doesOf(one)).join(", "))), ...all.some(({ of }) => of === "command") ? [WORDS.later] : []].join("\n");
}
/** One of them in a line, which says first what it is. Of folders that are called the same so much of the way is told that one knows them apart. */
export function shortOf(one: Such, all: readonly Such[]): string {
  const { of, folder } = one;
  if (of === "looks" || of === "other") return WORDS[of];
  const names = folder.split("/").filter(Boolean), end = (n: number): string => names.slice(-n).join("/"), others = all.filter((other) => other.folder !== folder).map((other) => `/${other.folder}`);
  let n = 1;
  while (n < names.length && others.some((other) => other.endsWith(`/${end(n)}`))) n += 1;
  return WORDS.short(of === "files" ? WORDS.files : doesOf(one), end(n) || folder);
}
