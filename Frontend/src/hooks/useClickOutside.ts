import { useEffect, type RefObject } from "react";

export function useClickOutside(
  ref: RefObject<HTMLElement | null>,
  handler: () => void,
  enabled = true,
  popupRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!enabled) return;

    const listener = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && ref.current &&
          !ref.current.contains(target) && !popupRef?.current?.contains(target)) {
        handler();
      }
    };

    document.addEventListener("pointerdown", listener, true);
    return () => document.removeEventListener("pointerdown", listener, true);
  }, [ref, handler, enabled, popupRef]);
}
