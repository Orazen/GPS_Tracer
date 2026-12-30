<?php

namespace App\Services;

/** Turns "this model, this SIM" into the exact messages a person has to send. */
class TrackerSetup
{
    /** Protocols whose packets the built-in simulator can produce. */
    public const SIMULATED = ['teltonika', 'gt06', 'h02', 'gps103', 'osmand'];

    public static function catalogue(): array
    {
        return json_decode(file_get_contents(resource_path('data/trackers.json')), true);
    }

    public static function publicHost(): ?string
    {
        return config('tracetruck.public_host') ?: null;
    }

    /** The port a tracker must be told, or null when the server does not let this protocol in. */
    public static function publicPort(string $protocol, int $port): ?int
    {
        $open = self::openPorts();

        return $open === null ? $port : ($open[$protocol] ?? null);
    }

    /** @return array<string, int>|null */
    public static function openPorts(): ?array
    {
        $text = (string) config('tracetruck.open_ports');
        if ($text === '') {
            return null;
        }

        return collect(explode(',', $text))->mapWithKeys(function ($pair) {
            [$protocol, $port] = explode(':', trim($pair));

            return [$protocol => (int) $port];
        })->all();
    }

    public static function build(string $protocol, int $port, string $identifier, ?string $apn): array
    {
        $host = self::publicHost();
        $phone = $protocol === 'osmand' ? config('tracetruck.phone_url') : null;
        $open = $phone || self::publicPort($protocol, $port) !== null;
        $port = self::publicPort($protocol, $port) ?? $port;
        $isIp = $host && filter_var($host, FILTER_VALIDATE_IP);
        $ip = $isIp ? $host : ($host ? gethostbyname($host) : null);
        $private = ! $host || ($isIp && ! filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE));

        $template = config('tracker_setup.'.$protocol);
        $values = [
            '{apn}' => $apn ?: 'YOUR_APN', '{host}' => $host ?: 'YOUR_SERVER', '{ip}' => $ip ?: 'YOUR_SERVER_IP',
            '{port}' => (string) $port, '{hostmode}' => $isIp ? '0' : '1',
        ];

        return [
            'host' => $host,
            'port' => $port,
            'open' => $open,
            'phone_url' => $protocol === 'osmand' && $host ? ($phone ?: 'http://'.$host.':'.$port) : null,
            // hidden: nothing outside this computer can connect. lan: same Wi-Fi only. public: anywhere.
            'reach' => ! $host ? 'hidden' : ($private ? 'lan' : 'public'),
            'intro' => $template['intro'] ?? null,
            'steps' => array_map(fn ($s) => ['label' => $s[0], 'text' => strtr($s[1], $values)], $template['steps'] ?? []),
            'alternative' => $template['alternative'] ?? null,
            'source' => $template['source'] ?? null,
            // The Traccar Client app reads this from a QR code and fills in its own settings.
            'phone_link' => $protocol === 'osmand' && $host ? ($phone ?: 'http://'.$host.':'.$port).'?id='.rawurlencode($identifier).'&interval=15' : null,
            'can_test' => config('tracetruck.demo') && in_array($protocol, self::SIMULATED, true),
        ];
    }
}
