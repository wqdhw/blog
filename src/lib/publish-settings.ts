/**
 * 发布页的设置（仓库、分支、令牌、常用标签），保存在这台设备的浏览器里。
 * 用 useSyncExternalStore 读取：服务端渲染时用默认值，到了浏览器再换成保存过的。
 */
import { siteConfig } from "@/site.config";

export type PublishSettings = { token: string; repo: string; branch: string; tags: string };

const KEY = "blog-publish-settings";
/** 解锁标记的 key：值是 site.config.ts 里的密码校验值 */
export const UNLOCK_KEY = "blog-publish-unlock";
const defaults: PublishSettings = { token: "", repo: siteConfig.github.repo, branch: siteConfig.github.branch, tags: "摄影" };

let cache: PublishSettings | null = null;
const listeners = new Set<() => void>();

function load(): PublishSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<PublishSettings>;
    return {
      token: typeof saved.token === "string" ? saved.token : "",
      repo: saved.repo?.trim() || defaults.repo,
      branch: saved.branch?.trim() || defaults.branch,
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

/**
 * 发布页的解锁状态（外部 store）：标记存 localStorage，值就是配置里的校验值，
 * 改密码后旧标记自动失效。服务端快照固定是「未解锁」，水合后再换成真实状态，
 * 避免两边渲染结果不一致。
 */
let unlockListeners: (() => void)[] = [];

export function subscribeUnlock(listener: () => void): () => void {
  unlockListeners.push(listener);
  return () => {
    unlockListeners = unlockListeners.filter((l) => l !== listener);
  };
}

export function isUnlocked(): boolean {
  const hash = siteConfig.publish.passwordHash;
  if (!hash) return true;
  try {
    return localStorage.getItem(UNLOCK_KEY) === hash;
  } catch {
    return false;
  }
}

/** 服务端渲染快照：一律先显示锁定页。 */
export function getServerUnlock(): boolean {
  return false;
}

export function setUnlocked(value: boolean): void {
  try {
    if (value) localStorage.setItem(UNLOCK_KEY, siteConfig.publish.passwordHash);
    else localStorage.removeItem(UNLOCK_KEY);
  } catch {
    // 存不进去就当本次会话解锁，刷新后重新输
  }
  for (const listener of unlockListeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== UNLOCK_KEY && event.key !== null) return;
    for (const listener of unlockListeners) listener();
  });
}
