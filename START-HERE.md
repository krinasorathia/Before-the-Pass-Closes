# SETU | Driver assignments and village access

Extract the ZIP. Open the SETU folder containing package.json. Use Node.js 24. Double-click START-WINDOWS.bat or run the following in PowerShell.

```powershell
node --version
npm test
npm start
```

Open http://127.0.0.1:8080 in four separate tabs. On the sign-in screen, select the account and press Sign in. Each tab gets a session. Start each account at the root address in a fresh tab. Use Sign out to switch roles. The server listens on this computer only. No AWS credentials are required for the demo.

| Role | Username | Password |
|---|---|---|
| Admin | admin | Admin24 |
| Dispatcher | dispatcher | Dispatch24 |
| Driver 1 | driver | Drive24 |
| Driver 2 | demo:driver2 | Drive24 |
| Prini representative | village | Village24 |
| Jagatsukh representative | demo:jagatsukh | Village24 |

## Assign drivers and verify trip access

1. Sign in as Dispatcher or Admin. Choose Valley road and confirm a nonempty load. Open Trips and select the dispatch. New trips and trips imported from an earlier version start unassigned.
2. Above the map, select Driver 1 under Assigned driver and click Assign driver. The trip list displays the assigned driver. In private mode first register drivers and have Admin enable them under Settings → Registered accounts.
3. Click Plan another trip and dispatch a second route, such as Pass road. Open Trips, choose the second dispatch and assign Driver 2.
4. Open each driver login in its own tab. Use Refresh trips. Driver 1 should only see Valley road, and Driver 2 should only see Pass road. Check Ask SETU, team messages, emergencies and the GPS & QR screen. A driver must choose an assigned trip for a message or emergency.
5. Keep Driver 1's GPS page open. As Dispatcher, select Valley road, choose Driver 2 and click Reassign driver. New requests from Driver 1 are immediately denied. Connected views check for changes every five seconds. Driver 2 can now handle both trips. Reassignment clears the previous driver's location and travel status. Confirm the new position and review any existing emergency detour. Recorded receipts and stop references are preserved.
6. Select Unassigned and click Unassign driver to release a trip. Disabling a driver account also releases their assignments. Re-enabling the account does not automatically restore them. If another dispatcher changed an assignment, click Refresh trips before retrying.
7. For the following walkthroughs, assign Valley road to Driver 1. A driver needs server access to open the field view. A disconnected tab may retain previously displayed data until it reconnects. Close field tabs on shared devices.

The assignment list is stored in SQLite. Demo and private mode use different databases. For an upgrade, stop the old server and back up its data folder before copying it to the new SETU folder. Use the same startup mode. The app creates the assignment tables automatically.

## Verify village access in five minutes

1. Choose the Dispatcher demo. Select Valley road and confirm a nonempty load in Load plan. This route includes Prini and Jagatsukh. In Trips assign it to Driver 1.
2. Open Prini and Jagatsukh in separate tabs using the two village demo buttons. Each Village reports page lists its assigned village only. Use the sample in examples/SETU-Prini-Report.pdf before dispatch for an OCR check in Prini.
3. Open Incoming deliveries. The same truck serves both villages. Each representative sees only their own stop and supplies. The map shows the village and the last shared truck position while supplies are pending. Ask SETU uses the full route internally to calculate the ETA.
4. In Driver, open Driver view · GPS & QR. Give Jagatsukh its own reference, ending in -2 on the original Valley demo. In Jagatsukh click Receive supplies. Confirm quantities and check the result in Dispatcher. Prini stays pending. After the entire village receipt is recorded, its representative no longer receives new truck positions for that trip.
5. In Dispatcher → Trips → Team updates, set Share with to Team + Prini. Check Prini and Jagatsukh after refreshing trips. Only Prini should see that update among these two accounts. Operations-only messages are hidden from both.

## Register and assign a representative

