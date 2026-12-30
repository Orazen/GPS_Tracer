<?php

namespace App\Services;

/** Turns the engine's raw attributes into the values this app shows. A value the tracker did not send is left out. */
class Telemetry
{
    public static function from(array $a): array
    {
        $metres = $a['obdOdometer'] ?? $a['odometer'] ?? null;

        return array_filter([
            'power' => isset($a['power']) ? round($a['power'], 1) : null,
            'rpm' => isset($a['rpm']) ? (int) $a['rpm'] : null,
            // Teltonika OBD trackers send fuel level as element 48, which the engine passes on unnamed.
            'fuel' => isset($a['fuelLevel']) ? (int) $a['fuelLevel'] : (isset($a['io48']) ? (int) $a['io48'] : null),
            'coolant' => isset($a['coolantTemp']) ? (int) $a['coolantTemp'] : (isset($a['engineTemp']) ? (int) $a['engineTemp'] : null),
            'load' => isset($a['engineLoad']) ? (int) $a['engineLoad'] : null,
            'odometer' => $metres ? (int) round($metres / 1000) : null,
            'signal' => isset($a['rssi']) && $a['rssi'] <= 5 ? (int) $a['rssi'] : null,
        ], fn ($v) => $v !== null);
    }
}
