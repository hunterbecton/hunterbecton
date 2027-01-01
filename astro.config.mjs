import { defineConfig } from 'astro/config';
import copyEditor from './scripts/copy-editor.mjs';

export default defineConfig({
  site: 'https://www.hunterbecton.com',
  trailingSlash: 'always',
  integrations: [copyEditor],
  devToolbar: { placement: 'bottom-left' },
});
