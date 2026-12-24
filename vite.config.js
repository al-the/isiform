import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { validateRoadmapMarkdown, buildRoadmapXml } from './shared/roadmap.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function roadmapXmlSyncPlugin() {
  const syncXml = () => {
    const mdPath = path.join(__dirname, 'ROADMAP.md');
    const xmlPath = path.join(__dirname, 'public', 'roadmap.xml');
    if (!fs.existsSync(mdPath)) return;
    const md = fs.readFileSync(mdPath, 'utf8');
    const result = validateRoadmapMarkdown(md);
    if (!result.valid) {
      throw new Error(`Invalid ROADMAP.md:\n${result.errors.join('\n')}`);
    }
    const xml = buildRoadmapXml(result.parsed);
    const current = fs.existsSync(xmlPath) ? fs.readFileSync(xmlPath, 'utf8') : '';
    if (current !== xml) {
      fs.writeFileSync(xmlPath, xml, 'utf8');
    }
  };

  return {
    name: 'isiform-roadmap-xml-sync',
    buildStart() {
      syncXml();
    },
    handleHotUpdate({ file }) {
      if (file.endsWith('ROADMAP.md')) {
        syncXml();
      }
    },
  };
}

export default defineConfig({
  plugins: [roadmapXmlSyncPlugin(), react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
