import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function go(kind: "pushState" | "replaceState", href: string) {
  history[kind](null, "", href);
  for (const listener of listeners) listener();
}

const router = {
  push: (href: string) => go("pushState", href),
  replace: (href: string) => go("replaceState", href),
  back: () => history.back(),
  forward: () => history.forward(),
  refresh: () => {},
  prefetch: () => {},
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const useHref = () => useSyncExternalStore(subscribe, () => location.href, () => location.href);

export const useRouter = () => router;
export const usePathname = () => new URL(useHref()).pathname;
export const useSearchParams = () => new URL(useHref()).searchParams;
export const useParams = () => ({});
export const redirect = (href: string) => router.replace(href);
export const notFound = () => {
  throw new Error("notFound() was called");
};
