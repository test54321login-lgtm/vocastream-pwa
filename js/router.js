/* js/router.js — Hash-based SPA Router */

const routes = {};

export function registerRoute(path, handler) {
  routes[path] = handler;
}

export function navigate(path) {
  window.location.hash = path;
}

export function initRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute(); // handle initial load
}

function handleRoute() {
  const hash = window.location.hash.replace('#', '') || '/auth';
  const path = hash.split('?')[0];

  // Find exact or fallback
  const handler = routes[path] || routes['*'];
  if (handler) handler(path);
}

export function currentRoute() {
  return (window.location.hash.replace('#', '') || '/auth').split('?')[0];
}