1. Sign out and select Create account. Choose Village representative. Enter the requested village, district and state, then submit. The request is a label for review. It grants no access.
2. Admin → Settings → Registered accounts → Refresh accounts. Verify the person separately. Select the exact village and click Enable. For custom locations, first create the route and save its stops to the workspace. Match the ID when names repeat. Each account has one assigned village.
3. To transfer a representative, disable the account, select its new village and enable it again. The old session stops working. Existing registered village users from a previous database need assignment and activation. All new accounts require Admin approval.
4. Admin and Dispatcher keep the full dispatch overview. Drivers only see their assigned trips. Village users cannot read unrelated trip manifests, receipts, reports, incident logs, archives or proof photos. They can report an emergency against their own stop. Location and access decisions use the server-side village ID.

## Private local sign-in

The standard demo has public passwords and role shortcuts. Use fictional data. For a separate workspace with no demo logins, stop the demo server, run START-PRIVATE.bat on Windows, enter an Admin password of 12 or more characters and open http://127.0.0.1:8080. Sign in as admin using the password you entered. The person running the server sets this password on each launch. Register and approve other users as above.

Private mode uses data/private/dispatch.sqlite, separate from the demo. Accounts in one mode share its database. This is a single-computer application. Anyone controlling the computer or its database must be trusted. Close field windows and sign out after use. Use separate browser profiles on shared devices. This build is intended for demonstrations, not public internet deployment.

## Walkthrough

1. Dispatcher — Open Demo routes and choose Pass road. Check the map and timeline. On an untouched sample database this trip loads 636 kg. Open Load plan → Confirm dispatch → Confirm.
2. Dispatcher — Open Trips → Plan another trip. Pick Valley road and dispatch that load too. The available depot stock already reflects the first load. If a load is empty, add inventory or update reports first. Both trips should appear under Trips. Selecting a trip shows its map and received counts. Open dispatch switches the working dispatch for all dispatcher sessions. A parked draft can be resumed with Plan another trip. After closing the last active trip, use the mission overview to start a new plan.
3. Dispatcher — Assign the second trip to Driver 1. As Driver 1, open Assigned trips and select it. Choose In transit. Open Driver view · GPS & QR. Choose Start live GPS and allow browser location. For manual testing enter latitude 32.24529 and longitude 77.187332 and press Save manual position. Saving manually stops the live watch. Live updates run while the field tab stays open. If location permission is denied, manual entry still works. Return to the dispatcher and select Refresh trips. Verify that the other trip has its own independent position. On the driver page note the printed QR reference for the first stop with packages.
4. Village — Select the same trip under Incoming deliveries and click Receive supplies. Enter the reference for the matching stop. Reduce one quantity and tick Pending for another item. Click Review village receipt. Check the quantities, then Confirm and send to dispatcher. The server updates village stock and the receipt together. A zero is a confirmed shortage. Pending items remain open. If offline, retry when connected.
5. Dispatcher — Open Trips → Open dispatch for that trip. The Dispatch record refreshes every three seconds while visible. Check the exact quantities, shortage and pending item. No additional approval is required. The Trips page shows the representative's message. Archive only once every line has been recorded. Admin can correct a receipt with Undo receipt, or reopen the dispatch. The village representative can then resubmit the affected lines.
6. Admin — Use Trips to select each active trip. Check GPS source and timestamp, team updates and quantities. Open Impact for active totals and archived documents. Settings lists configured AWS resources and lets you disable or enable demo users. Disabling a role invalidates its sessions.
7. All four — Open Settings. Give each user a different display name, refresh interval or compact layout. Save, reload and check each account retained its own settings. The refresh interval applies when you reopen the tracking board.
8. Village — While the dispatcher is planning a draft, use Supply request to enter the village's stock and target or daily use. Reload the dispatcher tab to see the report. During an active dispatch use Team updates to send an urgent request. The report channel is internal to SETU. SOS sends a team message only.

## Data and scope

