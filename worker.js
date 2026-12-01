import { app } from './pages-api/app.js';

export default {
  fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return app.fetch(request, env, context);
    }
    return env.ASSETS.fetch(request);
  },
};
