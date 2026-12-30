<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('devices')->where('protocol', 'osmand')->whereIn('model', ['Traccar Client', 'Phone (Traccar Client app)'])->update(['model' => 'Phone']);
    }
};
