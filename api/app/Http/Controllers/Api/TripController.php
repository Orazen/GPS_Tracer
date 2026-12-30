<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Vehicle;
use App\Services\Engine;
use App\Services\Places;
use App\Services\Telemetry;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TripController extends Controller
{
    /** @return array{CarbonImmutable, CarbonImmutable} */
    public static function period(Request $request, int $maxDays = 31): array
    {
        $request->validate(['from' => 'required|date', 'to' => 'required|date|after:from']);
        $from = CarbonImmutable::parse($request->query('from'));
        $to = CarbonImmutable::parse($request->query('to'));
        abort_if($from->diffInDays($to) > $maxDays + 1, 422, "Pick a period of at most {$maxDays} days.");

        return [$from, $to];
    }

    public function index(Request $request, Vehicle $vehicle, Engine $engine, Places $places): JsonResponse
    {
        [$from, $to] = self::period($request);
        AuditLog::record('Viewed trip history', $vehicle->name.', '.$from->addHours(12)->toDateString()); // noon falls on the viewer's day in any European time zone
        if (! $vehicle->device?->engine_id) {
            return response()->json([]);
        }
        $trips = collect($engine->report('trips', [$vehicle->device->engine_id], $from, $to))->map(fn ($t) => [
            'start' => $t['startTime'], 'end' => $t['endTime'],
            'from' => $places->near($t['startLat'], $t['startLon']), 'to' => $places->near($t['endLat'], $t['endLon']),
            'km' => round($t['distance'] / 1000, 1), 'minutes' => (int) round($t['duration'] / 60000),
            'avg' => (int) round($t['averageSpeed'] * Engine::KMH_PER_KNOT), 'max' => (int) round($t['maxSpeed'] * Engine::KMH_PER_KNOT),
        ])->sortByDesc('start')->values();

        return response()->json($trips);
    }

    /** Speed and vehicle data over time, thinned out for a chart. */
    public function telemetry(Request $request, Vehicle $vehicle, Engine $engine): JsonResponse
    {
        [$from, $to] = self::period($request, 2);
        AuditLog::record('Viewed telematics', $vehicle->name);
        if (! $vehicle->device?->engine_id) {
            return response()->json([]);
        }
        $points = array_values(array_filter($engine->positions($vehicle->device->engine_id, $from, $to), fn ($p) => $p['valid']));
        $step = max(1, (int) ceil(count($points) / 700));

        return response()->json(collect($points)->filter(fn ($p, $i) => $i % $step === 0 || $i === count($points) - 1)->map(fn ($p) => [
            'at' => $p['fixTime'], 'lat' => round($p['latitude'], 6), 'lon' => round($p['longitude'], 6),
            'speed' => (int) round($p['speed'] * Engine::KMH_PER_KNOT),
        ] + Telemetry::from($p['attributes'] ?? []))->values());
    }

    public function track(Request $request, Vehicle $vehicle, Engine $engine): JsonResponse
    {
        [$from, $to] = self::period($request, 7);
        if (! $vehicle->device?->engine_id) {
            return response()->json([]);
        }
        $points = array_values(array_filter($engine->positions($vehicle->device->engine_id, $from, $to), fn ($p) => $p['valid']));
        // Keep the browser light on long days.
        $step = max(1, intdiv(count($points), 3000));

        return response()->json(collect($points)->filter(fn ($p, $i) => $i % $step === 0 || $i === count($points) - 1)
            ->map(fn ($p) => [round($p['latitude'], 6), round($p['longitude'], 6), (int) round($p['speed'] * Engine::KMH_PER_KNOT), $p['fixTime'], (int) $p['course']])->values());
    }

    /** Where the vehicle stood, for how long, and how much of that with the engine running. */
    public function stops(Request $request, Vehicle $vehicle, Engine $engine, Places $places): JsonResponse
    {
        [$from, $to] = self::period($request);
        if (! $vehicle->device?->engine_id) {
            return response()->json([]);
        }

        return response()->json(collect($engine->report('stops', [$vehicle->device->engine_id], $from, $to))->map(fn ($s) => [
            'start' => $s['startTime'], 'end' => $s['endTime'], 'place' => $places->near($s['latitude'], $s['longitude']), 'lat' => $s['latitude'], 'lon' => $s['longitude'],
            'minutes' => (int) round($s['duration'] / 60000), 'idle' => (int) round(($s['engineHours'] ?? 0) / 60000),
        ])->sortByDesc('start')->values());
    }
}
