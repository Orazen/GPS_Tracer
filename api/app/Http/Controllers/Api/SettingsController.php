<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Device;
use App\Models\User;
use App\Models\SubscriptionRecord;
use App\Services\Alerts;
use App\Services\Engine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class SettingsController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $company = $request->user()->company;

        return response()->json([
            'company' => $company,
            'devices' => $company->devices()->count(),
            'team' => $company->users()->orderBy('name')->get(['id', 'name', 'email', 'role']),
            'rules' => Alerts::rules($company),
            'subscription' => SubscriptionRecord::orderByDesc('period')->limit(24)->get(),
            'log' => AuditLog::with('user:id,name')->orderByDesc('id')->limit(50)->get(),
        ]);
    }

    public function update(Request $request, Engine $engine): JsonResponse
    {
        $company = $request->user()->company;
        $company->update($request->validate(['name' => 'required|string|max:120', 'speed_limit' => 'required|integer|between:20,200']));
        if ($company->wasChanged('speed_limit')) {
            Device::with(['vehicle', 'company'])->whereNotNull('engine_id')->get()->each(fn ($d) => $engine->saveDevice($d));
        }

        return response()->json($company);
    }

    public function alertRules(Request $request): JsonResponse
    {
        $company = $request->user()->company;
        $company->update(['alert_rules' => $request->validate([
            'ignition' => 'required|boolean', 'stopped' => 'required|boolean', 'offline' => 'required|boolean', 'after_hours' => 'required|boolean',
            'closed_from' => 'required|date_format:H:i', 'closed_to' => 'required|date_format:H:i|different:closed_from',
            'idle_minutes' => 'nullable|integer|between:3,240', 'email' => 'nullable|email|max:190',
        ])]);

        return response()->json(Alerts::rules($company));
    }

    public function addMember(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:120', 'email' => 'required|email|max:190|unique:users,email',
            'password' => ['required', Password::min(10)], 'role' => ['required', Rule::in(['owner', 'manager', 'dispatcher', 'viewer', 'driver'])],
            'driver_id' => ['nullable', 'required_if:role,driver', RecordController::own($request, 'drivers')],
        ], ['driver_id.required_if' => 'Choose which driver this login is for.']);
        $data['driver_id'] = $data['role'] === 'driver' ? $data['driver_id'] : null;
        $user = User::create($data + ['company_id' => $request->user()->company_id]);
        AuditLog::record('Added a team member', $user->name.' ('.$user->role.')');

        return response()->json($user->only(['id', 'name', 'email', 'role']), 201);
    }

    public function removeMember(Request $request, User $member): JsonResponse
    {
        abort_unless($member->company_id === $request->user()->company_id, 404);
        abort_if($member->is($request->user()), 422, 'You cannot remove yourself.');
        AuditLog::record('Removed a team member', $member->name);
        $member->delete();

        return response()->json(['ok' => true]);
    }
}
