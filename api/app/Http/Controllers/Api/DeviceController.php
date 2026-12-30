<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Device;
use App\Services\Engine;
use App\Services\TrackerSetup;
use App\Services\TrackerSignal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class DeviceController extends Controller
{
    public function models(): JsonResponse
    {
        // Name, protocol, port to type into the tracker, and whether this server lets it in.
        return response()->json(array_map(fn ($m) => [$m[0], $m[1], TrackerSetup::publicPort($m[1], $m[2]) ?? $m[2], TrackerSetup::publicPort($m[1], $m[2]) !== null], TrackerSetup::catalogue()))
            ->header('Cache-Control', 'private, max-age=600');
    }

    /** Has a tracker with exactly this ID knocked on the door? Tells which protocol it speaks, for people who do not know their model. */
    public function find(Request $request, Engine $engine): JsonResponse
    {
        $id = $request->validate(['id' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{4,40}$/']])['id'];
        $seen = $engine->unknownTrackers()[$id] ?? null;
        $match = $seen ? collect(TrackerSetup::catalogue())->first(fn ($m) => $m[1] === $seen['protocol']) : null;

        return response()->json([
            'found' => $match ? ['protocol' => $match[1], 'port' => TrackerSetup::publicPort($match[1], $match[2]) ?? $match[2]] : null,
            'registered' => Device::where('identifier', $id)->value('id'),
            'host' => TrackerSetup::publicHost(),
        ]);
    }

    public function index(): JsonResponse
    {
        return response()->json(Device::with('vehicle:id,name,plate')->orderByDesc('id')->get());
    }

    public function store(Request $request, Engine $engine): JsonResponse
    {
        $company = $request->user()->company;
        $data = $request->validate([
            'model' => 'required|string|max:120', 'protocol' => 'required|string|max:40',
            'identifier' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{4,40}$/'],
            'vehicle_id' => ['nullable', Rule::exists('vehicles', 'id')->where('company_id', $company->id)],
            'sim_number' => 'nullable|string|max:30', 'apn' => ['nullable', 'string', 'max:60', 'regex:/^[A-Za-z0-9._-]+$/'],
        ], ['identifier.regex' => 'Use only the letters and digits printed on the tracker.', 'apn.regex' => 'An APN has no spaces, for example iot.1nce.net.']);

        // The port always comes from the catalogue, never from the browser.
        $match = collect(TrackerSetup::catalogue())->first(fn ($m) => $m[1] === $data['protocol']);
        if (! $match) {
            throw ValidationException::withMessages(['model' => 'Pick the tracker from the list.']);
        }
        if ($company->devices()->count() >= $company->device_limit) {
            throw ValidationException::withMessages(['identifier' => "Your plan covers {$company->device_limit} trackers. Remove one or ask for a higher limit."]);
        }
        if (Device::withoutGlobalScopes()->where('identifier', $data['identifier'])->exists()) {
            throw ValidationException::withMessages(['identifier' => 'This tracker is already registered.']);
        }

        $device = DB::transaction(function () use ($data, $match, $engine) {
            if (! empty($data['vehicle_id'])) {
                Device::where('vehicle_id', $data['vehicle_id'])->update(['vehicle_id' => null]);
            }
            $device = Device::create($data + ['port' => $match[2]]);
            $engine->saveDevice($device->load(['vehicle', 'company']));

            return $device;
        });

        return response()->json($this->withSetup($device), 201);
    }

    public function update(Request $request, Device $device, Engine $engine): JsonResponse
    {
        $data = $request->validate([
            'vehicle_id' => ['nullable', Rule::exists('vehicles', 'id')->where('company_id', $device->company_id)],
            'sim_number' => 'nullable|string|max:30', 'apn' => ['nullable', 'string', 'max:60', 'regex:/^[A-Za-z0-9._-]+$/'],
            'sim_iccid' => 'sometimes|nullable|string|max:24', 'sim_operator' => 'sometimes|nullable|string|max:60', 'sim_expires' => 'sometimes|nullable|date', 'sim_cost' => 'sometimes|nullable|numeric|between:0,9999',
        ]);
        DB::transaction(function () use ($data, $device) {
            if (! empty($data['vehicle_id'])) {
                Device::where('vehicle_id', $data['vehicle_id'])->whereKeyNot($device->id)->update(['vehicle_id' => null]);
            }
            $device->update($data);
        });
        $engine->saveDevice($device->load(['vehicle', 'company']));

        return response()->json($this->withSetup($device));
    }

    private function withSetup(Device $device): array
    {
        $setup = TrackerSetup::build($device->protocol, $device->port, $device->identifier, $device->apn);

        if ($device->protocol === 'osmand') {
            $key = PhoneController::key($device);
            $setup['phone_share'] = ['url' => rtrim(config('tracetruck.phone_url') ?: request()->getSchemeAndHttpHost(), '/').'/phone/'.$device->id.'/'.$key, 'key' => $key];
        }

        return ['device' => $device->fresh('vehicle:id,name,plate'), 'setup' => ['can_test' => $setup['can_test'] && $this->mayTest()] + $setup];
    }

    /** Customers on a server must never see invented positions by accident. */
    private function mayTest(): bool
    {
        $user = request()->user();

        return config('tracetruck.demo_login') || $user->is_platform_admin || $user->company->is_demo;
    }

    /** Polled by the connect screen while someone waits for the tracker's first message. */
    public function connection(Device $device, Engine $engine): JsonResponse
    {
        $engine->syncLastSeen();

        return response()->json($this->withSetup($device->refresh()) + ['engineUp' => $engine->isUp()]);
    }

    /** Sends a few real protocol packets as if the tracker had. For the demo company and the platform admin. */
    public function test(Device $device): JsonResponse
    {
        abort_unless(config('tracetruck.demo') && $this->mayTest() && in_array($device->protocol, TrackerSetup::SIMULATED, true), 404);
        abort_if($device->fixed_at && ! $device->is_simulated, 422, 'This tracker already sends real data, so a test would mix fake positions into its history.');

        $device->update(['is_simulated' => true, 'tested_at' => now()]);
        $signal = new TrackerSignal($device->protocol, $device->port, $device->identifier);
        try {
            $points = [];
            foreach (range(5, 0) as $i) {
                $points[] = ['time' => now()->timestamp - $i * 10, 'lat' => 45.4642 + (5 - $i) * 0.0009, 'lon' => 9.19 + (5 - $i) * 0.0009,
                    'speed' => 42.0, 'course' => 35.0, 'ignition' => true];
            }
            $signal->sendMany($points);
        } catch (RuntimeException $e) {
            abort(502, $e->getMessage());
        } finally {
            $signal->close();
        }

        return response()->json(['ok' => true]);
    }

    public function destroy(Device $device, Engine $engine): JsonResponse
    {
        if ($device->engine_id) {
            $engine->deleteDevice($device->engine_id);
        }
        $device->delete();

        return response()->json(['ok' => true]);
    }
}
