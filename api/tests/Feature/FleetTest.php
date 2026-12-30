<?php

namespace Tests\Feature;

use App\Models\Alert;
use App\Models\Company;
use App\Models\Device;
use App\Models\Driver;
use App\Models\MaintenanceItem;
use App\Models\Shipment;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\Zone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** The GPS engine is faked here. Nothing leaves the test. */
class FleetTest extends TestCase
{
    use RefreshDatabase;

    private int $engineId = 100;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake(['127.0.0.1:8082/api/reports/*' => Http::response([]), '127.0.0.1:8082/*' => function ($request) {
            return Http::response($request->method() === 'POST' ? ['id' => ++$this->engineId] : []);
        }]);
        config(['tracetruck.engine.hook_secret' => 'test-secret', 'tracetruck.demo' => true, 'tracetruck.demo_login' => true, 'tracetruck.registration' => true]);
    }

    /** @return array{Company, User, Vehicle, Device} */
    private function fleet(string $name, string $role = 'owner'): array
    {
        $company = Company::create(['name' => $name]);
        $user = User::create(['name' => $name, 'email' => strtolower($name).'@example.test', 'password' => 'not-a-real-one', 'role' => $role, 'company_id' => $company->id]);
        $vehicle = new Vehicle(['name' => $name.' truck']);
        $vehicle->company_id = $company->id;
        $vehicle->save();
        $device = new Device(['vehicle_id' => $vehicle->id, 'model' => 'Teltonika FMC920', 'protocol' => 'teltonika', 'port' => 5027, 'identifier' => 'id-'.$name]);
        $device->company_id = $company->id;
        $device->engine_id = ++$this->engineId;
        $device->save();

        return [$company, $user, $vehicle, $device];
    }

    private function stamp(string $class, Company $company, array $values): mixed
    {
        $model = new $class($values);
        $model->company_id = $company->id;
        $model->save();

        return $model;
    }

    private function place(): array
    {
        return ['pickup' => 'A', 'pickup_lat' => 45, 'pickup_lon' => 9, 'dropoff' => 'B', 'dropoff_lat' => 44, 'dropoff_lon' => 11];
    }

    private function push(Device $device, array $position = [], string $secret = 'test-secret')
    {
        return $this->withHeaders(['X-Engine-Secret' => $secret])->postJson('/hooks/engine/positions', [
            'device' => ['id' => $device->engine_id],
            'position' => $position + ['fixTime' => now()->toIso8601String(), 'valid' => true, 'latitude' => 45.4, 'longitude' => 9.1, 'speed' => 40, 'course' => 90, 'attributes' => ['ignition' => true]],
        ]);
    }

    public function test_a_company_never_sees_or_changes_another_companys_data(): void
    {
        [, $anna] = $this->fleet('Anna');
        [$other, , $vehicle, $device] = $this->fleet('Bruno');
        $driver = $this->stamp(Driver::class, $other, ['name' => 'Hidden driver']);
        $zone = $this->stamp(Zone::class, $other, ['name' => 'Hidden zone', 'lat' => 45, 'lon' => 9, 'radius' => 500]);
        $shipment = $this->stamp(Shipment::class, $other, ['reference' => 'Hidden ref', 'customer' => 'Hidden customer', 'tracking_token' => 'tok'] + $this->place());
        $item = $this->stamp(MaintenanceItem::class, $other, ['vehicle_id' => $vehicle->id, 'kind' => 'service', 'title' => 'Hidden job', 'due_on' => '2027-01-01']);
        $this->stamp(Alert::class, $other, ['vehicle_id' => $vehicle->id, 'type' => 'alarm', 'title' => 'Hidden alert', 'happened_at' => now()]);
        $this->actingAs($anna);
        $day = 'from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z';

        foreach (['live', 'vehicles', 'drivers', 'devices', 'zones', 'alerts', 'shipments', 'maintenance', "reports/fleet?$day", 'settings'] as $url) {
            $body = $this->getJson('/api/'.$url)->assertOk()->getContent();
            $this->assertStringNotContainsString('Hidden', $body, $url);
            $this->assertStringNotContainsString('Bruno', $body, $url);
        }
        foreach (["vehicles/{$vehicle->id}", "vehicles/{$vehicle->id}/trips?$day", "vehicles/{$vehicle->id}/track?$day", "vehicles/{$vehicle->id}/telemetry?$day", "devices/{$device->id}/connection"] as $url) {
            $this->getJson('/api/'.$url)->assertNotFound();
        }
        foreach (["vehicles/{$vehicle->id}", "drivers/{$driver->id}", "devices/{$device->id}", "zones/{$zone->id}", "shipments/{$shipment->id}", "maintenance/{$item->id}"] as $url) {
            $this->deleteJson('/api/'.$url)->assertNotFound();
        }
        $this->putJson("/api/vehicles/{$vehicle->id}", ['name' => 'Taken', 'type' => 'truck'])->assertNotFound();
        $this->postJson("/api/devices/{$device->id}/test")->assertNotFound();
        // Pointing own records at someone else's vehicle must fail too.
        $this->postJson('/api/shipments', ['reference' => 'x', 'customer' => 'x', 'vehicle_id' => $vehicle->id] + $this->place())->assertJsonValidationErrorFor('vehicle_id');
        $this->postJson('/api/maintenance', ['vehicle_id' => $vehicle->id, 'kind' => 'service', 'title' => 'x', 'due_on' => '2027-01-01'])->assertUnprocessable();
        $this->postJson('/api/devices', ['model' => 'x', 'protocol' => 'teltonika', 'identifier' => 'free-1234', 'vehicle_id' => $vehicle->id])->assertJsonValidationErrorFor('vehicle_id');
    }

    public function test_signed_out_visitors_get_nothing(): void
    {
        foreach (['live', 'vehicles', 'devices', 'settings', 'admin'] as $url) {
            $this->getJson('/api/'.$url)->assertUnauthorized();
        }
    }

    public function test_roles(): void
    {
        // Made before anyone signs in, because new rows take the signed-in person's company.
        [, $viewer, , $device] = $this->fleet('Vera', 'viewer');
        [, $dispatcher, , $second] = $this->fleet('Dario', 'dispatcher');
        [, $owner] = $this->fleet('Olga');
        $this->actingAs($viewer);
        $this->getJson('/api/live')->assertOk();
        $this->postJson('/api/vehicles', ['name' => 'x', 'type' => 'truck'])->assertForbidden();
        $this->deleteJson("/api/devices/{$device->id}")->assertForbidden();

        $this->actingAs($dispatcher);
        $this->postJson('/api/vehicles', ['name' => 'x', 'type' => 'truck'])->assertCreated();
        $this->deleteJson("/api/devices/{$second->id}")->assertForbidden();
        $this->getJson('/api/settings')->assertForbidden();

        $this->actingAs($owner)->getJson('/api/admin')->assertForbidden();
    }

    public function test_first_registration_runs_the_platform_and_suspension_works(): void
    {
        $form = fn ($n) => ['company' => $n, 'name' => $n, 'email' => "$n@example.test", 'password' => 'long-enough-1'];
        $this->postJson('/api/register', $form('first'))->assertOk()->assertJsonPath('user.platformAdmin', true);
        $this->postJson('/api/logout');
        $this->postJson('/api/register', $form('second'))->assertOk()->assertJsonPath('user.platformAdmin', false);
        $second = User::where('email', 'second@example.test')->first();
        $second->company->forceFill(['active' => false])->save();
        $this->actingAs($second->fresh())->getJson('/api/live')->assertForbidden();
    }

    public function test_connecting_trackers_respects_the_catalogue_the_limit_and_duplicates(): void
    {
        [$company, $user, $vehicle] = $this->fleet('Carla');
        $this->actingAs($user);
        $new = fn ($id, $protocol = 'gt06') => $this->postJson('/api/devices', ['model' => 'Jimi IoT JM-VL03', 'protocol' => $protocol, 'identifier' => $id, 'vehicle_id' => $vehicle->id, 'port' => 1]);
        $new('123456789012345')->assertCreated()->assertJsonPath('device.port', 5023);
        $this->assertSame(1, Device::where('vehicle_id', $vehicle->id)->count());
        $new('123456789012345')->assertJsonValidationErrorFor('identifier');
        $new('bad id!')->assertJsonValidationErrorFor('identifier');
        $new('999999', 'made-up')->assertJsonValidationErrorFor('model');
        $company->forceFill(['device_limit' => 2])->save();
        $this->actingAs($user->fresh());
        $new('555555')->assertJsonValidationErrorFor('identifier');
    }

    public function test_engine_positions_need_the_secret_and_update_the_right_vehicle(): void
    {
        [, , , $device] = $this->fleet('Elio');
        $this->push($device, secret: 'wrong')->assertForbidden();
        $this->assertNull($device->fresh()->last_fix);

        $this->push($device)->assertNoContent();
        $this->assertSame('moving', $device->fresh()->status);
        $this->assertSame(74, $device->fresh()->last_fix['speed']);

        // Buffered positions from a dead zone arrive late and must not move the truck back.
        $this->push($device, ['fixTime' => now()->subHour()->toIso8601String(), 'latitude' => 40.0]);
        $this->assertSame(45.4, $device->fresh()->last_fix['lat']);
        $this->push($device, ['fixTime' => now()->addYear()->toIso8601String(), 'latitude' => 41.0]);
        $this->assertSame(45.4, $device->fresh()->last_fix['lat']);

        // Still in touch but no new position: the old speed no longer counts.
        $device->fresh()->update(['fixed_at' => now()->subHours(8), 'last_seen_at' => now()]);
        $this->assertSame('stopped', $device->fresh()->status);
        $device->fresh()->update(['last_seen_at' => now()->subHour()]);
        $this->assertSame('offline', $device->fresh()->status);
    }

    public function test_a_tested_tracker_stops_being_simulated_when_real_data_arrives(): void
    {
        [, , , $device] = $this->fleet('Fabio');
        $device->update(['is_simulated' => true, 'tested_at' => now()]);
        $this->push($device);
        $this->assertTrue($device->fresh()->is_simulated);
        $this->travel(5)->minutes();
        $this->push($device);
        $this->assertFalse($device->fresh()->is_simulated);
    }

    public function test_events_become_alerts_once(): void
    {
        [, $user, , $device] = $this->fleet('Gina');
        $event = ['device' => ['id' => $device->engine_id], 'event' => ['id' => 7, 'type' => 'alarm', 'eventTime' => now()->toIso8601String(), 'attributes' => ['alarm' => 'powerCut']]];
        $this->withHeaders(['X-Engine-Secret' => 'test-secret']);
        $this->postJson('/hooks/engine/events', $event)->assertNoContent();
        $this->postJson('/hooks/engine/events', $event)->assertNoContent();
        $this->actingAs($user);
        $this->assertSame(['Tracker power was cut'], Alert::pluck('title')->all());
    }

    public function test_customer_link_shows_the_truck_only_while_the_shipment_is_on_the_way(): void
    {
        [, $user, $vehicle, $device] = $this->fleet('Hugo');
        $this->push($device);
        $this->actingAs($user);
        $id = $this->postJson('/api/shipments', ['reference' => 'R1', 'customer' => 'Secret client', 'vehicle_id' => $vehicle->id] + $this->place())->assertCreated()->json('id');
        $link = '/api/track/'.Shipment::find($id)->tracking_token;
        $this->getJson($link)->assertOk()->assertJsonPath('position', null)->assertDontSee('Secret client')->assertDontSee('Hugo truck');
        $this->putJson("/api/shipments/$id", ['status' => 'in_transit'])->assertOk();
        $this->getJson($link)->assertJsonPath('position.lat', 45.4);
        $this->putJson("/api/shipments/$id", ['status' => 'delivered'])->assertOk();
        $this->getJson($link)->assertJsonPath('position', null)->assertJsonPath('status', 'delivered');
        $this->getJson('/api/track/nope')->assertNotFound();
    }

    public function test_history_views_are_logged_once(): void
    {
        [, $user, $vehicle] = $this->fleet('Ines');
        $this->actingAs($user);
        $url = "/api/vehicles/{$vehicle->id}/trips?from=2026-12-29T23:00:00Z&to=2026-12-30T23:00:00Z";
        $this->getJson($url)->assertOk();
        $this->getJson($url)->assertOk();
        $this->assertSame(['Ines truck, 2026-12-30'], \App\Models\AuditLog::where('action', 'Viewed trip history')->pluck('subject')->all());
    }

    public function test_vehicle_data_is_named_and_missing_values_stay_missing(): void
    {
        [, $user, , $device] = $this->fleet('Lia');
        $this->push($device, ['attributes' => ['ignition' => true, 'power' => 27.84, 'rpm' => 1430, 'fuelLevel' => 61, 'coolantTemp' => 88, 'odometer' => 184250400]]);
        $fix = $this->actingAs($user)->getJson('/api/live')->assertOk()->json('vehicles.0.fix');
        $this->assertSame([27.8, 1430, 61, 88, 184250], [$fix['power'], $fix['rpm'], $fix['fuel'], $fix['coolant'], $fix['odometer']]);
        $this->assertArrayNotHasKey('load', $fix);
        $this->push($device, ['fixTime' => now()->addSecond()->toIso8601String(), 'attributes' => ['io48' => 40]]);
        $this->assertSame(40, $device->fresh()->last_fix['fuel']);
    }

    public function test_the_engine_is_told_the_teltonika_model(): void
    {
        [, $user] = $this->fleet('Mara');
        $this->actingAs($user)->postJson('/api/devices', ['model' => 'Teltonika FMC003', 'protocol' => 'teltonika', 'identifier' => '356307042441013'])->assertCreated();
        Http::assertSent(fn ($r) => $r->method() === 'POST' && $r['model'] === 'FMC003');
    }

    public function test_vehicle_photos_are_private_and_redrawn(): void
    {
        \Illuminate\Support\Facades\Storage::fake('local');
        [, $nina, $vehicle] = $this->fleet('Nina');
        [, $other] = $this->fleet('Otto');
        $viewer = User::create(['name' => 'Pia', 'email' => 'pia@example.test', 'password' => 'not-a-real-one', 'role' => 'viewer', 'company_id' => $nina->company_id]);
        $url = "/api/vehicles/{$vehicle->id}/photo";
        $file = fn () => \Illuminate\Http\UploadedFile::fake()->image('truck.png', 1800, 900);
        $this->actingAs($nina)->postJson($url, ['photo' => $file()])->assertOk()->assertJsonMissingPath('photo');
        $this->assertStringStartsWith('image/jpeg', $this->get($url)->assertOk()->headers->get('content-type'));
        $this->postJson($url, ['photo' => \Illuminate\Http\UploadedFile::fake()->create('x.php', 4)])->assertUnprocessable();
        $this->postJson($url, ['photo' => $file()])->assertOk();
        $this->assertCount(1, \Illuminate\Support\Facades\Storage::disk('local')->allFiles());
        $this->actingAs($other)->getJson($url)->assertNotFound();
        $this->postJson($url, ['photo' => $file()])->assertNotFound();
        $this->deleteJson($url)->assertNotFound();
        $this->actingAs($viewer)->postJson($url, ['photo' => $file()])->assertForbidden();
        $this->actingAs($nina)->deleteJson($url)->assertOk();
        $this->get($url)->assertNotFound();
    }

    public function test_the_platform_admin_adds_customers_and_passwords_can_change(): void
    {
        $admin = $this->fleet('Platform')[1];
        $admin->forceFill(['is_platform_admin' => true])->save();
        $new = ['company' => 'Rossi', 'name' => 'Anna', 'email' => 'anna@example.test', 'password' => 'first-password', 'device_limit' => 5];
        $this->actingAs($this->fleet('Other')[1])->postJson('/api/admin/companies', $new)->assertForbidden();
        $this->actingAs($admin)->postJson('/api/admin/companies', $new)->assertCreated();
        $anna = \App\Models\User::where('email', 'anna@example.test')->firstOrFail();
        $this->assertFalse((bool) $anna->is_platform_admin);
        $this->assertSame('owner', $anna->role);

        $this->actingAs($anna)->putJson('/api/password', ['current' => 'wrong', 'password' => 'second-password'])->assertUnprocessable();
        $this->putJson('/api/password', ['current' => 'first-password', 'password' => 'second-password'])->assertOk();
        $this->assertTrue(\Illuminate\Support\Facades\Hash::check('second-password', $anna->fresh()->password));
    }

    public function test_a_server_with_chosen_ports(): void
    {
        config(['tracetruck.open_ports' => 'teltonika:5027,meitrack:5120', 'tracetruck.phone_url' => 'https://gps.example.test', 'tracetruck.public_host' => '203.0.113.5', 'tracetruck.demo_login' => false]);
        $user = $this->fleet('Ports')[1];
        $models = collect($this->actingAs($user)->getJson('/api/tracker-models')->assertOk()->json());
        $this->assertSame([5027, true], array_slice($models->firstWhere(1, 'teltonika'), 2));
        $this->assertSame([5120, true], array_slice($models->firstWhere(1, 'meitrack'), 2));
        $this->assertFalse($models->firstWhere(1, 'gt06')[3]);

        $phone = $this->postJson('/api/devices', ['model' => 'Phone', 'protocol' => 'osmand', 'identifier' => 'phone-1'])->assertCreated();
        $phone->assertJsonPath('setup.open', true)->assertJsonPath('setup.can_test', false);
        // Only the demo company and the platform admin may send invented positions or open the demo.
        $this->postJson('/api/devices/'.$phone->json('device.id').'/test')->assertNotFound();
        $this->postJson('/api/demo')->assertNotFound();
    }

    public function test_an_unknown_tracker_is_found_by_its_number(): void
    {
        $log = tempnam(sys_get_temp_dir(), 'log');
        file_put_contents($log, "2026-12-30 10:00:00  INFO: [T1: gt06 < 198.51.100.7] 7878\n2026-12-30 10:00:00  WARN: Unknown device - 359999999999996 (198.51.100.7)\n");
        config(['tracetruck.engine.log' => $log]);
        $this->actingAs($this->fleet('Finder')[1])->getJson('/api/tracker-find?id=359999999999996')->assertOk()->assertJsonPath('found.protocol', 'gt06')->assertJsonPath('found.port', 5023);
        $this->getJson('/api/tracker-find?id=350000000000016')->assertOk()->assertJsonPath('found', null);
        unlink($log);
    }

    public function test_a_phone_shares_its_position_with_only_its_link(): void
    {
        config(['tracetruck.phone_url' => 'https://gps.example.test']);
        $user = $this->fleet('Phones')[1];
        $made = $this->actingAs($user)->postJson('/api/devices', ['model' => 'Phone', 'protocol' => 'osmand', 'identifier' => 'phone-abc'])->assertCreated()->json();
        $id = $made['device']['id'];
        $path = '/api/phone/'.$id.'/'.$made['setup']['phone_share']['key'];
        $this->assertSame("https://gps.example.test/phone/$id/".$made['setup']['phone_share']['key'], $made['setup']['phone_share']['url']);
        \Illuminate\Support\Facades\Auth::logout();

        Http::fake(['*:5055/*' => Http::sequence()->push('')->push('', 500)]);
        $this->getJson($path)->assertOk()->assertJsonPath('company', 'Phones');
        $point = ['time' => time(), 'lat' => 44.49, 'lon' => 11.34, 'speed' => 50];
        $this->postJson($path, ['points' => [['time' => time() + 9999] + $point]])->assertOk()->assertJsonPath('sent', 1);
        $this->postJson($path, ['points' => [$point, $point, $point]])->assertOk()->assertJsonPath('sent', 1);
        Http::assertSent(fn ($r) => str_contains($r->url(), ':5055') && $r['id'] === 'phone-abc' && abs($r['speed'] - 27) < 0.1);
        $this->postJson($path, ['points' => [['lat' => 200] + $point]])->assertUnprocessable();

        $this->getJson("/api/phone/$id/".str_repeat('0', 32))->assertNotFound();
        $other = $this->fleet('Trackers')[3];
        $this->postJson('/api/phone/'.$other->id.'/'.\App\Http\Controllers\Api\PhoneController::key($other), ['points' => [$point]])->assertNotFound();
    }

    public function test_an_app_installed_from_a_driver_link_opens_that_link(): void
    {
        $path = '/phone/5/'.str_repeat('a', 32);
        $this->getJson($path.'/manifest.json')->assertOk()->assertJsonPath('start_url', $path)->assertJsonPath('id', '/phone/5')->assertJsonPath('name', 'TraceTruck');
        $this->get('/phone/5/nonsense/manifest.json')->assertDontSee('start_url');
        if (is_file(public_path('app/index.html'))) {
            $this->get($path)->assertOk()->assertSee($path.'/manifest.json', false);
            $this->get('/live')->assertSee('href="/manifest.json"', false);
        }
    }
}
