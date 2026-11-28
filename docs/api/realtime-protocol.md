# Real-time Protocol (WebSocket)

Endpoint: `ws(s)://<origin>/ws`, proxied by nginx to the backend `ws` server. The protocol is server → client only. Client messages are ignored, except an optional `{ "type": "PONG" }` reply, which is used for latency metrics only. Schemas: `packages/contracts/src/realtime/*`.

## 1. Envelope

The spec payload fields are kept **exactly** at the top level. Three metadata fields are added:

| Field | Type | Meaning |
|---|---|---|
| `v` | `1` | Protocol version |
| `event_id` | integer \| null | `activity_events.id` (monotonic); null for control messages |
| `emitted_at` | ISO-8601 | Gateway emission time |

## 2. Domain events (spec)

| `type` | Payload (spec fields) | Additional fields | Client reducer |
|---|---|---|---|
| `CHECKIN_EVENT` | `gym_id, member_name, timestamp, current_occupancy, capacity_pct` | `gym_name` | `live[gym].occupancy = current_occupancy`; prepend to feed; recompute summary |
| `CHECKOUT_EVENT` | `gym_id, member_name, timestamp, current_occupancy, capacity_pct` | `gym_name` | As above |
| `PAYMENT_EVENT` | `gym_id, amount, plan_type, member_name, today_total` | `gym_name, timestamp` | `live[gym].revenue = today_total`; prepend to feed; summary total |
| `ANOMALY_DETECTED` | `anomaly_id, gym_id, gym_name, anomaly_type, severity, message` | `detected_at` | Add to anomaly log; badge +1 if not seen; toast |
| `ANOMALY_RESOLVED` | `anomaly_id, gym_id, resolved_at` | — | Mark resolved; badge −1 if counted |

`current_occupancy` and `today_total` are authoritative absolute values computed at emission time, never client-side increments. This makes the stream idempotent and self-healing after any missed message.

## 3. Control and extension messages

| `type` | Payload | Purpose |
|---|---|---|
| `HELLO` | `server_time, latest_event_id, simulator: { status, speed }` | Sent on connect; client starts REST resync |
| `HEARTBEAT` | `server_time` | Every 25 s. Browsers cannot observe protocol-level pings, so this drives the client's stale-connection watchdog |
| `SIMULATOR_STATE` | `status, speed` | After start, stop, reset |
| `ANOMALY_DISMISSED` | `anomaly_id, gym_id` | Keeps badges consistent across clients |
| `RESYNC_REQUIRED` | `reason` | Sent before shedding a slow client, or after Reset |

## 4. Ordering and delivery

- Events are emitted in `event_id` order per gateway batch.
- Clients drop any domain event with `event_id ≤` the last applied id (de-duplication after resync).
- Delivery is at-most-once over the socket. Completeness is restored by REST resync on every (re)connect, and because occupancy and revenue values are absolute.

## 5. Connection management

| Concern | Server | Client |
|---|---|---|
| Origin | Allow-list from `ALLOWED_ORIGINS`; reject others with 403 at upgrade | — |
| Liveness | Protocol ping every 25 s; terminate if no pong within 2 intervals | Watchdog: no message for 60 s → close and reconnect |
| Reconnect | — | Backoff 0.5 s × 2ⁿ, max 15 s, full jitter; reset on HELLO |
| Resync | — | On HELLO: fetch `/api/gyms`, `/api/summary`, `/api/anomalies?include=resolved_24h`, `/api/events/recent` |
| Backpressure | If `bufferedAmount` > 1 MB: send `RESYNC_REQUIRED`, close with 1013 | Reconnects and resyncs |
| Limits | `maxPayload` 4 KB inbound; max 500 concurrent clients per instance (configurable) | — |
| Shutdown | Close 1001 "server restarting" on SIGTERM | Treated as a normal reconnect |

## 6. Gateway pipeline

1. A dedicated `pg` client runs `LISTEN livepulse_events` and reconnects with backoff. After reconnecting it broadcasts `RESYNC_REQUIRED`, because notifications may have been missed.
2. Notifications are buffered for up to 100 ms or 200 items.
3. Batch enrichment, with no N+1:
   - gym and member names from an in-memory cache, warmed at boot and refreshed on miss (5k members ≈ 400 KB);
   - one grouped query for open-session counts of the affected gyms;
   - one grouped query for today's revenue of the affected gyms.
4. Each message is validated against its contract schema. Invalid messages are logged and dropped, never sent.
5. Messages are serialised once and sent to every open client.

## 7. Unread badge (D-3)

`unread = count(anomalies where status = 'active' and id ∉ seenIds)`. `seenIds` is stored in localStorage and updated when the Anomalies page is viewed. `ANOMALY_DETECTED` increments the badge and triggers a flash animation. `ANOMALY_RESOLVED` and `ANOMALY_DISMISSED` remove the item from the count.
