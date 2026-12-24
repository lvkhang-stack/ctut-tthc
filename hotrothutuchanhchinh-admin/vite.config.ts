import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const basePath = env.VITE_BASE_PATH || process.env.VITE_BASE_PATH || '/';

  return {
    base: basePath,
    plugins: [react()],
    resolve: {
      // Prefer TypeScript sources. Emitted .js files beside them would otherwise
      // win and hide routes and forms that only exist in the .tsx modules.
      extensions: ['.mjs', '.ts', '.tsx', '.js', '.mts', '.jsx', '.json'],
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Đổi đuôi .mjs (như pdf.worker.min.mjs) sang .js để mọi máy chủ Nginx/Apache
          // luôn trả đúng MIME application/javascript và tránh cache .mjs lỗi trên trình duyệt.
          assetFileNames: (assetInfo) => {
            const assetName = assetInfo.name || '';
            if (assetName.endsWith('.mjs')) {
              return 'assets/[name]-[hash].js';
            }
            return 'assets/[name]-[hash][extname]';
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:5000',
          changeOrigin: true,
        },
      },
    },
  };
});
