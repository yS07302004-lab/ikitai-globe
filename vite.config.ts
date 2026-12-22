import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode preview` は確認用に、すべてを1つのHTMLへまとめる
export default defineConfig(({ mode }) => ({
  base: './',
  json: { stringify: true },
  plugins: mode === 'preview' ? [viteSingleFile()] : [],
}));
