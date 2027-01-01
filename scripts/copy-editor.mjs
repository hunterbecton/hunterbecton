import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function localRequest(req) {
  const { host, origin } = req.headers;
  return req.method === 'POST' &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    origin === (req.socket.encrypted ? 'https://' : 'http://') + host &&
    req.headers['x-copy-editor'] === '1' &&
    req.headers['content-type'] === 'application/json';
}

// Only existing copy fields can be changed. Routes, links and code live elsewhere.
function target(copy, id) {
  const [group, key, index, ...rest] = id.split('.');
  if (rest.length) return;
  if (group === 'site') {
    if (index === undefined && Object.hasOwn(copy.site, key)) return [copy.site, key];
    return;
  }
  if (!Object.hasOwn(copy.projects, group)) return;
  const project = copy.projects[group];
  if (key === 'story' && /^\d+$/.test(index) && Object.hasOwn(project.story, index))
    return [project.story, index];
  if (index === undefined && ['title', 'summary', 'tools', 'role', 'started'].includes(key)
      && Object.hasOwn(project, key)) return [project, key];
}

const stale = [409, 'This text changed elsewhere. Copy your draft, then reload.'];

// `before` is the text the editor started from. For a new paragraph, it's the paragraph above.
function save(file, edit) {
  if (typeof edit?.id !== 'string' || typeof edit.before !== 'string' || typeof edit.text !== 'string'
      || ![undefined, 'add', 'remove'].includes(edit.action))
    return [400, 'Invalid edit.'];
  const { action } = edit;
  const text = edit.text.replace(/\s+/g, ' ').trim();
  if (action === 'remove' ? text : !text || text.length > 4000) return [400, 'Enter between 1 and 4,000 characters.'];
  if (edit.id === 'site.email' && !/^[^\s@?#]+@[^\s@?#]+\.[^\s@?#]+$/.test(text))
    return [400, 'Enter an email address.'];

  // Read, compare and replace in one turn. Edits to other fields survive.
  const copy = JSON.parse(readFileSync(file, 'utf8'));
  const entry = target(copy, edit.id);
  // Another tab can shorten a story while one of its paragraphs is being edited.
  if (!entry) return /\.story\.\d+$/.test(edit.id) ? stale : [400, 'Unknown field.'];
  const [owner, key] = entry;
  if (action && !Array.isArray(owner)) return [400, 'Only project stories can gain or lose paragraphs.'];
  if (String(owner[key]) !== edit.before) return stale;
  if (key === 'started' && !/^[1-9]\d{3}$/.test(text)) return [400, 'Enter a four-digit year.'];
  if (action === 'add') owner.splice(Number(key) + 1, 0, text);
  else if (action === 'remove') {
    if (owner.length === 1) return [400, 'A story needs at least one paragraph.'];
    owner.splice(Number(key), 1);
  } else owner[key] = key === 'started' ? Number(text) : text;

  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    writeFileSync(temp, JSON.stringify(copy, null, 2) + '\n', { flag: 'wx' });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
  return [200, JSON.stringify(copy)];
}

export default {
  name: 'local-copy-editor',
  hooks: {
    'astro:server:setup'({ server }) {
      const file = join(server.config.root, 'src/data/copy.json');
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== '/__copy') return next();
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        if (!localRequest(req)) return res.writeHead(404).end();
        if (!(Number(req.headers['content-length']) <= 65536)) return res.writeHead(413).end();
        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const [status, message] = save(file, JSON.parse(Buffer.concat(chunks).toString()));
          res.writeHead(status).end(message);
        } catch (error) {
          res.writeHead(error instanceof SyntaxError ? 400 : 500).end('Could not save. Check copy.json.');
        }
      });
    },
  },
};
