import { useEffect, type Dispatch, type SetStateAction } from "react";

export function useAutoDismissMessage(
  message: string,
  setMessage: Dispatch<SetStateAction<string>>,
  delay = 6000,
) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), delay);
    return () => window.clearTimeout(timer);
  }, [delay, message, setMessage]);
}
