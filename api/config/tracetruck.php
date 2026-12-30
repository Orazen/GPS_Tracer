<?php

return [
    'timezone' => env('COMPANY_TIMEZONE', 'Europe/Rome'),
    // Shown everywhere in the app. Change APP_NAME in .env to rebrand.
    'name' => env('APP_NAME', 'TraceTruck'),

    'engine' => [
        'url' => env('ENGINE_URL', 'http://127.0.0.1:8082'),
        'email' => env('ENGINE_EMAIL', 'engine@localhost.test'),
        'password' => env('ENGINE_PASSWORD'),
        // One-time bootstrap token, also present in the engine's config file.
        'token' => env('ENGINE_TOKEN'),
        // Shared secret the engine sends with every forwarded position and event.
        'hook_secret' => env('ENGINE_HOOK_SECRET'),
        // Where the engine sends positions and events. Empty means this app on this computer.
        'hook_url' => env('ENGINE_HOOK_URL'),
        // Set on a server, so the engine keeps its history in PostgreSQL instead of its built-in database.
        'db_url' => env('ENGINE_DB_URL'),
        'log' => env('ENGINE_LOG', base_path('../engine/traccar/logs/tracker-server.log')),
        // Where the simulator and test signals connect.
        'tracker_host' => env('ENGINE_TRACKER_HOST', '127.0.0.1'),
    ],

    // Public address trackers are told to connect to. Empty means "this computer only".
    'public_host' => env('TRACKER_PUBLIC_HOST'),

    // Ports reachable from the internet, as protocol:port. Empty means every port is, as on a local network.
    'open_ports' => env('TRACKER_PORTS'),
    // Phones send positions here. Empty means the engine's own phone port.
    'phone_url' => env('PHONE_URL'),

    'registration' => env('REGISTRATION_OPEN', true),

    // Demo login, simulated fleet and test signals. Turn off in production.
    'demo' => env('DEMO_TOOLS', false),

    // Lets anybody open the demo company without an account. The platform admin always can.
    'demo_login' => env('DEMO_LOGIN', env('DEMO_TOOLS', false)),

    // Address search. The public Nominatim server allows light use only.
    'geocoder_url' => env('GEOCODER_URL', 'https://nominatim.openstreetmap.org/search'),

    'map_style' => env('MAP_STYLE_URL', 'https://tiles.openfreemap.org/styles/positron'),
];
