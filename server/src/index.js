// Long-running server (local, Railway, Render, Docker): API + built client on one port.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { app } from './app.js';
import { securityHeaders } from './securityHeaders.js';

const root = express();
root.use(securityHeaders);
root.use(app);

const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(clientDist)) {
  root.use(express.static(clientDist));
  root.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

const PORT = Number(process.env.PORT) || 3001;
root.listen(PORT, () => console.log(`ERBD Site on http://localhost:${PORT}`));
