# stage.sh <version> : like the publish step, from the fake-cloud copy
set -e; cd "$GITHUB_WORKSPACE"
rm -rf /tmp/site_$1; mkdir /tmp/site_$1; cp -r index.html *.js *.css data /tmp/site_$1/
for d in data data/revelstoke data/edmonton; do cp /tmp/site/$d/clouds.png /tmp/site/$d/grids.js /tmp/site_$1/$d/; done; cp /tmp/site/data/kp.js /tmp/site/data/updated.json /tmp/site_$1/data/
sed -i "s/?v=dev/?v=$1/g" /tmp/site_$1/index.html; node tools/offline_list.js /tmp/site_$1
