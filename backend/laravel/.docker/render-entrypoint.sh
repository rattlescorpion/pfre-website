#!/bin/sh
set -eu

: "${PORT:=10000}"
export PORT

envsubst '${PORT}' < /etc/apache2/ports.conf.template > /etc/apache2/ports.conf
envsubst '${PORT}' < /etc/apache2/sites-available/000-default.conf.template > /etc/apache2/sites-available/000-default.conf

# Do not run migrations or seeders at container startup. The shared Neon
# schema is managed separately and must never be changed by deployment boot.
exec apache2-foreground
