# Copyright (c) 2026 Juan Ignacio Molina Estrada
# SPDX-License-Identifier: FSL-1.1-Apache-2.0
set -x
mkdir -p /tmp/ios-start; cp ios-start-check/urls.txt /tmp/ios-start/urls.txt
(node ios-start-check/serve.mjs "$PWD/site-build" > /tmp/ios-start/serve.txt 2>&1 &)
which xcodegen || brew install -q xcodegen
(cd ios-start-check && xcodegen -q)
xcrun simctl list devices available > /tmp/ios-start/devices.txt
UDID=$(xcrun simctl list devices available -j | python3 -c "
import json,sys,os
d=json.load(sys.stdin)['devices'];want='SimRuntime.'+os.environ['OS'].replace(' ','-')+'-'
have=[(k,x) for k,v in sorted(d.items(),reverse=True) if want in k for x in v]
best=[x for n in ('iPhone 18 Pro','iPhone 17 Pro','iPhone 17','iPhone 16 Pro') for k,x in have if x['name']==n]
print((best or [x for k,x in have if 'iPhone' in x['name']])[0]['udid'])")
xcodebuild -version > /tmp/ios-start/xcode.txt; ls /Applications >> /tmp/ios-start/xcode.txt; echo "$UDID" >> /tmp/ios-start/xcode.txt
xcrun simctl boot $UDID; xcrun simctl bootstatus $UDID -b
xcrun simctl ui $UDID appearance dark
xcodebuild build-for-testing -project ios-start-check/Start.xcodeproj -scheme Start -destination "id=$UDID" -derivedDataPath /tmp/dd -quiet
xcrun simctl io $UDID recordVideo --codec h264 -f /tmp/ios-start/film.mov & REC=$!
sleep 3; python3 -c "import time;print(time.time(),'film')" >> /tmp/ios-start/notes.txt
xcodebuild test-without-building -project ios-start-check/Start.xcodeproj -scheme Start -destination "id=$UDID" -derivedDataPath /tmp/dd 2>&1 | tail -40
kill -INT $REC; wait $REC; sleep 2
ls -la /tmp/ios-start; true
