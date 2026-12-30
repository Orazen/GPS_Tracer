<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Shipment;
use App\Services\Places;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ShipmentController extends Controller
{
    private function rules(Request $request, bool $partial = false): array
    {
        $need = $partial ? 'sometimes|required' : 'required';

        return $request->validate([
            'reference' => "$need|string|max:60", 'customer' => "$need|string|max:120", 'cargo' => 'nullable|string|max:200',
            'pickup' => "$need|string|max:200", 'pickup_lat' => "$need|numeric|between:-90,90", 'pickup_lon' => "$need|numeric|between:-180,180",
            'dropoff' => "$need|string|max:200", 'dropoff_lat' => "$need|numeric|between:-90,90", 'dropoff_lon' => "$need|numeric|between:-180,180",
            'vehicle_id' => ['nullable', Rule::exists('vehicles', 'id')->where('company_id', $request->user()->company_id)],
            'driver_id' => ['nullable', RecordController::own($request, 'drivers')], 'load_id' => ['nullable', RecordController::own($request, 'loads')],
            'due_at' => 'nullable|date', 'received_by' => 'nullable|string|max:120',
            'status' => ['sometimes', Rule::in(['planned', 'in_transit', 'delivered', 'cancelled'])],
        ]);
    }

    /** Rough by design: straight line plus a quarter for roads, at a truck's average speed. */
    public static function estimate(Shipment $s, ?array $fix): ?array
    {
        if ($s->status !== 'in_transit' || ! $fix) {
            return null;
        }
        $km = Places::km($fix['lat'], $fix['lon'], $s->dropoff_lat, $s->dropoff_lon) * 1.25;
        $total = max(1, Places::km($s->pickup_lat, $s->pickup_lon, $s->dropoff_lat, $s->dropoff_lon) * 1.25);

        return ['km' => (int) round($km), 'eta' => now()->addMinutes((int) round($km / 65 * 60)), 'progress' => (int) round(max(0, min(1, 1 - $km / $total)) * 100)];
    }

    public function index(): JsonResponse
    {
        return response()->json(Shipment::with(['vehicle:id,name,plate', 'vehicle.device', 'driver:id,name'])->orderByDesc('id')->limit(300)->get()
            ->map(fn (Shipment $s) => ['estimate' => self::estimate($s, $s->vehicle?->device?->last_fix)] + $s->toArray()));
    }

    public function store(Request $request): JsonResponse
    {
        return response()->json(Shipment::create($this->rules($request)), 201);
    }

    public function update(Request $request, Shipment $shipment): JsonResponse
    {
        $data = $this->rules($request, true);
        $status = $data['status'] ?? $shipment->status;
        if ($status === 'in_transit') {
            abort_unless($data['vehicle_id'] ?? $shipment->vehicle_id, 422, 'Choose a vehicle before starting this shipment.');
            $data['started_at'] = $shipment->started_at ?? now();
        }
        if ($status === 'delivered' && ! $shipment->delivered_at) {
            $data['delivered_at'] = now();
        }
        $shipment->update($data);

        return response()->json($shipment);
    }

    public function destroy(Shipment $shipment): JsonResponse
    {
        $shipment->delete();

        return response()->json(['ok' => true]);
    }

    /** Public page for the customer. Shows this shipment only, and the vehicle only while it is on the way. */
    public function track(string $token): JsonResponse
    {
        $s = Shipment::withoutGlobalScopes()->with([
            'company:id,name', 'vehicle' => fn ($q) => $q->withoutGlobalScopes(), 'vehicle.device' => fn ($q) => $q->withoutGlobalScopes(),
        ])->where('tracking_token', $token)->firstOrFail();
        $device = $s->status === 'in_transit' ? $s->vehicle?->device : null;
        $fix = $device?->last_fix;

        return response()->json([
            'carrier' => $s->company->name, 'reference' => $s->reference, 'cargo' => $s->cargo, 'status' => $s->status,
            'pickup' => ['name' => $s->pickup, 'lat' => $s->pickup_lat, 'lon' => $s->pickup_lon],
            'dropoff' => ['name' => $s->dropoff, 'lat' => $s->dropoff_lat, 'lon' => $s->dropoff_lon],
            'dueAt' => $s->due_at, 'startedAt' => $s->started_at, 'deliveredAt' => $s->delivered_at, 'receivedBy' => $s->received_by,
            'position' => $fix ? ['lat' => $fix['lat'], 'lon' => $fix['lon'], 'course' => $fix['course'], 'at' => $device->fixed_at] : null,
            'vehicle' => $device ? ['type' => $s->vehicle->type, 'colour' => $s->vehicle->colour] : null,
            'estimate' => self::estimate($s, $fix), 'simulated' => (bool) $device?->is_simulated,
        ]);
    }
}
