#!/bin/sh
# Apply pending migrations, then replace this shell with the API process.
set -eu
node db/migrate.mjs
exec node dist/main.js
