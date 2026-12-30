<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TEXT = ['email', 'address', 'licence_categories', 'licence_authority', 'emergency_name', 'emergency_phone', 'photo', 'licence_front', 'licence_back'];

    private const DATES = ['born_on', 'licence_issued', 'hired_on'];

    public function up(): void
    {
        Schema::table('drivers', function (Blueprint $t) {
            foreach (self::TEXT as $c) {
                $t->string($c)->nullable();
            }
            foreach (self::DATES as $c) {
                $t->date($c)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('drivers', fn (Blueprint $t) => $t->dropColumn([...self::TEXT, ...self::DATES]));
    }
};
