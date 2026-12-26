import { appendFile } from 'node:fs/promises';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'local-lab',
    apply: 'serve',
    // Run before main's static dependencies cache vehicle dimensions and joinBuffer.
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { type: 'module', src: '/src/lab/variantLoader.js' }, injectTo: 'head' }];
    },
    configureServer(server) {
      server.middlewares.use('/__lab/verdict', async (req, res) => {
        const finish = code => { res.statusCode = code; res.end(); };
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json'
          || req.headers['x-lab'] !== '1') return finish(400);
        let record;
        try {
          let body = '';
          req.setEncoding('utf8');
          for await (const part of req) {
            body += part;
            if (body.length > 8192) return finish(413);
          }
          const { variantId, vs, verdict, note } = JSON.parse(body);
          if (![variantId, vs].every(id => typeof id === 'string' && /^[\w-]{1,80}$/.test(id))
            || !['promote', 'discard'].includes(verdict)
            || (note !== undefined && (typeof note !== 'string' || note.length > 1000))) return finish(400);
          record = { time: new Date().toISOString(), variantId, vs, verdict, note };
        } catch { return finish(400); }
        try {
          await appendFile(new URL('./lab/log.jsonl', import.meta.url), JSON.stringify(record) + '\n');
          finish(204);
        } catch { finish(500); }
      });
    },
  }],
});
