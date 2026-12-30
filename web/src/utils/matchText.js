let pinyinMatchFn = null;
let pinyinLoadPromise = null;
const readyListeners = new Set();

/** 拼音匹配模块是否已就绪 */
export function isPinyinReady() {
  return pinyinMatchFn != null;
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
  if (pinyinMatchFn) return Promise.resolve(pinyinMatchFn);
  if (pinyinLoadPromise) return pinyinLoadPromise;

  pinyinLoadPromise = import('pinyin-pro')
    .then((mod) => {
      pinyinMatchFn = mod.match;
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

/**
 * 文本是否命中搜索词：原文包含、全拼、拼音首字母（pinyin-pro）。
 * 例：「知乎」可匹配 zhihu / zh / 知；「哔哩哔哩」可匹配 blbl / bili。
 * 保持同步调用；若拼音模块尚未加载，会在后台触发加载并在就绪后通知视图重算。
 */
export function textMatchesQuery(text, query) {
  const q = String(query ?? '').trim();
  if (!q) return true;
  const t = String(text ?? '');
  if (!t) return false;

  if (t.toLowerCase().includes(q.toLowerCase())) return true;

  if (!pinyinMatchFn) {
    preloadPinyin();
    return false;
  }

  try {
    return pinyinMatchFn(t, q) != null;
  } catch {
    return false;
  }
}

/** 快捷方式是否命中：名称 / 字母标 / URL 主机名 */
export function shortcutMatchesQuery(shortcut, query) {
  const q = String(query ?? '').trim();
  if (!q) return true;
  if (!shortcut) return false;

  if (textMatchesQuery(shortcut.name, q)) return true;
  if (shortcut.letter && textMatchesQuery(String(shortcut.letter), q)) return true;

  const url = String(shortcut.url || '');
  if (url) {
    const lower = url.toLowerCase();
    if (lower.includes(q.toLowerCase())) return true;
    try {
      const host = new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
      if (textMatchesQuery(host, q)) return true;
    } catch {
      /* ignore invalid url */
    }
  }
  return false;
}
