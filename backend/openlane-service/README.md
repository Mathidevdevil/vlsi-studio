# Optional Tier-2 OpenLane/OpenROAD Backend

This separate Node/Express service runs OpenLane/OpenROAD via Docker with:

- 256 KB Verilog size limit
- 120s per-job timeout
- Bounded FIFO job queue (max 10)

The VLSI Studio frontend runs Tier 1 (in-browser `yowasp-yosys` + TypeScript P&R) by default and only calls this service if you configure its URL in the **RTL to GDS** tab.

```bash
cd backend/openlane-service
npm install
node server.js
```
