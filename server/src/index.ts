import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { closeAllMcpSessions } from './mcp/mcpRouter.js';
import { orderSimulator } from './simulator/orderSimulator.js';

async function bootstrap() {
  await connectDb(env.MONGODB_URI);

  if (!env.GEMINI_API_KEY) {
    console.warn(
      '[WARN] GEMINI_API_KEY is not set. Commerce REST API and MCP server will run normally, while /api/agent/chat will return 503 until GEMINI_API_KEY is configured.'
    );
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`Twiggy Genie server running at ${env.API_BASE_URL} (PORT=${env.PORT})`);
    console.log(`MCP Streamable HTTP endpoint ready at ${env.MCP_BASE_URL}`);
  });

  const shutdown = async () => {
    console.log('Shutting down Twiggy Genie server...');
    orderSimulator.stopAll();
    closeAllMcpSessions();
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('Failed to start Twiggy Genie server:', err);
  process.exit(1);
});
