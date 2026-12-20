LIVE WEBSITE
https://setu-winter.duckdns.org

Dispatchers and Admin assign drivers in Trips after confirming a load. See START-HERE.md for the two-driver demo.
See START-HERE.md for village permissions, Admin approvals, private mode and test logins.
For delivery confirmation follow START-HERE.md steps 3–5. The village representative confirms packages directly, the dispatcher monitors receipts and Admin handles corrections.
Begin with START-HERE.md for the four logins, trip tracking and testing steps.

SETU — SMART ECOSYSTEM FOR TRANSPORT & UTILITIES
Bridging Communities. Empowering Resilience.
Local full-stack project for planning deliveries, allocating depot stock, tracking receipts, and printing manifests.

START ON WINDOWS
1. Install Node.js 24 LTS (includes npm).
2. Extract the ZIP. Open the SETU folder.
3. Double-click START-WINDOWS.bat. Keep the terminal open while using the app.
   Or open PowerShell in that folder and run:
       npm start
4. Open http://127.0.0.1:8080
No npm install, database setup or API keys are required. The server uses SQLite built into Node.js.
Always start the server for sign-in and database access.

BUILD A ROUTE
Select Build or edit custom route. Choose any Indian state or union territory to zoom, or leave All India selected for an interstate trip. Search by name or click on the map. Check or edit the chosen label and select Set as depot for the starting location. Use Add stop for each delivery. Up/down arrows change order and × removes a stop. Optimize and use route compares mapped driving distances with the depot fixed and the final stop free. Up to 12 stops use an exact minimum-distance ordering on the returned road matrix. Larger trips use a heuristic that retains the entered sequence if it scores better. Reopen an older saved custom route and optimize it to update its order. The three demo routes include precomputed optimized itineraries. The route can cross state boundaries. Stops must be distinct and close to connected roads. A service error leaves the editor open for correction. For the three Himachal examples, open Demo routes. A new workspace starts with route selection. After calculating a custom route, enter a route name and choose Save route. Open Saved routes to reuse the depot, stops, order and cached driving geometry after restarting. Saved routes are independent of trip reset. To save a variation, give it a different name.
New locations start with blank stock reports. Use Enter village reports, select the village and fill in On hand plus its daily use or fixed target for at least one supply. Review the Load plan. The planner allocates whole packages subject to stock, weight and volume. The default seeded truck has 850 kg and 2,300 L capacity. Unknown requirements remain unallocated.
Street maps, new place searches and new driving directions require internet. Directions for previously calculated pairs are cached locally. The geographic overview, presets, saved itinerary, supply planning, printing and playback work with the local server offline. The project does not track a physical truck, check seasonal closures or provide truck-specific clearance.

DEPOT CATEGORIES
In Depot inventory, open Manage categories. Enter a name to add a category, or select an existing category and enter its new name to rename it. Use Move supply to assign an item. The category filter reflects these changes. Inventory changes are available before dispatch or after reopening a dispatch.

DISPATCH AND CORRECTIONS
Undo receipt reverses the recorded stock increase and returns that line to Awaiting receipt. Enter a corrected count and confirm again. Reopen dispatch reverses every receipt on that trip, restores the depot packages and lets you revise the route and load. Both actions require confirmation. The printout includes overall status, sent and received quantities and the status of each line. Reset scenario restores the sample workspace after confirmation.

PROJECT COMPONENTS
Dashboard.html, desk.js and the CSS files provide the dispatch dashboard. custom-route.js and trip-map.js drive the Leaflet editor and playback. server.mjs serves the app and exposes place search, pin lookup, driving routes and revision-checked workspace commands. planner.js plans the load. workflow.js applies receipt, reversal and dispatch stock changes. The server recalculates the dispatch allocation and writes stock changes, receipts and a change log in one SQLite transaction. A stale tab is asked to reload the latest state before retrying.
The first run creates data/dispatch.sqlite beside the server. Restarting keeps the trip. To back up the workspace, stop the server and copy the whole data folder. The app listens on your own computer at 127.0.0.1. It is a single local dispatch workspace. Browser-only demo data from older versions stays in its original browser storage. Optional PORT and PASS_DATA_DIR environment variables change the server port and database location.
Run npm test to exercise receipt correction, dispatch reversal and route allocation for more than thirty stops.
Optional AWS files: index.mjs and sample-event.json demonstrate the allocation calculation as a standalone Lambda. Running the dashboard uses the local backend.

