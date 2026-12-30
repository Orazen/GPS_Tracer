<?php

use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\AlertController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DeviceController;
use App\Http\Controllers\Api\DriverController;
use App\Http\Controllers\Api\LiveController;
use App\Http\Controllers\Api\MaintenanceController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\ShipmentController;
use App\Http\Controllers\Api\TripController;
use App\Http\Controllers\Api\VehicleController;
use App\Http\Controllers\Api\ZoneController;
use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\MyController;
use App\Http\Controllers\Api\OverviewController;
use App\Http\Controllers\Api\PhoneController;
use App\Http\Controllers\Api\RecordController;
use App\Http\Controllers\Api\TachoController;
use App\Http\Controllers\Api\YardController;
use App\Http\Controllers\EngineHookController;
use App\Models\Driver;
use Illuminate\Support\Facades\Route;

// The GPS engine pushes positions and events here. No session, checked by a shared secret.
Route::prefix('hooks/engine')->withoutMiddleware('web')->group(function () {
    Route::post('positions', [EngineHookController::class, 'position']);
    Route::post('events', [EngineHookController::class, 'event']);
});

// A phone that shares its position from this app. No session, the key in the link decides. Many phones can sit behind one mobile network address.
Route::prefix('api/phone/{device}/{key}')->withoutMiddleware('web')->middleware('throttle:600,1')->whereNumber('device')->group(function () {
    Route::get('/', [PhoneController::class, 'show']);
    Route::post('/', [PhoneController::class, 'store']);
});

