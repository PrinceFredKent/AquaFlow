import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/node-postgres';
import express from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Client } from 'pg';
import firebaseConfig from '../firebase-applet-config.json';
import * as schema from './db/schema.ts';
import { registerApiRoutes } from './server/api.ts';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  )
);

const PORT = 8080;

const app = express();
app.use(express.json({ limit: '256kb' }));

registerApiRoutes(app, {
  verifyToken: async (token) => {
    const projectId = env.FIREBASE_PROJECT_ID || firebaseConfig.projectId;
    if (!projectId) {
      throw new Error('FIREBASE_PROJECT_ID is not configured.');
    }
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
    });
    if (typeof payload.sub !== 'string' || !payload.sub) {
      throw new Error('Token is missing subject claim.');
    }
    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      name: typeof payload.name === 'string' ? payload.name : null,
    };
  },
  withDb: async (fn) => {
    const connectionString = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('Database connection is not configured.');
    }
    const client = new Client({ connectionString });
    await client.connect();
    try {
      const database = drizzle(client, { schema });
      return await fn(database);
    } finally {
      await client.end().catch((err) => {
        console.error('Failed to close PostgreSQL client:', err);
      });
    }
  },
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.listen(PORT);

export default httpServerHandler({ port: PORT });
