#!/usr/bin/env bash
# Builds the artefacts into dist/: one portable zip per target, from the binaries
# that cargo built and the XPI that `scripts/package.sh` builds, plus the Chromium
# extension as one zip of its own.
#
# Nothing is compiled here. A missing binary is an error that names the command
# which produces it, because "no file at that path" is the least useful sentence
# a build script can print.
#
# Usage: scripts/bundle.sh [--binary <target>=<path>]...
set -euo pipefail

REPO_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$REPO_ROOT/dist"
MANIFEST="$REPO_ROOT/extension/manifest.json"
CHROMIUM_MANIFEST="$REPO_ROOT/chromium/manifest.json"
CHROMIUM_DIR="$REPO_ROOT/chromium"
CARGO_TARGET_DIR="$REPO_ROOT/bridge-rs/target"
PORTABLE_DIR="$REPO_ROOT/deploy/portable"
GUIDE_DIR="$REPO_ROOT/docs/portable"

# The two targets this bundle ships. The triple is the cargo directory; the label
# is the platform half of the artefact name. Two names on purpose — renaming the
# artefact is not renaming a cargo target.
TARGETS=(x86_64-unknown-linux-musl x86_64-pc-windows-gnu)

usage() {
  cat <<'EOF'
usage: scripts/bundle.sh [--binary <target>=<path>]...

Writes dist/browser-control-<version>-<linux|windows>-x86_64.zip for both targets
and dist/browser-control-<version>-chromium.zip from chromium/.
  --binary TARGET=PATH  take the bridge for TARGET from PATH instead of
                        bridge-rs/target/TARGET/release/ (repeatable)
  --help                this text

TARGET is one of: x86_64-unknown-linux-musl, x86_64-pc-windows-gnu
EOF
}

fail() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}

platform_of() {
  case "$1" in
    x86_64-unknown-linux-musl) printf 'linux' ;;
    x86_64-pc-windows-gnu) printf 'windows' ;;
    *) fail "unknown target: $1" ;;
  esac
}

binary_name_of() {
  case "$1" in
    x86_64-pc-windows-gnu) printf 'browser-control-bridge.exe' ;;
    *) printf 'browser-control-bridge' ;;
  esac
}

start_script_of() {
  case "$1" in
    x86_64-pc-windows-gnu) printf 'start.cmd' ;;
    *) printf 'start.sh' ;;
  esac
}

is_known_target() {
  local candidate="$1" target
  for target in "${TARGETS[@]}"; do
    [[ "$candidate" == "$target" ]] && return 0
  done
  return 1
}

