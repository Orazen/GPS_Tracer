<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('companies', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->boolean('is_demo')->default(false);
            $t->string('plan')->default('pilot');
            $t->unsignedInteger('device_limit')->default(10);
            $t->unsignedInteger('speed_limit')->default(90);
            $t->boolean('active')->default(true);
            $t->timestamps();
        });

        Schema::table('users', function (Blueprint $t) {
            $t->foreignId('company_id')->nullable()->constrained()->cascadeOnDelete();
            $t->string('role')->default('viewer');
            $t->boolean('is_platform_admin')->default(false);
        });

        Schema::create('drivers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('phone')->nullable();
            $t->string('licence_no')->nullable();
            $t->date('licence_expires')->nullable();
            $t->date('privacy_notice_on')->nullable();
            $t->timestamps();
        });

        Schema::create('vehicles', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('plate')->nullable();
            $t->string('type')->default('truck');
            $t->string('make_model')->nullable();
            $t->foreignId('driver_id')->nullable()->constrained()->nullOnDelete();
            $t->unsignedInteger('speed_limit')->nullable();
            $t->decimal('fuel_per_100km', 5, 1)->nullable();
            $t->timestamps();
        });

        Schema::create('devices', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('vehicle_id')->nullable()->unique()->constrained()->nullOnDelete();
            $t->string('model');
            $t->string('protocol');
            $t->unsignedInteger('port');
            $t->string('identifier')->unique();
            $t->string('sim_number')->nullable();
            $t->string('apn')->nullable();
            $t->unsignedBigInteger('engine_id')->nullable()->unique();
            $t->timestamp('last_seen_at')->nullable();
            $t->timestamp('fixed_at')->nullable();
            $t->json('last_fix')->nullable();
            // Set while the latest data came from the simulator or a test signal, not from hardware.
            $t->boolean('is_simulated')->default(false);
            $t->timestamp('tested_at')->nullable();
            $t->timestamps();
        });

        Schema::create('zones', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->decimal('lat', 9, 6);
            $t->decimal('lon', 9, 6);
            $t->unsignedInteger('radius');
            $t->unsignedBigInteger('engine_id')->nullable();
            $t->timestamps();
        });

        Schema::create('alerts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('vehicle_id')->nullable()->constrained()->cascadeOnDelete();
            $t->unsignedBigInteger('engine_event_id')->nullable()->unique();
            $t->string('type');
            $t->string('title');
            $t->string('place')->nullable();
            $t->decimal('lat', 9, 6)->nullable();
            $t->decimal('lon', 9, 6)->nullable();
            $t->timestamp('happened_at')->index();
            $t->timestamp('read_at')->nullable();
            $t->timestamps();
        });

        Schema::create('shipments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('vehicle_id')->nullable()->constrained()->nullOnDelete();
            $t->string('reference');
            $t->string('customer');
            $t->string('cargo')->nullable();
            $t->string('pickup');
            $t->decimal('pickup_lat', 9, 6);
            $t->decimal('pickup_lon', 9, 6);
            $t->string('dropoff');
            $t->decimal('dropoff_lat', 9, 6);
            $t->decimal('dropoff_lon', 9, 6);
            $t->string('status')->default('planned');
            $t->timestamp('due_at')->nullable();
            $t->timestamp('started_at')->nullable();
            $t->timestamp('delivered_at')->nullable();
            $t->string('received_by')->nullable();
            $t->string('tracking_token', 40)->unique();
            $t->timestamps();
        });

        Schema::create('maintenance_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('vehicle_id')->constrained()->cascadeOnDelete();
            $t->string('kind');
            $t->string('title');
            $t->date('due_on');
            $t->date('done_on')->nullable();
            $t->decimal('cost', 10, 2)->nullable();
            $t->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('action');
            $t->string('subject')->nullable();
            $t->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['audit_logs', 'maintenance_items', 'shipments', 'alerts', 'zones', 'devices', 'vehicles', 'drivers'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('users', function (Blueprint $t) {
            $t->dropConstrainedForeignId('company_id');
            $t->dropColumn(['role', 'is_platform_admin']);
        });
        Schema::dropIfExists('companies');
    }
};