Keep your previous folder as a backup. A fresh extraction starts with sample data. The shared SQLite file is data/dispatch.sqlite. To reuse the previous local database, stop both servers and copy the previous data folder into this fresh SETU folder before starting it. Never commit personal dispatch data. The gazetteer is a separate read-only place index.

This is a local demo with public example credentials. Drivers can view only assigned trips. Village accounts see their own stops. Do not enter confidential information. One dispatcher draft is edited at a time. Confirmed trips can be monitored concurrently. Each dispatch deducts its own packages. Before sending additional supplies to the same village check in-transit quantities, which are not automatically subtracted from demand. The vehicle allocation preview remains separate from individual dispatches. GPS and messages are shared via the local server. Offline trip copies, local fleet scenarios and priority preferences use browser storage. Close field tabs when signing out, especially on a shared device. AWS deployment is optional and separate.

See CHECK-UPDATES.md for the weather, simulation, priority, routing, fleet and impact walkthrough. The dispatcher retains the original Field team shortcuts. The new separate accounts are the preferred way to test delivery handoff.

## Updated role permissions

Admin now has all dispatcher pages and actions including Load plan, Trips, route selection, inventory and dispatch approval. Settings also contains Demo account access for Admin only. Open Trips for the fleet overview and Impact for aggregate delivery totals and archives.

Village representative can use Village reports to review their assigned village, edit stock and daily needs or targets, add an existing supply or remove a requirement. Click Save report. During an active shipment its stock changes through confirmed receipts. You can revise the requirement for future planning. Already approved quantities remain fixed.

Test with three tabs. Select Valley road in Admin. Open Village reports as Village representative and change the first village's daily water requirement. Save. Select Village reports in Admin and Dispatcher to see the same value. Open Load plan in both. Confirm from one account only. Reopen a page to refresh a stale session. The Prini account edits Prini only.

## Emergency, driver and PDF checks

1. On a fresh workspace choose Demo routes → Valley road. Confirm the nonempty load in Load plan. Assign the trip to Driver 1 and open a new tab as that driver. Select the trip and click Directions to Prini. The map shows the saved road leg and destination even if online street tiles fail. Select another stop from the dropdown to review its leg. Open Google Maps for live driving directions. The link uses the last recorded truck location if available. Check its timestamp and refresh the position first.
2. Click Report SOS on the driver trip, or open Emergencies in any account. Pick a trip, severity and type. Enter the incident location or use the truck's last recorded point. Check the details and send. This alerts the internal SETU team only. In Dispatcher → Emergencies, enter a response note and click Acknowledge. Enter a follow-up note to resolve it. Filter by Resolved to inspect the history and reopen if needed. Use Refresh for immediate changes. The log refreshes periodically when no response is being edited.
3. Open Dispatch record → Download manifest PDF. Confirm that the SETU logo appears in the top right. After all receipts are recorded, close and archive the trip. The archive download also includes the logo. See examples for a completed sample.

## Emergency routing, accounts and document import

