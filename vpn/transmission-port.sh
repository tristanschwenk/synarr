#!/bin/sh
# Gluetun runs this each time Proton VPN gives a new forwarded port:
#   VPN_PORT_FORWARDING_UP_COMMAND=/bin/sh /scripts/transmission-port.sh {{PORTS}}
# It sets that port as Transmission's peer port through the RPC API.
# Transmission shares the vpn container's network, so it answers on 127.0.0.1.
# Uses GNU wget and sed: the Gluetun image has no curl.

PORT="${1%%,*}" # first port if Gluetun passes a list
URL="http://127.0.0.1:9091/transmission/rpc"

case "$PORT" in
  '' | *[!0-9]*) echo "transmission-port: invalid port '$1'" >&2; exit 1 ;;
esac

# Transmission refuses RPC calls without a session id. It sends one in a 409 reply.
# Retry while Transmission is still starting.
SID=""
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  SID=$(wget -S -q -O /dev/null "$URL" 2>&1 \
    | sed -n 's/.*X-Transmission-Session-Id: *\([A-Za-z0-9]*\).*/\1/p' | head -n 1)
  [ -n "$SID" ] && break
  sleep 5
done

if [ -z "$SID" ]; then
  echo "transmission-port: Transmission RPC not reachable at $URL" >&2
  exit 1
fi

wget -q -O - \
  --header "X-Transmission-Session-Id: $SID" \
  --header "Content-Type: application/json" \
  --post-data "{\"method\":\"session-set\",\"arguments\":{\"peer-port\":$PORT,\"peer-port-random-on-start\":false,\"port-forwarding-enabled\":false}}" \
  "$URL" && echo && echo "transmission-port: peer port set to $PORT"
