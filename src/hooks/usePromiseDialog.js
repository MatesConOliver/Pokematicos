import { useCallback, useRef, useState } from "react";

export default function usePromiseDialog() {
  const [request, setRequest] = useState(null);
  const pendingRef = useRef(null);

  const open = useCallback((payload = {}) => {
    return new Promise((resolve) => {
      pendingRef.current = { resolve, settled: false };
      setRequest({ ...payload, resolve });
    });
  }, []);

  const update = useCallback((updater) => {
    setRequest((current) => {
      if (!current) return current;
      const next = typeof updater === "function" ? updater(current) : updater;
      if (!next || next === current) return current;
      return { ...next, resolve: current.resolve };
    });
  }, []);

  const resolve = useCallback((value) => {
    const pending = pendingRef.current;
    if (!pending || pending.settled) {
      setRequest(null);
      return;
    }
    pending.settled = true;
    pendingRef.current = null;
    setRequest(null);
    pending.resolve(value);
  }, []);

  return { request, open, update, resolve };
}
