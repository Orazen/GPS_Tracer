<?php

namespace App\Console\Commands;

use App\Models\Company;
use App\Models\Device;
use App\Services\Places;
use App\Services\TrackerSignal;
use Illuminate\Console\Command;
use Throwable;

/**
 * Drives the demo fleet along real roads. Each vehicle talks to the GPS engine in its own
 * tracker's protocol, so everything after "bytes arrive on the port" is the real thing.
 */
class DemoDrive extends Command
{
    protected $signature = 'demo:drive {--hours=24 : History to fill in on first run} {--once : Fill in history, then stop}';

    protected $description = 'Simulate the demo fleet over real tracker protocols';

    /** route, average km/h, swing km/h, rest minutes, phase in minutes, goes silent */
    private const PLAN = [
        ['mi-bo', 74, 9, 40, 10, false], ['bo-fi', 66, 8, 35, 40, false], ['rm-na', 78, 8, 45, 75, false],
        ['to-ge', 72, 10, 50, 20, false], ['ve-vr', 80, 9, 30, 55, false], ['ba-fg', 70, 6, 60, 0, true],
    ];

    private array $routes = [];

    public function handle(): int
    {
        $company = Company::where('is_demo', true)->firstOrFail();
        foreach (json_decode(file_get_contents(resource_path('data/demo-routes.json')), true) as $key => $route) {
            $total = 0.0;
            $marks = [0.0];
            for ($i = 1; $i < count($route['points']); $i++) {
                $total += Places::km(...$route['points'][$i - 1], ...$route['points'][$i]);
                $marks[] = $total;
            }
            $this->routes[$key] = ['points' => $route['points'], 'marks' => $marks, 'km' => $total];
        }

        $trucks = [];
        foreach (Device::withoutGlobalScopes()->where('company_id', $company->id)->where('is_simulated', true)->orderBy('id')->take(count(self::PLAN))->get() as $i => $device) {
            $trucks[] = [new TrackerSignal($device->protocol, $device->port, $device->identifier), self::PLAN[$i], $device];
        }

        $now = time();
        foreach ($trucks as [$signal, $plan, $device]) {
            $from = max($now - 3600 * (int) $this->option('hours'), ($device->fixed_at?->timestamp ?? 0) + 5);
            $until = $plan[5] ? $now - 3 * 3600 : $now;
            $points = [];
            for ($t = $from; $t < $until; $t += 60) {
                $p = $this->at($plan, $t);
                if ($p['speed'] > 0 || $t % 600 < 60) {
                    $points[] = $p;
                }
            }
            foreach (array_chunk($points, 100) as $part) {
                $this->try(fn () => $signal->sendMany($part));
                usleep(300_000); // leave room for people using the app
            }
            $this->line($device->identifier.': '.count($points).' past points sent');
        }
        if ($this->option('once')) {
            return self::SUCCESS;
        }

        $this->info('Demo fleet is on the road.');
        while (true) {
            foreach ($trucks as [$signal, $plan]) {
                if (! $plan[5]) {
                    $this->try(fn () => $signal->send($this->at($plan, time())));
                }
            }
            sleep(5);
        }
    }

    private function try(callable $send): void
    {
        try {
            $send();
        } catch (Throwable $e) {
            $this->warn($e->getMessage());
        }
    }

    /** Where a truck is at a given second: out, rest, back, rest, repeat. */
    private function at(array $plan, int $time): array
    {
        $p = $this->motion($plan, $time);
        [$gear, $volts] = self::VEHICLE[$plan[0]] ?? [null, null];
        if (! $volts) {
            return $p;
        }
        $p['volts'] = ($p['ignition'] ? $volts * 1.16 : $volts * 1.04) + 0.1 * sin($time / 40);
        $busy = $p['speed'] > 0;
        if ($gear) {
            $p['obd'] = $gear === 'obd';
            $p['rpm'] = $p['ignition'] ? (int) ($busy ? 950 + 7.5 * $p['speed'] + 90 * sin($time / 23) + ($p['speed'] < 50 ? 250 : 0) : 620 + 15 * sin($time / 9)) : 0;
            $p['load'] = $p['ignition'] ? (int) ($busy ? 46 + 24 * sin($time / 70) : 12) : 0;
            $p['coolant'] = (int) ($p['ignition'] ? 86 + 3 * sin($time / 300) - ($busy ? 46 * exp(-$p['since'] / 240) : 0) : max(24, 86 * exp(-$p['since'] / 9000)));
            // Burns down over a round trip, then the tank is filled again.
            $p['fuel'] = (int) round(88 - 52 * $p['cycle']);
        }

        return $p;
    }

    /** What the tracker reads besides GPS: engine data by CAN adapter or OBD socket, and the battery's nominal volts. */
    private const VEHICLE = ['mi-bo' => ['can', 24], 'bo-fi' => [null, 24], 've-vr' => ['obd', 12]];

    private function motion(array $plan, int $time): array
    {
        [$key, $average, $swing, $rest, $phase] = $plan;
        $route = $this->routes[$key];
        $drive = (int) ($route['km'] / $average * 3600);
        $leg = $drive + $rest * 60;
        $t = ($time + $phase * 60) % (2 * $leg);
        $cycle = $t / (2 * $leg);
        $trips = intdiv($time + $phase * 60, 2 * $leg) - intdiv(1796000000, 2 * $leg);
        $back = $t >= $leg;
        $t %= $leg;
        $moving = $t < $drive;

        $wave = 2 * M_PI / 900;
        $km = $moving ? ($average * $t + $swing * (1 - cos($wave * $t)) / $wave) / 3600 : $route['km'];
        $speed = $moving ? $average + $swing * sin($wave * $t) : 0;
        // Truck 03 goes over the limit once per leg, so speed alerts have something to show.
        if ($moving && $key === 'rm-na' && $t > 3600) {
            $km += 9 * min($t - 3600, 180) / 3600;
            $speed += $t < 3780 ? 9 : 0;
        }
        // Pull away from and roll into town slowly.
        $edge = min($t, $drive - $t);
        if ($moving && $edge < 120) {
            $speed = max(8, $speed * $edge / 120);
        }
        $km = min($km, $route['km']);
        [$lat, $lon, $course] = $this->point($route, $back ? $route['km'] - $km : $km, $back);

        return ['time' => $time, 'lat' => $lat, 'lon' => $lon, 'speed' => $speed, 'course' => $course, 'ignition' => $moving || $t < $drive + 300,
            'since' => $moving ? $t : $t - $drive, 'cycle' => $cycle,
            'odometer' => (184000 + 2 * $trips * $route['km'] + ($back ? 2 * $route['km'] - ($route['km'] - $km) : $km)) * 1000];
    }

    private function point(array $route, float $km, bool $back): array
    {
        $low = 0;
        $high = count($route['marks']) - 1;
        while ($high - $low > 1) {
            $mid = intdiv($low + $high, 2);
            if ($route['marks'][$mid] <= $km) {
                $low = $mid;
            } else {
                $high = $mid;
            }
        }
        [$a, $b] = [$route['points'][$low], $route['points'][$high]];
        $f = max(0, min(1, ($km - $route['marks'][$low]) / max(1e-9, $route['marks'][$high] - $route['marks'][$low])));
        $course = rad2deg(atan2(($b[1] - $a[1]) * cos(deg2rad($a[0])), $b[0] - $a[0])) + ($back ? 180 : 0);

        return [round($a[0] + ($b[0] - $a[0]) * $f, 6), round($a[1] + ($b[1] - $a[1]) * $f, 6), fmod($course + 360, 360)];
    }
}
