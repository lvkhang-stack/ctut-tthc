/**
 * Cấu hình PM2 chạy Backend trên Server Linux (Phương án cài trực tiếp không Docker).
 * Cách dùng:
 *   pm2 start deploy/ecosystem.config.cjs
 *   pm2 save
 *   pm2 startup
 *
 * Lưu ý quan trọng: GIỮ instances = 1 (fork mode) vì Backend có hàng đợi
 * LibreOffice tuần tự và bộ đệm preview PDF trên RAM (tránh xung đột tiến trình).
 */
module.exports = {
  apps: [
    {
      name: 'tthc-backend',
      cwd: './hotrothutuchanhchinh-be',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      kill_timeout: 12000,
      env: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      merge_logs: true,
      time: true,
    },
  ],
};
