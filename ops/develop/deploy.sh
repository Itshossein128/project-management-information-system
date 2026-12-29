#!/usr/bin/env bash
# Run only from a new, immutable develop release directory.
set -euo pipefail
umask 077
root=/opt/velora-develop
prod=/opt/building-management
export RELEASE=${1:?missing commit}
[[ $RELEASE =~ ^[0-9a-f]{40}$ && $PWD == "$root/releases/$RELEASE" && $(pwd -P) == "$PWD" ]]
exec 9>/var/lock/velora-deploy.lock
flock -w 300 9
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES DB_PASSWORD S3_PASSWORD SETUP_TOKEN APP_KEY

# Read-only discovery; never run up, build or migrate against this project.
live() {
  (cd "$prod" && docker compose -f docker-compose.customer.yml -f docker-compose.production.yml ps -q "$1")
}
router=$(live traefik)
live_web=$(live web)
live_api=$(live api)
live_db=$(live postgres)
[[ -n $router && -n $live_web && -n $live_api && -n $live_db ]]
INGRESS_NETWORK=$(docker inspect -f '{{range $name, $network := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$router")
[[ $INGRESS_NETWORK =~ ^[A-Za-z0-9_.-]+$ && $INGRESS_NETWORK != velora-develop_default ]]
export INGRESS_NETWORK
route_dir="$prod/infra/traefik/dynamic"
target="$route_dir/velora-develop.yml"
test -d "$route_dir"
if [[ -f $target ]]; then
  grep -q '^    develop-only:' "$target" || exit 1
fi
# Only reuse immutable, dependency-compatible runtime layers. Application code,
# environment, volumes, DB and all writable layers belong to this release.
(cd "$prod" && sha256sum --check --quiet "$OLDPWD/runtime.sha256") || {
  echo "Runtime dependencies changed. Rebuild a matching runtime before deploying." >&2
  exit 1
}
docker tag "$(docker inspect -f '{{.Image}}' "$live_web")" "velora-develop-web:$RELEASE"
docker tag "$(docker inspect -f '{{.Image}}' "$live_api")" "velora-develop-api:$RELEASE"
chmod 700 "$root"
if [[ ! -f $root/.env ]]; then
  ! docker volume inspect velora-develop_pgdata >/dev/null 2>&1 || { echo "Existing volume without credentials"; exit 1; }
  python3 - "$root/.env" <<'PY'
import os, secrets, sys
with open(sys.argv[1], 'x') as out:
    for key in ('APP_KEY', 'DB_PASSWORD', 'SETUP_TOKEN', 'S3_PASSWORD'):
        print(key, secrets.token_hex(32), sep='=', file=out)
PY
fi
dc() {
  docker compose -p velora-develop --env-file "$root/.env" -f "$PWD/compose.yml" "$@"
}
dc config --quiet
dc up -d --wait --wait-timeout 130 postgres redis minio
db=$(dc ps -q postgres)
[[ $db && $db != "$live_db" ]]
[[ $(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$db") == velora-develop ]]
[[ $(docker inspect -f '{{range .Mounts}}{{.Name}}{{end}}' "$db") == velora-develop_pgdata ]]
[[ $(docker inspect -f '{{range $net, $v := .NetworkSettings.Networks}}{{$net}}{{end}}' "$db") == velora-develop_default ]]
# Only the preview DB and object store are reachable by Compose service name.
dc run --rm --no-deps -T api python - <<'PY'
import boto3, os, psycopg
from urllib.parse import urlparse
url = os.environ["DATABASE_URL"]
assert (urlparse(url).hostname, urlparse(url).path) == ("postgres", "/velora_develop")
with psycopg.connect(url) as conn:
    assert conn.execute("select current_database(), current_user").fetchone() == ("velora_develop", "velora_develop")
s3 = boto3.client("s3", endpoint_url="http://minio:9000", region_name="us-east-1")
bucket = os.environ["AWS_STORAGE_BUCKET_NAME"]
if not any(b["Name"] == bucket for b in s3.list_buckets()["Buckets"]):
    s3.create_bucket(Bucket=bucket)
PY
dc run --rm --no-deps -T api python manage.py migrate --noinput >migration.log
dc up -d --wait --wait-timeout 125 api web gateway
dc exec -T web node - <<'JS'
const http = require("node:http");
function probe(path) {
  return new Promise((resolve,reject) => {
    http.get({hostname:"gateway",port:8081,path,headers:{Host:"toop-e-ghelgheli-2.ir"}},res=>{
      let value="";
      res.on("data",chunk=>value+=chunk);
      res.on("end",()=>res.statusCode===200?resolve(value):reject(new Error(path+" status "+res.statusCode)));
    }).on("error",reject);
  });
}
(async()=>{
  if (!(await probe("/login")).includes("Velora · DEV")) throw Error("wrong web build");
  const setup=JSON.parse(await probe("/api/auth/setup/status/"));
  if(!setup.requires_setup_token || setup.allow_public_registration) throw Error("unsafe bootstrap");
  console.log("Develop UI and protected setup endpoint verified");
})().catch(err=>{ console.error(err.message); process.exit(1); });
JS

[[ $(live web) == "$live_web" && $(live api) == "$live_api" && $(live postgres) == "$live_db" && $(live traefik) == "$router" ]]
# No restart or change to the production Compose project. The file provider
# watches this directory. Keep the route in place on outage to fail closed.
if ! cmp -s route.yml "$target"; then
  pending=$(mktemp "$route_dir/.develop-XXXXXXXX")
  install -m 644 route.yml "$pending"
  mv -f "$pending" "$target"
fi
ln -sfn "$PWD" "$root/current"
for attempt in {1..20}; do
  if curl -fsS --max-time 5 -H 'Host: toop-e-ghelgheli-2.ir' -D preview.headers -o preview.health http://127.0.0.1/api/health/ &&
     grep -qi '^X-Velora-Environment: develop' preview.headers &&
     grep -q '"ok"' preview.health; then break; fi
  sleep 2
done
grep -qi '^X-Velora-Environment: develop' preview.headers
grep -q '"ok"' preview.health
curl -fsS --max-time 10 -H 'Host: velora-project-management.ir' -D main.headers -o main.health http://127.0.0.1/api/health/
! grep -qi '^X-Velora-Environment:' main.headers || exit 1
grep -q '"ok"' main.health
echo "Develop deployed and both routing checks passed"
