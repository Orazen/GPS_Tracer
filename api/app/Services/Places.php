<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Throwable;

class Places
{
    public static function km(float $lat1, float $lon1, float $lat2, float $lon2): float
    {
        $a = sin(deg2rad($lat2 - $lat1) / 2) ** 2
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin(deg2rad($lon2 - $lon1) / 2) ** 2;

        return 12742 * asin(min(1, sqrt($a)));
    }

    public function near(float $lat, float $lon): ?string
    {
        $key = sprintf('near:%.2F:%.2F', $lat, $lon);

        return Cache::remember($key, 86400 * 30, function () use ($lat, $lon) {
            $best = null;
            $distance = 40.0;
            foreach (DB::table('cities')->whereBetween('lat', [$lat - 0.35, $lat + 0.35])->whereBetween('lon', [$lon - 0.5, $lon + 0.5])->get() as $city) {
                $km = self::km($lat, $lon, $city->lat, $city->lon);
                if ($km < $distance) {
                    [$best, $distance] = [$city, $km];
                }
            }
            if (! $best) {
                return null;
            }

            return $distance < 3 ? $best->name : round($distance).' km from '.$best->name;
        });
    }

    /** Towns come from the bundled list. Street addresses use the configured geocoder. */
    public function search(string $text): array
    {
        $needle = Str::lower(Str::ascii(trim($text)));
        $rows = preg_match('/\d|,/', $text) ? collect() : DB::table('cities')
            ->where('search', 'like', addcslashes($needle, '%_\\').'%')->orderByDesc('population')->limit(6)->get()
            ->map(fn ($c) => ['label' => $c->name.', '.$c->country, 'lat' => (float) $c->lat, 'lon' => (float) $c->lon]);
        if ($rows->isNotEmpty() || ! config('tracetruck.geocoder_url')) {
            return $rows->all();
        }

        return Cache::remember('geo:'.md5($needle), 86400 * 30, function () use ($text) {
            try {
                return collect(Http::withUserAgent('fleet-dashboard/0.1')->timeout(6)
                    ->get(config('tracetruck.geocoder_url'), ['q' => $text, 'format' => 'jsonv2', 'limit' => 5])->throw()->json())
                    ->map(fn ($r) => ['label' => $r['display_name'], 'lat' => (float) $r['lat'], 'lon' => (float) $r['lon']])->all();
            } catch (Throwable) {
                return [];
            }
        });
    }
}
