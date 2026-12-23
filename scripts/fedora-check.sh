#!/bin/sh
# Proves the Linux packages on a clean Fedora, in throwaway containers (needs podman, and /dev/fuse for the AppImage part).
#   npm run dist:linux && sh scripts/fedora-check.sh [folder with the packages, default release]
# 1. The .rpm: dnf installs it on a bare Fedora and must bring in everything itself; the installed app's window draws.
# 2. The AppImage: runs on a Fedora that has no libfuse2. It carries no GTK, so the container is first given the desktop
#    libraries (and fusermount3) that Fedora Workstation already has.
# The screen (Xvfb) and Node are installed only to run the check.
set -eu
dist=$(cd "${1:-release}" && pwd)
repo=$(cd "$(dirname "$0")/.." && pwd)
image=${FEDORA_IMAGE:-registry.fedoraproject.org/fedora:latest}
tools='xorg-x11-server-Xvfb xorg-x11-xauth nodejs'

echo "== rpm on a clean $image"
podman run --rm --security-opt seccomp=unconfined --security-opt label=disable -v "$dist:/pkg:ro" -v "$repo:/src:ro" "$image" sh -euc '
  . /etc/os-release; echo "$PRETTY_NAME"
  dnf -q -y install /pkg/*.rpm >/dev/null
  dir="/opt/RT Author Desk"
  missing=$(for f in "$dir/rt-author-desk" "$dir"/*.so*; do ldd "$f"; done | grep "not found" | sort -u || true)
  [ -z "$missing" ] || { echo "MISSING LIBRARIES:"; echo "$missing"; exit 1; }
  echo "ok - dnf installed it and no library is missing"
  command -v rt-author-desk >/dev/null; ls /usr/share/applications/rt-author-desk.desktop >/dev/null; echo "ok - command and menu entry are there"
  dnf -q -y install '"$tools"' >/dev/null
  useradd -m tester
  su tester -c "cd /src && RTAD_PACKAGED_APP=\"$dir/rt-author-desk\" xvfb-run -a timeout 180 node --test test/packaged.test.cjs"
  echo "ok - the installed app opens its window"
'

echo "== AppImage on a clean $image without libfuse2"
podman run --rm --device /dev/fuse --cap-add SYS_ADMIN --security-opt seccomp=unconfined --security-opt apparmor=unconfined --security-opt label=disable -v "$dist:/pkg:ro" -v "$repo:/src:ro" "$image" sh -euc '
  dnf -q -y install gtk3 nss alsa-lib mesa-libgbm libXScrnSaver libXtst at-spi2-core libnotify fuse3 '"$tools"' >/dev/null
  if rpm -q fuse-libs >/dev/null 2>&1 || ldconfig -p | grep -q "libfuse\.so\.2"; then echo "libfuse2 is installed: this would prove nothing"; exit 1; fi
  echo "ok - libfuse2 is not on this system"
  cp /pkg/*.AppImage /tmp/app.AppImage; chmod 755 /tmp/app.AppImage
  (cd /tmp && ./app.AppImage --appimage-extract >/dev/null)
  if ls /tmp/squashfs-root/usr/lib | grep -E "indicator|gconf"; then echo "the AppImage still carries libraries it should not"; exit 1; fi
  echo "ok - no indicator or GConf library inside"
  useradd -m tester
  # The safety switches can only be read from the unpacked program, which the .rpm run above does.
  su tester -c "cd /src && RTAD_PACKAGED_APP=/tmp/app.AppImage xvfb-run -a timeout 180 node --test --test-name-pattern=window.of.the.built.app test/packaged.test.cjs"
  echo "ok - the AppImage opens its window"
'
echo "fedora check: passed"
