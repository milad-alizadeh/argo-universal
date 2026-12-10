#!/bin/zsh
# usage: sample.sh <udid> <label> <minutes> ; samples the App and the widget extension every 30 s.
udid=$1; label=$2; minutes=$3; out=/tmp/tidy-thicket/prof/$label.csv
pid_of() { pgrep -f "CoreSimulator/Devices/$udid/.*/$1" | head -1 }
row() {
  local name=$1 pid=$2
  [[ -z $pid ]] && { echo "$(date +%s),$name,,,,"; return }
  local fp=$(vmmap --summary $pid 2>/dev/null | awk -F': *' '/^Physical footprint:/{print $2}' | head -1)
  local peak=$(vmmap --summary $pid 2>/dev/null | awk -F': *' '/^Physical footprint \(peak\):/{print $2}' | head -1)
  local cpu=$(ps -o cputime= -p $pid | tr -d ' ')
  local thr=$(ps -M -p $pid 2>/dev/null | tail -n +2 | wc -l | tr -d ' ')
  echo "$(date +%s),$name,$pid,$fp,$peak,$cpu,$thr"
}
echo "epoch,process,pid,footprint,peak,cputime,threads" > $out
end=$(( $(date +%s) + minutes*60 ))
while (( $(date +%s) <= end )); do
  row Argo "$(pid_of 'Argo.app/Argo')" >> $out
  row Widgets "$(pid_of 'ExpoWidgetsTarget.appex/ExpoWidgetsTarget')" >> $out
  sleep 30
done
