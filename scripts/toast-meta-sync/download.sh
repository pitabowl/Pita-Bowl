#!/usr/bin/env bash
# Downloads Toast's nightly export files for the given business dates over SFTP.
#
#   download.sh <out-dir> <YYYYMMDD> [<YYYYMMDD> ...]
#
# Needs TOAST_SFTP_HOST, TOAST_SFTP_USER, TOAST_EXPORT_ID and TOAST_SFTP_PRIVATE_KEY.
# Optional TOAST_SFTP_KNOWN_HOSTS pins Toast's server key; without it the key is
# accepted on first use. Toast keeps each day's files for 7 days.
# Prints file counts only. The files contain customer contact details, so they
# stay on the runner and are never uploaded as artifacts.
set -euo pipefail

out="${1:?usage: download.sh <out-dir> <YYYYMMDD>...}"
shift
: "${TOAST_SFTP_HOST:?}" "${TOAST_SFTP_USER:?}" "${TOAST_EXPORT_ID:?}" "${TOAST_SFTP_PRIVATE_KEY:?}"

umask 077
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
key="$work/key"
printf '%s\n' "$TOAST_SFTP_PRIVATE_KEY" > "$key"
chmod 600 "$key"

known="$work/known_hosts"
if [ -n "${TOAST_SFTP_KNOWN_HOSTS:-}" ]; then
  printf '%s\n' "$TOAST_SFTP_KNOWN_HOSTS" > "$known"
  hostcheck=yes
else
  : > "$known"
  hostcheck=accept-new
fi

status=0
for d in "$@"; do
  mkdir -p "$out/$d"
  if ! sftp -q -i "$key" -o BatchMode=yes -o StrictHostKeyChecking="$hostcheck" \
      -o UserKnownHostsFile="$known" -b - "$TOAST_SFTP_USER@$TOAST_SFTP_HOST" >/dev/null <<EOF
-get $TOAST_EXPORT_ID/$d/OrderDetails.csv $out/$d/
-get $TOAST_EXPORT_ID/$d/CheckDetails.csv $out/$d/
-get $TOAST_EXPORT_ID/$d/PaymentDetails.csv $out/$d/
EOF
  then
    echo "$d: could not connect to Toast's SFTP server"
    status=1
    continue
  fi
  echo "$d: $(find "$out/$d" -name '*.csv' | wc -l | tr -d ' ') file(s)"
done
exit "$status"
