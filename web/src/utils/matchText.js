let pinyinMatchFn = null;
let pinyinFn = null;
let pinyinLoadPromise = null;
const readyListeners = new Set();

/** 拼音匹配模块是否已就绪 */
export function isPinyinReady() {
  return pinyinMatchFn != null && pinyinFn != null;
}

/** 订阅拼音匹配模块加载完成通知 */
export function subscribePinyinReady(listener) {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

/** 按需动态加载 pinyin-pro，加载完成后缓存并通知订阅视图刷新 */
export function preloadPinyin() {
  if (pinyinMatchFn && pinyinFn) return Promise.resolve(pinyinMatchFn);
  if (pinyinLoadPromise) return pinyinLoadPromise;

  pinyinLoadPromise = import('pinyin-pro')
    .then((mod) => {
      pinyinMatchFn = mod.match;
      pinyinFn = mod.pinyin;
      for (const listener of readyListeners) {
        try {
          listener();
        } catch {
          /* ignore listener errors */
        }
      }
      return pinyinMatchFn;
    })
    .catch(() => {
      pinyinLoadPromise = null;
      return null;
    });

  return pinyinLoadPromise;
}

/** Characters that pinyin-pro can convert to pinyin syllables (CJK ideographs + 〇). */
const CJK_RE = /[\u3007\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]|[\ud840-\ud87f][\udc00-\udfff]/;
const HAS_SURROGATE_RE = /[\ud800-\udfff]/;
const MAX_PINYIN_LENGTH = 6;
const MAX_BITMASK_QUERY_LENGTH = 31;

/** Cache single-character polyphone syllable arrays across index builds. */
const charPinyinCache = new Map();

function getCharSyllables(ch) {
  let cached = charPinyinCache.get(ch);
  if (cached !== undefined) return cached;
  const syllables = pinyinFn(ch, {
    type: 'array',
    toneType: 'none',
    multiple: true,
  });
  cached = Array.isArray(syllables) && syllables.length ? syllables : [ch];
  charPinyinCache.set(ch, cached);
  return cached;
}

function parseHostname(url) {
  if (!url) return '';
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
  } catch {
    return '';
  }
}

function isSubsequence(text, pattern, hasSurrogate) {
  if (!pattern) return true;
  if (!text) return false;
  if (hasSurrogate) {
    const textChars = Array.from(text);
    const patChars = Array.from(pattern);
    let p = 0;
    for (let i = 0; i < textChars.length && p < patChars.length; i++) {
      if (textChars[i] === patChars[p]) p++;
    }
    return p === patChars.length;
  }
  const patLen = pattern.length;
  let p = 0;
  let targetCode = pattern.charCodeAt(0);
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === targetCode) {
      p++;
      if (p === patLen) return true;
      targetCode = pattern.charCodeAt(p);
    }
  }
  return false;
}

function startsWithSlice(str, target, offset) {
  const rem = target.length - offset;
  if (str.length < rem) return false;
  for (let i = 0; i < rem; i++) {
    if (str.charCodeAt(i) !== target.charCodeAt(offset + i)) return false;
  }
  return true;
}

/**
 * Prepare a search query once per keystroke so per-shortcut matching avoids
 * repeated trimming, lowercasing, and whitespace stripping.
 */
export function prepareSearchQuery(query) {
  const raw = String(query ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const noSpace = lower.replace(/\s/g, '');
  return {
    raw,
    lower,
    noSpace,
    hasSurrogate: HAS_SURROGATE_RE.test(noSpace),
  };
}

function buildTextSearchField(rawText) {
  const text = String(rawText ?? '');
  if (!text) {
    return { text: '', lower: '', hasCjk: false, chars: null, syllables: null };
  }
  const lower = text.toLowerCase();
  const hasCjk = CJK_RE.test(lower);
  if (!hasCjk) {
    return { text, lower, hasCjk: false, chars: null, syllables: null };
  }
  const chars = Array.from(lower);
  if (!pinyinFn) {
    return { text, lower, hasCjk: true, chars, syllables: null };
  }
  const syllables = new Array(chars.length);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    syllables[i] = CJK_RE.test(ch) ? getCharSyllables(ch) : null;
  }
  return { text, lower, hasCjk: true, chars, syllables };
}

