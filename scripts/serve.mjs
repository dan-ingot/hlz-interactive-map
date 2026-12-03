// Local preview. "/" is the map page; "/host" wraps it in the Rocketspark snippet.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT || 4173);
const files = { '/': ['public/index.html', 'text/html'], '/data.json': ['public/data.json', 'application/json'] };

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  try {
    if (path === '/host') {
      const snippet = (await readFile('embed/rocketspark-snippet.html', 'utf8')).replaceAll('MAP_URL', `http://127.0.0.1:${port}/`);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><h1>Host page</h1>${snippet}<p>Content after the map</p>`);
    }
    const [file, type] = files[path];
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': `${type}; charset=utf-8` });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/host`));
