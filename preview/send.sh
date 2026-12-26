set -e; export GITHUB_REPOSITORY=none/none GH_TOKEN=none TEST_TOPIC=cstest-sv-$(head -c4 /dev/urandom | xxd -p); echo "topic $TEST_TOPIC"
for sim in '{"cloud":5,"kp":6,"moon":"dark"}' '{"kp":5}' ; do rm -f /tmp/fakelog.json; echo "== $sim"; export SIM="$sim"; node tools/alerts.js plan /tmp/site /tmp/plan.json | tail -1
 node -e 'const fs=require("fs"),P=JSON.parse(fs.readFileSync("/tmp/plan.json"));P.places=P.places.filter(p=>p.id.startsWith("near-"));fs.writeFileSync("/tmp/plan.json",JSON.stringify(P))'
 node -r ./preview/fakelog.js tools/alerts.js send /tmp/plan.json; node -r ./preview/fakelog.js tools/alerts.js send /tmp/plan.json; sleep 2; done
for t in near-portage-good near-portage-exceptional near-revelstoke-town-good; do echo "-- $t"; curl -sS "https://ntfy.sh/$TEST_TOPIC-$t/json?poll=1"; done
