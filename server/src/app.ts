import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { authRouter } from './routes/authRoutes.js';
import { evalRouter } from './routes/evalRoutes.js';
import {
  dishRouter,
  preferencesRouter,
  restaurantRouter
} from './routes/restaurantRoutes.js';
import { cartRouter } from './routes/cartRoutes.js';
import { orderRouter } from './routes/orderRoutes.js';
import { agentRouter } from './routes/agentRoutes.js';
import { mcpRouter } from './mcp/mcpRouter.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  const allowedOrigins = env.CLIENT_URL.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, true); // Allow MCP remote clients / Vercel previews cleanly while keeping Bearer auth strict
        }
      },
      credentials: true,
      exposedHeaders: ['mcp-session-id']
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'twiggy-genie-api',
      mcpEndpoint: '/mcp',
      geminiConfigured: Boolean(env.GEMINI_API_KEY),
      evalTokenEnabled: env.EVAL_TOKEN_ENABLED,
      timestamp: new Date().toISOString()
    });
  });

  // REST API routes
  app.use('/api/auth', authRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api/restaurants', restaurantRouter);
  app.use('/api/dishes', dishRouter);
  app.use('/api/preferences', preferencesRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/orders', orderRouter);
  app.use('/api/agent', agentRouter);

  // Remote MCP Streamable HTTP endpoint (POST/GET/DELETE /mcp)
  app.use('/mcp', mcpRouter);

  app.use(errorHandler);

  return app;
}
