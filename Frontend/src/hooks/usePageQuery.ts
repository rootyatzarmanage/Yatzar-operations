import { useLocation, useNavigate } from "react-router";

export function usePageQuery() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);

  const update = (changes: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() === params.toString()) return;
    navigate(
      { pathname: location.pathname, search: next.toString(), hash: location.hash },
      { replace, state: location.state },
    );
  };

  return [params, update] as const;
}

export function usePageView<T extends string>(key: string, options: readonly T[], fallback: T) {
  const [params, update] = usePageQuery();
  const selected = options.find((option) => option === params.get(key)) ?? fallback;
  return [selected, (value: T) => update({ [key]: value })] as const;
}
