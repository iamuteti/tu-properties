#!/bin/bash
# Runs on the VPS, started by deploy.ps1. Unpacks the release into a staging
# folder, then swaps it into the folders PM2 already runs from.
# .env files, uploads, logs and node_modules are left in place.
set -euo pipefail

API_NAME="$1"
FRONT_NAME="$2"
ARCHIVE="$HOME/tu-properties-release.tar.gz"

# NODE_ENV=production makes npm skip devDependencies, where the prisma CLI lives.
unset NODE_ENV

# Non-interactive SSH sessions do not load nvm, so node and pm2 can be missing.
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  set +u
  . "$HOME/.nvm/nvm.sh"
  set -u
fi
command -v pm2 >/dev/null || { echo "pm2 is not on PATH for this SSH session."; exit 1; }

app_dir() {
  pm2 jlist | node -e '
    let s = "";
    process.stdin.on("data", d => s += d).on("end", () => {
      const list = JSON.parse(s.slice(s.indexOf("[{")));
      const app = list.find(a => a.name === process.argv[1]);
      if (app) console.log(app.pm2_env.pm_cwd);
    });' "$1"
}

API_DIR="$(app_dir "$API_NAME")"
FRONT_DIR="$(app_dir "$FRONT_NAME")"
[ -n "$API_DIR" ] || { echo "PM2 has no process named $API_NAME."; exit 1; }
[ -n "$FRONT_DIR" ] || { echo "PM2 has no process named $FRONT_NAME."; exit 1; }
echo "API folder:      $API_DIR"
echo "Frontend folder: $FRONT_DIR"

STAGE="$(mktemp -d "$HOME/tu-properties-stage.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT
tar -xzf "$ARCHIVE" -C "$STAGE"

# Reinstall packages when the lockfile differs from the one they were last
# installed from. The marker lives inside node_modules, so it tracks what is
# really installed and not just which lockfile is in the folder.
sync_packages() {
  local new="$1" dir="$2"
  shift 2
  local marker="$dir/node_modules/.deploy-lock"
  cp "$new/package.json" "$new/package-lock.json" "$dir/"
  if cmp -s "$new/package-lock.json" "$marker"; then
    return
  fi
  echo "Installing packages in $dir"
  (cd "$dir" && npm ci --include=dev "$@")
  cp "$new/package-lock.json" "$marker"
}

# Replace a build folder, keeping the old one as <name>.previous.
swap() {
  local new="$1" target="$2"
  rm -rf "$target.previous"
  if [ -e "$target" ]; then mv "$target" "$target.previous"; fi
  mv "$new" "$target"
}

# The Prisma files go first: the backend's postinstall generates the client from them.
mkdir -p "$API_DIR/src/prisma" "$API_DIR/scripts"
rm -rf "$API_DIR/src/prisma/migrations"
cp -r "$STAGE/backend/src/prisma/." "$API_DIR/src/prisma/"
cp -r "$STAGE/backend/scripts/." "$API_DIR/scripts/"
cp "$STAGE/backend/prisma.config.ts" "$API_DIR/"

sync_packages "$STAGE/backend" "$API_DIR" --legacy-peer-deps
sync_packages "$STAGE/frontend" "$FRONT_DIR"

# The schema can change while the lockfile does not, so always regenerate.
(cd "$API_DIR" && npm run db:generate)

# Migrate before swapping: if it fails, the old build stays in place.
bash "$API_DIR/scripts/backup-if-migrating.sh" "$API_DIR"
(cd "$API_DIR" && npx prisma migrate deploy)

swap "$STAGE/backend/dist" "$API_DIR/dist"
swap "$STAGE/frontend/.next" "$FRONT_DIR/.next"
mkdir -p "$FRONT_DIR/public" "$FRONT_DIR/scripts"
cp -r "$STAGE/frontend/public/." "$FRONT_DIR/public/"
cp -r "$STAGE/frontend/scripts/." "$FRONT_DIR/scripts/"
cp "$STAGE/frontend/next.config.ts" "$FRONT_DIR/"

pm2 restart "$API_NAME" "$FRONT_NAME"

# The daily demo rebuild; starting it also rebuilds the demo now, on the new code.
pm2 startOrRestart "$API_DIR/scripts/demo-reset.config.js"
pm2 save
rm -f "$ARCHIVE"
sleep 5
pm2 list
