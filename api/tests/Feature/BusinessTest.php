<?php

namespace Tests\Feature;

use App\Models\Alert;
use App\Models\Company;
use App\Models\Device;
use App\Models\Driver;
use App\Models\Load;
use App\Models\Shipment;
use App\Models\TachoDay;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Zone;
use App\Services\CardFile;
use App\Services\DemoCard;
use App\Services\DrivingRules;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class BusinessTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake(['127.0.0.1:8082/*' => Http::response([])]);
        Storage::fake('local');
        config(['tracetruck.engine.hook_secret' => 'test-secret']);
    }

    private function user(string $company, string $role = 'owner', array $more = []): User
    {
        $c = Company::firstOrCreate(['name' => $company]);

        return User::create($more + ['name' => $company.$role, 'email' => strtolower($company.$role).'@example.test', 'password' => 'not-a-real-one', 'role' => $role, 'company_id' => $c->id]);
    }

    private function row(string $class, User $user, array $values): mixed
    {
        $row = new $class($values);
        $row->company_id = $user->company_id;
        $row->save();

        return $row;
    }

    /** @return array{int, int} partner and material */
    private function yard(): array
    {
        return [$this->postJson('/api/partners', ['name' => 'Metals', 'kind' => 'both'])->assertCreated()->json('id'),
            $this->postJson('/api/materials', ['name' => 'Steel', 'category' => 'Ferrous', 'buy_price' => 250, 'sell_price' => 300])->assertCreated()->json('id')];
    }

    private function truck(string $way, int $partner, int $material, int $gross, int $tare, array $more = [])
    {
        $id = $this->postJson('/api/loads', $more + ['direction' => $way, 'partner_id' => $partner, 'material_id' => $material, 'plate' => 'AB 123'])->assertCreated()->json('id');
        $this->postJson("/api/loads/$id/weigh", ['which' => 'gross', 'kg' => $gross])->assertOk()->assertJsonPath('status', 'open');

        return [$id, $this->postJson("/api/loads/$id/weigh", ['which' => 'tare', 'kg' => $tare])];
    }

    public function test_the_whole_flow_from_truck_arrival_to_payment(): void
    {
        $this->actingAs($this->user('Anna'));
        [$p, $m] = $this->yard();
        $visit = $this->postJson('/api/appointments', ['partner_id' => $p, 'material_id' => $m, 'direction' => 'in', 'starts_at' => now()->toIso8601String()])->assertCreated()->json('id');
        [$in, $r] = $this->truck('in', $p, $m, 40000, 15000, ['appointment_id' => $visit]);
        $r->assertOk()->assertJsonPath('net_kg', 25000)->assertJsonPath('status', 'done')->assertJsonPath('number', 'IN-0001');
        $this->getJson('/api/appointments')->assertJsonPath('0.status', 'arrived');
        $this->getJson('/api/stock')->assertJsonPath('materials.0.on_hand', 25000);

        $this->postJson('/api/orders', ['partner_id' => $p, 'material_id' => $m, 'kg' => 26000, 'price' => 300])->assertUnprocessable();
        $order = $this->postJson('/api/orders', ['partner_id' => $p, 'material_id' => $m, 'kg' => 20000, 'price' => 310])->assertCreated()->json('id');
        $this->getJson('/api/stock')->assertJsonPath('materials.0.reserved', 20000)->assertJsonPath('materials.0.free', 5000);
        // Reserved material cannot leave for somebody else.
        [$other, $r] = $this->truck('out', $p, $m, 21000, 15000);
        $r->assertUnprocessable();
        $this->getJson('/api/stock')->assertJsonPath('materials.0.on_hand', 25000);
        $this->postJson("/api/loads/$other/cancel")->assertOk();

        [$out, $r] = $this->truck('out', $p, $m, 35000, 15000, ['order_id' => $order]);
        $r->assertOk()->assertJsonPath('price', 310);
        $this->getJson('/api/orders')->assertJsonPath('0.status', 'delivered');
        $this->getJson('/api/stock')->assertJsonPath('materials.0.on_hand', 5000)->assertJsonPath('materials.0.reserved', 0);

        $dates = ['issued_on' => '2026-12-30', 'due_on' => '2027-01-30'];
        $invoice = $this->postJson("/api/loads/$out/invoice", ['vat_rate' => 22] + $dates)->assertCreated()->assertJsonPath('net', 6200)->assertJsonPath('total', 7564)->json('id');
        $this->postJson("/api/loads/$out/invoice", ['vat_rate' => 22] + $dates)->assertUnprocessable();
        $pay = fn ($amount) => $this->postJson("/api/invoices/$invoice/payments", ['amount' => $amount, 'paid_on' => '2026-12-30', 'method' => 'bank']);
        $pay(7000)->assertOk();
        $pay(565)->assertUnprocessable();
        $pay(564)->assertOk();
        $this->getJson('/api/invoices')->assertJsonPath('0.paid', 7564);
        $code = Load::find($out)->code;
        $this->getJson("/api/loads/$code")->assertOk()->assertJsonPath('invoice.total', 7564)->assertJsonPath('movements.0.kg', -20000);
        $this->postJson("/api/loads/$out/cancel")->assertUnprocessable();
        $this->postJson("/api/loads/$out/weigh", ['which' => 'gross', 'kg' => 90000])->assertUnprocessable();
        // Most of it has left already, so the arrival can no longer be undone.
        $this->postJson("/api/loads/$in/cancel")->assertUnprocessable();
        $this->deleteJson("/api/partners/$p")->assertUnprocessable();
        $day = 'from='.urlencode(now()->startOfDay()->toIso8601String()).'&to='.urlencode(now()->endOfDay()->toIso8601String());
        $this->getJson("/api/reports/business?$day")->assertOk()->assertJsonPath('materials.0.in', 25000)->assertJsonPath('materials.0.out', 20000);
        $this->getJson('/api/overview')->assertOk()->assertJsonPath('stock.0.on_hand', 5000);
    }

    public function test_companies_and_roles_stay_apart(): void
    {
        $anna = $this->user('Anna');
        $this->actingAs($anna);
        [$p, $m] = $this->yard();
        [$load] = $this->truck('in', $p, $m, 30000, 10000);
        $code = Load::find($load)->code;
        $number = Load::find($load)->number;
        $invoice = $this->postJson("/api/loads/$load/invoice", ['vat_rate' => 0, 'issued_on' => '2026-12-30', 'due_on' => '2026-12-30'])->json('id');
        $car = $this->row(Vehicle::class, $anna, ['name' => 'Truck']);
        $doc = $this->postJson('/api/documents', ['vehicle_id' => $car->id, 'kind' => 'insurance', 'title' => 'Policy', 'file' => UploadedFile::fake()->create('policy.pdf', 20, 'application/pdf')])->assertCreated()->json('id');
        $this->get("/api/documents/$doc/file")->assertOk();
        $this->postJson('/api/documents', ['vehicle_id' => $car->id, 'kind' => 'other', 'title' => 'x', 'file' => UploadedFile::fake()->create('x.php', 1)])->assertUnprocessable();

        $this->actingAs($this->user('Bruno'));
        foreach (['partners', 'materials', 'appointments', 'loads', 'orders', 'invoices', 'expenses', 'documents'] as $list) {
            $this->assertSame([], $this->getJson("/api/$list")->assertOk()->json(), $list);
        }
        $this->getJson("/api/loads/$code")->assertNotFound();
        $this->getJson("/api/loads/$number")->assertNotFound();
        $this->getJson("/api/documents/$doc/file")->assertNotFound();
        $this->postJson("/api/loads/$load/cancel")->assertNotFound();
        $this->postJson("/api/invoices/$invoice/payments", ['amount' => 1, 'paid_on' => '2026-12-30', 'method' => 'bank'])->assertNotFound();
        $this->putJson("/api/partners/$p", ['name' => 'Mine', 'kind' => 'both'])->assertNotFound();
        $this->postJson('/api/loads', ['direction' => 'in', 'partner_id' => $p, 'material_id' => $m, 'plate' => 'X'])->assertUnprocessable();
        $this->postJson('/api/expenses', ['vehicle_id' => $car->id, 'kind' => 'fuel', 'amount' => 5, 'spent_on' => '2026-12-30'])->assertUnprocessable();
        // Each company counts its own numbers.
        [$p2, $m2] = $this->yard();
        $this->truck('in', $p2, $m2, 30000, 10000)[1]->assertJsonPath('number', 'IN-0001');

        $this->actingAs($this->user('Anna', 'dispatcher'));
        $this->getJson('/api/invoices')->assertForbidden();
        $this->getJson('/api/expenses')->assertForbidden();
        $this->getJson("/api/loads/$code")->assertOk()->assertJsonPath('invoice', null);
        $this->getJson('/api/overview')->assertOk()->assertJsonPath('money', null);
        $this->actingAs($this->user('Anna', 'manager'));
        $this->getJson('/api/invoices')->assertOk()->assertJsonCount(1);
        $this->getJson('/api/settings')->assertForbidden();
        $this->actingAs($this->user('Anna', 'viewer'));
        $this->postJson('/api/partners', ['name' => 'x', 'kind' => 'both'])->assertForbidden();
        $this->getJson('/api/tachograph')->assertForbidden();
    }

    public function test_a_driver_login_reaches_only_its_own_deliveries(): void
    {
        $anna = $this->user('Anna');
        [$mine, $other] = [$this->row(Driver::class, $anna, ['name' => 'Me']), $this->row(Driver::class, $anna, ['name' => 'Other'])];
        $car = $this->row(Vehicle::class, $anna, ['name' => 'Truck', 'driver_id' => $mine->id]);
        $place = ['customer' => 'C', 'vehicle_id' => $car->id, 'pickup' => 'A', 'pickup_lat' => 45, 'pickup_lon' => 9, 'dropoff' => 'B', 'dropoff_lat' => 44, 'dropoff_lon' => 11];
        $a = $this->row(Shipment::class, $anna, ['reference' => 'Mine'] + $place);
        $b = $this->row(Shipment::class, $anna, ['reference' => 'Theirs', 'driver_id' => $other->id] + $place);
        $this->actingAs($anna)->postJson('/api/team', ['name' => 'Me', 'email' => 'me@example.test', 'password' => 'long-enough-1', 'role' => 'driver'])->assertUnprocessable();
        $this->actingAs($this->user('Anna', 'driver', ['driver_id' => $mine->id]));
        $this->getJson('/api/my')->assertOk()->assertJsonCount(1, 'shipments')->assertJsonPath('shipments.0.reference', 'Mine');
        foreach (['live', 'vehicles', 'overview', 'loads', 'alerts', 'settings', 'admin', 'tachograph', 'invoices'] as $url) {
            $this->getJson("/api/$url")->assertForbidden();
        }
        $this->putJson("/api/my/shipments/{$b->id}", ['status' => 'in_transit'])->assertNotFound();
        $this->putJson("/api/my/shipments/{$a->id}", ['status' => 'delivered', 'received_by' => 'Z'])->assertUnprocessable();
        $this->putJson("/api/my/shipments/{$a->id}", ['status' => 'in_transit'])->assertOk();
        $this->putJson("/api/my/shipments/{$a->id}", ['status' => 'delivered', 'received_by' => 'Gate 2'])->assertOk();
        $this->assertSame('Gate 2', $a->fresh()->received_by);
    }

    private function checks(array $days): array
    {
        return array_column(DrivingRules::check(collect($days)->map(fn ($d, $day) => new TachoDay(['day' => $day, 'changes' => $d['changes']]))), 'rule');
    }

    public function test_a_driver_card_is_read_even_when_the_ring_wraps(): void
    {
        $days = ['2026-12-01' => DemoCard::day(360, 240, 45, 200), '2026-12-02' => ['km' => 0, 'changes' => [[0, 'unknown'], [600, 'work'], [700, 'available']]], '2026-12-03' => DemoCard::day(400, 200, 45, 200)];
        foreach ([[13776, 0], [120, 90]] as [$ring, $start]) {
            $card = CardFile::read(DemoCard::make('I100000000001200', 'Müller', 'Zoë', $days, $ring, $start));
            $this->assertSame($days, $card['days']);
            $this->assertSame(['I100000000001200', 'Zoë Müller', '2029-01-01'], [$card['card_no'], $card['holder'], $card['expires']]);
        }
        $this->assertSame(440, DrivingRules::totals($days['2026-12-01']['changes'])['driving']);

        $anna = $this->user('Anna');
        $driver = $this->row(Driver::class, $anna, ['name' => 'Zoe']);
        $file = DemoCard::make('I100000000001200', 'Muller', 'Zoe', $days);
        $send = fn (string $bytes) => $this->postJson("/api/tachograph/{$driver->id}", ['file' => UploadedFile::fake()->createWithContent('card.ddd', $bytes)]);
        $this->actingAs($anna);
        $send($file)->assertCreated();
        $send($file)->assertUnprocessable();
        $send(substr($file, 0, 5000))->assertUnprocessable();
        $send('hello, not a card')->assertUnprocessable();
        $send("\x76\x01".str_repeat("\0", 50))->assertUnprocessable();
        $send(DemoCard::make('I999999999999900', 'Else', 'Someone', $days))->assertUnprocessable();
        $this->getJson("/api/tachograph/{$driver->id}")->assertOk()->assertJsonCount(3, 'days');
        $this->actingAs($this->user('Bruno'));
        $this->getJson("/api/tachograph/{$driver->id}")->assertNotFound();
        $this->getJson('/api/tachograph/files/1')->assertNotFound();
    }

    public function test_driving_time_checks(): void
    {
        $ok = DemoCard::day(360, 240, 45, 240);
        $this->assertSame([], $this->checks(['2026-12-01' => $ok, '2026-12-02' => $ok, '2026-12-03' => $ok]));
        // 270 minutes exactly is allowed, one more is not.
        $this->assertSame([], $this->checks(['2026-12-01' => DemoCard::day(360, 270, 45, 200), '2026-12-02' => $ok]));
        $this->assertSame(['break'], $this->checks(['2026-12-01' => DemoCard::day(360, 271, 45, 200), '2026-12-02' => $ok]));
        // 15 and then 30 minutes make a full break. 30 and then 15 do not.
        $split = fn (int $a, int $b) => ['changes' => [[0, 'rest'], [360, 'driving'], [480, 'rest'], [480 + $a, 'driving'], [600 + $a, 'rest'], [600 + $a + $b, 'driving'], [720 + $a + $b, 'rest']]];
        $this->assertSame([], $this->checks(['2026-12-01' => $split(15, 30), '2026-12-02' => $ok]));
        $this->assertSame(['break'], $this->checks(['2026-12-01' => $split(30, 15), '2026-12-02' => $ok]));
        // Over 10 hours of driving.
        $long = ['changes' => [[0, 'rest'], [300, 'driving'], [510, 'rest'], [555, 'driving'], [765, 'rest'], [810, 'driving'], [1000, 'rest']]];
        $this->assertSame(['daily driving'], $this->checks(['2026-12-01' => $long, '2026-12-02' => $ok]));
        // Ends at 23:20 and starts again at 06:00: too little rest.
        $late = ['changes' => [[0, 'rest'], [600, 'driving'], [840, 'rest'], [900, 'driving'], [1000, 'work'], [1400, 'rest']]];
        $this->assertContains('daily rest', $this->checks(['2026-12-01' => $late, '2026-12-02' => $ok, '2026-12-03' => $ok]));
        // Days without data are never called rest or driving.
        $this->assertSame([], $this->checks(['2026-12-01' => $ok, '2026-12-05' => $ok]));
    }

    public function test_alert_rules_and_email(): void
    {
        Mail::fake();
        $anna = $this->user('Anna');
        $car = $this->row(Vehicle::class, $anna, ['name' => 'Truck']);
        $device = $this->row(Device::class, $anna, ['vehicle_id' => $car->id, 'model' => 'x', 'protocol' => 'h02', 'port' => 5013, 'identifier' => 'abcd', 'engine_id' => 7]);
        $zone = $this->row(Zone::class, $anna, ['name' => 'Port', 'lat' => 45, 'lon' => 9, 'radius' => 500, 'restricted' => true, 'engine_id' => 3]);
        $event = fn (int $id, array $e) => $this->withHeaders(['X-Engine-Secret' => 'test-secret'])->postJson('/hooks/engine/events', ['device' => ['id' => 7], 'event' => $e + ['id' => $id, 'eventTime' => now()->toIso8601String()]])->assertNoContent();
        $fix = fn (string $at, int $speed) => $this->withHeaders(['X-Engine-Secret' => 'test-secret'])->postJson('/hooks/engine/positions', ['device' => ['id' => 7], 'position' => ['fixTime' => $at, 'valid' => true, 'latitude' => 45.4, 'longitude' => 9.1, 'speed' => $speed, 'course' => 0, 'attributes' => ['ignition' => true]]])->assertNoContent();
        $types = fn () => Alert::withoutGlobalScopes()->orderBy('id')->pluck('type')->all();
        $event(1, ['type' => 'ignitionOn']);
        $this->assertSame([], $types());
        $rules = ['ignition' => true, 'stopped' => false, 'offline' => true, 'after_hours' => true, 'closed_from' => '20:00', 'closed_to' => '06:00', 'idle_minutes' => 10, 'email' => 'boss@example.test'];
        $this->actingAs($anna)->putJson('/api/settings/alerts', $rules)->assertOk();
        $this->app['auth']->forgetGuards();
        $event(2, ['type' => 'ignitionOn']);
        $event(3, ['type' => 'geofenceEnter', 'geofenceId' => 3]);
        $this->travelTo('2026-12-30T23:30:00Z');
        $fix('2026-12-30T12:00:00Z', 40);
        $fix('2026-12-30T21:00:00Z', 40);
        $fix('2026-12-30T21:05:00Z', 40);
        $fix('2026-12-30T21:10:00Z', 0);
        $fix('2026-12-30T21:21:00Z', 0);
        $fix('2026-12-30T21:40:00Z', 0);
        $this->assertSame(['ignitionOn', 'restricted', 'afterHours', 'idle'], $types());
    }

    public function test_subscription_records(): void
    {
        $boss = $this->user('Platform');
        $boss->forceFill(['is_platform_admin' => true])->save();
        $anna = $this->user('Anna');
        $this->row(Vehicle::class, $anna, ['name' => 'One']);
        $this->row(Vehicle::class, $anna, ['name' => 'Two']);
        $url = "/api/admin/companies/{$anna->company_id}";
        $this->actingAs($anna)->postJson("$url/bill")->assertForbidden();
        $this->actingAs($boss)->postJson("$url/bill")->assertUnprocessable();
        $this->putJson($url, ['plan' => 'fleet', 'device_limit' => 10, 'active' => true, 'price_per_vehicle' => 19.9])->assertOk();
        $this->postJson("$url/bill")->assertCreated();
        $this->postJson("$url/bill")->assertUnprocessable();
        $id = $this->getJson('/api/admin')->assertOk()->assertJsonPath('records.0.total', 39.8)->json('records.0.id');
        $this->postJson("/api/admin/subscriptions/$id/paid")->assertOk();
        $this->actingAs($anna)->getJson('/api/settings')->assertOk()->assertJsonCount(1, 'subscription');
        $this->actingAs($boss)->getJson('/api/settings')->assertOk()->assertJsonCount(0, 'subscription');
    }

    public function test_the_demo_records_can_be_created(): void
    {
        $user = $this->user('Demo');
        foreach (['A', 'B', 'C'] as $n) {
            $this->row(Driver::class, $user, ['name' => $n.' Demo']);
            $this->row(Vehicle::class, $user, ['name' => $n]);
        }
        \App\Services\DemoBusiness::seed($user->company);
        $this->actingAs($user);
        foreach ($this->getJson('/api/stock')->json('materials') as $m) {
            $this->assertGreaterThanOrEqual(0, $m['free'], $m['name']);
        }
        $second = $this->getJson('/api/tachograph/'.Driver::where('name', 'B Demo')->value('id'))->assertOk();
        $this->assertContains('break', array_column($second->json('findings'), 'rule'));
        $this->getJson('/api/overview')->assertOk()->assertJsonPath('yard.open', 1);
    }

    public function test_vehicle_details_show_the_driver_and_respect_roles(): void
    {
        $anna = $this->user('Anna');
        $driver = $this->row(Driver::class, $anna, ['name' => 'Marco', 'phone' => '+39 000']);
        $car = $this->row(Vehicle::class, $anna, ['name' => 'Truck', 'driver_id' => $driver->id]);
        $this->row(TachoDay::class, $anna, ['driver_id' => $driver->id, 'day' => '2026-12-29', 'changes' => [[0, 'rest'], [600, 'driving'], [660, 'rest']],
            'tacho_file_id' => $this->row(\App\Models\TachoFile::class, $anna, ['driver_id' => $driver->id, 'file_name' => 'x', 'path' => 'x', 'sha256' => 'x'])->id]);
        $url = "/api/vehicles/{$car->id}/details?from=2026-12-30T00:00:00Z&to=2026-12-31T00:00:00Z";
        $this->actingAs($anna)->getJson($url)->assertOk()->assertJsonPath('driver.name', 'Marco')->assertJsonPath('job', null)->assertJsonPath('costs', 0);
        $this->actingAs($this->user('Anna', 'viewer'))->getJson($url)->assertOk()->assertJsonPath('costs', null);
        $this->actingAs($this->user('Anna', 'driver'))->getJson($url)->assertForbidden();
        $this->actingAs($this->user('Bruno'))->getJson($url)->assertNotFound();
        $this->actingAs($anna)->getJson("/api/drivers/{$driver->id}")->assertOk()->assertJsonPath('hours.driving', 60);
    }

    public function test_driver_profile_and_licence_pictures_stay_private(): void
    {
        \Illuminate\Support\Facades\Storage::fake('local');
        $disk = \Illuminate\Support\Facades\Storage::disk('local');
        $anna = $this->user('Anna');
        $driver = $this->row(Driver::class, $anna, ['name' => 'Marco']);
        $url = "/api/drivers/{$driver->id}";
        $picture = fn () => ['photo' => \Illuminate\Http\UploadedFile::fake()->image('a.jpg', 600, 400)];
        $this->actingAs($anna)->putJson($url, ['name' => 'Marco', 'born_on' => '1990-05-04', 'address' => 'Via Roma 1', 'licence_categories' => 'C, CE'])->assertOk();
        foreach (['photo', 'licence_front', 'licence_back'] as $kind) {
            $this->post("$url/pictures/$kind", $picture())->assertOk();
            $this->get("$url/pictures/$kind")->assertOk();
        }
        $this->post("$url/pictures/other", $picture())->assertNotFound();
        $this->post("$url/pictures/photo", ['photo' => \Illuminate\Http\UploadedFile::fake()->create('a.pdf', 10)], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->post("$url/pictures/photo", $picture())->assertOk();
        $this->assertCount(3, $disk->allFiles('drivers'));
        $this->getJson($url)->assertOk()->assertJsonPath('born_on', '1990-05-04')->assertJsonPath('address', 'Via Roma 1')->assertJsonMissingPath('photo');
        $this->assertNotNull($this->getJson($url)->json('licence_front_url'));
        $this->assertArrayNotHasKey('address', $this->getJson('/api/drivers')->json(0));

        $this->actingAs($this->user('Anna', 'viewer'));
        $this->getJson($url)->assertOk()->assertJsonPath('name', 'Marco')->assertJsonMissingPath('address')->assertJsonMissingPath('licence_no')->assertJsonMissingPath('licence_front_url');
        $this->get("$url/pictures/photo")->assertOk();
        $this->get("$url/pictures/licence_front")->assertForbidden();
        $this->post("$url/pictures/photo", $picture())->assertForbidden();
        $this->actingAs($this->user('Anna', 'driver'))->getJson($url)->assertForbidden();
        $this->actingAs($this->user('Bruno'))->getJson($url)->assertNotFound();
        $this->get("$url/pictures/licence_front")->assertNotFound();

        $this->actingAs($anna)->deleteJson("$url/pictures/licence_back")->assertOk();
        $this->assertCount(2, $disk->allFiles('drivers'));
        $this->deleteJson($url)->assertOk();
        $this->assertCount(0, $disk->allFiles('drivers'));
    }
}