1. Before dispatching, sign in as Village representative. Open Village reports, select Prini and expand Import village report. Choose SETU-Prini-Report.pdf from the separate download. Click Read document. Check six highlighted rows, including 60 on hand and 45 required for drinking water. Save after checking. Stock may be locked during an active dispatch.
2. Use printed English PDF (up to five pages), JPG or PNG under 15 MB. The browser runs OCR locally. Use exact catalogue names, stock and positive requirement as two whole numbers per line. Check the selected village, recognized text and every value. Missing, ambiguous and duplicate rows can require manual editing.
3. In Admin or Dispatcher, choose the Valley demo, review a nonzero load and confirm dispatch. Assign the trip to Driver 1 and open Assigned trips in that account. Record an accurate GPS fix before testing rerouting. Without GPS the starting point is the beginning of the first pending original leg.
4. In another tab use Emergencies as Village representative, Dispatcher or Driver. Choose the active dispatch. A representative reports for their own village. Other roles can select a pending village. Set Critical, select Supply shortage and give a place and description. Send. Use Refresh trips in Driver. SETU tries Critical before High before Routine, then unflagged deliveries. Existing receipt identifiers are preserved. General reports have no linked vehicle.
5. For Road blockage, enter coordinates on the blocked road separately from the landmark. The routing service receives coordinates. SETU checks available candidate roads against a 150 m radius around each reported blockage. A missing closure point, failed connection or unavailable complete detour puts the trip on hold. The team can review access, adjust priority and use Retry detour in Emergencies. Try a missing point to test this hold. The incident remains active after acknowledgement. Resolve it only once access has been checked. Review the original itinerary when all incidents are resolved.
6. Detours require internet access to OSRM and appear on SETU's trip map. External navigation may choose a different path and is hidden for assigned detours. Reopen an outdated field view through Assigned trips. These are planning suggestions. They cannot establish actual road safety, truck clearance or current weather. Confirm conditions with local teams. No public emergency service is notified.
7. Choose Create account at sign-in. Admin must assign a village to representatives and enable new accounts under Settings → Registered accounts. Use Refresh accounts after registration. Admin can disable access and see account details, excluding passwords. This shared local demo gives each role access across trips and villages. Use test details only.

Run npm test for deterministic routing tests with simulated road responses, account approval tests and the existing workflow suite.

## Ask SETU • delivery assistant

Run the server with Node.js 24. Use separate tabs on the same computer at http://127.0.0.1:8080. The local demo only listens on this machine.

1. In Dispatcher select the Valley road demo. Review Load plan and confirm a nonzero dispatch.
2. In Village representative open Ask SETU at the lower right. Select that dispatch and Prini. Ask “Where is the driver?” Before anyone shares a position you should see that no estimate is available.
3. Assign the trip to Driver 1. In that account select the dispatch and mark it In transit. Open Driver view · GPS & QR. For a repeatable demo, use the manual position 32.24529, 77.187332 at the start of Valley road. This is sample data. Alternatively use Start live GPS, allow browser location and leave the field page open. Your actual device may be outside the demo route.
4. Ask “When will supplies reach Prini?” Expect around 4.7 km and 12 minutes for that manual starting point. Click the map link to open the shared coordinates in Google Maps. Clicking sends those coordinates to Google. Try “Show load”, “Next stop”, “Active incidents” and “Fleet summary”. In the Dispatcher chat, change the village to Naggar to include intermediate stops. Choose a different dispatch from the list for another truck.
5. The latest answer refreshes about every 20 seconds while chat is visible at the bottom of the conversation. Use the refresh button for immediate updates. The position timestamp indicates when the server received the fix. Simulation playback does not update driver GPS. The assistant cannot locate a driver who has never shared their position.
6. In Dispatcher, report a road blockage on this trip without coordinates to test the hold. Refresh ETA. The incident must be reviewed in Emergencies. Chat is read-only. It does not submit alerts, change routes or confirm deliveries.

### How it works

A local nearest-neighbour text classifier compares word patterns from example questions using inverse document frequency weights. Replies use live dispatch records from the authenticated team endpoint. No external AI service, API key or additional npm installation is needed. This is a focused assistant, not an unrestricted generative model. Use English for best results. A few Hindi and Hinglish phrases are included.

The estimate projects the most recent shared position onto the next outstanding road leg and follows the assigned route to the chosen stop. It uses 25 km/h or slower planned road speeds where available, plus 3 minutes per earlier unloading stop and 15 seconds per pending pack there. The time is shown in IST. No traffic prediction is included. With no departure confirmation it estimates departure now. A missing position, a location at least 15 minutes old, a point more than 500 m off the expected leg, a hold or a delayed, arrived or finished status prevents a new travel estimate. Check with dispatch if route or receipt records are out of date.

Use fictional demo data. The demo login screen offers public accounts. Use private mode for non-demo testing. Multi-device deployment requires a separate secured server setup.
