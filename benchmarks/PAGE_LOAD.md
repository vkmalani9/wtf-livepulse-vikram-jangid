# Dashboard Page Load

Generated 2026-11-29T07:03:25.118Z by `npm run web:load`: headless Chromium at 1440 × 900
against http://localhost:3000, median of 5 runs. *Cold* is a first visit with an empty cache;
*warm* is a return visit in the same browser profile. *Data ready* is when the live occupancy
figure shows API data; *live* is when the stream indicator reports a live WebSocket.
Transferred bytes cover the document and every sub-resource, compressed as sent.

| Network | Visit | First contentful paint | Data ready | Live | Transferred | Requests |
|---|---|---|---|---|---|---|
| Loopback (unthrottled) | cold | 116 ms | 186 ms | 207 ms | 477.3 kB | 26 |
| Loopback (unthrottled) | warm | 112 ms | 182 ms | 193 ms | 16.8 kB | 26 |
| Slow 4G (1.6 Mbps, 150 ms RTT) | cold | 888 ms | 1535 ms | 1735 ms | 477.3 kB | 26 |
| Slow 4G (1.6 Mbps, 150 ms RTT) | warm | 276 ms | 554 ms | 556 ms | 16.8 kB | 26 |
