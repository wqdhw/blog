/**
 * 发布页的设置（发布密码和常用标签），保存在这台设备的浏览器里。
 * 用 useSyncExternalStore 读取：服务端渲染时用默认值，到了浏览器再换成保存过的。
 * GitHub 令牌保存在服务器端的环境变量里（Vercel），不在这里存。
 */

export type PublishSettings = { password: string; tags: string };

const KEY = "blog-publish-settings";
const defaults: PublishSettings = { password: "", tags: "摄影" };

let cache: PublishSettings | null = null;
const listeners = new Set<() => void>();

function load(): PublishSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<PublishSettings>;
    return {
      password: typeof saved.password === "string" ? saved.password : "",
      tags: typeof saved.tags === "string" && saved.tags.trim() ? saved.tags : defaults.tags,
    };
  } catch {
    return defaults;
  }
}

export function getSettings(): PublishSettings {
  cache ??= load();
  return cache;
}

export function getServerSettings(): PublishSettings {
  return defaults;
}

export function saveSettings(patch: Partial<PublishSettings>): void {
  cache = { ...getSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // 隐私模式等存不进去：本次打开还能用，关掉页面就没了
  }
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return;
    cache = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
