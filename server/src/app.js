import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import morgan from 'morgan';
import db from './config/db';

import router from './routes'; // Combines all your route files (meals, feelings, etc.)

dotenv.config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// Health check route
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Mount all routes under /api
app.use('/api', router);

// Proactively verify DB connection at startup so logs are visible immediately
(async () => {
  try {
    await db.query('SELECT 1');
    console.log('✅ Database connection verified via startup ping');
  } catch (err) {
    console.error('❌ Database connection failed during startup ping', err);
  }
})();

export default app;
