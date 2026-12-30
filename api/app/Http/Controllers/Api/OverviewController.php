<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Alert;
use App\Models\Appointment;
use App\Models\Device;
use App\Models\Document;
use App\Models\Driver;
use App\Models\Expense;
use App\Models\Invoice;
use App\Models\Load;
use App\Models\MaintenanceItem;
use App\Models\Material;
use App\Models\Shipment;
use App\Models\TachoDay;
use App\Models\Vehicle;
use App\Services\DrivingRules;
use App\Services\Engine;
use App\Services\Yard;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OverviewController extends Controller
{
    private static function money(Request $request): bool
    {
        return in_array($request->user()->role, ['owner', 'manager'], true);
    }

    /** Everything with an end date, soonest first. */
    private static function due(): array
    {
        $by = now()->addDays(60)->toDateString();
        $row = fn ($on, $what, $who, $to) => ['on' => $on->toDateString(), 'what' => $what, 'who' => $who, 'to' => $to];

        return collect()
            ->concat(MaintenanceItem::with('vehicle:id,name')->whereNull('done_on')->where('due_on', '<=', $by)->get()->map(fn ($i) => $row(\Carbon\Carbon::parse($i->due_on), $i->title, $i->vehicle->name, '/maintenance')))
            ->concat(Document::with(['vehicle:id,name', 'driver:id,name'])->whereNotNull('expires_on')->where('expires_on', '<=', $by)->get()->map(fn ($d) => $row($d->expires_on, $d->title, $d->vehicle?->name ?? $d->driver?->name, '/documents')))
            ->concat(Driver::whereNotNull('licence_expires')->where('licence_expires', '<=', $by)->get()->map(fn ($d) => $row($d->licence_expires, 'Driving licence', $d->name, '/drivers')))
            ->concat(Driver::whereNotNull('card_expires')->where('card_expires', '<=', $by)->get()->map(fn ($d) => $row($d->card_expires, 'Driver card', $d->name, '/tachograph')))
            ->concat(Device::with('vehicle:id,name')->whereNotNull('sim_expires')->where('sim_expires', '<=', $by)->get()->map(fn ($d) => $row($d->sim_expires, 'SIM card', $d->vehicle?->name ?? $d->model, '/devices')))
            ->sortBy('on')->values()->all();
    }

    public function __invoke(Request $request): JsonResponse
    {
        // The browser knows its own midnight.
        $from = $request->date('from') ?? now()->startOfDay();
        $to = $from->copy()->addDay();
        $status = Vehicle::with('device')->get()->countBy(fn ($v) => $v->device?->status ?? 'none');
        $data = [
            'status' => $status, 'due' => self::due(),
            'alerts' => Alert::with('vehicle:id,name')->whereNull('read_at')->orderByDesc('happened_at')->limit(5)->get(), 'unread' => Alert::whereNull('read_at')->count(),
            'shipments' => ['planned' => Shipment::where('status', 'planned')->count(), 'in_transit' => Shipment::where('status', 'in_transit')->count(), 'delivered' => Shipment::where('status', 'delivered')->whereBetween('delivered_at', [$from, $to])->count()],
            'appointments' => Appointment::with(['partner:id,name', 'material:id,name'])->whereBetween('starts_at', [$from, $to])->where('status', '!=', 'cancelled')->orderBy('starts_at')->get(),
            'yard' => ['open' => Load::where('status', 'open')->count(),
                'in' => (int) Load::where(['status' => 'done', 'direction' => 'in'])->whereBetween('updated_at', [$from, $to])->sum('net_kg'),
                'out' => (int) Load::where(['status' => 'done', 'direction' => 'out'])->whereBetween('updated_at', [$from, $to])->sum('net_kg')],
            'stock' => Material::orderBy('name')->get()->map(fn ($m) => ['id' => $m->id, 'name' => $m->name] + Yard::stock($m)),
            'money' => null,
        ];
        if (self::money($request)) {
            $open = Invoice::withSum('payments', 'amount')->get()->map(fn ($i) => [$i->kind, round($i->total - ($i->payments_sum_amount ?? 0), 2), $i->due_on->isPast()]);
            $data['money'] = ['toReceive' => $open->where(0, 'sale')->sum(1), 'toPay' => $open->where(0, 'purchase')->sum(1), 'overdue' => $open->where(0, 'sale')->where(2, true)->sum(1)];
        }

        return response()->json($data);
    }

    /** Figures from this app's own records, for any period up to a year. */
    public function business(Request $request, Engine $engine): JsonResponse
    {
        [$from, $to] = TripController::period($request, 366);
        // Plain dates have no time zone, so read them at the viewer's midday.
        $days = [$from->addHours(12)->toDateString(), $to->subHours(12)->toDateString()];
        $money = self::money($request);
        $vehicles = Vehicle::with('device')->orderBy('name')->get();
        $alerts = Alert::whereBetween('happened_at', [$from, $to])->selectRaw('vehicle_id, type, count(*) as n')->groupBy('vehicle_id', 'type')->get();
        $spent = Expense::whereBetween('spent_on', $days)->get();
        $repairs = MaintenanceItem::whereNotNull('done_on')->whereBetween('done_on', $days)->get();
        $stops = $from->diffInDays($to) <= 32 ? collect($engine->report('stops', $vehicles->pluck('device.engine_id')->filter()->values()->all(), $from, $to))->groupBy('deviceId') : null;
        $loads = Load::with('material:id,name')->where('status', 'done')->whereBetween('updated_at', [$from, $to])->get();
        $tacho = TachoDay::with('driver:id,name')->whereBetween('day', $days)->orderBy('day')->get()->groupBy('driver_id');

        return response()->json([
            'vehicles' => $vehicles->map(fn ($v) => [
                'id' => $v->id, 'name' => $v->name,
                'speeding' => (int) $alerts->where('vehicle_id', $v->id)->where('type', 'deviceOverspeed')->sum('n'),
                'zones' => (int) $alerts->where('vehicle_id', $v->id)->whereIn('type', ['geofenceEnter', 'geofenceExit', 'restricted'])->sum('n'),
                // Engine running while standing still.
                'idle' => $stops && $v->device ? round($stops->get($v->device->engine_id, collect())->sum('engineHours') / 3600000, 1) : null,
                'maintenance' => $money ? round($repairs->where('vehicle_id', $v->id)->sum('cost'), 2) : null,
                'costs' => $money ? round($spent->where('vehicle_id', $v->id)->sum('amount'), 2) : null,
                'litres' => round($spent->where('vehicle_id', $v->id)->sum('litres'), 1),
            ]),
            'shipments' => ['started' => Shipment::whereBetween('started_at', [$from, $to])->count(), 'delivered' => Shipment::where('status', 'delivered')->whereBetween('delivered_at', [$from, $to])->count(),
                'late' => Shipment::where('status', 'delivered')->whereBetween('delivered_at', [$from, $to])->whereColumn('delivered_at', '>', 'due_at')->count()],
            'materials' => $loads->groupBy('material_id')->map(fn ($g) => ['name' => $g[0]->material->name, 'in' => (int) $g->where('direction', 'in')->sum('net_kg'), 'out' => (int) $g->where('direction', 'out')->sum('net_kg'), 'loads' => $g->count()])->sortBy('name')->values(),
            'drivers' => $tacho->map(function ($g) {
                $sum = $g->reduce(function ($carry, $d) {
                    foreach (DrivingRules::totals($d->changes) as $k => $v) {
                        $carry[$k] = ($carry[$k] ?? 0) + $v;
                    }

                    return $carry;
                }, []);

                return ['name' => $g[0]->driver->name, 'days' => $g->count(), 'driving' => round($sum['driving'] / 60, 1), 'work' => round($sum['work'] / 60, 1), 'km' => $g->sum('km'), 'checks' => count(DrivingRules::check($g))];
            })->values(),
            'money' => $money ? ['sales' => round(Invoice::where('kind', 'sale')->whereBetween('issued_on', $days)->sum('net'), 2), 'purchases' => round(Invoice::where('kind', 'purchase')->whereBetween('issued_on', $days)->sum('net'), 2),
                'costs' => round($spent->sum('amount') + $repairs->sum('cost'), 2)] : null,
        ]);
    }
}
