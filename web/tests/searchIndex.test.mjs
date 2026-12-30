import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { match as pinyinMatch } from 'pinyin-pro';
import { createServer } from 'vite';

import {
  buildShortcutSearchEntry,
  buildShortcutSearchIndex,
  indexedShortcutMatchesQuery,
  preloadPinyin,
  prepareSearchQuery,
  shortcutMatchesQuery,
  textMatchesQuery,
} from '../src/utils/matchText.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const seedPath = path.resolve(webRoot, '../internal/seed/seed.json');
const seedData = JSON.parse(readFileSync(seedPath, 'utf8'));

let vite;
let buildCommandSections;
let SearchBar;
let CommandPalette;

before(async () => {
  vite = await createServer({
    root: webRoot,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  const [matchTextMod, commandItemsMod, searchBarMod, commandPaletteMod] = await Promise.all([
    vite.ssrLoadModule('/src/utils/matchText.js'),
    vite.ssrLoadModule('/src/utils/commandItems.js'),
    vite.ssrLoadModule('/src/components/SearchBar.jsx'),
    vite.ssrLoadModule('/src/components/CommandPalette.jsx'),
  ]);
  await Promise.all([preloadPinyin(), matchTextMod.preloadPinyin()]);
  buildCommandSections = commandItemsMod.buildCommandSections;
  SearchBar = searchBarMod.default;
  CommandPalette = commandPaletteMod.default;
});

after(async () => {
  await vite?.close();
});

/** Exact pre-optimization reference implementation using raw pinyinMatch + new URL. */
function referenceTextMatchesQuery(text, query) {
  const q = String(query ?? '').trim();
  if (!q) return true;
  const t = String(text ?? '');
  if (!t) return false;
  if (t.toLowerCase().includes(q.toLowerCase())) return true;
  try {
    return pinyinMatch(t, q) != null;
  } catch {
    return false;
  }
}

function referenceShortcutMatchesQuery(shortcut, query) {
  const q = String(query ?? '').trim();
  if (!q) return true;
  if (!shortcut) return false;
  if (referenceTextMatchesQuery(shortcut.name, q)) return true;
  if (shortcut.letter && referenceTextMatchesQuery(String(shortcut.letter), q)) return true;
  const url = String(shortcut.url || '');
  if (url) {
    if (url.toLowerCase().includes(q.toLowerCase())) return true;
    try {
      const host = new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
      if (referenceTextMatchesQuery(host, q)) return true;
    } catch {
      /* ignore invalid url */
    }
  }
  return false;
}

test('parity across all 29 seed shortcuts and diverse query patterns', () => {
  const shortcuts = seedData.shortcuts;
  assert.equal(shortcuts.length, 29, 'expected 29 seed shortcuts');

  const index = buildShortcutSearchIndex(shortcuts);
  assert.equal(index.length, shortcuts.length);

  const queries = [
    '',
    '   ',
    'w',
    'wa',
    'wan',
    'wang',
    'wangy',
    'wangyi',
    'wang yi',
    'wy',
    'wyy',
    'wyyue',
    'wyyl',
    'b',
    'bi',
    'bili',
    'blbl',
    'b l b l',
    '哔',
    '哔l',
    'zh',
    'zhihu',
    '知',
    '知h',
    'gh',
    'g h',
    'gtb',
    'github',
    'GITHUB',
    'git',
    'hub',
    'com',
    'www',
    'figma',
    'fgm',
    'vue',
    'react',
    'baidu',
    'bd',
    'douban',
    'db',
    'weibo',
    'wb',
    'taobao',
    'tb',
    'jd',
    'jingdong',
    'youku',
    'yk',
    'qq',
    'openai',
    'gpt',
    'chatgpt',
    'mdn',
    'npm',
    'docker',
    'zzzzzzzz',
    '不存在的站点',
    'a'.repeat(35),
  ];

  const mismatches = [];
  for (const q of queries) {
    const prepared = prepareSearchQuery(q);
    for (let i = 0; i < shortcuts.length; i++) {
      const s = shortcuts[i];
      const expectedRef = referenceShortcutMatchesQuery(s, q);
      const actualLegacy = shortcutMatchesQuery(s, q);
      const actualIndexed = indexedShortcutMatchesQuery(index[i], prepared);
      const actualIndexedRaw = indexedShortcutMatchesQuery(index[i], q);

      if (
        expectedRef !== actualLegacy ||
        expectedRef !== actualIndexed ||
        expectedRef !== actualIndexedRaw
      ) {
        mismatches.push({
          id: s.id,
          name: s.name,
          url: s.url,
          query: q,
          expectedRef,
          actualLegacy,
          actualIndexed,
          actualIndexedRaw,
        });
      }
    }
  }

  assert.deepEqual(mismatches, []);
});

test('parity on CJK polyphones, mixed prefixes, invalid URLs, letter fields, and ASCII subsequences', () => {
  const edgeShortcuts = [
    { id: 101, name: '重庆银行', url: 'https://www.cqcbank.com', letter: '重' },
    { id: 102, name: '网易云音乐', url: 'https://music.163.com', letter: '乐' },
    { id: 103, name: '绿色环保', url: 'not a valid url at all', letter: 'L' },
    { id: 104, name: 'GitHub', url: 'http://[invalid-url', letter: 'GH' },
    { id: 105, name: 'Vue.js 文档', url: '', letter: '' },
    { id: 106, name: '〇一二三', url: 'example.org/path?a=1', letter: '0' },
    { id: 107, name: '🚀Rocket Chat', url: 'https://rocket.chat', letter: '🚀' },
    { id: 108, name: '', url: 'https://news.ycombinator.com', letter: 'HN' },
    { id: 109, name: '长长长长长长长长长长长长长长长长', url: 'https://chang.test' },
  ];

  const queries = [
    'chongqing',
    'zhongqing',
    'yinhang',
    'yinxing',
    'cqyh',
    'zqyx',
    'chongqy',
    'zhongqx',
    'wangyiyun',
    'yinyue',
    'yinle',
    'wyyyl',
    'wyyue',
    'le',
    'yue',
    'lvse',
    'lüse',
    'luse',
    'lshb',
    'gh',
    'g h',
    'gtb',
    'vwd',
    'vuewd',
    'v.w',
    'ling',
    'lyes',
    'rkt',
    '🚀r',
    '🚀c',
    'ycm',
    'hn',
    'chang'.repeat(8),
    'invalid',
    'not a valid',
    'cqcb',
  ];

  const index = buildShortcutSearchIndex(edgeShortcuts);
  const mismatches = [];

  for (const q of queries) {
    const prepared = prepareSearchQuery(q);
    for (let i = 0; i < edgeShortcuts.length; i++) {
      const s = edgeShortcuts[i];
      const expectedRef = referenceShortcutMatchesQuery(s, q);
      const actualLegacy = shortcutMatchesQuery(s, q);
      const actualIndexed = indexedShortcutMatchesQuery(index[i], prepared);

      if (expectedRef !== actualLegacy || expectedRef !== actualIndexed) {
        mismatches.push({
          id: s.id,
          name: s.name,
          query: q,
          expectedRef,
          actualLegacy,
          actualIndexed,
        });
      }
    }
  }

  assert.deepEqual(mismatches, []);
  assert.equal(textMatchesQuery('GitHub', 'gh'), true);
  assert.equal(textMatchesQuery('GitHub', 'g h'), true);
  assert.equal(textMatchesQuery('绿色', 'lvse'), false);
  assert.equal(textMatchesQuery('绿色', 'lüse'), true);
  assert.equal(textMatchesQuery('绿色', 'luse'), true);
  assert.equal(indexedShortcutMatchesQuery(buildShortcutSearchEntry(null), 'a'), false);
  assert.equal(indexedShortcutMatchesQuery(buildShortcutSearchEntry(null), ''), true);
});

test('buildCommandSections produces identical output with and without shortcutIndex', () => {
  const shortcuts = seedData.shortcuts;
  const categories = seedData.categories;
  const shortcutIndex = buildShortcutSearchIndex(shortcuts);
  const settings = { searchEngine: 'google' };

  for (const query of ['', 'wangyi', 'gh', 'bili', 'https://example.com', 'shezhi']) {
    for (const isAdmin of [false, true]) {
      const withoutIndex = buildCommandSections({
        query,
        shortcuts,
        categories,
        settings,
        isAdmin,
        isEditing: false,
      });
      const withIndex = buildCommandSections({
        query,
        shortcuts,
        shortcutIndex,
        categories,
        settings,
        isAdmin,
        isEditing: false,
      });
      assert.deepEqual(withIndex, withoutIndex);
    }
  }
});

test('SearchBar avoids duplicate filtering and closed CommandPalette skips buildCommandSections', () => {
  const shortcuts = seedData.shortcuts;
  const categories = seedData.categories;
  const shortcutIndex = buildShortcutSearchIndex(shortcuts);

  // 1) SearchBar with matchingShortcuts passed from App should NOT iterate raw shortcuts
  let rawShortcutReads = 0;
  const trackedShortcuts = new Proxy(shortcuts, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        rawShortcutReads += 1;
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const filteredForWangyi = shortcuts.filter((s) => shortcutMatchesQuery(s, 'wangyi'));
  const searchBarHtml = renderToStaticMarkup(
    React.createElement(SearchBar, {
      currentEngineId: 'google',
      onChangeEngine: () => {},
      showSuggestionsSetting: true,
      query: 'wangyi',
      onChangeQuery: () => {},
      shortcuts: trackedShortcuts,
      matchingShortcuts: filteredForWangyi,
      activeCategoryId: 'all',
      onOpenCommand: () => {},
      onOpenShortcut: () => {},
    })
  );
  assert.ok(searchBarHtml.includes('search-bar-wrapper'));
  assert.equal(
    rawShortcutReads,
    0,
    'SearchBar must not scan shortcuts when matchingShortcuts is provided'
  );

  // 2) Closed CommandPalette (open=false) must NOT scan shortcuts, categories, or shortcutIndex
  let closedShortcutReads = 0;
  let closedCategoryReads = 0;
  let closedIndexReads = 0;
  const trackedClosedShortcuts = new Proxy(shortcuts, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) closedShortcutReads += 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const trackedClosedCategories = new Proxy(categories, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) closedCategoryReads += 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const trackedClosedIndex = new Proxy(shortcutIndex, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) closedIndexReads += 1;
      return Reflect.get(target, prop, receiver);
    },
  });

  const closedHtml = renderToStaticMarkup(
    React.createElement(CommandPalette, {
      open: false,
      onClose: () => {},
      shortcuts: trackedClosedShortcuts,
      shortcutIndex: trackedClosedIndex,
      categories: trackedClosedCategories,
      settings: { searchEngine: 'google' },
      isAdmin: true,
      isEditing: false,
    })
  );
  assert.equal(closedHtml, '');
  assert.equal(closedShortcutReads, 0, 'closed CommandPalette must not read shortcuts');
  assert.equal(closedCategoryReads, 0, 'closed CommandPalette must not read categories');
  assert.equal(closedIndexReads, 0, 'closed CommandPalette must not read shortcutIndex');
});