MAP SOURCES
Roadside stops were located using OpenStreetMap place records through Nominatim. Driving geometry and distances were calculated with OSRM's public driving profile. The coordinates, roads, rivers and land cover are packaged for offline use. The custom route service uses OSRM driving directions. Playback is simulated. Historical scenario data remains accessible via the previous-trip link if the browser can access the old storage.

Regional vector map: OpenFreeMap, using OpenMapTiles and OpenStreetMap contributors. Map data and the bundled derived geographic data in map-base.js (localFeatures) and map-routes.js are available under ODbL 1.0.
https://openfreemap.org/
https://openmaptiles.org/
https://www.openstreetmap.org/copyright
https://opendatacommons.org/licenses/odbl/1-0/
https://project-osrm.org/
Country outline: Natural Earth 1:10m Admin 0, public domain, generalized for this overview.
https://www.naturalearthdata.com/
Map renderer: Leaflet 1.9.4. License included at vendor/leaflet/LICENSE.

National atlas sources: Natural Earth 1:10m Admin 1, countries and populated places (public domain), plus GeoNames cities15000 (CC BY 4.0). Boundaries are displayed as represented by the source data.
https://www.naturalearthdata.com/
https://www.geonames.org/
https://creativecommons.org/licenses/by/4.0/

HACKATHON WALKTHROUGH
Open Closure planning in Mission overview. Enter an expected departure and pass-closure time. Compare each stop’s estimated finish with the cutoff. Change the route order or departure time to explore a missed cutoff. Compare the current closure duration with longer scenarios to see unmet supply lines and missing reports. The cutoff and travel rate are entered assumptions, not a live weather forecast.
Review the village reports and approve the load. Use AWS-SETUP.md to connect your existing allocation Lambda. The configured cloud check runs before depot inventory changes.
After dispatch, Download manifest PDF generates a dedicated A4 file. It uses an installed Edge or Chrome browser on the server computer. Windows installations in standard locations are detected. For another installation set PASS_BROWSER to the full path to the executable. Open the downloaded PDF to print it. A sample is in examples/.
Confirm or correct receipts, then close the trip to archive its final manifest. Closure is final; review shortages before confirming. The depot and villages carry their updated stocks into the next trip. Completed trips provides PDF downloads and optional private S3 upload.

CUSTOM CAMPS AND PLACE SEARCH
Type at least two characters to see Indian towns, villages and districts. Select a state to narrow matches. Search online is an additional lookup for names missing from the bundled index.
For a client-provided camp, open Enter exact camp coordinates, enter latitude and longitude in decimal degrees, and select Place pin. Name the camp and add it as a delivery stop or depot. Delivery markers preserve the entered coordinates. The driving line and truck use the nearest reachable mapped road within the routing service's 1 km search radius.
After calculating a custom route, save it by name. Its saved name becomes the overview heading. Open Saved routes to use it again.

Place index derived from GeoNames India (IN.zip), https://download.geonames.org/export/dump/, licensed under Creative Commons Attribution 4.0, https://creativecommons.org/licenses/by/4.0/. The bundled index contains selected settlement and district records with normalized search names and coordinates.

CAMP SUPPLY REQUIREMENTS
In Village reports, choose a stop, then select an existing supply or Create a new supply. You can type a new category when creating a supply. Enter the daily requirement or fixed target, and the stock on hand if known. New supplies are available in depot inventory and can be requested independently by other camps. Remove one supply or a whole category from this stop without changing other stops.
Load plan lists requirements needing attention or packages. A truck with no assigned packages can be reviewed but cannot be dispatched. Sample village reports remain available.
