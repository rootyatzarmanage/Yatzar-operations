import { useEffect } from "react";

export function useAutoDismissMessage(
  message: string | null | undefined,
  setMessage: (message: "") => void,
  delay = 3500,
) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), delay);
    return () => window.clearTimeout(timer);
  }, [delay, message, setMessage]);
}
