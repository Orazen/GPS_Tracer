<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MaintenanceItem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class MaintenanceController extends Controller
{
    private function rules(Request $request, bool $partial = false): array
    {
        $need = $partial ? 'sometimes|required' : 'required';

        return $request->validate([
            'vehicle_id' => [...explode('|', $need), Rule::exists('vehicles', 'id')->where('company_id', $request->user()->company_id)],
            'kind' => [...explode('|', $need), Rule::in(['service', 'insurance', 'inspection', 'tachograph', 'tyres', 'tax', 'other'])],
            'title' => "$need|string|max:160", 'due_on' => "$need|date", 'done_on' => 'nullable|date', 'cost' => 'nullable|numeric|between:0,999999',
        ]);
    }

    public function index(): JsonResponse
    {
        return response()->json(MaintenanceItem::with('vehicle:id,name,plate')->orderBy('due_on')->get());
    }

    public function store(Request $request): JsonResponse
    {
        return response()->json(MaintenanceItem::create($this->rules($request)), 201);
    }

    public function update(Request $request, MaintenanceItem $maintenance): JsonResponse
    {
        $maintenance->update($this->rules($request, true));

        return response()->json($maintenance);
    }

    public function destroy(MaintenanceItem $maintenance): JsonResponse
    {
        $maintenance->delete();

        return response()->json(['ok' => true]);
    }
}
