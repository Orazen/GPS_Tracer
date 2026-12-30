<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Company;
use App\Models\User;
use App\Services\Engine;
use App\Services\TrackerSetup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/** For whoever runs the platform, across all companies. */
class AdminController extends Controller
{
    public function index(Engine $engine): JsonResponse
    {
        return response()->json([
            'companies' => Company::withCount(['devices', 'users', 'vehicles'])->orderBy('name')->get(),
            'records' => DB::table('subscription_records')->join('companies', 'companies.id', '=', 'company_id')->orderByDesc('period')->orderByDesc('subscription_records.id')->limit(100)->get(['subscription_records.*', 'companies.name as company'])
                ->map(fn ($r) => ['price' => (float) $r->price, 'total' => (float) $r->total] + (array) $r),
            'unknown' => array_values($engine->unknownTrackers()),
            'engineUp' => $engine->isUp(),
            'demo' => (bool) config('tracetruck.demo') && Company::where('is_demo', true)->exists(),
            'publicHost' => TrackerSetup::publicHost(),
        ]);
    }

    /** Adds a customer with their first login. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'company' => 'required|string|max:120', 'name' => 'required|string|max:120', 'email' => 'required|email|max:190|unique:users,email',
            'password' => ['required', Password::min(10)], 'device_limit' => 'required|integer|between:1,10000',
        ]);
        $company = DB::transaction(function () use ($data) {
            $company = Company::create(['name' => $data['company'], 'device_limit' => $data['device_limit']]);
            User::create(['name' => $data['name'], 'email' => $data['email'], 'password' => $data['password'], 'role' => 'owner', 'company_id' => $company->id]);

            return $company;
        });

        return response()->json($company, 201);
    }

    public function update(Request $request, Company $company): JsonResponse
    {
        $company->update($request->validate([
            'plan' => ['required', Rule::in(['pilot', 'fleet', 'business'])],
            'device_limit' => 'required|integer|between:0,10000', 'active' => 'required|boolean',
            'price_per_vehicle' => 'sometimes|numeric|between:0,9999', 'trial_ends' => 'sometimes|nullable|date',
        ]));

        return response()->json($company);
    }

    /** Notes what a company owes for this month. No card is charged and no fiscal invoice is sent. */
    public function bill(Company $company): JsonResponse
    {
        $period = now()->format('Y-m');
        abort_if($company->trial_ends?->isFuture(), 422, 'The free trial is still running.');
        abort_if($company->price_per_vehicle <= 0, 422, 'Set a price per vehicle first.');
        abort_if(DB::table('subscription_records')->where(['company_id' => $company->id, 'period' => $period])->exists(), 422, 'This month is already recorded.');
        $vehicles = DB::table('vehicles')->where('company_id', $company->id)->count();
        DB::table('subscription_records')->insert(['company_id' => $company->id, 'period' => $period, 'vehicles' => $vehicles, 'price' => $company->price_per_vehicle,
            'total' => round($vehicles * $company->price_per_vehicle, 2), 'created_at' => now(), 'updated_at' => now()]);

        return response()->json(['ok' => true], 201);
    }

    public function paid(int $record): JsonResponse
    {
        abort_unless(DB::table('subscription_records')->where('id', $record)->whereNull('paid_on')->update(['paid_on' => now()->toDateString(), 'updated_at' => now()]), 404);

        return response()->json(['ok' => true]);
    }
}
