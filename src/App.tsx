import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  BackIcon,
  ChevronIcon,
  ClockIcon,
  CopyIcon,
  PinIcon,
  ReplaceIcon,
  ScanIcon,
  SlidersIcon,
  SpeakerIcon,
  StarIcon,
  SwapIcon,
} from "./icons";

type Settings = { baseUrl: string; apiKey: string; model: string; theme: string };
type View = "translate" | "settings" | "history";
type ShowPayload = { mode: "selection" | "input" | "settings" | "ocr"; text: string };
type HistoryItem = { src: string; dst: string; ts: number };

const inTauri = "__TAURI_INTERNALS__" in window;
const DEFAULT_SETTINGS: Settings = {
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  theme: "system",
};

const isChinese = (t: string) => /[㐀-鿿]/.test(t);

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
  if (!inTauri) return undefined;
  try {
    return await invoke<T>(cmd, args);
  } catch {
    return undefined;
  }
}

export default function App() {
  const [view, setView] = useState<View>("translate");
  const [source, setSource] = useState("");
  const [translation, setTranslation] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pinned, setPinned] = useState(false);
  const [fav, setFav] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [draft, setDraft] = useState<Settings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("history") ?? "[]") as HistoryItem[];
    } catch {
      return [];
    }
  });
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const shownAtRef = useRef(0);
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;

  const dark = settings.theme === "dark" || (settings.theme === "system" && systemDark);
  const detected = isChinese(source) ? "中文" : "英语";
  const target = swapped
    ? detected === "中文"
      ? "简体中文"
      : "English"
    : detected === "中文"
      ? "English"
      : "简体中文";
  const hasKey = settings.apiKey.trim().length > 0;

  const toast = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 2200);
  }, []);

  // ---------------------------------------------------------- translation
  const translate = useCallback(
    async (text: string, s: Settings, targetLang: string) => {
      const trimmed = text.trim();
      if (!trimmed || !s.apiKey.trim()) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setStreaming(true);
      setError("");
      setTranslation("");
      try {
        const base = s.baseUrl.replace(/\/+$/, "");
        const res = await fetch(`${base}/chat/completions`, {
          method: "POST",
          signal: ctrl.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${s.apiKey.trim()}`,
          },
          body: JSON.stringify({
            model: s.model.trim() || "gpt-4o-mini",
            stream: true,
            temperature: 0.2,
            messages: [
              {
                role: "system",
                content:
                  `You are a translation engine. Translate the user's text into ${targetLang}. ` +
                  "Output only the translation, no explanations, no quotes. Preserve line breaks and formatting.",
              },
              { role: "user", content: trimmed },
            ],
          }),
        });
        if (!res.ok || !res.body) {
          throw new Error(
            res.status === 401
              ? "API Key 无效，请在设置里检查。"
              : `请求失败（HTTP ${res.status}），请检查 Base URL 与模型名。`,
          );
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let out = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            const data = line.replace(/^data:\s*/, "").trim();
            if (!data || data === "[DONE]") continue;
            try {
              const json = JSON.parse(data) as {
                choices?: { delta?: { content?: string } }[];
              };
              const delta = json.choices?.[0]?.delta?.content ?? "";
              if (delta) {
                out += delta;
                setTranslation(out);
              }
            } catch {
              /* ignore keep-alive / partial frames */
            }
          }
        }
        if (out.trim()) {
          setHistory((h) => {
            const next = [{ src: trimmed, dst: out.trim(), ts: Date.now() }, ...h].slice(0, 50);
            localStorage.setItem("history", JSON.stringify(next));
            return next;
          });
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setError(e instanceof Error ? e.message : "翻译失败，请检查网络与设置。");
        }
      } finally {
        setStreaming(false);
      }
    },
    [],
  );

  // ---------------------------------------------------------- lifecycle
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    void (async () => {
      const s = await call<Settings>("get_settings");
      if (s) {
        setSettings(s);
        setDraft(s);
      }
    })();
  }, []);

  useEffect(() => {
    if (!inTauri) {
      // Browser preview (npm run dev): show sample content.
      setSource("The interface should disappear until the moment you need it.");
      return;
    }
    let unlisten: (() => void) | undefined;
    void listen<ShowPayload>("show", (event) => {
      const { mode, text } = event.payload;
      shownAtRef.current = Date.now();
      if (mode === "settings") {
        setView("settings");
        return;
      }
      setView("translate");
      if (mode === "ocr") {
        toast("截图 OCR 即将推出");
        return;
      }
      if (mode === "selection") {
        setSource(text);
        setFav(false);
        if (text.trim()) {
          setSettings((s) => {
            const t = isChinese(text) ? "English" : "简体中文";
            void translate(text, s, t);
            return s;
          });
        } else {
          setTranslation("");
          toast("没有取到选中文本，先选中再按 Alt+D");
        }
      } else {
        window.setTimeout(() => inputRef.current?.focus(), 60);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [toast, translate]);

  // Close on blur (unless pinned), Esc to close / go back.
  useEffect(() => {
    if (!inTauri) return;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (!focused && !pinnedRef.current && Date.now() - shownAtRef.current > 400) {
          void call("hide_window");
        }
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (view !== "translate") setView("translate");
        else void call("hide_window");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view]);

  // Report content height so Rust can resize the native window smoothly.
  useEffect(() => {
    if (!inTauri || !rootRef.current) return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = rootRef.current?.getBoundingClientRect().height ?? 0;
        if (h > 0) void call("set_window_height", { height: Math.ceil(h) });
      });
    });
    ro.observe(rootRef.current);
    return () => ro.disconnect();
  }, []);

  // ---------------------------------------------------------- actions
  const speak = (text: string, lang: string) => {
    if (!text.trim()) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    speechSynthesis.speak(u);
  };

  const copy = async (text: string) => {
    if (!text) return;
    if (inTauri) await call("copy_text", { text });
    else await navigator.clipboard.writeText(text).catch(() => undefined);
    toast("已复制");
  };

  const backfill = async () => {
    if (!translation.trim()) return;
    if (inTauri) await call("paste_back", { text: translation.trim() });
    else toast("回填仅在桌面版可用");
  };

  const saveSettings = async () => {
    setSettings(draft);
    await call("save_settings", { settings: draft });
    toast("设置已保存");
    setView("translate");
    if (source.trim() && draft.apiKey.trim()) void translate(source, draft, target);
  };

  const serviceName = useMemo(() => {
    try {
      return new URL(settings.baseUrl).hostname.replace(/^api\./, "");
    } catch {
      return "自定义接口";
    }
  }, [settings.baseUrl]);

  // ---------------------------------------------------------- render
  return (
    <div className="shell" data-theme={dark ? "dark" : "light"}>
      <div className="window" ref={rootRef}>
        <div className="topbar" data-tauri-drag-region>
          <button
            className={`icon-btn ${pinned ? "active" : ""}`}
            title={pinned ? "取消钉住" : "钉住窗口"}
            onClick={() => setPinned((p) => !p)}
          >
            <PinIcon />
          </button>
          <span className="spacer" data-tauri-drag-region />
          <button
            className={`icon-btn ${fav ? "fav" : ""}`}
            title="收藏"
            onClick={() => {
              setFav((f) => !f);
              toast(fav ? "已取消收藏" : "已收藏");
            }}
          >
            <StarIcon />
          </button>
          <button className="icon-btn" title="截图翻译（即将推出）" onClick={() => toast("截图 OCR 即将推出")}>
            <ScanIcon />
          </button>
          <button className="icon-btn" title="历史记录" onClick={() => setView("history")}>
            <ClockIcon />
          </button>
          <button
            className="icon-btn"
            title="设置"
            onClick={() => {
              setDraft(settings);
              setView("settings");
            }}
          >
            <SlidersIcon />
          </button>
        </div>

        {view === "translate" && (
          <>
            <div className="card source-card">
              <textarea
                ref={inputRef}
                value={source}
                rows={Math.min(5, Math.max(1, source.split("\n").length))}
                placeholder="输入要翻译的文本，回车翻译"
                onChange={(e) => setSource(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void translate(source, settings, target);
                  }
                }}
              />
              <div className="card-actions">
                <button className="mini-btn" title="朗读原文" onClick={() => speak(source, detected === "中文" ? "zh-CN" : "en-US")}>
                  <SpeakerIcon />
                </button>
                <button className="mini-btn" title="复制原文" onClick={() => void copy(source)}>
                  <CopyIcon />
                </button>
                {source.trim() && (
                  <span className="detect">
                    识别为 <b>{detected}</b>
                  </span>
                )}
              </div>
            </div>

            <div className="langbar">
              <span className="lang">自动检测</span>
              <button className="swap" title="交换方向" onClick={() => setSwapped((s) => !s)}>
                <SwapIcon />
              </button>
              <span className="lang">{target === "English" ? "英语" : "简体中文"}</span>
            </div>

            <div className="card service-card">
              <div className="service-head">
                <span className="service-dot" />
                <span className="service-name">{settings.model || "未设置模型"}</span>
                <span className="service-host">{serviceName}</span>
                <span className="spacer" />
                <ChevronIcon />
              </div>
              {!hasKey ? (
                <div className="guide">
                  还没有配置翻译接口。填入你自己的 API Key 即可开始翻译，Key 只保存在本机。
                  <button
                    className="guide-btn"
                    onClick={() => {
                      setDraft(settings);
                      setView("settings");
                    }}
                  >
                    打开设置
                  </button>
                </div>
              ) : error ? (
                <div className="error">{error}</div>
              ) : (
                <div className="translation">
                  {translation || (streaming ? "" : source.trim() ? "按回车翻译" : "译文将出现在这里")}
                  {streaming && <span className="caret" />}
                </div>
              )}
              <div className="card-actions">
                <button
                  className="mini-btn"
                  title="朗读译文"
                  onClick={() => speak(translation, target === "English" ? "en-US" : "zh-CN")}
                >
                  <SpeakerIcon />
                </button>
                <button className="mini-btn" title="复制译文" onClick={() => void copy(translation)}>
                  <CopyIcon />
                </button>
                <button className="mini-btn" title="回填到原窗口" onClick={() => void backfill()}>
                  <ReplaceIcon />
                </button>
              </div>
            </div>
          </>
        )}

        {view === "settings" && (
          <div className="panel">
            <div className="panel-head">
              <button className="mini-btn" title="返回" onClick={() => setView("translate")}>
                <BackIcon />
              </button>
              <span>设置</span>
            </div>
            <label>
              API Base URL
              <input
                value={draft.baseUrl}
                placeholder="https://api.openai.com/v1"
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              />
            </label>
            <label>
              API Key
              <input
                type="password"
                value={draft.apiKey}
                placeholder="sk-…（只保存在本机）"
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              />
            </label>
            <label>
              模型
              <input
                value={draft.model}
                placeholder="gpt-4o-mini"
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              />
            </label>
            <label>
              外观
              <select value={draft.theme} onChange={(e) => setDraft({ ...draft, theme: e.target.value })}>
                <option value="system">跟随系统</option>
                <option value="light">浅色</option>
                <option value="dark">深色</option>
              </select>
            </label>
            <p className="hint">支持任何 OpenAI 兼容接口。Key 目前存在本机配置文件中，后续版本会迁到 Windows 凭据管理器。</p>
            <button className="primary" onClick={() => void saveSettings()}>
              保存
            </button>
          </div>
        )}

        {view === "history" && (
          <div className="panel">
            <div className="panel-head">
              <button className="mini-btn" title="返回" onClick={() => setView("translate")}>
                <BackIcon />
              </button>
              <span>历史记录</span>
            </div>
            {history.length === 0 && <p className="hint">暂无记录。</p>}
            <div className="history-list">
              {history.map((h) => (
                <button
                  key={h.ts}
                  className="history-item"
                  onClick={() => {
                    setSource(h.src);
                    setTranslation(h.dst);
                    setView("translate");
                  }}
                >
                  <span className="h-src">{h.src}</span>
                  <span className="h-dst">{h.dst}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {notice && <div className="toast">{notice}</div>}
      </div>
    </div>
  );
}