function matchCjkField(field, prepared) {
  const q = prepared.noSpace;
  const qLen = q.length;
  if (!qLen) return true;

  if (!pinyinMatchFn || !pinyinFn) {
    preloadPinyin();
    return false;
  }

  if (qLen > MAX_BITMASK_QUERY_LENGTH || prepared.hasSurrogate) {
    try {
      return pinyinMatchFn(field.text, prepared.raw) != null;
    } catch {
      return false;
    }
  }

  const { chars } = field;
  let { syllables } = field;
  if (!syllables) {
    syllables = new Array(chars.length);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      syllables[i] = CJK_RE.test(ch) ? getCharSyllables(ch) : null;
    }
    field.syllables = syllables;
  }
  let mask = 1; // bit k indicates q[0..k) has been matched

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const chCode = ch.length === 1 ? ch.charCodeAt(0) : -1;
    const muls = syllables[i];
    let nextMask = mask;

    for (let k = 0; k < qLen; k++) {
      if ((mask & (1 << k)) === 0) continue;

      const qCode = q.charCodeAt(k);
      if (chCode === qCode) {
        if (k + 1 === qLen) return true;
        nextMask |= 1 << (k + 1);
      }

      if (muls !== null) {
        const remLen = qLen - k;
        const canBeLast = remLen <= MAX_PINYIN_LENGTH + 1;
        for (let m = 0; m < muls.length; m++) {
          const py = muls[m];
          if (canBeLast && startsWithSlice(py, q, k)) {
            return true;
          }
          if (py.charCodeAt(0) === qCode) {
            nextMask |= 1 << (k + 1);
          }
          const pyLen = py.length;
          if (pyLen <= remLen && q.startsWith(py, k)) {
            if (k + pyLen === qLen) return true;
            nextMask |= 1 << (k + pyLen);
          }
        }
      }
    }

    mask = nextMask;
  }

  return false;
}

function matchIndexedTextField(field, prepared) {
  if (!prepared) return true;
  if (!field || !field.text) return false;
  if (field.lower.includes(prepared.lower)) return true;
  if (!field.hasCjk) {
    return isSubsequence(field.lower, prepared.noSpace, prepared.hasSurrogate);
  }
  return matchCjkField(field, prepared);
}

/** Precompute normalized fields, hostname, and pinyin syllables for one shortcut. */
export function buildShortcutSearchEntry(shortcut) {
  if (!shortcut) {
    return {
      shortcut,
      name: buildTextSearchField(''),
      letter: null,
      urlLower: '',
      hostname: null,
    };
  }
  const url = String(shortcut.url || '');
  const host = url ? parseHostname(url) : '';
  return {
    shortcut,
    name: buildTextSearchField(shortcut.name),
    letter: shortcut.letter ? buildTextSearchField(String(shortcut.letter)) : null,
    urlLower: url ? url.toLowerCase() : '',
    hostname: host ? buildTextSearchField(host) : null,
  };
}

/** Precompute search index entries for a list of shortcuts. */
export function buildShortcutSearchIndex(shortcuts) {
  if (!Array.isArray(shortcuts) || shortcuts.length === 0) return [];
  const index = new Array(shortcuts.length);
  for (let i = 0; i < shortcuts.length; i++) {
    index[i] = buildShortcutSearchEntry(shortcuts[i]);
  }
  return index;
}

/** Match a precomputed shortcut index entry against a raw or prepared query. */
export function indexedShortcutMatchesQuery(entry, queryOrPrepared) {
  const prepared =
    queryOrPrepared && typeof queryOrPrepared === 'object' && 'noSpace' in queryOrPrepared
      ? queryOrPrepared
      : prepareSearchQuery(queryOrPrepared);
  if (!prepared) return true;
  if (!entry || !entry.shortcut) return false;

  if (matchIndexedTextField(entry.name, prepared)) return true;
  if (entry.letter && matchIndexedTextField(entry.letter, prepared)) return true;
  if (entry.urlLower) {
    if (entry.urlLower.includes(prepared.lower)) return true;
    if (entry.hostname && matchIndexedTextField(entry.hostname, prepared)) return true;
  }
  return false;
}

/**
 * 文本是否命中搜索词：原文包含、全拼、拼音首字母（pinyin-pro）。
 * 例：「知乎」可匹配 zhihu / zh / 知；「哔哩哔哩」可匹配 blbl / bili。
 * 保持同步调用；若拼音模块尚未加载，会在后台触发加载并在就绪后通知视图重算。
 */
export function textMatchesQuery(text, query) {
  const prepared = prepareSearchQuery(query);
  if (!prepared) return true;
  const t = String(text ?? '');
  if (!t) return false;

  const lower = t.toLowerCase();
  if (lower.includes(prepared.lower)) return true;

  if (!CJK_RE.test(lower)) {
    return isSubsequence(lower, prepared.noSpace, prepared.hasSurrogate);
  }

  if (!pinyinMatchFn) {
    preloadPinyin();
    return false;
  }

  try {
    return pinyinMatchFn(t, prepared.raw) != null;
  } catch {
    return false;
  }
}

/** 快捷方式是否命中：名称 / 字母标 / URL 主机名 */
export function shortcutMatchesQuery(shortcut, query) {
  const prepared = prepareSearchQuery(query);
  if (!prepared) return true;
  if (!shortcut) return false;

  if (textMatchesQuery(shortcut.name, prepared.raw)) return true;
  if (shortcut.letter && textMatchesQuery(String(shortcut.letter), prepared.raw)) return true;

  const url = String(shortcut.url || '');
  if (url) {
    const lower = url.toLowerCase();
    if (lower.includes(prepared.lower)) return true;
    const host = parseHostname(url);
    if (host && textMatchesQuery(host, prepared.raw)) return true;
  }
  return false;
}
