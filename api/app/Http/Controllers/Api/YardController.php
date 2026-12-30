<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\Invoice;
use App\Models\Load;
use App\Models\Material;
use App\Models\Order;
use App\Models\StockMovement;
use App\Services\Yard;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class YardController extends Controller
{
    private const LOAD = ['partner:id,name', 'material:id,name,category', 'order:id,number', 'vehicle:id,name'];

    public function loads(): JsonResponse
    {
        return response()->json(Load::with(self::LOAD)->orderByDesc('id')->limit(300)->get());
    }

    /** By number, id or the code inside the QR. Shows the whole chain from arrival to payment. */
    public function load(Request $request, string $key): JsonResponse
    {
        $load = Load::with([...self::LOAD, 'appointment'])->where('code', $key)->orWhere(fn ($q) => $q->where('number', strtoupper($key)))->firstOrFail();
        $money = in_array($request->user()->role, ['owner', 'manager'], true);

        return response()->json($load->toArray() + [
            'movements' => StockMovement::with('user:id,name')->where('load_id', $load->id)->orderBy('id')->get(),
            'invoice' => $money ? Invoice::with('payments')->where('load_id', $load->id)->first() : null,
        ]);
    }

    public function storeLoad(Request $request): JsonResponse
    {
        $data = $request->validate([
            'direction' => 'required|in:in,out', 'partner_id' => ['required', RecordController::own($request, 'partners')],
            'material_id' => ['required', RecordController::own($request, 'materials')], 'order_id' => ['nullable', RecordController::own($request, 'orders')],
            'appointment_id' => ['nullable', RecordController::own($request, 'appointments')], 'vehicle_id' => ['nullable', RecordController::own($request, 'vehicles')],
            'plate' => 'required|string|max:16', 'driver_name' => 'nullable|string|max:120', 'price' => 'nullable|numeric|between:0,1000000',
        ]);
        $load = DB::transaction(function () use ($data) {
            $material = Material::findOrFail($data['material_id']);
            if (! empty($data['order_id'])) {
                $order = Order::findOrFail($data['order_id']);
                abort_unless($data['direction'] === 'out' && $order->status === 'open' && $order->material_id === $material->id && $order->partner_id === (int) $data['partner_id'], 422, 'This order is closed or is for another customer or material.');
                $data['price'] ??= $order->price;
            }
            $data['price'] ??= $data['direction'] === 'in' ? $material->buy_price : $material->sell_price;
            if (! empty($data['appointment_id'])) {
                Appointment::whereKey($data['appointment_id'])->update(['status' => 'arrived']);
            }

            return Load::create($data + ['number' => Yard::number(new Load, $data['direction'] === 'in' ? 'IN' : 'OUT')]);
        });

        return response()->json($load->load(self::LOAD), 201);
    }

    public function weigh(Request $request, Load $load): JsonResponse
    {
        $data = $request->validate(['which' => 'required|in:gross,tare', 'kg' => 'required|integer|between:100,100000']);
        $done = Yard::weigh($load, $data['which'], $data['kg']);
        AuditLog::record('Weighed a load', "{$load->number}, {$data['which']} {$data['kg']} kg");

        return response()->json($done->load(self::LOAD));
    }

    public function cancel(Load $load): JsonResponse
    {
        $done = Yard::cancel($load);
        AuditLog::record('Cancelled a load', $load->number);

        return response()->json($done->load(self::LOAD));
    }

    public function stock(): JsonResponse
    {
        return response()->json([
            'materials' => Material::orderBy('category')->orderBy('name')->get()->map(fn ($m) => $m->toArray() + Yard::stock($m)),
            'movements' => StockMovement::with(['material:id,name', 'user:id,name', 'sourceLoad:id,number,code'])->orderByDesc('created_at')->orderByDesc('id')->limit(200)->get(),
        ]);
    }

    /** A counted difference, never an overwrite. */
    public function correct(Request $request, Material $material): JsonResponse
    {
        $data = $request->validate(['counted' => 'required|integer|between:0,100000000', 'note' => 'required|string|max:200']);
        DB::transaction(function () use ($material, $data) {
            $material = Material::whereKey($material->id)->lockForUpdate()->firstOrFail();
            $difference = $data['counted'] - Yard::stock($material)['on_hand'];
            abort_if($difference === 0, 422, 'The count matches the stock already.');
            Yard::move($material, $difference, 'Count: '.$data['note']);
        });
        AuditLog::record('Corrected stock', "{$material->name}, counted {$data['counted']} kg");

        return response()->json(Yard::stock($material));
    }

    public function orders(): JsonResponse
    {
        return response()->json(Order::with(['partner:id,name', 'material:id,name'])->orderByDesc('id')->limit(300)->get()
            ->map(fn ($o) => $o->toArray() + ['remaining' => Yard::remaining($o)]));
    }

    public function storeOrder(Request $request): JsonResponse
    {
        $data = $request->validate([
            'partner_id' => ['required', RecordController::own($request, 'partners')], 'material_id' => ['required', RecordController::own($request, 'materials')],
            'kg' => 'required|integer|between:1,100000000', 'price' => 'required|numeric|between:0,1000000', 'due_on' => 'nullable|date',
        ]);
        $order = DB::transaction(function () use ($data) {
            $material = Material::whereKey($data['material_id'])->lockForUpdate()->firstOrFail();
            $free = Yard::stock($material)['free'];
            abort_if($data['kg'] > $free, 422, 'Only '.number_format(max(0, $free)).' kg of '.$material->name.' is free to sell.');

            return Order::create($data + ['number' => Yard::number(new Order, 'SO')]);
        });

        return response()->json($order, 201);
    }

    public function cancelOrder(Order $order): JsonResponse
    {
        abort_unless($order->status === 'open', 422, 'Only an open order can be cancelled.');
        abort_if($order->loads()->where('status', 'open')->exists(), 422, 'A truck is being loaded for this order. Finish or cancel that load first.');
        $order->update(['status' => 'cancelled']);

        return response()->json($order);
    }

    public function invoices(): JsonResponse
    {
        return response()->json(Invoice::with(['partner:id,name', 'payments', 'sourceLoad:id,number,code'])->orderByDesc('id')->limit(500)->get()
            ->map(fn ($i) => $i->toArray() + ['paid' => round($i->payments->sum('amount'), 2)]));
    }

    public function storeInvoice(Request $request, Load $load): JsonResponse
    {
        $data = $request->validate(['vat_rate' => 'required|numeric|between:0,30', 'issued_on' => 'required|date', 'due_on' => 'required|date|after_or_equal:issued_on']);
        $invoice = Yard::invoice($load, $data['vat_rate'], $data['issued_on'], $data['due_on']);
        AuditLog::record('Created an invoice record', $invoice->number);

        return response()->json($invoice, 201);
    }

    public function pay(Request $request, Invoice $invoice): JsonResponse
    {
        $data = $request->validate(['amount' => 'required|numeric|min:0.01', 'paid_on' => 'required|date', 'method' => 'required|in:bank,cash,card,other']);
        DB::transaction(function () use ($invoice, $data) {
            $invoice = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();
            $open = round($invoice->total - $invoice->payments()->sum('amount'), 2);
            abort_if(round($data['amount'], 2) > $open, 422, 'Only €'.number_format($open, 2).' is still open.');
            $invoice->payments()->create($data);
        });
        AuditLog::record('Recorded a payment', "{$invoice->number}, €".number_format($data['amount'], 2));

        return response()->json($invoice->load('payments'));
    }

    public function destroyInvoice(Invoice $invoice): JsonResponse
    {
        abort_if($invoice->payments()->exists(), 422, 'This record has payments, so it stays.');
        AuditLog::record('Deleted an invoice record', $invoice->number);
        $invoice->delete();

        return response()->json(['ok' => true]);
    }
}
