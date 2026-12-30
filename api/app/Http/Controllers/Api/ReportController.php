<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Alert;
use App\Models\Vehicle;
use App\Services\Engine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    public function fleet(Request $request, Engine $engine): JsonResponse
    {
        [$from, $to] = TripController::period($request);
        AuditLog::record('Viewed fleet report', $from->addHours(12)->toDateString().' to '.$to->subHours(12)->toDateString());

        $vehicles = Vehicle::with('device')->orderBy('name')->get();
        $ids = $vehicles->pluck('device.engine_id')->filter()->values()->all();
        $trips = collect($engine->report('trips', $ids, $from, $to));
        $byDevice = $trips->groupBy('deviceId');
        $speeding = Alert::where('type', 'deviceOverspeed')->whereBetween('happened_at', [$from, $to])
            ->selectRaw('vehicle_id, count(*) as n')->groupBy('vehicle_id')->pluck('n', 'vehicle_id');

        return response()->json([
            'vehicles' => $vehicles->map(function (Vehicle $v) use ($byDevice, $speeding) {
                $id = $v->device?->engine_id;
                $mine = $byDevice->get($id, collect());
                $km = round($mine->sum('distance') / 1000, 1);

                return [
                    'id' => $v->id, 'name' => $v->name, 'plate' => $v->plate, 'km' => $km, 'trips' => $mine->count(),
                    'hours' => round($mine->sum('duration') / 3600000, 1),
                    // The engine leaves top speed out of long reports, so say nothing instead of 0.
                    'max' => $mine->max('maxSpeed') ? (int) round($mine->max('maxSpeed') * Engine::KMH_PER_KNOT) : null,
                    'speeding' => (int) ($speeding[$v->id] ?? 0),
                    // An estimate from distance and the vehicle's usual consumption, not a sensor reading.
                    'fuel' => $v->fuel_per_100km ? round($km * $v->fuel_per_100km / 100, 1) : null,
                ];
            }),
            // Trip starts let the browser group kilometres by the viewer's own calendar day.
            'daily' => $trips->map(fn ($t) => ['at' => $t['startTime'], 'km' => round($t['distance'] / 1000, 1)])->values(),
        ]);
    }
}
