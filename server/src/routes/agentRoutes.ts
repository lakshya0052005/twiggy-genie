import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  deleteUserConversation,
  getUserConversation,
  listUserConversations,
  runGenieAgentTurn
} from '../agent/genieAgent.js';
import { AppError } from '../utils/errors.js';

export const agentRouter = Router();

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.string().trim().optional()
});

agentRouter.get('/conversations', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversations = await listUserConversations(req.user!);
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

agentRouter.get(
  '/conversations/:conversationId',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const conversation = await getUserConversation(req.user!, req.params.conversationId);
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  }
);

agentRouter.delete(
  '/conversations/:conversationId',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await deleteUserConversation(req.user!, req.params.conversationId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

agentRouter.post('/chat', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = chatSchema.parse(req.body);
    const result = await runGenieAgentTurn({
      user: req.user!,
      message: body.message,
      conversationId: body.conversationId
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

agentRouter.post('/chat/stream', requireAuth, async (req: AuthenticatedRequest, res) => {
  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (event: string, data: unknown) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const body = chatSchema.parse(req.body);
    const result = await runGenieAgentTurn({
      user: req.user!,
      message: body.message,
      conversationId: body.conversationId,
      callbacks: {
        onSession: (info) => sendEvent('session', info),
        onTextDelta: (delta) => sendEvent('text_delta', { delta }),
        onToolStart: (trace) => sendEvent('tool_call_start', trace),
        onToolResult: (trace) => sendEvent('tool_call_completed', trace),
        onToolError: (trace) => sendEvent('tool_call_error', trace),
        onCartUpdated: (cart) => sendEvent('cart_updated', { cart })
      }
    });

    sendEvent('done', result);
  } catch (err) {
    const code = err instanceof AppError ? err.code : 'AGENT_ERROR';
    const message = err instanceof Error ? err.message : 'Agent error';
    sendEvent('agent_error', { error: true, code, message });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});
