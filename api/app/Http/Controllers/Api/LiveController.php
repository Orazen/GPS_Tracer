<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Alert;
use App\Models\AuditLog;
use App\Models\Document;
use App\Models\Expense;
use App\Models\MaintenanceItem;
use App\Models\Shipment;
use App\Models\Vehicle;
use App\Services\Engine;
use App\Services\Places;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class LiveController extends Controller
{
    public function __invoke(Engine $engine, Places $places): JsonResponse
    {
        $engine->syncLastSeen();
        $vehicles = Vehicle::with(['device', 'driver:id,name'])->orderBy('name')->get()->map(fn (Vehicle $v) => [
            'id' => $v->id, 'name' => $v->name, 'plate' => $v->plate, 'type' => $v->type, 'colour' => $v->colour, 'photo' => $v->photo_url, 'makeModel' => $v->make_model,
            'limit' => $v->speed_limit, 'tracker' => $v->device?->model, 'driver' => $v->driver?->name,
            'status' => $v->device?->status ?? 'none',
            'simulated' => (bool) $v->device?->is_simulated,
            'fix' => $v->device?->last_fix,
            'fixedAt' => $v->device?->fixed_at, 'seenAt' => $v->device?->last_seen_at,
            'place' => ($f = $v->device?->last_fix) ? $places->near($f['lat'], $f['lon']) : null,
        ]);

        return response()->json([
            'vehicles' => $vehicles,
            'unread' => Alert::whereNull('read_at')->count(),
            'now' => now(),
        ]);
    }

    /** Everything worth knowing about one vehicle, for the panel beside the map. */
    public function details(Request $request, Vehicle $vehicle, Engine $engine): JsonResponse
    {
        [$from, $to] = TripController::period($request, 2);
        $vehicle->load(['device', 'driver']);
        AuditLog::record('Viewed vehicle details', $vehicle->name);
        $role = $request->user()->role;
        $trips = null;
        if ($vehicle->device?->engine_id) {
            // The panel stays useful when the GPS engine is down.
            $trips = rescue(fn () => collect($engine->report('trips', [$vehicle->device->engine_id], $from, $to)), null, false);
        }
        $job = Shipment::with('driver:id,name')->where('vehicle_id', $vehicle->id)->whereIn('status', ['in_transit', 'planned'])->orderByRaw("status = 'planned'")->orderBy('due_at')->first();

        return response()->json([
            'driver' => $vehicle->driver?->only(['id', 'name']),
            'today' => $trips ? ['km' => round($trips->sum('distance') / 1000, 1), 'trips' => $trips->count(), 'minutes' => (int) round($trips->sum('duration') / 60000), 'max' => (int) round($trips->max('maxSpeed') * Engine::KMH_PER_KNOT)] : null,
            'job' => $job ? $job->only(['id', 'reference', 'customer', 'cargo', 'pickup', 'dropoff', 'status']) + ['due_at' => $job->due_at, 'driver' => $job->driver?->name, 'estimate' => ShipmentController::estimate($job, $vehicle->device?->last_fix)] : null,
            'due' => MaintenanceItem::where('vehicle_id', $vehicle->id)->whereNull('done_on')->get()->map(fn ($i) => ['what' => $i->title, 'on' => Carbon::parse($i->due_on)->toDateString()])->toBase()
                ->concat(Document::where('vehicle_id', $vehicle->id)->whereNotNull('expires_on')->get()->map(fn ($d) => ['what' => $d->title, 'on' => $d->expires_on->toDateString()])->toBase())
                ->sortBy('on')->take(5)->values(),
            'device' => $vehicle->device?->only(['id', 'model', 'identifier', 'sim_operator', 'sim_number']),
            'alerts' => Alert::where('vehicle_id', $vehicle->id)->orderByDesc('happened_at')->limit(4)->get(['id', 'title', 'place', 'happened_at']),
            'consumption' => $vehicle->fuel_per_100km,
            'costs' => in_array($role, ['owner', 'manager'], true) ? round(Expense::where('vehicle_id', $vehicle->id)->where('spent_on', '>=', now()->subDays(30)->toDateString())->sum('amount'), 2) : null,
        ]);
    }
}
