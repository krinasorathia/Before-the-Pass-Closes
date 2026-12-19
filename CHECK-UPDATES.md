For delivery confirmation follow START-HERE.md steps 3–5. The village representative confirms packages directly, the dispatcher monitors receipts and Admin handles corrections.
# SETU demo walkthrough

Extract into a fresh folder. Open PowerShell where package.json is located. Use Node 24. The local demo requires no npm installation.

```powershell
node --version
npm test
npm start
```

Visit http://127.0.0.1:8080 and use the same browser profile throughout. Stop the previous server with Ctrl+C if port 8080 is busy. Use a fresh workspace for this demonstration. Local inventory and saved routes live in data/dispatch.sqlite. A fresh extraction starts with example data.

## Three-minute presentation

1. Choose Demo routes → Pass road. On a fresh database the demo has five stops, 636 kg and 2,300 L. Click a stop in Estimated finish to locate it. Set departure and pass deadline in Closure planning. The map truck is simulated.
2. In Village reports open Priority factors for one stop. Enter population 100, people needing support 40 and select both checkboxes. Save. Return to the overview. The score includes 35 profile points plus the share of reported shortages. The score affects priority routing. Package allocation continues to balance demand coverage.
3. Open Scenarios → Simulate snowfall. Compare the 30-minute window at 12 km/h with the original schedule. Change isolation days to 5 and trucks to 2. Click Compare and Compare convoy options. These trials leave the original plan intact. The comparison assumes one convoy on one route. Forecast data comes from Open-Meteo at the last road endpoint and requires internet. Exposure flags are illustrative thresholds. Use an official closure deadline for planning.
4. With internet access select Balanced or Priority first and Calculate alternative. Review the sequence before choosing Use route. To test an incident, enter the latitude and longitude of a location on the road and choose Road blockage. SETU checks candidate road geometries against a 150 m circle. An unavailable detour gives a hold message. This is a candidate filter, not a complete road-closure database. A dispatched trip uses a recorded GPS position for remaining-stop previews and preserves the approved manifest.
5. For distance savings, use Build or edit custom route. Enter a depot and stops in scrambled order, optimize, then open Impact. Savings compare entered order against planned driving distance. Fuel and CO2 use illustrative conversion factors.
6. In Fleet remove the default vehicle and add Truck A (400 kg, 1,200 L) and Truck B (500 kg, 1,400 L). Review allocations and unassigned packages. Use Optimize itinerary for each truck with internet access. This is a planning preview. Dispatch still approves one truck at a time.
9. Settings lists configured AWS resources. See AWS-SETUP.md for optional setup. Local use requires no AWS credentials.

## Demo narration

“SETU helps a dispatcher decide which camps can be reached before the pass closes. Here is today's load. When we simulate heavy snow, the window contracts and SETU shows which deliveries will be late. We can compare vehicle capacity, prioritize vulnerable camps and review alternative routes. A receiving team records delivered quantities, and the dispatcher can audit what actually arrived.”

## Scope

The weather screen estimates exposure, not a trained closure probability. The local dashboard uses SQLite and the existing Node server. The optional SAM stack adds a separate protected planner API. The local field views do not enforce Cognito roles. The browser driver position updates on the device and is read for replanning. Forecast, routing, AWS services, and device GPS depend on connectivity, permissions and resource configuration. Regional banner choice uses a simple latitude rule with the existing images.

## Village receipts


Use the matching village reference from Driver view. See START-HERE.md for the two-village walkthrough.
