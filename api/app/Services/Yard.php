<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\Load;
use App\Models\Material;
use App\Models\Order;
use App\Models\StockMovement;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/** The rules for weight, stock and money in the yard. */
class Yard
{
    /** Next number of a kind, such as IN-0007. Call inside a transaction. */
    public static function number(Model $model, string $prefix): string
    {
        $last = $model->newQuery()->where('number', 'like', $prefix.'-%')->lockForUpdate()->pluck('number')
            ->map(fn ($n) => (int) substr($n, strlen($prefix) + 1))->max();

        return sprintf('%s-%04d', $prefix, ($last ?? 0) + 1);
    }

    /** Weight an open order still has to receive. */
    public static function remaining(Order $order): int
    {
        return $order->status === 'open' ? max(0, $order->kg - (int) $order->loads()->where('status', 'done')->sum('net_kg')) : 0;
    }

    /** @return array{on_hand:int,reserved:int,free:int} */
    public static function stock(Material $material, ?int $exceptOrder = null): array
    {
        $onHand = (int) $material->movements()->sum('kg');
        $reserved = Order::where('material_id', $material->id)->where('status', 'open')
            ->when($exceptOrder, fn ($q) => $q->whereKeyNot($exceptOrder))->get()->sum(fn ($o) => self::remaining($o));

        return ['on_hand' => $onHand, 'reserved' => $reserved, 'free' => $onHand - $reserved];
    }

    /** Records one weighing. The second one closes the load and moves the stock. */
    public static function weigh(Load $load, string $which, int $kg): Load
    {
        return DB::transaction(function () use ($load, $which, $kg) {
            $material = Material::whereKey($load->material_id)->lockForUpdate()->firstOrFail();
            $load = Load::whereKey($load->id)->lockForUpdate()->firstOrFail();
            abort_unless($load->status === 'open', 422, 'This load is closed. Its weights can no longer change.');
            $load->fill([$which.'_kg' => $kg, $which.'_at' => now()]);
            if ($load->gross_kg !== null && $load->tare_kg !== null) {
                abort_unless($load->gross_kg > $load->tare_kg, 422, 'The full truck must weigh more than the empty truck.');
                $net = $load->gross_kg - $load->tare_kg;
                if ($load->direction === 'out') {
                    $free = self::stock($material, $load->order_id)['free'];
                    abort_if($net > $free, 422, 'Only '.number_format(max(0, $free)).' kg of '.$material->name.' can leave. The rest is not in stock or is reserved for other orders.');
                }
                $load->fill(['net_kg' => $net, 'status' => 'done']);
                self::move($material, $load->direction === 'in' ? $net : -$net, null, $load);
            }
            $load->save();
            if ($load->status === 'done' && $load->order && self::remaining($load->order) === 0) {
                $load->order->update(['status' => 'delivered']);
            }

            return $load;
        });
    }

    /** Undoes a load. Stock is put right with a second movement, so the history stays. */
    public static function cancel(Load $load): Load
    {
        return DB::transaction(function () use ($load) {
            $material = Material::whereKey($load->material_id)->lockForUpdate()->firstOrFail();
            $load = Load::whereKey($load->id)->lockForUpdate()->firstOrFail();
            abort_if($load->status === 'cancelled', 422, 'This load is already cancelled.');
            abort_if(Invoice::where('load_id', $load->id)->exists(), 422, 'This load has an invoice record. Delete that first.');
            if ($load->status === 'done') {
                $back = $load->direction === 'in' ? -$load->net_kg : $load->net_kg;
                abort_if($back < 0 && self::stock($material)['on_hand'] + $back < 0, 422, 'Part of this material has already left the yard.');
                self::move($material, $back, 'Load cancelled', $load);
            }
            $load->update(['status' => 'cancelled']);
            if ($load->order?->status === 'delivered') {
                $load->order->update(['status' => 'open']);
            }

            return $load;
        });
    }

    public static function move(Material $material, int $kg, ?string $note = null, ?Load $load = null): void
    {
        $row = new StockMovement(['material_id' => $material->id, 'load_id' => $load?->id, 'user_id' => Auth::id(), 'kg' => $kg, 'note' => $note, 'created_at' => $load?->tare_at && $load->gross_at && ! $note ? max($load->tare_at, $load->gross_at) : now()]);
        $row->company_id = $material->company_id;
        $row->save();
    }

    public static function invoice(Load $load, float $vat, string $issued, string $due): Invoice
    {
        return DB::transaction(function () use ($load, $vat, $issued, $due) {
            abort_unless($load->status === 'done', 422, 'Weigh the load first.');
            abort_if(Invoice::where('load_id', $load->id)->exists(), 422, 'This load already has an invoice record.');
            abort_if($load->price === null, 422, 'Set a price per tonne on the load first.');
            $net = round($load->net_kg / 1000 * $load->price, 2);
            $sale = $load->direction === 'out';
            $invoice = new Invoice([
                'number' => self::number((new Invoice), $sale ? 'S' : 'P'), 'kind' => $sale ? 'sale' : 'purchase', 'partner_id' => $load->partner_id, 'load_id' => $load->id,
                'description' => sprintf('%s, %s kg, load %s', $load->material->name, number_format($load->net_kg), $load->number),
                'net' => $net, 'vat_rate' => $vat, 'total' => round($net * (1 + $vat / 100), 2), 'issued_on' => $issued, 'due_on' => $due,
            ]);
            $invoice->company_id = $load->company_id;
            $invoice->save();

            return $invoice;
        });
    }
}
