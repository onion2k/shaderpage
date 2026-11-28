import { defineConfig } from 'vite';
import { wgslMinify } from './tools/wgsl-minify';

export default defineConfig({
  server: { port: 5182, strictPort: true },
  plugins: [wgslMinify()],
});
