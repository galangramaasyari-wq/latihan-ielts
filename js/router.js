
export class Router {
  constructor(routes, onRouteChange) {
    this.routes = routes;
    this.onRouteChange = onRouteChange;
    window.addEventListener('hashchange', () => this.resolve());
  }
  navigate(route) {
    window.location.hash = `#${route}`;
  }
  getCurrentRoute() {
    const hash = window.location.hash.replace(/^#/, '').trim();
    return this.routes[hash] ? hash : 'dashboard';
  }
  resolve() {
    const route = this.getCurrentRoute();
    this.onRouteChange(route, this.routes[route]);
  }
}
