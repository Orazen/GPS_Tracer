<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Shipment;
use App\Models\Vehicle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** All a driver's login can reach: their own vehicle and deliveries. */
class MyController extends Controller
{
    private static function mine(Request $request)
    {
        $id = $request->user()->driver_id ?? 0;

        return Shipment::where(fn ($q) => $q->where('driver_id', $id)->orWhere(fn ($q) => $q->whereNull('driver_id')->whereHas('vehicle', fn ($v) => $v->where('driver_id', $id))));
    }

    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'vehicle' => Vehicle::where('driver_id', $request->user()->driver_id ?? 0)->first(['id', 'name', 'plate', 'type', 'colour']),
            'shipments' => self::mine($request)->with('vehicle:id,name,plate')
                ->where(fn ($q) => $q->whereIn('status', ['planned', 'in_transit'])->orWhere('delivered_at', '>', now()->subDays(2)))->orderBy('due_at')->get()->makeHidden('tracking_token'),
        ]);
    }

    public function update(Request $request, int $shipment): JsonResponse
    {
        $row = self::mine($request)->findOrFail($shipment);
        $data = $request->validate(['status' => 'required|in:in_transit,delivered', 'received_by' => 'required_if:status,delivered|nullable|string|max:120']);
        abort_unless([$row->status, $data['status']] === ['planned', 'in_transit'] || [$row->status, $data['status']] === ['in_transit', 'delivered'], 422, 'This delivery has already moved on.');
        abort_unless($row->vehicle_id, 422, 'Ask the office to choose a vehicle first.');
        $row->update($data['status'] === 'in_transit' ? ['status' => 'in_transit', 'started_at' => now()] : $data + ['delivered_at' => now()]);

        return response()->json(['ok' => true]);
    }
}
