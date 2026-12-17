HIMAAROH — INDIA DISPATCH
Local full-stack project for planning deliveries, allocating depot stock, tracking receipts, and printing manifests.

START ON WINDOWS
1. Install Node.js 24 LTS (includes npm).
2. Extract the ZIP. Open the Himaaroh folder.
3. Double-click START-WINDOWS.bat. Keep the terminal open while using the app.
   Or open PowerShell in that folder and run:
       npm start
4. Open http://127.0.0.1:8080
No npm install, database setup or API keys are required. The server uses SQLite built into Node.js.
Opening Dashboard.html directly starts the older browser-only demo. Use the server for custom routing and database storage.

BUILD A ROUTE
Select Build or edit custom route. Choose any Indian state or union territory to zoom, or leave All India selected for an interstate trip. Search by name or click on the map. Check or edit the chosen label and select Set as depot for the starting location. Use Add stop for each delivery. Up/down arrows change order and × removes a stop. Calculate and use route obtains driving directions in the chosen order. The route can cross state boundaries. Stops must be distinct and close to connected roads. A service error leaves the editor open for correction. For the three Himachal examples, open Demo routes. A new workspace starts with route selection. After calculating a custom route, enter a route name and choose Save route. Open Saved routes to reuse the depot, stops, order and cached driving geometry after restarting. Saved routes are independent of trip reset. To save a variation, give it a different name.
New locations start with blank stock reports. Use Enter village reports, select the village and fill in On hand plus its daily use or fixed target for at least one supply. Review the Load plan. The planner allocates whole packages subject to stock, weight and volume. The default seeded truck has 850 kg and 2,300 L capacity. Unknown requirements remain unallocated.
Street maps, new place searches and new driving directions require internet. Directions for previously calculated pairs are cached locally. The geographic overview, presets, saved itinerary, supply planning, printing and playback work with the local server offline. The project does not track a physical truck, check seasonal closures or provide truck-specific clearance.

DEPOT CATEGORIES
In Depot inventory, open Manage categories. Enter a name to add a category, or select an existing category and enter its new name to rename it. Use Move supply to assign an item. The category filter reflects these changes. Inventory changes are available before dispatch or after reopening a dispatch.

DISPATCH AND CORRECTIONS
Confirm dispatch and choose Confirm in the inline review to deduct the approved packages from the depot. Open Dispatch record. Enter the actual package count, click Confirm receipt, then review the quantity and village in the inline review. Cancel leaves stock and status unchanged.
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
