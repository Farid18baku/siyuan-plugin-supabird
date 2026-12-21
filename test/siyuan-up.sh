#!/bin/sh
# Starts a throwaway SiYuan 3.9.0 (kernel + web UI) on http://localhost:6806 with an empty workspace in /tmp/siyuan-ws.
# Remove afterwards: docker rm -f siyuan-test; rm -rf /tmp/siyuan-ws
mkdir -p /tmp/siyuan-ws && chmod 777 /tmp/siyuan-ws
docker run -d --name siyuan-test -p 6806:6806 -v /tmp/siyuan-ws:/siyuan/workspace -e PUID=1000 -e PGID=1000 -e SIYUAN_ACCESS_AUTH_CODE=testcode b3log/siyuan:v3.9.0 serve --workspace=/siyuan/workspace
# The API token the tests use (conf.json api.token) is set on the first start: stop, set it, start again.
sleep 15; docker stop siyuan-test >/dev/null
python3 -c "import json;p='/tmp/siyuan-ws/conf/conf.json';c=json.load(open(p));c['api']['token']='testtoken';json.dump(c,open(p,'w'))"
docker start siyuan-test >/dev/null; sleep 15
