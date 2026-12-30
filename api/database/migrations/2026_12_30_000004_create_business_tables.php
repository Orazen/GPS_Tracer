<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = ['subscription_records', 'tacho_days', 'tacho_files', 'documents', 'expenses', 'payments', 'invoices', 'stock_movements', 'loads', 'orders', 'appointments', 'materials', 'partners'];

    public function up(): void
    {
        $own = function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
        };

        Schema::create('partners', function (Blueprint $t) use ($own) {
            $own($t);
            $t->string('name');
            $t->string('kind')->default('customer'); // customer, supplier or both
            $t->string('vat_no')->nullable();
            $t->string('email')->nullable();
            $t->string('phone')->nullable();
            $t->string('address')->nullable();
            $t->timestamps();
        });
        Schema::create('materials', function (Blueprint $t) use ($own) {
            $own($t);
            $t->string('name');
            $t->string('category');
            $t->decimal('buy_price', 10, 2)->nullable(); // euro per tonne
            $t->decimal('sell_price', 10, 2)->nullable();
            $t->timestamps();
        });
        Schema::create('appointments', function (Blueprint $t) use ($own) {
            $own($t);
            $t->foreignId('partner_id')->constrained()->restrictOnDelete();
            $t->foreignId('material_id')->nullable()->constrained()->nullOnDelete();
            $t->string('direction')->default('in');
            $t->timestamp('starts_at')->index();
            $t->string('plate')->nullable();
            $t->string('driver_name')->nullable();
            $t->string('status')->default('planned');
            $t->string('note')->nullable();
            $t->timestamps();
        });
        Schema::create('orders', function (Blueprint $t) use ($own) {
            $own($t);
            $t->string('number');
            $t->foreignId('partner_id')->constrained()->restrictOnDelete();
            $t->foreignId('material_id')->constrained()->restrictOnDelete();
            $t->unsignedInteger('kg');
            $t->decimal('price', 10, 2);
            $t->date('due_on')->nullable();
            $t->string('status')->default('open');
            $t->timestamps();
            $t->unique(['company_id', 'number']);
        });
        Schema::create('loads', function (Blueprint $t) use ($own) {
            $own($t);
            $t->string('number');
            $t->string('code', 24)->unique();
            $t->string('direction');
            $t->string('status')->default('open'); // open, done or cancelled
            $t->foreignId('partner_id')->constrained()->restrictOnDelete();
            $t->foreignId('material_id')->constrained()->restrictOnDelete();
            $t->foreignId('order_id')->nullable()->constrained()->restrictOnDelete();
            $t->foreignId('appointment_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('vehicle_id')->nullable()->constrained()->nullOnDelete();
            $t->string('plate');
            $t->string('driver_name')->nullable();
            $t->unsignedInteger('gross_kg')->nullable();
            $t->unsignedInteger('tare_kg')->nullable();
            $t->unsignedInteger('net_kg')->nullable();
            $t->timestamp('gross_at')->nullable();
            $t->timestamp('tare_at')->nullable();
            $t->decimal('price', 10, 2)->nullable();
            $t->timestamps();
            $t->unique(['company_id', 'number']);
        });
        // Rows are only ever added. A mistake is put right with a second row.
        Schema::create('stock_movements', function (Blueprint $t) use ($own) {
            $own($t);
            $t->foreignId('material_id')->constrained()->restrictOnDelete();
            $t->foreignId('load_id')->nullable()->constrained()->restrictOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->integer('kg');
            $t->string('note')->nullable();
            $t->timestamp('created_at')->useCurrent();
        });
        Schema::create('invoices', function (Blueprint $t) use ($own) {
            $own($t);
            $t->string('number');
            $t->string('kind'); // sale or purchase
            $t->foreignId('partner_id')->constrained()->restrictOnDelete();
            $t->foreignId('load_id')->nullable()->unique()->constrained()->restrictOnDelete();
            $t->string('description');
            $t->decimal('net', 12, 2);
            $t->decimal('vat_rate', 5, 2)->default(0);
            $t->decimal('total', 12, 2);
            $t->date('issued_on');
            $t->date('due_on');
            $t->timestamps();
            $t->unique(['company_id', 'number']);
        });
        Schema::create('payments', function (Blueprint $t) use ($own) {
            $own($t);
            $t->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $t->decimal('amount', 12, 2);
            $t->date('paid_on');
            $t->string('method')->default('bank');
            $t->timestamps();
        });
        Schema::create('expenses', function (Blueprint $t) use ($own) {
            $own($t);
            $t->foreignId('vehicle_id')->constrained()->cascadeOnDelete();
            $t->string('kind');
            $t->decimal('amount', 10, 2);
            $t->decimal('litres', 8, 2)->nullable();
            $t->date('spent_on');
            $t->string('note')->nullable();
            $t->timestamps();
        });
        Schema::create('documents', function (Blueprint $t) use ($own) {
            $own($t);
            $t->foreignId('vehicle_id')->nullable()->constrained()->cascadeOnDelete();
            $t->foreignId('driver_id')->nullable()->constrained()->cascadeOnDelete();
            $t->string('kind');
            $t->string('title');
            $t->date('expires_on')->nullable();
            $t->string('path')->nullable();
            $t->string('file_name')->nullable();
            $t->timestamps();
        });
        Schema::create('tacho_files', function (Blueprint $t) use ($own) {
            $own($t);
            $t->foreignId('driver_id')->constrained()->cascadeOnDelete();
            $t->string('file_name');
            $t->string('path');
            $t->string('sha256', 64);
            $t->string('card_no')->nullable();
            $t->string('card_holder')->nullable();
            $t->date('from_day')->nullable();
            $t->date('to_day')->nullable();
            $t->boolean('is_simulated')->default(false);
            $t->timestamps();
            $t->unique(['company_id', 'sha256']);
        });
        Schema::create('tacho_days', function (Blueprint $t) use ($own) {
            $own($t);
            $t->foreignId('driver_id')->constrained()->cascadeOnDelete();
            $t->foreignId('tacho_file_id')->constrained()->cascadeOnDelete();
            $t->date('day');
            $t->unsignedInteger('km')->default(0);
            $t->json('changes'); // [[minute, activity], ...] in UTC
            $t->unique(['driver_id', 'day']);
        });
        Schema::create('subscription_records', function (Blueprint $t) use ($own) {
            $own($t);
            $t->string('period', 7);
            $t->unsignedInteger('vehicles');
            $t->decimal('price', 8, 2);
            $t->decimal('total', 10, 2);
            $t->date('paid_on')->nullable();
            $t->timestamps();
            $t->unique(['company_id', 'period']);
        });

        Schema::table('drivers', function (Blueprint $t) {
            $t->string('card_no')->nullable();
            $t->date('card_expires')->nullable();
        });
        Schema::table('users', fn (Blueprint $t) => $t->foreignId('driver_id')->nullable()->constrained()->nullOnDelete());
        Schema::table('devices', function (Blueprint $t) {
            $t->string('sim_iccid')->nullable();
            $t->string('sim_operator')->nullable();
            $t->date('sim_expires')->nullable();
            $t->decimal('sim_cost', 8, 2)->nullable();
        });
        Schema::table('zones', fn (Blueprint $t) => $t->boolean('restricted')->default(false));
        Schema::table('shipments', function (Blueprint $t) {
            $t->foreignId('driver_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('load_id')->nullable()->constrained()->nullOnDelete();
        });
        Schema::table('companies', function (Blueprint $t) {
            $t->json('alert_rules')->nullable();
            $t->decimal('price_per_vehicle', 8, 2)->default(0);
            $t->date('trial_ends')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('companies', fn (Blueprint $t) => $t->dropColumn(['alert_rules', 'price_per_vehicle', 'trial_ends']));
        Schema::table('shipments', function (Blueprint $t) {
            $t->dropConstrainedForeignId('driver_id');
            $t->dropConstrainedForeignId('load_id');
        });
        Schema::table('zones', fn (Blueprint $t) => $t->dropColumn('restricted'));
        Schema::table('devices', fn (Blueprint $t) => $t->dropColumn(['sim_iccid', 'sim_operator', 'sim_expires', 'sim_cost']));
        Schema::table('users', fn (Blueprint $t) => $t->dropConstrainedForeignId('driver_id'));
        Schema::table('drivers', fn (Blueprint $t) => $t->dropColumn(['card_no', 'card_expires']));
        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
    }
};
