import { language } from "./words.ts";

/** The words of the place where nothing is open. */
const en = {
  what: "What should it do?", hint: "It starts with what you write here. You can also leave it empty.", how: "Permissions and model",
  needsSignIn: (agent: string) => `${agent} needs you to sign in.`, onItsPage: (service: string) => `You do that on ${service}'s own page.`, signIn: "Sign in",
  none: "No agent on this PC yet", oneMore: "Install one, and it can start working right here.", whatItDoes: "Install opens a terminal on this PC and runs the maker's own install command in it.",
  installing: (agent: string) => `Installing ${agent}…`, soon: "Once it is there you can start right here.", others: (n: number) => n === 1 ? "1 other agent" : `${n} other agents`, onlyTerminal: "Just open a terminal",
};
export type BeginWords = typeof en;
const ko: BeginWords = {
  what: "무엇을 시킬까요?", hint: "적은 말로 바로 시작해요. 비워 두고 시작해도 돼요.", how: "권한·모델",
  needsSignIn: (agent) => `${agent} 로그인이 필요해요.`, onItsPage: (service) => `${service}의 로그인 페이지에서 해요.`, signIn: "로그인",
  none: "이 PC에 아직 에이전트가 없어요", oneMore: "하나를 설치하면 바로 여기서 일을 시킬 수 있어요.", whatItDoes: "설치를 누르면 이 PC에 터미널이 열리고, 만든 곳의 설치 명령이 실행돼요.",
  installing: (agent) => `${agent} 설치 중…`, soon: "끝나면 여기서 바로 시작할 수 있어요.", others: (n) => `다른 에이전트 ${n}개`, onlyTerminal: "터미널만 열기",
};
const ja: BeginWords = {
  what: "何を任せますか？", hint: "書いた内容ですぐに開始します。空のままでも開始できます。", how: "権限とモデル",
  needsSignIn: (agent) => `${agent} へのサインインが必要です。`, onItsPage: (service) => `${service} のサインインページで行います。`, signIn: "サインイン",
  none: "この PC にはまだエージェントがありません", oneMore: "1 つインストールすると、ここからすぐに仕事を任せられます。", whatItDoes: "「インストール」を押すと、この PC でターミナルが開き、提供元のインストールコマンドが実行されます。",
  installing: (agent) => `${agent} をインストール中…`, soon: "完了すると、ここからすぐに開始できます。", others: (n) => `ほかのエージェント ${n} 個`, onlyTerminal: "ターミナルだけを開く",
};
const zh: BeginWords = {
  what: "要让它做什么？", hint: "它会从你写的内容开始，也可以留空直接开始。", how: "权限与模型",
  needsSignIn: (agent) => `${agent} 需要登录。`, onItsPage: (service) => `在 ${service} 的登录页面上完成。`, signIn: "登录",
  none: "此电脑上还没有 Agent", oneMore: "安装一个，就可以直接在这里给它任务。", whatItDoes: "点击“安装”后，此电脑会打开一个终端，并在其中运行官方的安装命令。",
  installing: (agent) => `正在安装 ${agent}…`, soon: "安装完成后，可以直接在这里开始。", others: (n) => `其他 ${n} 个 Agent`, onlyTerminal: "只打开终端",
};
export const beginWords: BeginWords = language === "ko" ? ko : language === "ja" ? ja : language === "zh" ? zh : en;
