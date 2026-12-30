<?php

namespace App\Console\Commands;

use App\Models\Company;
use App\Models\Device;
use App\Models\Driver;
use App\Models\MaintenanceItem;
use App\Models\Partner;
use App\Models\Shipment;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Zone;
use App\Services\DemoBusiness;
use App\Services\Engine;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DemoSeed extends Command
{
    protected $signature = 'demo:seed';

    protected $description = 'Create the demo company with invented vehicles, drivers and shipments';

    public const COLOURS = ['#c8102e', '#1f5fae', '#e8a317', '#f4f6f5', '#2f7d5b', '#5b6770'];

    /** name, plate, type, model, driver, tracker, protocol, port, identifier, fuel */
    public const FLEET = [
        ['Truck 01', 'GF 482 KL', 'truck', 'Iveco S-Way', 'Marco Demo', 'Teltonika FMC130', 'teltonika', 5027, '350000000000016', 29.5],
        ['Truck 02', 'GH 119 RT', 'truck', 'Scania R450', 'Giulia Demo', 'Teltonika FMC920', 'teltonika', 5027, '350000000000024', 28.0],
        ['Truck 03', 'FZ 730 MN', 'truck', 'Volvo FH', 'Ahmed Demo', 'Jimi IoT JM-VL03', 'gt06', 5023, '350000000000032', 30.0],
        ['Van 04', 'GK 256 PA', 'van', 'Fiat Ducato', 'Sara Demo', 'Sinotrack ST-901', 'h02', 5013, '3500000004', 10.5],
        ['Van 05', 'GB 904 ZC', 'van', 'Ford Transit', 'Luca Demo', 'Teltonika FMC003', 'teltonika', 5027, '350000000000057', 9.8],
        ['Truck 06', 'FX 617 DV', 'truck', 'DAF XF', null, 'Traccar Client', 'osmand', 5055, 'demo-phone-06', 31.0],
    ];

    /** Invented personal details, only for demo drivers that have none. */
    private static function profiles(Company $demo): void
    {
        foreach (Driver::where('company_id', $demo->id)->whereNull('born_on')->where('licence_no', 'like', 'DEMO%')->get() as $d) {
            $n = (int) substr($d->licence_no, 4) - 1000;
            $d->update([
                'born_on' => now()->subYears(31 + $n * 5)->subDays(40 * $n)->toDateString(), 'email' => "driver{$n}@example.test", 'address' => 'Via Esempio '.($n + 1).', Bologna (demo)',
                'hired_on' => now()->subMonths(14 + $n * 9)->toDateString(), 'licence_categories' => $n < 3 ? 'B, C, CE' : 'B', 'licence_authority' => 'Demo office',
                'licence_issued' => now()->subYears(3)->subDays(30 * $n)->toDateString(), 'emergency_name' => 'Demo contact '.($n + 1), 'emergency_phone' => '+39 000 000 10'.$n,
            ]);
        }
    }

    public function handle(Engine $engine): int
    {
        if ($demo = Company::where('is_demo', true)->first()) {
            if (! Partner::where('company_id', $demo->id)->exists()) {
                DB::transaction(fn () => DemoBusiness::seed($demo));
            }
            self::profiles($demo);
            $this->info('Demo company already exists.');

            return self::SUCCESS;
        }
        DB::transaction(function () use ($engine) {
            $company = Company::create(['name' => 'Demo Cargo', 'is_demo' => true, 'plan' => 'fleet', 'device_limit' => 25, 'speed_limit' => 90]);
            // Nobody needs this password: the demo button signs in without one.
            User::create(['name' => 'Demo Manager', 'email' => 'demo@example.test', 'password' => Str::random(40), 'role' => 'owner', 'company_id' => $company->id]);

            $make = function (string $class, array $data) use ($company) {
                $model = new $class($data);
                $model->company_id = $company->id;
                $model->save();

                return $model;
            };

            $vehicles = [];
            foreach (self::FLEET as $i => $f) {
                $driver = $f[4] ? $make(Driver::class, [
                    'name' => $f[4], 'phone' => '+39 000 000 00'.$i, 'licence_no' => 'DEMO'.(1000 + $i),
                    'licence_expires' => now()->addDays([400, 25, 700, 1100, 210][$i]), 'privacy_notice_on' => $i === 3 ? null : now()->subDays(60),
                ]) : null;
                $vehicles[] = $vehicle = $make(Vehicle::class, [
                    'name' => $f[0], 'plate' => $f[1], 'type' => $f[2], 'make_model' => $f[3], 'driver_id' => $driver?->id, 'colour' => self::COLOURS[$i], 'fuel_per_100km' => $f[9],
                ]);
                $device = $make(Device::class, [
                    'vehicle_id' => $vehicle->id, 'model' => $f[5], 'protocol' => $f[6], 'port' => $f[7], 'identifier' => $f[8], 'is_simulated' => true,
                ]);
                $engine->saveDevice($device->load(['vehicle', 'company']));
            }

            foreach ([['Bologna depot', 44.4949, 11.3426, 4000], ['Milano hub', 45.4642, 9.1900, 5000], ['Napoli port', 40.8518, 14.2681, 4000], ['Genova terminal', 44.4056, 8.9463, 4000]] as $z) {
                $engine->saveZone($make(Zone::class, ['name' => $z[0], 'lat' => $z[1], 'lon' => $z[2], 'radius' => $z[3]]));
            }

            $city = fn (string $n) => DB::table('cities')->where('name', $n)->orderByDesc('population')->first();
            foreach ([
                ['TT-1042', 'Rossi Ceramiche', '18 pallets, tiles', 'Milan', 'Bologna', 0, 'in_transit', 5],
                ['TT-1043', 'Bianchi Moda', '6 pallets, clothing', 'Bologna', 'Florence', 1, 'in_transit', 3],
                ['TT-1044', 'Verdi Alimentari', 'Refrigerated, 11 t', 'Rome', 'Naples', 2, 'in_transit', 4],
                ['TT-1045', 'Neri Ricambi', '2 pallets, car parts', 'Turin', 'Genoa', 3, 'planned', 20],
                ['TT-1046', 'Gallo Arredi', 'Furniture, 14 m³', 'Venice', 'Verona', null, 'planned', 30],
                ['TT-1041', 'Rossi Ceramiche', '20 pallets, tiles', 'Bologna', 'Milan', 0, 'delivered', -20],
            ] as [$ref, $customer, $cargo, $from, $to, $v, $status, $due]) {
                [$a, $b] = [$city($from), $city($to)];
                $make(Shipment::class, [
                    'reference' => $ref, 'customer' => $customer, 'cargo' => $cargo, 'pickup' => $from, 'pickup_lat' => $a->lat, 'pickup_lon' => $a->lon,
                    'dropoff' => $to, 'dropoff_lat' => $b->lat, 'dropoff_lon' => $b->lon, 'vehicle_id' => $v === null ? null : $vehicles[$v]->id,
                    'status' => $status, 'due_at' => now()->addHours($due), 'started_at' => $status === 'planned' ? null : now()->subHours($status === 'delivered' ? 26 : 1),
                    'delivered_at' => $status === 'delivered' ? now()->subHours(21) : null, 'received_by' => $status === 'delivered' ? 'Warehouse, gate 2' : null,
                ]);
            }

            foreach ([[0, 'inspection', 'Annual inspection', -4], [1, 'insurance', 'Insurance renewal', 12], [2, 'service', 'Oil and filters', 24], [3, 'tyres', 'Winter tyres check', 45], [5, 'tachograph', 'Tachograph calibration', 90]] as [$v, $kind, $title, $days]) {
                $make(MaintenanceItem::class, ['vehicle_id' => $vehicles[$v]->id, 'kind' => $kind, 'title' => $title, 'due_on' => now()->addDays($days)]);
            }
        });
        DB::transaction(fn () => DemoBusiness::seed(Company::where('is_demo', true)->first()));
        self::profiles(Company::where('is_demo', true)->first());
        $this->info('Demo company created.');

        return self::SUCCESS;
    }
}
