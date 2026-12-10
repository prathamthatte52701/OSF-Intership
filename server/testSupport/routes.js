// Every route registered on the Express app, however deeply its router is mounted. Paths are relative to /api.
export function registeredRoutes(app) {
  const routes = [];
  const walk = stack => {
    for (const layer of stack) {
      if (layer.route) for (const path of [layer.route.path].flat()) for (const method of Object.keys(layer.route.methods)) routes.push({ method: method.toUpperCase(), path: String(path) });
      else if (layer.handle?.stack) walk(layer.handle.stack);
    }
  };
  walk(app.router.stack);
  return routes;
}
