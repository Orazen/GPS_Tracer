<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Zone;
use App\Services\Engine;
use App\Services\Places;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ZoneController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(Zone::orderBy('name')->get());
    }

    public function store(Request $request, Engine $engine): JsonResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:80', 'lat' => 'required|numeric|between:-90,90',
            'lon' => 'required|numeric|between:-180,180', 'radius' => 'required|integer|between:50,50000', 'restricted' => 'sometimes|boolean',
        ]);
        $zone = DB::transaction(function () use ($data, $engine) {
            $zone = Zone::create($data);
            $engine->saveZone($zone);

            return $zone;
        });

        return response()->json($zone, 201);
    }

    public function destroy(Zone $zone, Engine $engine): JsonResponse
    {
        if ($zone->engine_id) {
            $engine->deleteZone($zone->engine_id);
        }
        $zone->delete();

        return response()->json(['ok' => true]);
    }

    public function places(Request $request, Places $places): JsonResponse
    {
        return response()->json($places->search($request->validate(['q' => 'required|string|min:2|max:160'])['q']));
    }
}
