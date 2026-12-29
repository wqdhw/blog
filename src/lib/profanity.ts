/**
 * 留言敏感词过滤：命中脏话的字自动替换成 ＊，其余内容正常发布。
 * 匹配能容忍字与字之间的标点/空格/零宽字符，以及全角字母数字变体，
 * 「傻。逼」「傻ｂ」「n m s l」这类写法也能抓到。
 */

// 脏话与侮辱性词汇（含常见变体写法）
const WORDS = [
  "傻逼",
  "煞笔",
  "沙比",
  "傻b",
  "傻比",
  "蠢逼",
  "二逼",
  "装逼",
  "逼脸",
  "贱逼",
  "烂逼",
  "苦逼",
  "妈逼",
  "狗逼",
  "弱智",
  "低能",
  "脑残",
  "脑瘫",
  "蠢货",
  "蠢猪",
  "废物",
  "废柴",
  "混蛋",
  "混账",
  "王八蛋",
  "王八羔子",
  "婊子",
  "贱人",
  "贱货",
  "骚货",
  "母狗",
  "狗东西",
  "狗崽子",
  "狗娘养的",
  "臭不要脸",
  "滚蛋吧",
  "去死吧",
  "该死的",
  "妈的",
  "他妈",
  "你妈",
  "尼玛",
  "你大爷",
  "操你",
  "草你",
  "肏你",
  "草泥马",
  "卧槽你",
  "我操你",
  "特么的",
  "tmd",
  "nmsl",
  "wcnm",
  "fuck",
  "fuck you",
  "shit",
  "bitch",
  "asshole",
];

/** 半角字母数字的全角形态（用于匹配变体）。 */
function fullwidthOf(ch: string): string | null {
  const code = ch.charCodeAt(0);
  return code >= 0x21 && code <= 0x7e ? String.fromCharCode(code + 0xfee0) : null;
}

function charPattern(ch: string): string {
  const esc = ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const fw = fullwidthOf(ch.toLowerCase());
  return fw ? `[${esc}${fw}]` : esc;
}

// 每个词生成「字与字之间允许最多 3 个杂字符」的正则，直接在原文上打码，保住排版
const MASKED: RegExp[] = WORDS.map((word) =>
  new RegExp(
    word
      .split("")
      .map(charPattern)
      .join("[^\\p{L}\\p{N}]{0,3}"),
    "giu",
  ),
);

/**
 * 过滤脏话：命中的词按字符替换成全角 ＊。
 * 返回打码后的文本；hit = 是否有替换发生。
 */
export function maskProfanity(input: string): { text: string; hit: boolean } {
  if (!input) return { text: input, hit: false };
  let text = input;
  let hit = false;
  for (const regex of MASKED) {
    regex.lastIndex = 0;
    text = text.replace(regex, (match) => {
      hit = true;
      return "＊".repeat([...match].length);
    });
  }
  return { text, hit };
}
