<?php

namespace App\Services;

use App\Models\Alert;
use App\Models\Company;
use App\Models\Device;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Log;

/** What a company wants to hear about, and the alerts this app works out itself. */
class Alerts
{
    public const RULES = ['ignition' => false, 'stopped' => false, 'offline' => true, 'after_hours' => false, 'closed_from' => '20:00', 'closed_to' => '06:00', 'idle_minutes' => null, 'email' => null];

    private const URGENT = ['deviceOverspeed', 'restricted', 'afterHours', 'deviceOffline', 'alarm'];

    public static function rules(Company $company): array
    {
        return array_merge(self::RULES, array_intersect_key($company->alert_rules ?? [], self::RULES));
    }

    public static function watch(Device $device, Carbon $at, array $fix, Places $places): void
    {
        if (! $device->vehicle) {
            return;
        }
        $rules = self::rules($device->company);
        if ($rules['after_hours'] && $fix['speed'] >= Device::MOVING_KMH && self::closed($at, $rules) && ! self::recent($device, 'afterHours', $at)) {
            self::raise($device, 'afterHours', 'Moved outside working hours', $at, $fix, $places);
        }
        if (! $rules['idle_minutes']) {
            return;
        }
        $key = 'idle:'.$device->id;
        if ($fix['speed'] >= Device::MOVING_KMH || ! $fix['ignition']) {
            Cache::forget($key);
        } else {
            $since = Cache::get($key);
            if (! $since) {
                Cache::put($key, $at->timestamp, now()->addDay());
            } elseif ($since > 0 && $at->timestamp - $since >= $rules['idle_minutes'] * 60) {
                self::raise($device, 'idle', "Engine running for {$rules['idle_minutes']} minutes while standing still", $at, $fix, $places);
                Cache::put($key, -1, now()->addDay());
            }
        }
    }

    private static function closed(Carbon $at, array $rules): bool
    {
        $now = $at->copy()->setTimezone(config('tracetruck.timezone'))->format('H:i');
        [$from, $to] = [$rules['closed_from'], $rules['closed_to']];

        return $from <= $to ? $now >= $from && $now < $to : $now >= $from || $now < $to;
    }

    private static function recent(Device $device, string $type, Carbon $at): bool
    {
        return Alert::withoutGlobalScopes()->where(['vehicle_id' => $device->vehicle_id, 'type' => $type])->whereBetween('happened_at', [$at->copy()->subHours(6), $at->copy()->addHours(6)])->exists();
    }

    private static function raise(Device $device, string $type, string $title, Carbon $at, array $fix, Places $places): void
    {
        $alert = new Alert(['company_id' => $device->company_id, 'vehicle_id' => $device->vehicle_id, 'type' => $type, 'title' => $title, 'place' => $places->near($fix['lat'], $fix['lon']), 'lat' => $fix['lat'], 'lon' => $fix['lon'], 'happened_at' => $at]);
        $alert->save();
        self::mail($device, $alert);
    }

    /** Only fresh, urgent alerts go out, never for the demo. */
    public static function mail(Device $device, Alert $alert): void
    {
        $to = self::rules($device->company)['email'];
        if (! $to || $device->company->is_demo || ! in_array($alert->type, self::URGENT, true) || $alert->happened_at->lt(now()->subHour())) {
            return;
        }
        $text = "{$device->vehicle->name}: {$alert->title}\n".($alert->place ? "{$alert->place}\n" : '').$alert->happened_at->copy()->setTimezone(config('tracetruck.timezone'))->format('j M Y, H:i');
        dispatch(function () use ($to, $text, $device) {
            try {
                Mail::raw($text, fn ($m) => $m->to($to)->subject(config('tracetruck.name').': '.$device->vehicle->name));
            } catch (\Throwable $e) {
                Log::warning('Alert email was not sent: '.$e->getMessage());
            }
        })->afterResponse();
    }
}
