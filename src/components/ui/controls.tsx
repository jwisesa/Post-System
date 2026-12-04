"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Icon, type IconName } from "./icons";
import { useToast } from "./toast";

export function ThemeToggle() {
  return (
    <button
      type="button"
      className="btn-ghost btn-icon"
      aria-label="Ganti tema terang/gelap"
      title="Ganti tema"
      onClick={() => {
        const root = document.documentElement;
        const next = root.dataset.theme === "dark" ? "light" : "dark";
        root.dataset.themeSwitching = "";
        root.dataset.theme = next;
        requestAnimationFrame(() => delete root.dataset.themeSwitching);
        document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
        // keep the browser/status bar in step: colour at the very top of this page (board on project pages, else paper)
        const top = getComputedStyle(root).getPropertyValue(document.querySelector(".sidebar, header.board") ? "--sidebar" : "--bg").trim();
        document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", top));
      }}
    >
      <Icon name="sun" className="hidden dark:block" />
      <Icon name="moon" className="dark:hidden" />
    </button>
  );
}

/** `also`: a sibling route that shares this entry (a tab of the same menu). */
export function NavLink({ href, exact, also, icon, children }: { href: string; exact?: boolean; also?: string; icon?: IconName; children: string }) {
  const path = usePathname();
  const under = (h: string) => path === h || path.startsWith(`${h}/`);
  const active = exact ? path === href : under(href) || (!!also && under(also));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={icon ? children : undefined}
      title={icon ? children : undefined}
      className="nav-link"
    >
      {icon && <Icon name={icon} className="nav-icon" />}
      <span className="nav-label">{children}</span>
    </Link>
  );
}

