<?php

namespace App\Services;

use App\Http\Controllers\Api\TachoController;
use App\Models\Appointment;
use App\Models\Company;
use App\Models\Document;
use App\Models\Driver;
use App\Models\Expense;
use App\Models\Load;
use App\Models\Material;
use App\Models\Order;
use App\Models\Partner;
use App\Models\Shipment;
use App\Models\User;
use App\Models\Vehicle;
use Carbon\Carbon;
use Illuminate\Support\Facades\Auth;

/** Invented yard, sales, cost and tachograph records for the demo company. */
class DemoBusiness
{
    public static function seed(Company $company): void
    {
        $user = User::where('company_id', $company->id)->where('role', 'owner')->firstOrFail();
        Auth::setUser($user);
        $now = Carbon::now();
        try {
            $company->update(['price_per_vehicle' => 19.90, 'alert_rules' => ['idle_minutes' => 20]]);
            $p = [];
            foreach ([['Demo Rottami Nord', 'supplier'], ['Demo Officine Emilia', 'supplier'], ['Demo Fonderia Lombarda', 'customer'], ['Demo Acciai Riuniti', 'customer'], ['Demo Metalli Srl', 'both']] as $i => [$name, $kind]) {
                $p[] = Partner::create(['name' => $name, 'kind' => $kind, 'vat_no' => 'IT0000000000'.$i, 'email' => "partner{$i}@example.test"]);
            }
            $m = [];
            foreach ([['Heavy steel scrap', 'Ferrous', 260, 325], ['Mixed light iron', 'Ferrous', 180, 235], ['Copper wire', 'Non-ferrous', 6100, 6900], ['Aluminium profiles', 'Non-ferrous', 1350, 1650], ['Stainless 304', 'Stainless', 980, 1190]] as [$name, $category, $buy, $sell]) {
                $m[] = Material::create(['name' => $name, 'category' => $category, 'buy_price' => $buy, 'sell_price' => $sell]);
            }
            $load = function (string $way, int $partner, int $material, int $gross, int $tare, array $more = []) use ($p, $m) {
                $l = Load::create($more + ['number' => Yard::number(new Load, $way === 'in' ? 'IN' : 'OUT'), 'direction' => $way, 'partner_id' => $p[$partner]->id, 'material_id' => $m[$material]->id,
                    'plate' => 'DEMO 0'.($partner + 1), 'driver_name' => 'Demo driver '.($partner + 1), 'price' => $way === 'in' ? $m[$material]->buy_price : $m[$material]->sell_price]);
                Yard::weigh($l, $way === 'in' ? 'gross' : 'tare', $way === 'in' ? $gross : $tare);

                return Yard::weigh($l, $way === 'in' ? 'tare' : 'gross', $way === 'in' ? $tare : $gross);
            };
            foreach ([[12, 0, 0, 41200, 14600], [10, 1, 1, 27400, 13900], [8, 4, 2, 9600, 7450], [6, 0, 0, 39850, 14550], [4, 1, 3, 16300, 11200], [3, 4, 4, 18900, 12300], [1, 0, 0, 40100, 14700]] as [$ago, $partner, $material, $gross, $tare]) {
                Carbon::setTestNow($now->copy()->subDays($ago)->setTime(8, 15));
                $l = $load('in', $partner, $material, $gross, $tare);
                $invoice = Yard::invoice($l, 0, now()->toDateString(), now()->addDays(30)->toDateString());
                if ($ago > 5) {
                    $invoice->payments()->create(['amount' => $invoice->total, 'paid_on' => now()->addDays(2)->toDateString(), 'method' => 'bank']);
                }
            }
            Carbon::setTestNow($now->copy()->subDays(5)->setTime(10, 0));
            $first = Order::create(['number' => Yard::number(new Order, 'SO'), 'partner_id' => $p[2]->id, 'material_id' => $m[0]->id, 'kg' => 25000, 'price' => 325, 'due_on' => now()->addDays(3)->toDateString()]);
            Carbon::setTestNow($now->copy()->subDays(2)->setTime(14, 30));
            $sold = $load('out', 2, 0, 39900, 14700, ['order_id' => $first->id]);
            Yard::invoice($sold, 22, now()->toDateString(), now()->addDays(30)->toDateString())->payments()->create(['amount' => 4000, 'paid_on' => now()->addDay()->toDateString(), 'method' => 'bank']);
            Carbon::setTestNow();
            Order::create(['number' => Yard::number(new Order, 'SO'), 'partner_id' => $p[3]->id, 'material_id' => $m[0]->id, 'kg' => 18000, 'price' => 330, 'due_on' => now()->addDays(4)->toDateString()]);
            Order::create(['number' => Yard::number(new Order, 'SO'), 'partner_id' => $p[4]->id, 'material_id' => $m[2]->id, 'kg' => 1200, 'price' => 6900, 'due_on' => now()->addDays(6)->toDateString()]);
            $visit = Appointment::create(['partner_id' => $p[1]->id, 'material_id' => $m[1]->id, 'direction' => 'in', 'starts_at' => now()->subMinutes(25), 'plate' => 'DEMO 02', 'driver_name' => 'Demo driver 2', 'status' => 'arrived']);
            Yard::weigh(Load::create(['number' => Yard::number(new Load, 'IN'), 'direction' => 'in', 'partner_id' => $p[1]->id, 'material_id' => $m[1]->id, 'appointment_id' => $visit->id, 'plate' => 'DEMO 02', 'driver_name' => 'Demo driver 2', 'price' => 180]), 'gross', 26800);
            foreach ([[2, 0, 0, 'in'], [5, 3, 0, 'out'], [22, 4, 2, 'out'], [26, 0, 3, 'in']] as [$hours, $partner, $material, $way]) {
                Appointment::create(['partner_id' => $p[$partner]->id, 'material_id' => $m[$material]->id, 'direction' => $way, 'starts_at' => now()->addHours($hours)->startOfHour(), 'plate' => 'DEMO 0'.($partner + 1)]);
            }

            $vehicles = Vehicle::orderBy('id')->get();
            foreach ($vehicles as $i => $v) {
                foreach ([[9, 'fuel', 410 + 22 * $i, 245 + 13 * $i], [4, 'fuel', 385 + 18 * $i, 231 + 10 * $i], [6, 'toll', 62.4 + 7 * $i, null]] as [$ago, $kind, $amount, $litres]) {
                    Expense::create(['vehicle_id' => $v->id, 'kind' => $kind, 'amount' => $amount, 'litres' => $litres, 'spent_on' => now()->subDays($ago)->toDateString(), 'note' => 'Demo']);
                }
                Document::create(['vehicle_id' => $v->id, 'kind' => 'insurance', 'title' => 'Insurance policy', 'expires_on' => now()->addDays([18, 140, 210, 300, 47, 95][$i] ?? 120)->toDateString()]);
            }

            $drivers = Driver::orderBy('id')->take(3)->get();
            foreach ($drivers as $i => $d) {
                $days = [];
                for ($n = 27; $n >= 1; $n--) {
                    $date = $now->copy()->subDays($n);
                    // One late finish and one missed break, so the checks have something to show.
                    $days[$date->toDateString()] = $date->isWeekend() ? ['km' => 0, 'changes' => [[0, 'rest']]]
                        : ($i === 1 && $n === 6 ? DemoCard::day(330, 290, 30, 220) : ($i === 2 && $n === 9 ? DemoCard::day(300, 260, 60, 370) : DemoCard::day(330 + ($n * 7 + $i * 11) % 40, 210 + ($n * 13) % 45, 50, 190 + ($n * 17 + $i * 9) % 50)));
                }
                TachoController::import($d, DemoCard::make('DEMOCARD00000'.$i.'00', 'Demo', explode(' ', $d->name)[0], $days), "demo-card-{$i}.ddd", true, true);
            }
            foreach (Shipment::whereNotNull('vehicle_id')->get() as $s) {
                $s->update(['driver_id' => $vehicles->firstWhere('id', $s->vehicle_id)?->driver_id]);
            }
        } finally {
            Carbon::setTestNow();
            Auth::forgetUser();
        }
    }
}
