<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Driver;
use App\Models\TachoDay;
use App\Services\DrivingRules;
use App\Services\Picture;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DriverController extends Controller
{
    private function rules(Request $request): array
    {
        return $request->validate([
            'name' => 'required|string|max:120', 'phone' => 'nullable|string|max:40',
            'licence_no' => 'nullable|string|max:40', 'licence_expires' => 'nullable|date',
            'privacy_notice_on' => 'nullable|date', 'card_no' => 'nullable|string|max:20', 'card_expires' => 'nullable|date',
            'born_on' => 'nullable|date|before:today', 'email' => 'nullable|email|max:190', 'address' => 'nullable|string|max:250', 'hired_on' => 'nullable|date',
            'licence_categories' => 'nullable|string|max:60', 'licence_issued' => 'nullable|date', 'licence_authority' => 'nullable|string|max:120',
            'emergency_name' => 'nullable|string|max:120', 'emergency_phone' => 'nullable|string|max:40',
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $drivers = Driver::with('vehicles:id,name,plate,driver_id')->orderBy('name')->get();

        return response()->json($request->user()->role === 'viewer' ? $drivers->makeHidden(['licence_no', 'card_no']) : $drivers);
    }

    /** The whole profile. People who only look see the name, phone, photo and vehicles. */
    public function show(Request $request, Driver $driver): JsonResponse
    {
        $driver->load('vehicles:id,name,plate,driver_id');
        if ($request->user()->role === 'viewer') {
            return response()->json($driver->only(['id', 'name', 'phone', 'photo_url', 'vehicles']) + ['full' => false]);
        }
        AuditLog::record('Viewed driver profile', $driver->name);
        $day = TachoDay::where('driver_id', $driver->id)->orderByDesc('day')->first();

        return response()->json($driver->makeVisible(Driver::PERSONAL)->toArray() + [
            'full' => true,
            'licence_front_url' => $driver->pictureUrl('licence_front'), 'licence_back_url' => $driver->pictureUrl('licence_back'),
            'hours' => $day ? ['day' => $day->day->toDateString()] + DrivingRules::totals($day->changes) : null,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        return response()->json(Driver::create($this->rules($request)), 201);
    }

    public function update(Request $request, Driver $driver): JsonResponse
    {
        $driver->update($this->rules($request));

        return response()->json($driver);
    }

    public function picture(Request $request, Driver $driver, string $kind)
    {
        if ($kind === 'photo') {
            return Picture::show($driver->photo);
        }
        abort_if($request->user()->role === 'viewer', 403);

        return Picture::show($driver->$kind, 'private, no-store');
    }

    public function savePicture(Request $request, Driver $driver, string $kind): JsonResponse
    {
        $old = $driver->$kind;
        $driver->forceFill([$kind => Picture::store($request, "drivers/{$driver->company_id}")])->save();
        Picture::drop($old);

        return response()->json(['ok' => true]);
    }

    public function deletePicture(Driver $driver, string $kind): JsonResponse
    {
        Picture::drop($driver->$kind);
        $driver->forceFill([$kind => null])->save();

        return response()->json(['ok' => true]);
    }

    public function destroy(Driver $driver): JsonResponse
    {
        foreach (Driver::PICTURES as $kind) {
            Picture::drop($driver->$kind);
        }
        $driver->delete();

        return response()->json(['ok' => true]);
    }
}
