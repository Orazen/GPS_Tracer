<?php

namespace App\Http\Controllers;

use App\Models\Alert;
use App\Models\Device;
use App\Models\Zone;
use App\Services\Alerts;
use App\Services\Engine;
use App\Services\Places;
use App\Services\Telemetry;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;

class EngineHookController extends Controller
{
    private const ALARMS = [
        'sos' => 'SOS button pressed', 'powerCut' => 'Tracker power was cut', 'lowBattery' => 'Tracker battery is low',
        'lowPower' => 'Vehicle battery is low', 'tow' => 'Vehicle is being towed', 'jamming' => 'GPS jamming detected',
        'tampering' => 'Tracker tampering', 'accident' => 'Possible accident', 'hardBraking' => 'Hard braking',
        'hardAcceleration' => 'Hard acceleration', 'hardCornering' => 'Hard cornering', 'vibration' => 'Vibration detected',
    ];

    private function authorizeEngine(Request $request): void
    {
        $secret = (string) config('tracetruck.engine.hook_secret');
        abort_unless($secret !== '' && hash_equals($secret, (string) $request->header('X-Engine-Secret')), 403);
    }

    private function device(Request $request): ?Device
    {
        return Device::withoutGlobalScopes()->with(['company', 'vehicle' => fn ($q) => $q->withoutGlobalScopes()])
            ->where('engine_id', $request->input('device.id'))->first();
    }

    public function position(Request $request, Places $places): Response
    {
        $this->authorizeEngine($request);
        $device = $this->device($request);
        $p = $request->input('position');
        if (! $device || ! $p) {
            return response()->noContent();
        }

        $changes = ['last_seen_at' => now()];
        if ($device->is_simulated && ! $device->company->is_demo && $device->tested_at?->lt(now()->subMinute())) {
            $changes['is_simulated'] = false;
        }
        $at = Carbon::parse($p['fixTime']);
        if (! empty($p['valid']) && (! $device->fixed_at || $at->gte($device->fixed_at)) && $at->lte(now()->addMinutes(5))) {
            $a = $p['attributes'] ?? [];
            $changes['fixed_at'] = $at;
            $changes['last_fix'] = [
                'lat' => round($p['latitude'], 6),
                'lon' => round($p['longitude'], 6),
                'speed' => (int) round($p['speed'] * Engine::KMH_PER_KNOT),
                'course' => (int) $p['course'],
                'ignition' => $a['ignition'] ?? null,
                'battery' => $a['batteryLevel'] ?? null,
                'satellites' => $a['sat'] ?? null,
            ] + Telemetry::from($a);
        }
        // A tracker that was offline sends hours of history at once, so skip writes that change nothing worth showing.
        if (count($changes) === 1 && $device->last_seen_at?->gt(now()->subSeconds(20))) {
            return response()->noContent();
        }
        $device->forceFill($changes)->save();
        if (isset($changes['last_fix'])) {
            Alerts::watch($device, $at, $changes['last_fix'], $places);
        }

        return response()->noContent();
    }

    public function event(Request $request, Places $places): Response
    {
        $this->authorizeEngine($request);
        $device = $this->device($request);
        $event = $request->input('event');
        if (! $device || ! $device->vehicle || ! $event || ! $title = $this->title($device, $event)) {
            return response()->noContent();
        }
        $p = $request->input('position');
        $restricted = $event['type'] === 'geofenceEnter' && $this->zone($device, $event)?->restricted;
        $alert = Alert::firstOrCreate(['engine_event_id' => $event['id']], [
            'company_id' => $device->company_id,
            'vehicle_id' => $device->vehicle_id,
            'type' => $restricted ? 'restricted' : $event['type'],
            'title' => $restricted ? 'Entered restricted area '.$this->zone($device, $event)->name : $title,
            'place' => $p ? $places->near($p['latitude'], $p['longitude']) : null,
            'lat' => $p['latitude'] ?? null,
            'lon' => $p['longitude'] ?? null,
            'happened_at' => Carbon::parse($event['eventTime']),
        ]);
        if ($alert->wasRecentlyCreated) {
            Alerts::mail($device, $alert);
        }

        return response()->noContent();
    }

    private function zone(Device $device, array $event): ?Zone
    {
        return Zone::withoutGlobalScopes()->where('company_id', $device->company_id)->where('engine_id', $event['geofenceId'] ?? 0)->first();
    }

    private function title(Device $device, array $event): ?string
    {
        $a = $event['attributes'] ?? [];
        $zone = fn () => $this->zone($device, $event)?->name ?? 'a zone';
        $rules = Alerts::rules($device->company);

        return match ($event['type']) {
            'deviceOverspeed' => isset($a['speed'])
                ? sprintf('%d km/h, limit %d', round($a['speed'] * Engine::KMH_PER_KNOT), round(($a['speedLimit'] ?? 0) * Engine::KMH_PER_KNOT))
                : 'Over the speed limit',
            'geofenceEnter' => 'Arrived at '.$zone(),
            'geofenceExit' => 'Left '.$zone(),
            'deviceOffline' => $device->is_simulated || ! $rules['offline'] ? null : 'Tracker lost connection',
            'ignitionOn' => $rules['ignition'] ? 'Ignition on' : null,
            'ignitionOff' => $rules['ignition'] ? 'Ignition off' : null,
            'deviceStopped' => $rules['stopped'] ? 'Stopped' : null,
            'alarm' => self::ALARMS[strtok($a['alarm'] ?? '', ',')] ?? 'Tracker alarm: '.($a['alarm'] ?? 'unknown'),
            default => null,
        };
    }
}
