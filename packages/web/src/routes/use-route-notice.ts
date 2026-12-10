// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useState } from "react";

// A semantic fallback's notice (route-grammar.md §4.2), e.g. a session that
// was not found. It is given together with the correction of the URL, stays
// on the corrected route, and goes when the user moves on from there.
export function useRouteNotice(hash: string): { notice: string | null; notify(text: string): void } {
  const [state, setState] = useState<{ text: string; hash: string | null } | null>(null);

  useEffect(() => {
    setState((current) => {
      if (current === null || current.hash === hash) return current;
      return current.hash === null ? { ...current, hash } : null;
    });
  }, [hash]);

  const notify = useCallback((text: string) => setState({ text, hash: null }), []);
  return { notice: state?.text ?? null, notify };
}
