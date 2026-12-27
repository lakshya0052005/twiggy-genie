import mongoose, { Schema, Document } from 'mongoose';

export interface IToolTraceEntry {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'started' | 'completed' | 'error';
  summary: string;
  result?: unknown;
  error?: string;
  durationMs?: number;
  timestamp: Date;
}

export interface IConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  toolTraces?: IToolTraceEntry[];
}

export interface IConversation extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  conversationId: string;
  title: string;
  messages: IConversationMessage[];
  toolCallHistory: IToolTraceEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const ToolTraceSchema = new Schema<IToolTraceEntry>(
  {
    id: { type: String, required: true },
    toolName: { type: String, required: true },
    args: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['started', 'completed', 'error'], required: true },
    summary: { type: String, default: '' },
    result: { type: Schema.Types.Mixed },
    error: { type: String },
    durationMs: { type: Number },
    timestamp: { type: Date, default: Date.now }
  },
  { _id: false }
);

const MessageSchema = new Schema<IConversationMessage>(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    toolTraces: { type: [ToolTraceSchema], default: undefined }
  },
  { _id: false }
);

const ConversationSchema = new Schema<IConversation>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    conversationId: { type: String, required: true, unique: true, index: true },
    title: { type: String, default: 'Genie Order Chat', maxlength: 160 },
    messages: { type: [MessageSchema], default: [] },
    toolCallHistory: { type: [ToolTraceSchema], default: [] }
  },
  { timestamps: true }
);

ConversationSchema.index({ userId: 1, updatedAt: -1 });

export const Conversation = mongoose.model<IConversation>('Conversation', ConversationSchema);
