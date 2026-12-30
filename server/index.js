import express from 'express';
import pg from 'pg';
import { readFile } from 'node:fs/promises';

// All configuration comes from environment variables, so the same code
// runs on your laptop, in a container and on a server.
const PORT = process.env.PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('DATABASE_URL is not set. See README.md.');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: DATABASE_URL });
const app = express();
app.use(express.json());

// Health check: tells you (or a load balancer) whether the API and DB are up.
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok' });
  } catch (err) {
    res.status(503).json({ status: 'error', db: err.message });
  }
});

app.get('/api/notes', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM notes ORDER BY created_at ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.post('/api/notes', async (req, res, next) => {
  const body = (req.body?.body || '').trim();
  if (!body) return res.status(400).json({ error: 'body is required' });
  try {
    const { rows } = await pool.query(
      'INSERT INTO notes (body) VALUES ($1) RETURNING *',
      [body]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/notes/:id', async (req, res, next) => {
  const body = (req.body?.body || '').trim();
  if (!body) return res.status(400).json({ error: 'body is required' });
  try {
    const { rows } = await pool.query(
      'UPDATE notes SET body = $1, updated_at = now() WHERE id = $2 RETURNING *',
      [body, req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'internal error' });
});

// Create the table if needed, then start listening.
const schema = await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8');
await pool.query(schema);
app.listen(PORT, (err) => {
  if (err) {
    console.error(`Could not start on port ${PORT}:`, err.code, err.message);
    process.exit(1);
  }
  console.log(`API listening on port ${PORT}`);
});
