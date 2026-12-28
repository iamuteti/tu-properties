#!/bin/bash
# Backs up the database, only when there are migrations still to apply.
#   bash backup-if-migrating.sh <backend folder>
# A failed backup exits non-zero, so the deploy stops before migrating.
set -euo pipefail

cd "$1"

# Exits 0 only when the database is up to date. Anything else, including a
# status check that could not run, takes a backup.
if npx prisma migrate status; then
  echo "No schema changes: skipping the database backup."
  exit 0
fi

umask 077
mkdir -p "$HOME/backups"
export BACKUP_FILE="$HOME/backups/tu-properties_predeploy_$(date +%F_%H%M%S).sql.gz"

# The password may hold an unencoded @, which pg_dump cannot read from the URL,
# so the parts are passed separately. Nothing secret is printed.
node -e '
require("dotenv").config({ quiet: true });
const m = /^postgres(?:ql)?:\/\/([^:]+):(.*)@([^@\/]+)\/([^?]+)/.exec(process.env.DATABASE_URL || "");
if (!m) { console.error("Could not read DATABASE_URL."); process.exit(1); }
const [host, port = "5432"] = m[3].split(":");
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const run = require("child_process").spawnSync("bash", ["-c", "set -o pipefail; pg_dump | gzip > \"$BACKUP_FILE\""], {
  stdio: "inherit",
  env: { ...process.env, PGUSER: decode(m[1]), PGPASSWORD: decode(m[2]), PGHOST: host, PGPORT: port, PGDATABASE: m[4] },
});
process.exit(run.status ?? 1);
'

gzip -t "$BACKUP_FILE"
echo "Database backed up to $BACKUP_FILE"
