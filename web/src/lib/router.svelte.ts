// Tiny hash router: #/journal, #/entry/<id>, … Hash URLs need no server configuration, so the app
// works on any static host (GitHub Pages, Cloudflare Pages) and offline from the service worker.

export type Route =
  | { name: 'today' }
  | { name: 'journal' }
  | { name: 'entry'; id: string }
  | { name: 'new'; exercise?: string }
  | { name: 'edit'; id: string }
  | { name: 'checkin'; kind: string }
  | { name: 'trainings' }
  | { name: 'training'; id: string }
  | { name: 'search' }
  | { name: 'settings' }
  | { name: 'backup' }
  | { name: 'sync' }
  | { name: 'help' }
  | { name: 'crisis' };

export function parseRoute(hash: string): Route {
  const [first = '', second = ''] = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  switch (first) {
    case 'journal':
      return { name: 'journal' };
    case 'entry':
      return second ? { name: 'entry', id: second } : { name: 'journal' };
    case 'new':
      // #/new/<exerciseId> starts a training note for that exercise.
      return second ? { name: 'new', exercise: second } : { name: 'new' };
    case 'edit':
      return second ? { name: 'edit', id: second } : { name: 'journal' };
    case 'checkin':
      return { name: 'checkin', kind: second };
    case 'trainings':
      return second ? { name: 'training', id: second } : { name: 'trainings' };
    case 'search':
      return { name: 'search' };
    case 'settings':
      return { name: 'settings' };
    case 'backup':
      return { name: 'backup' };
    case 'sync':
      return { name: 'sync' };
    case 'help':
      return { name: 'help' };
    case 'crisis':
      return { name: 'crisis' };
    default:
      return { name: 'today' };
  }
}

class Router {
  route = $state<Route>({ name: 'today' });
  /** In-app history, so "Back" never leaves the app. */
  private stack: string[] = [];

  start(): void {
    const current = location.hash || '#/';
    this.stack = [current];
    this.route = parseRoute(current);
    window.addEventListener('hashchange', () => {
      const hash = location.hash || '#/';
      if (this.stack.length > 1 && this.stack[this.stack.length - 2] === hash) this.stack.pop();
      else this.stack.push(hash);
      this.route = parseRoute(hash);
      window.scrollTo(0, 0);
    });
  }

  go(path: string): void {
    location.hash = path;
  }

  /** Back within the app, or to `fallback` when the app was opened directly on this page. */
  back(fallback: string): void {
    if (this.stack.length > 1) history.back();
    else location.replace(`#${fallback}`);
  }

  /** Replace the current page (e.g. after saving an editor). */
  replace(path: string): void {
    this.stack.pop();
    location.replace(`#${path}`);
  }
}

export const router = new Router();