Route::prefix('api')->group(function () {
    Route::get('session', [AuthController::class, 'session']);
    Route::middleware('throttle:10,1')->group(function () {
        Route::post('login', [AuthController::class, 'login']);
        Route::post('register', [AuthController::class, 'register']);
        Route::post('demo', [AuthController::class, 'demo']);
    });
    Route::get('track/{token}', [ShipmentController::class, 'track'])->middleware('throttle:60,1');

    Route::post('logout', [AuthController::class, 'logout'])->middleware('auth');
    Route::put('password', [AuthController::class, 'password'])->middleware(['auth', 'throttle:10,1']);

    Route::middleware(['auth', 'active', 'role:driver'])->group(function () {
        Route::get('my', [MyController::class, 'index']);
        Route::put('my/shipments/{shipment}', [MyController::class, 'update'])->whereNumber('shipment');
    });

    // A driver's login reaches nothing below this line.
    Route::middleware(['auth', 'active', 'role:owner,manager,dispatcher,viewer'])->group(function () {
        Route::get('overview', OverviewController::class);
        Route::get('reports/business', [OverviewController::class, 'business']);
        Route::get('vehicles/{vehicle}/details', [LiveController::class, 'details']);
        Route::get('vehicles/{vehicle}/stops', [TripController::class, 'stops']);
        Route::get('documents', [DocumentController::class, 'index']);
        Route::get('loads', [YardController::class, 'loads']);
        Route::get('loads/{key}', [YardController::class, 'load']);
        Route::get('stock', [YardController::class, 'stock']);
        Route::get('orders', [YardController::class, 'orders']);
        Route::get('{records}', [RecordController::class, 'index'])->whereIn('records', ['partners', 'materials', 'appointments']);
        Route::get('live', LiveController::class);
        Route::get('places', [ZoneController::class, 'places'])->middleware('throttle:30,1');
        Route::get('vehicles', [VehicleController::class, 'index']);
        Route::get('vehicles/{vehicle}', [VehicleController::class, 'show']);
        Route::get('vehicles/{vehicle}/trips', [TripController::class, 'index']);
        Route::get('vehicles/{vehicle}/track', [TripController::class, 'track']);
        Route::get('vehicles/{vehicle}/telemetry', [TripController::class, 'telemetry']);
        Route::get('vehicles/{vehicle}/photo', [VehicleController::class, 'photo']);
        Route::get('drivers', [DriverController::class, 'index']);
        Route::get('drivers/{driver}', [DriverController::class, 'show']);
        Route::get('drivers/{driver}/pictures/{kind}', [DriverController::class, 'picture'])->whereIn('kind', Driver::PICTURES);
        Route::get('devices', [DeviceController::class, 'index']);
        Route::get('zones', [ZoneController::class, 'index']);
        Route::get('alerts', [AlertController::class, 'index']);
        Route::post('alerts/read', [AlertController::class, 'read']);
        Route::get('shipments', [ShipmentController::class, 'index']);
        Route::get('maintenance', [MaintenanceController::class, 'index']);
        Route::get('reports/fleet', [ReportController::class, 'fleet']);

        Route::middleware('role:owner,manager,dispatcher')->group(function () {
            Route::get('tracker-find', [DeviceController::class, 'find'])->middleware('throttle:60,1');
            Route::apiResource('vehicles', VehicleController::class)->only(['store', 'update', 'destroy']);
            Route::post('vehicles/{vehicle}/photo', [VehicleController::class, 'savePhoto']);
            Route::delete('vehicles/{vehicle}/photo', [VehicleController::class, 'deletePhoto']);
            Route::post('drivers/{driver}/pictures/{kind}', [DriverController::class, 'savePicture'])->whereIn('kind', Driver::PICTURES);
            Route::delete('drivers/{driver}/pictures/{kind}', [DriverController::class, 'deletePicture'])->whereIn('kind', Driver::PICTURES);
            Route::apiResource('drivers', DriverController::class)->only(['store', 'update', 'destroy']);
            Route::apiResource('zones', ZoneController::class)->only(['store', 'destroy']);
            Route::apiResource('shipments', ShipmentController::class)->only(['store', 'update', 'destroy']);
            Route::apiResource('maintenance', MaintenanceController::class)->only(['store', 'update', 'destroy']);
            Route::get('documents/{document}/file', [DocumentController::class, 'file']);
            Route::post('documents', [DocumentController::class, 'store']);
            Route::delete('documents/{document}', [DocumentController::class, 'destroy']);
            Route::get('tachograph', [TachoController::class, 'index']);
            Route::get('tachograph/files/{file}', [TachoController::class, 'file']);
            Route::get('tachograph/{driver}', [TachoController::class, 'show']);
            Route::post('tachograph/{driver}', [TachoController::class, 'store']);
            Route::post('loads', [YardController::class, 'storeLoad']);
            Route::post('loads/{load}/weigh', [YardController::class, 'weigh']);
            Route::post('loads/{load}/cancel', [YardController::class, 'cancel']);
            Route::post('orders', [YardController::class, 'storeOrder']);
            Route::post('orders/{order}/cancel', [YardController::class, 'cancelOrder']);
            foreach (['post' => 'store', 'put' => 'update', 'delete' => 'destroy'] as $verb => $action) {
                Route::$verb($action === 'store' ? '{records}' : '{records}/{id}', [RecordController::class, $action])->whereIn('records', ['partners', 'materials', 'appointments'])->whereNumber('id');
            }
            Route::get('tracker-models', [DeviceController::class, 'models']);
            Route::post('devices', [DeviceController::class, 'store']);
            Route::put('devices/{device}', [DeviceController::class, 'update']);
            Route::get('devices/{device}/connection', [DeviceController::class, 'connection']);
            Route::post('devices/{device}/test', [DeviceController::class, 'test'])->middleware('throttle:10,1');
        });

        // Money stays with the owner and the fleet manager.
        Route::middleware('role:owner,manager')->group(function () {
            Route::post('stock/{material}/correct', [YardController::class, 'correct']);
            Route::get('invoices', [YardController::class, 'invoices']);
            Route::post('loads/{load}/invoice', [YardController::class, 'storeInvoice']);
            Route::post('invoices/{invoice}/payments', [YardController::class, 'pay']);
            Route::delete('invoices/{invoice}', [YardController::class, 'destroyInvoice']);
            Route::get('{money}', [RecordController::class, 'index'])->whereIn('money', ['expenses']);
            Route::post('{money}', [RecordController::class, 'store'])->whereIn('money', ['expenses']);
            Route::put('{money}/{id}', [RecordController::class, 'update'])->whereIn('money', ['expenses'])->whereNumber('id');
            Route::delete('{money}/{id}', [RecordController::class, 'destroy'])->whereIn('money', ['expenses'])->whereNumber('id');
        });

        Route::middleware('role:owner')->group(function () {
            Route::put('settings/alerts', [SettingsController::class, 'alertRules']);
            Route::delete('devices/{device}', [DeviceController::class, 'destroy']);
            Route::get('settings', [SettingsController::class, 'show']);
            Route::put('settings', [SettingsController::class, 'update']);
            Route::post('team', [SettingsController::class, 'addMember']);
            Route::delete('team/{member}', [SettingsController::class, 'removeMember']);
        });

        Route::prefix('admin')->middleware('role:platform')->group(function () {
            Route::get('/', [AdminController::class, 'index']);
            Route::post('companies', [AdminController::class, 'store']);
            Route::post('companies/{company}/bill', [AdminController::class, 'bill']);
            Route::post('subscriptions/{record}/paid', [AdminController::class, 'paid'])->whereNumber('record');
            Route::put('companies/{company}', [AdminController::class, 'update']);
        });
    });
    Route::any('{any}', fn () => abort(404))->where('any', '.*');
});

// Installing from a driver's link makes an app that opens that link again, not the office sign-in.
Route::get('phone/{device}/{key}/manifest.json', function (string $device, string $key) {
    $app = json_decode(file_get_contents(public_path('manifest.json')), true);
    unset($app['shortcuts']);

    return response()->json(['id' => '/phone/'.$device, 'start_url' => "/phone/$device/$key", 'scope' => '/phone/'] + $app)->header('Cache-Control', 'no-cache');
})->withoutMiddleware('web')->whereNumber('device')->where('key', '[a-f0-9]{32}');

// Everything else is the React app.
Route::get('/{any?}', function () {
    $index = public_path('app/index.html');
    abort_unless(is_file($index), 503, 'The web app has not been built yet. Run ./start.sh');

    $page = file_get_contents($index);
    if (preg_match('#^phone/\d+/[a-f0-9]{32}$#', request()->path())) {
        $page = str_replace('href="/manifest.json"', 'href="/'.request()->path().'/manifest.json"', $page);
    }

    return response($page)->header('Cache-Control', 'no-cache');
})->where('any', '^(?!app/).*');
