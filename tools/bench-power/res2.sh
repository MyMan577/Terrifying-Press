# res2.sh <sha> <secs>: wait for the run of that commit, fetch logs
R=repos/myman577/terrifying-press
for i in $(seq 20); do ID=$(gh api "$R/actions/runs?head_sha=$1&per_page=10" --jq '[.workflow_runs[]|select(.name|startswith("Power"))][0].id'); [ "$ID" != null ] && [ -n "$ID" ] && break; sleep 5; done
end=$((SECONDS+${2:-500})); while [ $SECONDS -lt $end ]; do s=$(gh api "$R/actions/runs/$ID" --jq .status); [ "$s" = completed ] && break; sleep 8; done
echo run $ID $s; mkdir -p /tmp/logs/$ID; ln -sfn /tmp/logs/$ID /tmp/logs/last
for j in $(gh api "$R/actions/runs/$ID/jobs?per_page=50" --jq '.jobs[]|select(.status=="completed")|"\(.id):\(.name|gsub(" ";"_")):\(.conclusion)"'); do n=$(echo $j|cut -d: -f2); gh api "$R/actions/jobs/${j%%:*}/logs" | sed 's/^[^ ]* //' > /tmp/logs/$ID/$n.txt & echo "$j"; done; wait
