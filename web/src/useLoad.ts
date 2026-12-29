import { useEffect, useState } from "react";

export type Load<T> = { data: T | null; error: string | null; loading: boolean };

/** Runs `load` again whenever `key` changes, keeps the old data on screen meanwhile, and ignores late answers. */
export function useLoad<T>(key: string, load: () => Promise<T>): Load<T> {
  const [state, setState] = useState<Load<T> & { key: string }>({
    data: null,
    error: null,
    loading: true,
    key: "",
  });
  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setState({ data, error: null, loading: false, key }),
      (error: Error) => current && setState((old) => ({ ...old, error: error.message, loading: false, key })),
    );
    return () => {
      current = false;
    };
    // `key` describes everything `load` depends on.
  }, [key]);
  return { ...state, loading: state.key !== key };
}
