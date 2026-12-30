<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Device;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * A phone sharing its position from this web app. The driver needs no login: the link carries a key
 * that only lets the phone add positions to its own device. Removing the device ends it.
 */
class PhoneController extends Controller
{
    public static function key(Device $device): string
    {
        return substr(hash_hmac('sha256', 'phone:'.$device->id.':'.$device->identifier, (string) config('app.key')), 0, 32);
    }

    private function device(int $id, string $key): Device
    {
        $device = Device::withoutGlobalScopes()->with(['company', 'vehicle' => fn ($q) => $q->withoutGlobalScopes()])->where('protocol', 'osmand')->find($id);
        abort_unless($device && hash_equals(self::key($device), $key), 404, 'This link no longer works. Ask your office for a new one.');

        return $device;
    }

    public function show(int $device, string $key): JsonResponse
    {
        $device = $this->device($device, $key);

        return response()->json(['vehicle' => $device->vehicle?->name, 'company' => $device->company->name]);
    }

    public function store(Request $request, int $device, string $key): JsonResponse
    {
        $device = $this->device($device, $key);
        $points = $request->validate([
            'points' => 'required|array|min:1|max:50',
            'points.*.time' => 'required|integer', 'points.*.lat' => 'required|numeric|between:-90,90', 'points.*.lon' => 'required|numeric|between:-180,180',
            'points.*.speed' => 'nullable|numeric|between:0,400', 'points.*.course' => 'nullable|numeric|between:0,360',
            'points.*.accuracy' => 'nullable|numeric|min:0', 'points.*.battery' => 'nullable|integer|between:0,100',
        ])['points'];

        $url = 'http://'.config('tracetruck.engine.tracker_host').':'.$device->port.'/';
        $sent = 0;
        foreach ($points as $p) {
            // A phone clock that is wrong would put the vehicle in the past or the future.
            if ($p['time'] > now()->addMinutes(2)->timestamp || $p['time'] < now()->subDays(2)->timestamp) {
                $sent++;

                continue;
            }
            try {
                Http::connectTimeout(2)->timeout(5)->get($url, array_filter([
                    'id' => $device->identifier, 'timestamp' => $p['time'], 'lat' => $p['lat'], 'lon' => $p['lon'],
                    'speed' => round(($p['speed'] ?? 0) / \App\Services\Engine::KMH_PER_KNOT, 2), 'bearing' => $p['course'] ?? null,
                    'accuracy' => $p['accuracy'] ?? null, 'batt' => $p['battery'] ?? null,
                ], fn ($v) => $v !== null))->throw();
            } catch (Throwable) {
                break; // the phone keeps the rest and tries again
            }
            $sent++;
        }

        return response()->json(['sent' => $sent], $sent ? 200 : 503);
    }
}
