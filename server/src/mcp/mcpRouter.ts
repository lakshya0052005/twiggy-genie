import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { requireMcpAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { createTwiggyMcpServer } from './mcpServer.js';

interface McpSessionEntry {
  userId: string;
  transport: StreamableHTTPServerTransport;
  server: McpServer;
}

const sessions = new Map<string, McpSessionEntry>();

export const mcpRouter = Router();

mcpRouter.use(requireMcpAuth);

mcpRouter.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const userId = user._id.toString();
    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    if (sessionId) {
      const existing = sessions.get(sessionId);
      if (!existing) {
        res.status(404).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'MCP session not found' },
          id: req.body?.id ?? null
        });
        return;
      }
      if (existing.userId !== userId) {
        res.status(403).json({
          jsonrpc: '2.0',
          error: { code: -32003, message: 'Forbidden: MCP session belongs to another user' },
          id: req.body?.id ?? null
        });
        return;
      }
      await existing.transport.handleRequest(req, res, req.body);
      return;
    }

    if (isInitializeRequest(req.body)) {
      const server = createTwiggyMcpServer(async () => user);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (newSessionId) => {
          sessions.set(newSessionId, { userId, transport, server });
        }
      });

      transport.onclose = () => {
        const sid = transport.sessionId;
        if (sid) {
          sessions.delete(sid);
        }
        void server.close();
      };

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    }

    // Also allow stateless single-shot JSON-RPC requests when no session ID is supplied
    const server = createTwiggyMcpServer(async () => user);
    const statelessTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });
    res.on('close', () => {
      void statelessTransport.close();
      void server.close();
    });
    await server.connect(statelessTransport);
    await statelessTransport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP POST error:', (err as Error).message);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: req.body?.id ?? null
      });
    }
  }
});

mcpRouter.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!._id.toString();
  const sessionId = req.headers['mcp-session-id'] as string | undefined;

  if (!sessionId) {
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Missing mcp-session-id header for SSE stream' },
      id: null
    });
    return;
  }

  const existing = sessions.get(sessionId);
  if (!existing) {
    res.status(404).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'MCP session not found' },
      id: null
    });
    return;
  }

  if (existing.userId !== userId) {
    res.status(403).json({
      jsonrpc: '2.0',
      error: { code: -32003, message: 'Forbidden: MCP session belongs to another user' },
      id: null
    });
    return;
  }

  await existing.transport.handleRequest(req, res);
});

mcpRouter.delete('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!._id.toString();
  const sessionId = req.headers['mcp-session-id'] as string | undefined;

  if (!sessionId) {
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Missing mcp-session-id header' },
      id: null
    });
    return;
  }

  const existing = sessions.get(sessionId);
  if (!existing) {
    res.status(404).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'MCP session not found' },
      id: null
    });
    return;
  }

  if (existing.userId !== userId) {
    res.status(403).json({
      jsonrpc: '2.0',
      error: { code: -32003, message: 'Forbidden: MCP session belongs to another user' },
      id: null
    });
    return;
  }

  await existing.transport.handleRequest(req, res);
});

export function closeAllMcpSessions(): void {
  for (const [, entry] of sessions) {
    void entry.transport.close();
    void entry.server.close();
  }
  sessions.clear();
}
