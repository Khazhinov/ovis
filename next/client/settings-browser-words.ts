import { language } from "./words.ts";

const en = {
  title: "Ovis browser",
  about: "The browser windows and sign-ins that you use on the PC yourself are not used. Web pages that you or your agents open in Ovis open apart from them, in the browser that you choose here.",
  signIns: "Each browser keeps sign-ins of its own. In another one you sign in to sites again. When you change back, the earlier sign-ins are still there. Open pages are not closed: from the next one on, pages open in the browser you chose.",
  automatic: (name: string) => `Automatic (${name})`, thisPc: "This PC", asks: "Looking for browsers…", unread: "This PC's browsers could not be read.", retry: "Retry", unsaved: "Could not change it. Try again.",
  none: "Chrome, Edge, Brave or Chromium has to be installed on this PC.", older: "Update Ovis on this PC to choose its browser.",
  fixed: (path: string) => `OVIS_CHROME_PATH on this PC names it: ${path}`, gone: (gone: string, opens: string) => `${gone} is not installed any more, so pages open in ${opens}.`,
  stay: (pages: number, name: string) => pages === 1 ? `One open page stays in ${name}.` : `${pages} open pages stay in ${name}.`,
};
type Words = typeof en;

const ko: Words = {
  title: "Ovis 브라우저",
  about: "내가 PC에서 쓰는 브라우저 창과 로그인은 사용하지 않습니다. 나와 에이전트가 Ovis에서 여는 웹 페이지는 여기서 고른 브라우저에서 따로 열립니다.",
  signIns: "로그인은 브라우저마다 따로 남습니다. 바꾸면 사이트에 다시 로그인해야 하고, 되돌리면 전에 한 로그인이 그대로 있습니다. 열려 있는 페이지는 닫히지 않고, 다음 페이지부터 고른 브라우저에서 열립니다.",
  automatic: (name) => `자동 (${name})`, thisPc: "이 PC", asks: "브라우저를 찾는 중…", unread: "이 PC의 브라우저를 읽지 못했습니다.", retry: "다시 시도", unsaved: "바꾸지 못했습니다. 다시 시도하세요.",
  none: "이 PC에 Chrome, Edge, Brave, Chromium 중 하나를 설치해야 합니다.", older: "이 PC의 Ovis를 업데이트하면 고를 수 있습니다.",
  fixed: (path) => `이 PC의 OVIS_CHROME_PATH로 정해져 있습니다: ${path}`, gone: (gone, opens) => `${gone} 브라우저가 없어져서 ${opens}에서 엽니다.`,
  stay: (pages, name) => `열려 있는 페이지 ${pages}개는 ${name}에 그대로 있습니다.`,
};

const ja: Words = {
  title: "Ovis ブラウザー",
  about: "PC で自分が使っているブラウザーのウィンドウやサインインは使いません。自分やエージェントが Ovis で開くウェブページは、ここで選んだブラウザーで別に開きます。",
  signIns: "サインインはブラウザーごとに別々に残ります。変えるとサイトにもう一度サインインが必要になり、戻すと前のサインインがそのまま残っています。開いているページは閉じず、次のページから選んだブラウザーで開きます。",
  automatic: (name) => `自動 (${name})`, thisPc: "この PC", asks: "ブラウザーを探しています…", unread: "この PC のブラウザーを読み取れませんでした。", retry: "再試行", unsaved: "変更できませんでした。もう一度お試しください。",
  none: "この PC に Chrome、Edge、Brave、Chromium のいずれかをインストールする必要があります。", older: "この PC の Ovis を更新すると選べます。",
  fixed: (path) => `この PC の OVIS_CHROME_PATH で決まっています: ${path}`, gone: (gone, opens) => `${gone} がなくなったため、${opens} で開きます。`,
  stay: (pages, name) => `開いているページ ${pages} 件は ${name} のままです。`,
};

const zh: Words = {
  title: "Ovis 浏览器",
  about: "不会使用你自己在电脑上的浏览器窗口和登录。你和 Agent 在 Ovis 中打开的网页，会在这里选择的浏览器中单独打开。",
  signIns: "每个浏览器各自保留登录状态。换一个后，需要重新登录网站；换回来时，之前的登录还在。已打开的页面不会关闭，从下一个页面起在所选的浏览器中打开。",
  automatic: (name) => `自动 (${name})`, thisPc: "这台电脑", asks: "正在查找浏览器…", unread: "无法读取这台电脑的浏览器。", retry: "重试", unsaved: "无法更改。请重试。",
  none: "这台电脑需要安装 Chrome、Edge、Brave 或 Chromium 之一。", older: "更新这台电脑上的 Ovis 后即可选择。",
  fixed: (path) => `由这台电脑的 OVIS_CHROME_PATH 指定：${path}`, gone: (gone, opens) => `${gone} 已经不在了，所以改用 ${opens} 打开。`,
  stay: (pages, name) => `已打开的 ${pages} 个页面仍在 ${name} 中。`,
};

export const bw = language === "ko" ? ko : language === "ja" ? ja : language === "zh" ? zh : en;
