import { app } from '../../pages-api/app.js';

export const onRequest = ({ request, env, waitUntil, passThroughOnException }) =>
  app.fetch(request, env, { waitUntil, passThroughOnException });