declare -A BINARY_PATH=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --binary)
      [[ $# -ge 2 ]] || fail "--binary needs <target>=<path>"
      target="${2%%=*}"
      path="${2#*=}"
      [[ "$target" != "$2" && -n "$path" ]] || fail "--binary needs <target>=<path>, got: $2"
      is_known_target "$target" \
        || fail "unknown target for --binary: $target (known: ${TARGETS[*]})"
      BINARY_PATH["$target"]="$path"
      shift 2
      ;;
    --help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      fail "unknown argument: $1"
      ;;
  esac
done

[[ -f "$MANIFEST" ]] || fail "no extension/manifest.json under $REPO_ROOT/extension"
[[ -f "$CHROMIUM_MANIFEST" ]] || fail "no chromium/manifest.json under $CHROMIUM_DIR"
command -v zip >/dev/null 2>&1 || fail "zip is not installed"
command -v unzip >/dev/null 2>&1 || fail "unzip is not installed (it verifies the archive)"

# One version, one source: the manifest. The XPI, both portable zip names and the
# Chromium zip read it here, so the three artefacts of one run cannot carry different
# versions.
version="$(node -e '
  const fs = require("fs");
  process.stdout.write(JSON.parse(fs.readFileSync(process.argv[1], "utf8")).version);
' "$MANIFEST")"
[[ -n "$version" ]] || fail "could not read the version from extension/manifest.json"

# The Chromium zip carries the version of this run, so one release cannot name two
# versions. Compared instead of read a second time: a bump in one manifest only is
# the mistake worth stopping for, and silence would ship the mismatched pair.
chromium_version="$(node -e '
  const fs = require("fs");
  process.stdout.write(JSON.parse(fs.readFileSync(process.argv[1], "utf8")).version);
' "$CHROMIUM_MANIFEST")" || fail "could not read the version from chromium/manifest.json"
[[ "$chromium_version" == "$version" ]] || fail "chromium/manifest.json says $chromium_version, extension/manifest.json says $version
all three artefacts of one run carry the extension version — bump both manifests or none"

# Resolve every binary before the first artefact is written: a run that stops
# halfway leaves a dist/ that looks built and is not.
for target in "${TARGETS[@]}"; do
  binary="${BINARY_PATH[$target]:-$CARGO_TARGET_DIR/$target/release/$(binary_name_of "$target")}"
  if [[ ! -f "$binary" ]]; then
    fail "no binary for $target at $binary
build it with: cargo build --release --manifest-path bridge-rs/Cargo.toml --target $target
or point at one with: scripts/bundle.sh --binary $target=<path>"
  fi
  BINARY_PATH["$target"]="$binary"
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

xpi="$work/browser-control-$version.xpi"
if ! bash "$REPO_ROOT/scripts/package.sh" --out-dir "$work" >/dev/null; then
  fail "the XPI could not be built — run scripts/package.sh to see why"
fi
[[ -f "$xpi" ]] || fail "no XPI at $xpi — run scripts/package.sh"

mkdir -p "$DIST_DIR"

for target in "${TARGETS[@]}"; do
  platform="$(platform_of "$target")"
  root="browser-control-$version-$platform-x86_64"
  stage="$work/$root"
  start_script="$(start_script_of "$target")"

  mkdir -p "$stage"

  # 0755 on the binary and on start.sh. `upload-artifact` hands back files
  # without their mode, and `zip` stores whatever mode it finds: a -rw-r--r--
  # bridge is a zip the user cannot start, which is only noticed on their
  # machine.
  cp "${BINARY_PATH[$target]}" "$stage/$(binary_name_of "$target")"
  chmod 0755 "$stage/$(binary_name_of "$target")"
  cp "$PORTABLE_DIR/$start_script" "$stage/$start_script"
  chmod 0755 "$stage/$start_script"

  cp "$xpi" "$stage/"
  cp "$PORTABLE_DIR/README.txt" "$stage/"
  cp "$GUIDE_DIR/FIREFOX.md" "$stage/"
  cp "$GUIDE_DIR/CLIENTS.md" "$stage/"

  artifact="$DIST_DIR/$root.zip"
  rm -f "$artifact"
  (cd "$work" && zip -q -r "$artifact" "$root")

  # Verify the archive instead of trusting the zip call: six files plus the
  # folder entry, and nothing else — no data/, no target/ leftovers, no .git.
  entries="$(unzip -Z1 "$artifact")"
  count="$(printf '%s\n' "$entries" | grep -c .)"
  [[ "$count" -eq 7 ]] || fail "$artifact has $count entries, expected 7"

  expected=(
    "$root/"
    "$root/$(binary_name_of "$target")"
    "$root/browser-control-$version.xpi"
    "$root/$start_script"
    "$root/README.txt"
    "$root/FIREFOX.md"
    "$root/CLIENTS.md"
  )
  for name in "${expected[@]}"; do
    printf '%s\n' "$entries" | grep -qxF "$name" || fail "$artifact has no entry $name"
  done

  printf 'built %s (%s entries, version %s)\n' "$artifact" "$count" "$version"
done

# The Chromium extension as one zip. A wrapper folder, because "Extract here" then
# leaves exactly the directory Chrome and Edge want behind "Load unpacked" — a
# directory, not a file. Nothing from extension/ goes in: this build carries PNG
# icons where the Firefox one carries SVG, and two builds of one ID never run side
# by side anyway.
chromium_root="browser-control-$version-chromium"
chromium_stage="$work/$chromium_root"
mkdir -p "$chromium_stage"
cp -R "$CHROMIUM_DIR/." "$chromium_stage/"

chromium_artifact="$DIST_DIR/$chromium_root.zip"
rm -f "$chromium_artifact"
(cd "$work" && zip -q -r "$chromium_artifact" "$chromium_root")

# Verified against the folder, not against a number: the list of files is what
# "complete" means, and a count here would age the day chromium/ grows.
chromium_entries="$(unzip -Z1 "$chromium_artifact")"
while IFS= read -r entry; do
  [[ "$entry" == "$chromium_root"/* ]] \
    || fail "$chromium_artifact has an entry outside $chromium_root/: $entry"
done <<< "$chromium_entries"

packed="$(printf '%s\n' "$chromium_entries" | grep -v '/$' | sed "s|^$chromium_root/||" | sort)"
on_disk="$(cd "$CHROMIUM_DIR" && find . -type f | sed 's|^\./||' | sort)"
[[ "$packed" == "$on_disk" ]] || fail "$chromium_artifact does not carry exactly the files under chromium/
only in the zip:
$(comm -23 <(printf '%s\n' "$packed") <(printf '%s\n' "$on_disk"))
only in chromium/:
$(comm -13 <(printf '%s\n' "$packed") <(printf '%s\n' "$on_disk"))"

chromium_count="$(printf '%s\n' "$packed" | grep -c .)"
printf 'built %s (%s files, version %s)\n' "$chromium_artifact" "$chromium_count" "$version"
