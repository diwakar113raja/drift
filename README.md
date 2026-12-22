# Drift

**[Launch the Columbus ride demo](https://diwakar113raja.github.io/drift/)** · [Full source](https://github.com/diwakar113raja/drift)

The GitHub Pages version simulates trips entirely in your browser. Choose a destination, review the fare and confirm. A simulated driver completes the trip in about one minute. To play both roles, open two tabs in the same browser profile. Choose **Manual** and **City** as the rider, then switch to **Driver mode** in the other tab. Return to the rider tab for the pickup PIN.

Use fictional information. Demo trips, messages and saved locations persist in that browser profile. Choose **Account → Reset demo data** to clear them. The demo has no password sign-in, live drivers, real payments or cross-device sync. OpenStreetMap serves the visible tiles. For separate accounts and the Java backend, run the local version below.

### Build the Pages demo

Run `node pages/build.mjs` with Node 22 or later. Serve `site/` locally and open `/drift/`. The build reuses the map, controls and static assets, and swaps the Spring endpoints for the browser simulator in `pages/demo.js`. The routing code is in `pages/router.js`. GitHub Pages serves the generated contents of `site/drift/` from the root of the `gh-pages` branch. Rebuild and update that branch when changing the demo. After installing the test dependency, run `node tests/pages.mjs` for the isolated browser test.

## Full Java application

A local ridesharing simulator using real streets in Columbus, Ohio.

## Start

With the packaged build, double-click **Run Drift.cmd** on Windows or run `java -jar target/drift.jar` using Java 21. This skips the build. If the server is already running, just open the link below.

On this Windows computer open PowerShell in the ride directory.

```powershell
.\drift.cmd
```

Open [Drift](http://127.0.0.1:8080). Stop the foreground server with Ctrl+C. There can be only one process using this port and database at a time. The launcher uses the Microsoft JDK 21 and Apache Maven 3.9.16 installed under %LOCALAPPDATA%\RideTools, without changing system PATH. With another Java 21 and Maven 3.9 installation, run these commands instead.

```sh
mvn clean verify
java -jar target/drift.jar
```

Maven needs network access on the first build. The packaged app uses OpenStreetMap tiles online and a simpler local street layer when offline. A fresh browser still needs access to the local Java server.

## Columbus map

The first demo pickup is North Market Downtown. The pickup defaults to the previous trip’s destination after a completed ride. Choose a popular stop, a recent destination or your own destination. Search includes 29 landmarks, 59,626 house-number entries and 10,339 named places in the local OpenStreetMap extract. Coverage is partial. Search street names without numbers or click a nearby block when a building is missing. Addresses snap to a nearby named road, so check the pin and street before confirming. Home and Work shortcuts are stored per rider. Use the pencil button to change or remove them.

The location button requests one browser position only after a click. If permission is granted, the browser suggests a nearby road in the service area for your approval. Precise device coordinates are not sent to the app server. The selected road ID is used for quotes, and bookings store the selected labels, road IDs and optional notes in the local database. The assigned driver sees pickup notes. Avoid personal data on shared demo profiles.

The browser requests visible basemap tiles from tile.openstreetmap.org. The tile provider can see the viewed area and regular browser request metadata. Routing, stop lookup and fare calculations run locally. Vehicles, times and payments are simulated. Road data is a snapshot, with modeled speeds, directionality and selected vehicle access restrictions. The demo does not model turn restrictions, traffic, closures or legal pickup zones. Do not use it for navigation.

**Data credit.** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), extracted from [Geofabrik Ohio](https://download.geofabrik.de/north-america/us/ohio.html). The derived database `src/main/resources/static/columbus.bin.gz` is available in this project and at [/columbus.bin.gz](http://127.0.0.1:8080/columbus.bin.gz) under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Leaflet 1.9.4 is bundled with its license in static/leaflet.

The database is already built. For a future refresh use Python 3.12 with osmium 4.4.0, put a new Ohio PBF at `target/ohio.osm.pbf`, run `python tools/extract.py` and `python tools/network.py`, then rebuild. Use a fresh DRIFT_DB when replacing the graph, since trips store graph-specific node IDs. The Columbus build uses a new file to leave the previous fictional demo's data intact.

The [destination index](http://127.0.0.1:8080/destinations.json.gz) is also derived from OpenStreetMap and distributed under the ODbL. To rebuild it, run `python tools/addresses.py` after building the road graph with the same PBF.

## Try the app

- **Quick ride.** The first visit opens Avery’s rider profile with $75 of demo credit. Select pickup and drop-off from search, tap the map to snap to a street intersection, or use a shortcut. Choose City, Comfort or XL and pay by demo wallet or cash. Select Review, check the pickup street, expand the fare breakdown if desired, add an optional note and confirm. A simulated driver normally accepts in about three seconds. Watch the car approach, arrive, then finish the ride in about a minute. Rate the driver, view the receipt and book again under Trips.
- **Two people.** Open a second browser profile or private window. Under Driver mode, ensure Jamie is online. On mobile use the avatar menu. In the first window select Auto → Manual driver, enter a destination, choose City, review and confirm. Accept in the second window, send a message and mark arrival. Type the rider's four-digit PIN into the driver view. Start and finish the trip. Check both wallets. A single browser can switch roles through the demo profile controls. Tabs in the same profile share a session.
- **Own accounts.** Select the avatar, sign out and register. Drivers specify a vehicle, plate and class and must go online. Riders can add demo funds or pay cash. Use a separate browser session for each role. Only drivers of the requested class can accept. With no eligible driver, a request remains open until cancelled or accepted.
- **Cancellation and settlement.** Cancel free of charge until pickup verification. On completion, wallet fares are debited and credited once, with no commission. Cash is confirmed manually on the driver screen and appears separately in earnings. Ratings are allowed once per participant after completion. No financial accounts are connected.

## Design

- Spring Boot 3.5.16, Java 21, Spring MVC, JDBC, embedded file-backed H2. The application listens on loopback only. Session identities are server-side. Passwords are hashed with BCrypt. The demo profile shortcuts intentionally bypass passwords for the two predefined demo identities.
- `Api.java` handles session and JSON endpoints. `Accounts.java` handles registration and local fixtures. `Dispatch.java` validates transitions and role permissions, serializes mutations using one database row lock and commits trip, timeline and ledger changes together. A unique constraint prevents repeated trip credits for one account. This coarse lock is intended for a small single-server environment.
- `City.java` runs A* on 496,286 points and 538,357 street segments. It selects a path by modeled travel time, measures the road distance, and adds a 25% time allowance. Fares use integer cents, starting with 330 cents plus 12.9 cents per 100 meters and 14 cents per estimated minute. Comfort and XL multiply the base by 1.32 and 1.63. The backend recalculates prices when booking. Each class shows the shortest modeled pickup time among available drivers of that class in the selected matching mode. Estimates use the street graph and ignore live traffic. The demo clock accelerates movement.
- `src/main/resources/static` contains the responsive browser UI, local Manrope font and license, Leaflet map and vehicle drawings. The UI polls at 1.5-second intervals while visible. Displayed movement is route interpolation, including during manual rides. Manual arrival and completion require driver actions. Automated drivers use scheduled state changes. They do not respond to chat.
- `schema.sql` creates accounts, trips, timeline, ledger, chat and dispatch_lock. The default database is in the current user's .drift directory. Restarting keeps trips, messages, profiles, availability and balances. Use a different DRIFT_DB file stem for a fresh workspace.

## Configuration

Environment variables are optional. Set them in the terminal before launch.

| Name | Default | Effect |
| --- | --- | --- |
| PORT | 8080 | Local HTTP port |
| DRIFT_DB | user home/.drift/columbus | Absolute H2 file stem without .mv.db |
| DRIFT_DEMO | true | Enable sample identities, seed data and automatic dispatch |
| DRIFT_TICK_MS | 1000 | Background dispatch interval in milliseconds |

For a clean manual-only environment set DRIFT_DEMO=false and point DRIFT_DB at a **new** file stem. Demo top-ups remain simulated. Use fictional test data. This build lacks identity and vehicle verification, continuous driver GPS tracking and live road traffic, production payment processing, account recovery, operations staff tooling and emergency support. It is for local evaluation only.

## Tests

```powershell
.\drift.cmd clean verify
```

JUnit tests use in-memory H2. They cover competing acceptances, role checks, invalid PINs, fare tampering, duplicate completion, cancellation, ratings, route connectivity and timed dispatch.

For a browser test, build target/drift.jar first. With Java 21 and Node 22+ on PATH, install the test dependency with `npm install --ignore-scripts` and run `node tests/browser.mjs`. The test uses installed Edge by default. Set BROWSER_CHANNEL=chrome for Chrome. It starts and stops a separate Java process on port 18082 and uses a disposable database. Allow about two minutes. On the original development machine the test can use the existing Playwright package in the parent workspace without npm installation.
