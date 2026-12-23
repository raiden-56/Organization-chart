import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * Filters kept in the address, so they are still there after going back, reloading or sharing the link.
 * Typing changes the state at once; the address follows a moment later without adding to the history.
 */
export function useUrlState<T extends Record<string, string>>(initial: T): [T, (patch: Partial<T>) => void] {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const [defaults] = useState(initial);
  const [value, setValue] = useState(() => read(search, defaults));
  const known = useRef(search);

  // The address was changed by something else: a link, or Back.
  useEffect(() => {
    if (known.current === search) return;
    known.current = search;
    setValue(read(search, defaults));
  }, [search, defaults]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = write(value, defaults);
      if (next === known.current) return;
      known.current = next;
      void navigate({ search: next }, { replace: true, state });
    }, 150);
    return () => clearTimeout(timer);
  }, [value, defaults, navigate, state]);

  return [value, (patch) => setValue((old) => ({ ...old, ...patch }))];
}

function read<T extends Record<string, string>>(search: string, defaults: T): T {
  const params = new URLSearchParams(search);
  return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, params.get(k) ?? v])) as T;
}

/** Only what differs from the defaults, so a plain page keeps a plain address. */
function write<T extends Record<string, string>>(value: T, defaults: T): string {
  const text = new URLSearchParams(Object.entries(value).filter(([k, v]) => v !== defaults[k])).toString();
  return text && `?${text}`;
}