const setSidebar = (shell: Element, collapsed: boolean) => {
  if (collapsed) shell.setAttribute("data-collapsed", ""); else shell.removeAttribute("data-collapsed");
  document.cookie = `sidebar=${collapsed ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
};

/** md+ only. State lives in the `data-collapsed` attribute of `.shell` (server-rendered from the cookie). */
export function SidebarToggle({ initial }: { initial: boolean }) {
  const [collapsed, setCollapsed] = useState(initial);
  const toggle = useCallback((to: boolean) => {
    const shell = document.querySelector(".shell");
    if (shell) setSidebar(shell, to);
    setCollapsed(to);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "b") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      toggle(!document.querySelector(".shell")?.hasAttribute("data-collapsed"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  const label = collapsed ? "Buka sidebar" : "Ciutkan sidebar";
  return (
    <button type="button" className="nav-link sidebar-toggle" aria-expanded={!collapsed} aria-controls="project-sidebar" aria-keyshortcuts="Control+B Meta+B" aria-label={label} title={`${label} (Ctrl/Cmd+B)`} onClick={() => toggle(!collapsed)}>
      <Icon name="panel" className="nav-icon" />
      <span className="nav-label">{label}</span>
    </button>
  );
}

export function CopyButton({ text, label = "Salin", className = "btn-secondary" }: { text: string; label?: string; className?: string }) {
  const toast = useToast();
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast({ message: "Disalin ke clipboard." });
        } catch {
          toast({ message: "Tidak bisa menyalin otomatis; salin manual.", tone: "error" });
        }
      }}
    >
      {label}
    </button>
  );
}

/** Submit button that disables itself and says "Menyimpan…" while its form action runs. */
export function SubmitButton({ className = "btn", children, pendingLabel = "Menyimpan…" }: { className?: string; children: React.ReactNode; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending} style={pending ? { opacity: 0.7 } : undefined}>{pending ? pendingLabel : children}</button>;
}

/** Submit button that asks first. Works inside any <form action={...}>. */
export function ConfirmButton({ message, className = "btn-danger", children, onClick, pendingLabel, ...rest }: { message: string; pendingLabel?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button {...rest} className={className} disabled={pending || rest.disabled} style={pending ? { opacity: 0.7 } : undefined} onClick={(e) => { if (!window.confirm(message)) { e.preventDefault(); return; } onClick?.(e); }}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}

/** Text input with a filterable list of prepared options; any typed value is still accepted. */
export function Combobox({ name, options, defaultValue = "", placeholder, onValue, changed, inputMode }: {
  name: string; options: string[]; defaultValue?: string; placeholder?: string; onValue?: (v: string) => void; changed?: boolean; inputMode?: "numeric" | "decimal";
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const q = value.trim().toLowerCase();
  const shown = options.includes(value) ? options : options.filter((o) => o.toLowerCase().includes(q));
  const set = (v: string) => { setValue(v); onValue?.(v); };

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={box} className="relative">
      <input
        name={name}
        value={value}
        placeholder={placeholder ?? (options.length ? "Pilih atau ketik…" : undefined)}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        enterKeyHint="done"
        inputMode={inputMode}
        className={changed ? "is-changed" : undefined}
        onChange={(e) => { set(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => options.length && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, shown.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && open && active >= 0) { e.preventDefault(); set(shown[active]); setOpen(false); }
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && shown.length > 0 && (
        <ul id={listId} role="listbox" className="popover absolute z-30 mt-1 max-h-56 w-full overflow-auto overscroll-contain py-1">
          {shown.map((o, i) => (
            <li
              key={o}
              role="option"
              aria-selected={o === value}
              className={`cursor-pointer px-2.5 py-1.5 text-sm ${i === active ? "bg-sel" : o === value ? "font-medium" : ""} hover:bg-raised`}
              onMouseDown={(e) => { e.preventDefault(); set(o); setOpen(false); }}
            >
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const DRAWER_MIN = 360;
const maxW = () => (typeof window === "undefined" ? 1200 : Math.max(DRAWER_MIN, window.innerWidth - 48));
const clampW = (n: number) => Math.round(Math.min(maxW(), Math.max(DRAWER_MIN, n)));

/** Right-hand side panel. Closes on Esc (not while typing in a field) or the close button. Optional crumb, pinned head and tabs sit above the scrolling body; bodyKey remounts only the body. */
export function Drawer({ title, onClose, ph, crumb, head, tabs, bodyKey, dirty, resizable, children }: { resizable?: { storageKey: string; width: number }; dirty?: boolean; title: React.ReactNode; onClose: () => void; ph?: number; crumb?: React.ReactNode; head?: React.ReactNode; tabs?: React.ReactNode; bodyKey?: string; children: React.ReactNode }) {
  const hid = useId();
  const h2 = useRef<HTMLHeadingElement>(null);
  const aside = useRef<HTMLElement>(null);
  const [width, setWidth] = useState<number | null>(null); // resizable drawers: the remembered width, null = default
  const storageKey = resizable?.storageKey;
  useEffect(() => {
    if (!storageKey) return;
    const read = () => { try { setWidth(Number(localStorage.getItem(storageKey)) || null); } catch {} };
    read();
  }, [storageKey]);
  function resize(to: number | null) {
    const w = to === null ? null : clampW(to);
    setWidth(w);
    try { if (w === null) localStorage.removeItem(storageKey!); else localStorage.setItem(storageKey!, String(w)); } catch {}
  }
  const latest = useRef(onClose);
  const isDirty = useRef(dirty);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { latest.current = onClose; isDirty.current = dirty; });
  useEffect(() => () => clearTimeout(timer.current), []);
  /** Slides out (data-closing), then unmounts via onClose; a switch to another panel unmounts at once and never comes through here. */
  const close = useCallback(() => {
    const el = aside.current;
    if (!el || el.hasAttribute("data-closing")) return;
    if (isDirty.current && !window.confirm("Buang perubahan yang belum disimpan?")) return;
    el.setAttribute("data-closing", "");
    const fin = () => { clearTimeout(timer.current); latest.current(); };
    el.addEventListener("transitionend", (e) => { if (e.target === el) fin(); });
    timer.current = setTimeout(fin, 260);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.matches?.("input, textarea, select, [contenteditable]")) { t.blur(); return; }
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    h2.current?.focus({ preventScroll: true });
    return () => { if (back?.isConnected) back.focus({ preventScroll: true }); };
  }, []);
  return (
    <aside ref={aside} role="dialog" aria-modal="false" aria-labelledby={hid} className="drawer" data-ph={ph} data-resizable={resizable ? "" : undefined} style={resizable ? ({ "--drawer-w": `${width ?? resizable.width}px` } as React.CSSProperties) : undefined}>
      {resizable && (
        <span role="separator" tabIndex={0} className="drawer-resize" aria-orientation="vertical" aria-label="Ubah lebar panel" title="Seret untuk mengubah lebar; klik dua kali untuk reset"
          aria-valuemin={DRAWER_MIN} aria-valuemax={maxW()} aria-valuenow={clampW(width ?? resizable.width)} suppressHydrationWarning
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(window.innerWidth - e.clientX); }}
          onDoubleClick={() => resize(null)}
          onKeyDown={(e) => {
            const now = clampW(width ?? resizable.width), step = e.shiftKey ? 96 : 24;
            const to = e.key === "ArrowLeft" ? now + step : e.key === "ArrowRight" ? now - step : e.key === "Home" ? maxW() : e.key === "End" ? DRAWER_MIN : e.key === "Enter" ? null : undefined;
            if (to === undefined) return;
            e.preventDefault(); resize(to);
          }} />
      )}
      <header>
        <div className="min-w-0">
          {crumb && <p className="drawer-crumb">{crumb}</p>}
          <h2 id={hid} tabIndex={-1} ref={h2} className="min-w-0 break-words">{title}</h2>
        </div>
        <button type="button" className="btn-ghost btn-icon" aria-label="Tutup panel" onClick={close}><Icon name="close" /></button>
      </header>
      {head && <section className="drawer-facts">{head}</section>}
      {tabs && <nav className="drawer-tabs seg" role="tablist">{tabs}</nav>}
      <div key={bodyKey}>{children}</div>
    </aside>
  );
}

export function Tabs({ tabs }: { tabs: { id: string; label: string; content: React.ReactNode }[] }) {
  const [current, setCurrent] = useState(tabs[0].id);
  return (
    <>
      <div role="tablist" className="seg">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={t.id === current}
                        onClick={() => setCurrent(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" hidden={t.id !== current} className="space-y-10 pt-6">{t.content}</div>
      ))}
    </>
  );
}
