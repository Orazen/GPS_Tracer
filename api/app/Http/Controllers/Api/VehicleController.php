<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Vehicle;
use App\Services\Engine;
use App\Services\Picture;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class VehicleController extends Controller
{
    private function rules(Request $request): array
    {
        return $request->validate([
            'name' => 'required|string|max:80',
            'plate' => 'nullable|string|max:16',
            'type' => ['required', Rule::in(['truck', 'van', 'car', 'trailer', 'machine'])],
            'make_model' => 'nullable|string|max:120',
            'driver_id' => ['nullable', Rule::exists('drivers', 'id')->where('company_id', $request->user()->company_id)],
            'speed_limit' => 'nullable|integer|between:20,200',
            'colour' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'fuel_per_100km' => 'nullable|numeric|between:1,99',
        ]);
    }

    public function index(): JsonResponse
    {
        return response()->json(Vehicle::with(['device', 'driver:id,name'])->orderBy('name')->get());
    }

    public function show(Vehicle $vehicle): JsonResponse
    {
        return response()->json($vehicle->load(['device', 'driver:id,name']));
    }

    public function store(Request $request): JsonResponse
    {
        return response()->json(Vehicle::create($this->rules($request)), 201);
    }

    public function update(Request $request, Vehicle $vehicle, Engine $engine): JsonResponse
    {
        $vehicle->update($this->rules($request));
        if ($vehicle->wasChanged('speed_limit') && $vehicle->device) {
            $engine->saveDevice($vehicle->device->load(['vehicle', 'company']));
        }

        return response()->json($vehicle);
    }

    public function photo(Vehicle $vehicle)
    {
        return Picture::show($vehicle->photo);
    }

    public function savePhoto(Request $request, Vehicle $vehicle): JsonResponse
    {
        $old = $vehicle->photo;
        $vehicle->forceFill(['photo' => Picture::store($request, "vehicles/{$vehicle->company_id}")])->save();
        Picture::drop($old);

        return response()->json($vehicle);
    }

    public function deletePhoto(Vehicle $vehicle): JsonResponse
    {
        Picture::drop($vehicle->photo);
        $vehicle->forceFill(['photo' => null])->save();

        return response()->json($vehicle);
    }

    public function destroy(Vehicle $vehicle): JsonResponse
    {
        Picture::drop($vehicle->photo);
        $vehicle->delete();

        return response()->json(['ok' => true]);
    }
}
