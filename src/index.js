import express from 'express';
import dotenv from 'dotenv';
import ingestRouter from './routes/ingest.js';
import generateVariantsRouter from './routes/generateVariants.js';
import reviewVariantsRouter from './routes/reviewVariants.js';
import scheduleRouter from './routes/schedule.js';
import publishHistoryRouter from './routes/publishHistory.js';
import { startWorker } from './jobs/worker.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Routes
app.use(ingestRouter);
app.use(generateVariantsRouter);
app.use(reviewVariantsRouter);
app.use(scheduleRouter);
app.use(publishHistoryRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  res.status(err.statusCode || 500).json({
    error: err.name || 'InternalServerError',
    message: err.message || 'An unexpected error occurred'
  });
});

// Start listener and background worker only when run directly as main script
const isMain = process.argv[1] && (process.argv[1].endsWith('src\\index.js') || process.argv[1].endsWith('src/index.js') || process.argv[1].endsWith('index.js'));
if (isMain && process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Social Media Studio API running on port ${PORT}`);
    startWorker(5000);
  });
}

export default app;
export { app };
