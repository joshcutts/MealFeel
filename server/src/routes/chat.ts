import { Router } from 'express';
import { handleChatQuery } from '../controllers/chat.controller';

const router = Router();

// POST /api/chat - Main RAG endpoint for meal recall and symptom analysis
router.post('/', handleChatQuery);

export default router; 