const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseBookText, readingBlocks } = require("../src/lib/bookText.ts");

test("cleans up TXT formatting and keeps Chinese indentation and opening pages", () => {
  const source = "\uFEFF\r\n书名  \r\n\r\n　第一章 初见　\r\n　　窗外下雨了。\t\r\n \r\n\r\n\r\n夜深了。\r第２章 天亮\r晨光。\r";
  assert.deepEqual(parseBookText(source), [
    { title: null, text: "书名" },
    { title: "第一章 初见", text: "　　窗外下雨了。\n\n夜深了。" },
    { title: "第２章 天亮", text: "晨光。" }
  ]);
});

test("finds traditional Chinese, numbered, spelled-out and Roman numeral headings", () => {
  const headings = [
    "序章", "第十二回　山路", "第 3 節", "後記", "Prologue",
    "CHAPTER IV", "Chapter 2: The Letter", "Chapter One", "Epilogue"
  ];
  const source = headings.map((title) => title + "\nBody.").join("\n\n");
  assert.deepEqual(parseBookText(source), headings.map((title) => ({ title, text: "Body." })));
});

test("does not split ordinary sentences, or lose the first or last line", () => {
  const source = "First line\nChapter 1 is my favourite.\n这是第一章的故事。\nLast line";
  assert.deepEqual(parseBookText(source), [{ title: null, text: source }]);
  assert.deepEqual(parseBookText("\n\t  \u200b\n"), []);
});

test("preserves adjacent and repeated headings", () => {
  assert.deepEqual(parseBookText("Part I\nChapter 1\nA\nChapter 1\nB\nChapter 2"), [
    { title: "Part I", text: "" },
    { title: "Chapter 1", text: "A" },
    { title: "Chapter 1", text: "B" },
    { title: "Chapter 2", text: "" }
  ]);
});

test("bounds long text views without splitting surrogate pairs", () => {
  const text = "文".repeat(1999) + "\u{20000}" + "a".repeat(100000);
  const blocks = readingBlocks(text);
  assert.equal(blocks.join(""), text);
  for (const part of blocks) {
    assert.ok(part.length <= 2000);
    assert.doesNotMatch(part, /[\uD800-\uDBFF]$/);
  }
});

test("prefers paragraph boundaries for the reading view", () => {
  const first = "x".repeat(1500);
  const second = "y".repeat(1200);
  assert.deepEqual(readingBlocks(first + "\n" + second), [first, second]);
});
