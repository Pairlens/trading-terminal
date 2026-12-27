set -x
mkdir -p /tmp/ios-start; cp ios-start-check/urls.txt /tmp/ios-start/urls.txt
which xcodegen || brew install -q xcodegen
(cd ios-start-check && xcodegen -q)
xcrun simctl list devices available > /tmp/ios-start/devices.txt
UDID=$(xcrun simctl list devices available -j | python3 -c "
import json,sys,os
d=json.load(sys.stdin)['devices'];want=os.environ['OS'].replace(' ','-').replace('.','-')
print([x['udid'] for k,v in d.items() if k.endswith(want) for x in v if x['name']==os.environ['DEVICE']][0])")
xcrun simctl boot $UDID; xcrun simctl bootstatus $UDID -b
xcrun simctl ui $UDID appearance dark
xcodebuild build-for-testing -project ios-start-check/Start.xcodeproj -scheme Start -destination "id=$UDID" -derivedDataPath /tmp/dd -quiet
xcrun simctl io $UDID recordVideo --codec h264 -f /tmp/ios-start/film.mov & REC=$!
sleep 3; python3 -c "import time;print(time.time(),'film')" >> /tmp/ios-start/notes.txt
xcodebuild test-without-building -project ios-start-check/Start.xcodeproj -scheme Start -destination "id=$UDID" -derivedDataPath /tmp/dd 2>&1 | tail -40
kill -INT $REC; wait $REC; sleep 2
ls -la /tmp/ios-start; true
