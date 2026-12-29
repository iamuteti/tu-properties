// PM2 rebuilds the demo organizations once a day, and once whenever this file is
// (re)started. Real organizations are not touched: see src/prisma/demo-wipe.ts.
const path = require('path');

module.exports = {
  apps: [
    {
      name: 'properties-demo-reset',
      cwd: path.join(__dirname, '..'),
      script: 'dist/prisma/demo-reset.js',
      autorestart: false,
      // Server time (UTC): 04:00 in Nairobi.
      cron_restart: '0 1 * * *',
    },
  ],
};
