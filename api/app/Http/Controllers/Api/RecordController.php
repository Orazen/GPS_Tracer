<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Expense;
use App\Models\Material;
use App\Models\Partner;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Plain lists that only need adding, changing and removing. */
class RecordController extends Controller
{
    /** Limits an id sent by the browser to the signed-in person's own company. */
    public static function own(Request $request, string $table): \Illuminate\Validation\Rules\Exists
    {
        return Rule::exists($table, 'id')->where('company_id', $request->user()->company_id);
    }

    private function kind(Request $request, string $name): array
    {
        return match ($name) {
            'partners' => [Partner::class, [], 'name', [
                'name' => 'required|string|max:160', 'kind' => 'required|in:customer,supplier,both', 'vat_no' => 'nullable|string|max:30',
                'email' => 'nullable|email|max:190', 'phone' => 'nullable|string|max:40', 'address' => 'nullable|string|max:240',
            ]],
            'materials' => [Material::class, [], 'name', [
                'name' => 'required|string|max:120', 'category' => 'required|string|max:80',
                'buy_price' => 'nullable|numeric|between:0,1000000', 'sell_price' => 'nullable|numeric|between:0,1000000',
            ]],
            'appointments' => [Appointment::class, ['partner:id,name', 'material:id,name'], 'starts_at', [
                'partner_id' => ['required', self::own($request, 'partners')], 'material_id' => ['nullable', self::own($request, 'materials')],
                'direction' => 'required|in:in,out', 'starts_at' => 'required|date', 'plate' => 'nullable|string|max:16', 'driver_name' => 'nullable|string|max:120',
                'status' => 'sometimes|in:planned,arrived,cancelled', 'note' => 'nullable|string|max:240',
            ]],
            'expenses' => [Expense::class, ['vehicle:id,name,plate'], '-spent_on', [
                'vehicle_id' => ['required', self::own($request, 'vehicles')], 'kind' => 'required|in:fuel,toll,repair,insurance,tax,fine,other',
                'amount' => 'required|numeric|between:0.01,999999', 'litres' => 'nullable|numeric|between:0,9999', 'spent_on' => 'required|date', 'note' => 'nullable|string|max:240',
            ]],
        };
    }

    public function index(Request $request, string $records): JsonResponse
    {
        [$class, $with, $order] = $this->kind($request, $records);

        return response()->json($class::with($with)->orderBy(ltrim($order, '-'), str_starts_with($order, '-') ? 'desc' : 'asc')->limit(1000)->get());
    }

    public function store(Request $request, string $records): JsonResponse
    {
        [$class, , , $rules] = $this->kind($request, $records);

        return response()->json($class::create($request->validate($rules)), 201);
    }

    public function update(Request $request, string $records, int $id): JsonResponse
    {
        [$class, , , $rules] = $this->kind($request, $records);
        $row = $class::findOrFail($id);
        $row->update($request->validate($rules));

        return response()->json($row);
    }

    public function destroy(Request $request, string $records, int $id): JsonResponse
    {
        try {
            // PostgreSQL gives up on the whole transaction after an error, so the delete gets its own.
            DB::transaction(fn () => $this->kind($request, $records)[0]::findOrFail($id)->delete());
        } catch (QueryException) {
            abort(422, 'This is used by loads, orders or invoices, so it cannot be removed.');
        }

        return response()->json(['ok' => true]);
    }
}
