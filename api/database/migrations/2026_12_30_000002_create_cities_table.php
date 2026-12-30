<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/** Offline place names (GeoNames, CC BY 4.0), so no geocoding service is needed for "near Bologna". */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cities', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->string('search')->index();
            $t->string('country', 2);
            $t->decimal('lat', 8, 4)->index();
            $t->decimal('lon', 8, 4);
            $t->unsignedInteger('population');
        });
        $rows = json_decode(file_get_contents(resource_path('data/cities.json')), true);
        foreach (array_chunk($rows, 150) as $chunk) {
            DB::table('cities')->insert(array_map(fn ($c) => [
                'name' => $c[0], 'search' => Str::lower(Str::ascii($c[0])), 'country' => $c[1],
                'lat' => $c[2], 'lon' => $c[3], 'population' => $c[4],
            ], $chunk));
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('cities');
    }
};
