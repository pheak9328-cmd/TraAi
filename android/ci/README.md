# CI signing key

`debug.keystore` is a **debug** signing key, committed on purpose.

Traspotify ships debug-signed APKs built by GitHub Actions. Every runner would
otherwise generate its own random debug key, so each release would carry a
different signature and Android would refuse to install an update over the
previous one (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) — breaking the in-app
updater. The workflow copies this fixed key to `~/.android/debug.keystore`
before building, so every release shares one signature and updates install
in place.

This is not a release secret: debug keys are public by design (alias
`androiddebugkey`, password `android`). A production release key must never be
committed — keep it in `signing.properties` + a private keystore as the release
signing config expects.

Certificate SHA-256:
`1B:04:C6:C6:DB:35:98:C1:36:AE:D5:53:75:77:A8:47:92:4A:05:51:E0:AD:A6:5B:8F:40:65:D2:86:D5:04:8F`
