# TraceTruck

Fleet tracking and yard management for cargo and scrap companies. Connect a GPS tracker or a phone, then follow vehicles, trips, deliveries, driving hours, loads, stock and sales in the browser.

It runs on one computer for trying it out, or on a server with Docker Compose. The vehicles in the demo company are simulated.

![Connect a device](docs/screenshots/connect.png)

## Run it on a server

The repository is a ready Docker Compose stack, also for a Dokploy **Compose** service. Point the domain at service `dashboard`, port `8083`.

1. Set `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `PUBLIC_DOMAIN`. All other secrets are created on the first start and kept in the `secrets` volume.
2. Deploy. The first admin account is made from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Changing those variables later does not change the login.
3. Sign in, open **Platform** and use **Add a company** for each customer. Public sign-up is off unless `REGISTRATION_OPEN=true`.
4. The simulated fleet runs in its own company. Only the platform admin can open it. Set `DEMO_TOOLS=false` to stop it.

Backups of both databases and all uploaded files are written every day to the `backups` volume and kept for two weeks. They are on the same server, so copy them somewhere else too. Positions older than `POSITION_RETENTION_DAYS` (180) are deleted.

The 42 open tracker ports cover about 62% of the models in the list. The app says so when a model's port is still closed. To open one, add it to `ports` and to `TRACKER_PORTS` in `docker-compose.yml`.

The first version of this repository, a Traccar dashboard with separate tachograph and scrap services, is on the branch `gps-tracer-v1`.

## Start it on your computer

You need PHP 8.4, Composer, Node 22, Java 17 or newer, and about 1 GB of disk space.

```bash
./start.sh
```

Open http://localhost:8010 and choose **Open the demo fleet**, or **Create your company**. The first company created on an installation also gets the Platform page, where companies, tracker limits and unregistered trackers are managed.

| Command | What it does |
|---|---|
| `./start.sh` | Only this computer can connect |
| `./start.sh --lan` | Phones on the same Wi-Fi can connect too |
| `./start.sh --no-demo` | Starts without the simulated fleet |

Ctrl+C stops everything. On the first run the demo fills in 24 hours of trips, which takes about three minutes. Vehicles look parked until then.

`--lan` opens the app and all tracker ports to everyone on your network, including the demo login. Use it on a network you trust.

## Track your own phone today

1. Open TraceTruck on its server. Phones share their location only with an https address.
2. Go to **GPS devices**, **Connect a device**, **A phone**.
3. On that phone, press **Share this phone's location**. For another phone, scan the code; the driver needs no login.

Sharing works while TraceTruck is open on the phone's screen. It pauses when the phone locks or another app opens, because phones stop web apps in the background. Positions collected without internet are sent later.

Trackers with a SIM card need a server on the internet. See [docs/GO-LIVE.md](docs/GO-LIVE.md).

## From truck to payment

1. **Appointments**: press **Truck is here** when the truck arrives. That opens a new load with the details filled in.
2. **Loads**: weigh the truck full and empty. The second weight closes the load and changes the stock. The ticket prints with a QR code that opens the load.
3. **Sales**: an order reserves stock. A truck cannot leave with material that is not there or is reserved for somebody else.
4. **Load truck** on the order, weigh again, then **Create shipment** for the delivery and its customer link.
5. **Create invoice record** on the load, and record the payment under Sales.
6. **Reports** show material in and out, vehicle use, driver hours and money, each as a CSV file.

Weights and stock movements are never edited. A mistake is cancelled, which adds a second movement.

## How it works

```
GPS tracker or phone
   | the tracker's own protocol (Teltonika, GT06, H02, ...)
Traccar 6.18.1, the GPS engine          engine/
   | positions and events, checked by a shared secret
Laravel 13 API and database             api/
   | session cookie, one company per user
React, Tailwind and MapLibre            web/
```

- Traccar only decodes trackers and keeps position history. The browser never talks to it and never gets a login for it. Laravel uses its public REST API, not its database.
- Every record belongs to a company, and the API filters every query by the signed-in person's company.
- The live map asks for new positions every 4 seconds. That is simple and enough for this size. WebSockets can replace it later.
- Roles: owner; fleet manager (all but settings and team); dispatcher (no invoices or costs, but sees the usual material prices); viewer (looks only); driver (only their own vehicle and deliveries).

## Tests

```bash
cd api && php artisan test
```

They cover company separation, roles, the whole flow from arrival to payment, stock rules, driver card files, driving time checks, alert rules, subscription records, tracker registration, engine messages, alerts, customer links and the viewing log. The GPS engine is faked in them.

## What is real and what is not

| Part | State |
|---|---|
| Decoding Teltonika, GT06, H02, GPS103 and phone messages | Real engine, fed with simulated messages in each format |
| 2,161 tracker models in the search list | Taken from Traccar's supported list. **None has been tried here on a physical tracker** |
| SMS setup messages | Taken from published manuals, not tried on hardware |
| Demo vehicles, drivers and shipments | Simulated and labelled |
| Engine data (fuel level, RPM, coolant, load, voltage) | Real decoding of simulated Teltonika messages. Only trackers that read the vehicle computer send it; missing values are named, never invented |
| Fuel used in reports | Estimated from distance and usual consumption |
| Vehicle pictures | Drawings by type and colour, or your own photo. Photos are private to the company and hidden photo data is removed |
| Driver profiles | Demo people and details are invented, and drivers without a photo get a drawing. Photos and licence pictures are private to the company. View-only users cannot see licence or personal details, and opening a profile is logged |
| Arrival times | Rough estimate from straight-line distance |
| Tachograph files | The reader follows the published layout for driver cards and was tested with files this project made itself. **No genuine .DDD file has been tried.** Signatures are not checked, and vehicle unit files are refused |
| Driving time checks | The main limits of Regulation (EC) 561/2006 for one driver. Weekly rest, ferry, team and mobility exceptions are left out. Not legal proof of anything |
| Weights | Typed in by hand. No scale is connected |
| Invoice, payment and subscription records | Internal notes. Not Italian electronic invoices (SdI), and no money moves |
| Alert emails | Written, but only logged until a mail server is set |
| Databases | SQLite on one computer, PostgreSQL on a server. The tests pass on both. MySQL has not been tried |
| Device pictures and wiring | Our own drawings by type, not photos of the exact model. Wiring follows the makers' guides, and the device's own manual comes first |

Not built yet: card payments and automatic billing, electronic invoices, SMS, password reset, native apps, live tachograph download, scale connection, tracing a batch through a mixed pile, per-customer branding.

## Settings

`api/.env` holds the settings and secrets and is created on first start. To rename the product, change `APP_NAME` there. Turn off `DEMO_TOOLS` and `REGISTRATION_OPEN` on a public server.

## Credits

Traccar (Apache 2.0). Map by OpenFreeMap and OpenMapTiles, data from OpenStreetMap contributors (ODbL). Place names from GeoNames (CC BY 4.0). Address search by Nominatim, which allows light use only, so choose a paid or self-hosted service before going live.
