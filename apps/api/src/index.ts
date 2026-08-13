import { createApp } from "./app.js";
import { env } from "./config/env.js";

const app = createApp();

app.listen(env.PORT, () => {
  console.log(`[api] listening on http://localhost:${env.PORT}`);
  console.log(`[api] health: http://localhost:${env.PORT}/health`);
  console.log(`[api] auth:   http://localhost:${env.PORT}/api/auth`);
});
