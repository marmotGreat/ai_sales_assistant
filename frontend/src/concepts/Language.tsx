import { ChevronDown, Globe2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { langNames, locales, type Locale } from "./model";

export function Language({ value, onChange }: { value: Locale; onChange: (locale: Locale) => void }) {
  const picker = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [active, setActive] = useState<Locale | null>(null);
  const open = active !== null;
  const search = useRef({ prefix: "", time: 0 });

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setActive(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function choose(locale: Locale) {
    setActive(null);
    if (locale !== value) onChange(locale);
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    const index = locales.indexOf(active ?? value);
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive(open ? locales[(index + step + locales.length) % locales.length] : value);
        break;
      }
      case "Home":
      case "End":
        setActive(event.key === "Home" ? locales[0] : locales[locales.length - 1]);
        break;
      case "Enter":
      case " ":
        if (active) choose(active);
        else setActive(value);
        break;
      case "Escape":
        if (!open) return;
        event.stopPropagation();
        setActive(null);
        break;
      case "Tab":
        if (active) choose(active);
        return;
      default: {
        if (event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return;
        const key = event.key.toLowerCase();
        const now = Date.now();
        const previous = now - search.current.time < 600 ? search.current.prefix : "";
        const prefix = previous === key ? key : previous + key;
        search.current = { prefix, time: now };
        const ordered = [...locales.slice(index + 1), ...locales.slice(0, index + 1)];
        const match = ordered.find(locale => langNames[locale].toLowerCase().startsWith(prefix));
        if (!match) return;
        if (open) setActive(match);
        else choose(match);
      }
    }
    event.preventDefault();
  }

  return <div className="lx-language">
    <Globe2 size={15} aria-hidden="true"/>
    <div className="lx-language-picker" ref={picker}>
      <button type="button" className="lx-language-trigger" role="combobox" aria-label="Language"
        aria-expanded={open} aria-haspopup="listbox" aria-controls={listId}
        aria-activedescendant={active ? listId + active : undefined}
        onClick={event => { event.currentTarget.focus(); setActive(open ? null : value); }}
        onKeyDown={handleKey} onBlur={() => setActive(null)}>
        <span lang={value}>{langNames[value]}</span><ChevronDown size={12} aria-hidden="true"/>
      </button>
      {/* Keep focus on the combobox until the option's click commits the selection. */}
      <ul className="lx-language-list" id={listId} role="listbox" aria-label="Language" hidden={!open}
        onMouseDown={event => event.preventDefault()}>
        {locales.map(locale => <li key={locale} id={listId + locale} role="option" lang={locale}
          aria-selected={locale === value} data-active={locale === active}
          onClick={() => choose(locale)}><span>{langNames[locale]}</span></li>)}
      </ul>
    </div>
  </div>;
}
