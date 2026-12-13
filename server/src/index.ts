import { env } from './config/env.js';
import { createHttpServer } from './app.js';
import { startMatchingScheduler, stopMatchingScheduler } from './services/matchingService.js';
import { closeRealtimeServer } from './services/realtime.js';

const { server } = createHttpServer();

server.listen(env.port, () => {
  console.log(`ServeCircle API + Socket.IO listening on http://localhost:${env.port}`);
  startMatchingScheduler(8000);
});

function shutdown() {
  stopMatchingScheduler();
  closeRealtimeServer();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
