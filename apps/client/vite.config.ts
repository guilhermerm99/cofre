import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // O Discord abre a Activity pelo túnel/URL mapping; HMR via proxy precisa desse host liberado.
    allowedHosts: true,
    proxy: { '/.proxy/api': { target: 'http://127.0.0.1:8787', ws: true, rewrite: (p) => p.replace(/^\/\.proxy/, '') } },
  },
  build: { target: 'es2022' },
});
