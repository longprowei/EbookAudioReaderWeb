export type BookChapter = {
  // An unheaded book or text before the first heading has no invented title.
  title: string | null;
  text: string;
};

const chineseChapter = /^第\s*[零〇一二三四五六七八九十百千万萬两兩廿卅壹贰貳叁參肆伍陆陸柒捌玖拾佰仟\d０-９]+\s*[章节節回卷部篇集]/;
const englishChapter = /^(?:chapter|part|book|volume)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)(?=$|[\s.:：—–-])/i;
const namedChapter = /^(?:序|序章|序言|前言|引子|楔子|尾声|尾聲|后记|後記|终章|終章|prologue|epilogue|preface)(?:$|[\s:：—–-])/i;

export function isHeading(line: string) {
  if (line.length > 100 || /[。！？.!?]["'”’」』]?$/.test(line)) {
    return false;
  }

  return chineseChapter.test(line) || englishChapter.test(line) || namedChapter.test(line);
}

export function parseBookText(source: string): BookChapter[] {
  const text = source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?|\u2028|\u2029/g, "\n")
    .replace(/[\u0000\u200B]/g, "")
    .replace(/^.+$/gm, (line) => line.trimEnd())
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");

  if (!text.trim()) {
    return [];
  }

  const chapters: BookChapter[] = [];
  let title: string | null = null;
  let start = 0;

  // Slice only at headings so a whole novel needn't become an array of lines.
  const lines = /^.+$/gm;
  let match: RegExpExecArray | null;
  while ((match = lines.exec(text)) !== null) {
    const heading = match[0].trim();
    if (!isHeading(heading)) {
      continue;
    }

    const body = text.slice(start, match.index).replace(/\n+$/, "");
    if (title !== null || body) {
      chapters.push({ title, text: body });
    }
    title = heading;
    start = match.index + match[0].length;
    while (text[start] === "\n") {
      start++;
    }
  }
  chapters.push({ title, text: text.slice(start) });
  return chapters;
}

// Bound the size of reading blocks even in books without headings.
export function readingBlocks(text: string): string[] {
  const blocks: string[] = [];
  const limit = 2000;
  let start = 0;
  while (text.length - start > limit) {
    const midpoint = start + limit / 2;
    const lineBreak = text.slice(midpoint, start + limit + 1).lastIndexOf("\n");
    let end = midpoint + lineBreak;
    if (lineBreak < 0) {
      end = start + limit;
      if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    blocks.push(text.slice(start, end));
    start = text[end] === "\n" ? end + 1 : end;
  }
  if (start < text.length) blocks.push(text.slice(start));
  return blocks;
}
