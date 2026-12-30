# Hardware and go-live guide

Prices were seen on 30 December 2026. They exclude VAT unless noted. Check them again before ordering.

## 1. Which tracker to buy

Start with **two units of one model**, get them working, then order the rest.

| Tracker | Good for | Price seen | Port |
|---|---|---|---|
| Teltonika FMC130 | Trucks. Wired 4G with extra inputs | €55.13 | 5027 |
| Teltonika FMC920 | Vans and trucks. Small, wired 4G | €55.51 | 5027 |
| Teltonika FMC003 | Vans and cars. Plugs into the OBD socket | €80.49 | 5027 |
| Jimi JM-VL03 | Wired 4G alternative | about $119 in one New Zealand shop, no euro price found | 5023 |
| SinoTrack ST-901L | Lowest price | about $30 in one shop listing | see below |

Teltonika prices are from [Getic](https://www.getic.com/shop/gps-tracker).

- **First choice: FMC130.** It costs the same as the FMC920 and has more inputs.
- **Buy 4G.** 2G-only models such as the FMB920 (about €30) are cheaper, but Italian operators are expected to retire 2G. No confirmed date was found.
- **Ask about the voltage.** Most trucks run on 24 V. Confirm that the exact variant accepts it.
- **SinoTrack:** Traccar lists the ST-901 on port 5013, but some versions (ST-901 A+, ST-902W) on 5015. Ask the seller which protocol the unit speaks: H02 or JT808.
- **Avoid trackers locked to the seller's own platform.** Ask: "Can I set my own server address and port?"

### Which trackers send engine data?

Every tracker sends position and speed. Fuel level, engine speed and coolant temperature need more:

- **FMC130:** needs a separate CAN adapter. Teltonika lists fuel level and engine RPM as [CAN adapter values](https://wiki.teltonika-gps.com/view/FMC130_CAN_adapters). The adapter is an extra cost not included in the price above.
- **FMC003:** sold as an [OBD plug tracker](https://wiki.teltonika-gps.com/view/FMC003). Which values it reads depends on the vehicle, so check Teltonika's supported vehicle list.
- **FMC920, JM-VL03, SinoTrack:** plan on GPS only, plus vehicle voltage on the FMC920.

Ask the seller to confirm the values for your exact truck before you order.

### Can any GPS tracker be connected?

Any tracker that lets you set the server address and speaks a protocol Traccar knows. That covers more than 2,000 listed models. Locked trackers, Apple AirTags and Bluetooth-only tags cannot be connected this way.

## 2. SIM card

A tracker uses roughly 1 to 10 MB a month. Machine SIMs are cheaper than phone plans:

- 1NCE: about $15 once for 10 years. The price for Italy was not confirmed.
- Melita: €1 per SIM a month, plus €5 per GB.
- Telekom IoT: from €1.43 per SIM a month.

You need the **APN** from the provider. Check that the SIM can **receive SMS** if you plan to set up trackers by text message, and turn off its PIN.

## 3. A server on the internet

A tracker on a mobile network cannot reach a computer at home or in an office. It needs a server with a fixed public address.

- A small server with 2 CPU cores, 4 GB memory and a fixed IPv4 address is a sensible start for a pilot. This is an estimate, not a measured limit.
- Open only 80 and 443 for the app, plus the ports of the trackers you really use, such as 5027. Keep the engine's own page (8082) closed to the internet.
- Many tracker ports are plain TCP, so a web proxy does not forward them. They must reach the engine directly.

`docker-compose.yml` in this repository does all of this: HTTPS through the server's proxy, PostgreSQL, production settings and daily backups. Before customers rely on it:

1. Copy the backups to another place and restore one as a test.
2. Choose map and address services with terms that fit commercial use.
3. Set a mail server, so alert emails are really sent.

## 4. Connect the first tracker

1. In TraceTruck choose **GPS devices**, **Connect a device**, and search for the model or pick what it looks like.
2. Type the IMEI from the label and the operator and the SIM's phone number, and choose the vehicle.
3. Fit the device as drawn, then scan the code on screen to send the SMS from your phone, or enter the server and port in the maker's setup app.
4. Put the tracker under open sky with power. The screen turns green when it connects and again when a position arrives.

If nothing arrives, the **Platform** page lists trackers that reached the server with an ID nobody has registered. That usually means a typing mistake in the IMEI.

## 5. Accept a model before you order more

Run one unit for a few days and check each point:

- [ ] Position matches the vehicle, and speed is close to the speedometer
- [ ] Ignition on and off are reported
- [ ] A drive through an area without signal is filled in afterwards
- [ ] Cutting the power raises an alert
- [ ] Trips start and end where they should
- [ ] It reconnects by itself after the server restarts
- [ ] The vehicle battery is still fine after a weekend parked

## 6. Privacy, before any vehicle is tracked

Tracking vehicles means tracking employees. This is a summary, not legal advice. Ask a labour adviser.

- Tell every driver in writing first. TraceTruck records the date on the Drivers page.
- In Italy, Article 4 of Law 300/1970 may require a union agreement or approval from the labour inspectorate.
- GDPR: write down why you track, who can see it and how long positions are kept. **Old positions are not deleted automatically yet**, so this must be set up before going live.
- TraceTruck logs who opened trip history and reports.

## 7. Traccar or Routly

Traccar was chosen. It is mature (Apache 2.0, about 8,500 GitHub stars) and decodes hundreds of protocols. Routly is a few weeks old (created 11 December 2026), serves a single company and has an AGPL licence, which would require publishing changes to the source when offering it as a service. It was reviewed but not installed.
