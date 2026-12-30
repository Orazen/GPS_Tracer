<?php

namespace App\Services;

use App\Models\Device;
use App\Models\Zone;
use Carbon\CarbonInterface;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/** The only place that talks to the GPS engine (Traccar), always through its REST API. */
class Engine
{
    public const KMH_PER_KNOT = 1.852;

    private function http(): PendingRequest
    {
        return Http::baseUrl(config('tracetruck.engine.url').'/api')
            ->withBasicAuth(config('tracetruck.engine.email'), (string) config('tracetruck.engine.password'))
            ->acceptJson()->connectTimeout(3)->timeout(25);
    }

    private function ok(Response $response): Response
    {
        if ($response->failed()) {
            report(new \RuntimeException('GPS engine '.$response->status().': '.mb_substr($response->body(), 0, 400)));
            abort(502, 'The GPS engine refused that request. Check that it is running, then try again.');
        }

        return $response;
    }

    private function deviceBody(Device $device): array
    {
        $limit = $device->vehicle?->speed_limit ?: $device->company->speed_limit;

        return [
            'name' => 'device-'.$device->id,
            'uniqueId' => $device->identifier,
            // Teltonika uses the same numbers for different values per model, so the engine must know which one it is.
            'model' => $device->protocol === 'teltonika' ? last(explode(' ', trim($device->model))) : null,
            'attributes' => ['speedLimit' => round($limit / self::KMH_PER_KNOT, 3)],
        ];
    }

    public function saveDevice(Device $device): void
    {
        $body = $this->deviceBody($device);
        if ($device->engine_id) {
            $this->ok($this->http()->put('/devices/'.$device->engine_id, ['id' => $device->engine_id] + $body));

            return;
        }
        // An engine record we do not know about is left over from an interrupted setup.
        // Replace it, so nobody inherits another tracker's history.
        foreach ($this->http()->get('/devices', ['uniqueId' => $device->identifier])->json() ?? [] as $stale) {
            if (isset($stale['id'])) {
                $this->deleteDevice($stale['id']);
            }
        }
        $device->engine_id = $this->ok($this->http()->post('/devices', $body))->json('id');
        $device->save();
        foreach (Zone::withoutGlobalScopes()->where('company_id', $device->company_id)->whereNotNull('engine_id')->get() as $zone) {
            $this->link($device->engine_id, $zone->engine_id);
        }
    }

    public function deleteDevice(int $engineId): void
    {
        $response = $this->http()->delete('/devices/'.$engineId);
        if ($response->status() !== 404) {
            $this->ok($response);
        }
    }

    public function saveZone(Zone $zone): void
    {
        $body = [
            'name' => 'zone-'.$zone->id,
            'area' => sprintf('CIRCLE (%.6F %.6F, %d)', $zone->lat, $zone->lon, $zone->radius),
        ];
        if ($zone->engine_id) {
            $this->ok($this->http()->put('/geofences/'.$zone->engine_id, ['id' => $zone->engine_id] + $body));

            return;
        }
        $zone->engine_id = $this->ok($this->http()->post('/geofences', $body))->json('id');
        $zone->save();
        foreach (Device::withoutGlobalScopes()->where('company_id', $zone->company_id)->whereNotNull('engine_id')->pluck('engine_id') as $deviceId) {
            $this->link($deviceId, $zone->engine_id);
        }
    }

    public function deleteZone(int $engineId): void
    {
        $this->http()->delete('/geofences/'.$engineId);
    }

    private function link(int $deviceId, int $geofenceId): void
    {
        $this->ok($this->http()->post('/permissions', ['deviceId' => $deviceId, 'geofenceId' => $geofenceId]));
    }

    /** @param int[] $engineIds */
    public function report(string $kind, array $engineIds, CarbonInterface $from, CarbonInterface $to, array $extra = []): array
    {
        if (! $engineIds) {
            return [];
        }
        $query = collect($engineIds)->map(fn ($id) => 'deviceId='.$id)->implode('&');
        $query .= '&'.http_build_query(['from' => $from->toIso8601ZuluString(), 'to' => $to->toIso8601ZuluString()] + $extra);

        return $this->ok($this->http()->get('/reports/'.$kind.'?'.$query))->json() ?? [];
    }

    public function positions(int $engineId, CarbonInterface $from, CarbonInterface $to): array
    {
        return $this->ok($this->http()->get('/positions', [
            'deviceId' => $engineId, 'from' => $from->toIso8601ZuluString(), 'to' => $to->toIso8601ZuluString(),
        ]))->json() ?? [];
    }

    public function isUp(): bool
    {
        try {
            return Http::connectTimeout(1)->timeout(3)->get(config('tracetruck.engine.url').'/api/health')->successful();
        } catch (Throwable) {
            return false;
        }
    }

    /**
     * Trackers send heartbeats without a position while parked. Those are not forwarded,
     * so pull the engine's "last heard" times at most once every 10 seconds.
     */
    public function syncLastSeen(): void
    {
        if (! Cache::add('engine-sync', 1, 10)) {
            return;
        }
        try {
            $seen = collect($this->http()->timeout(4)->get('/devices')->throw()->json())->pluck('lastUpdate', 'id')->filter();
        } catch (Throwable) {
            return;
        }
        foreach (Device::withoutGlobalScopes()->whereIn('engine_id', $seen->keys())->get() as $device) {
            $time = \Illuminate\Support\Carbon::parse($seen[$device->engine_id]);
            if (! $device->last_seen_at || $time->gt($device->last_seen_at->addSeconds(5))) {
                $device->update(['last_seen_at' => $time]);
            }
        }
    }

    /**
     * Trackers that reached the engine but are not registered, read from the end of its log.
     *
     * @return array<string, array{identifier: string, ip: string, protocol: ?string, at: string}>
     */
    public function unknownTrackers(): array
    {
        $path = config('tracetruck.engine.log');
        if (! $path || ! is_readable($path)) {
            return [];
        }
        $size = filesize($path);
        $handle = fopen($path, 'rb');
        fseek($handle, max(0, $size - 2_000_000));
        $protocols = [];
        $found = [];
        while (($line = fgets($handle)) !== false) {
            if (preg_match('/\[([0-9A-Za-z]+): ([a-z0-9]+) < ([0-9a-f.:]+)\]/i', $line, $m)) {
                $protocols[$m[3]] = $m[2];
            } elseif (preg_match('/^(\S+ \S+).*Unknown device - (\S+).*\(([0-9a-f.:]+)\)/i', $line, $m)) {
                $found[$m[2]] = ['identifier' => $m[2], 'ip' => $m[3], 'protocol' => $protocols[$m[3]] ?? null, 'at' => $m[1]];
            }
        }
        fclose($handle);
        $known = Device::withoutGlobalScopes()->whereIn('identifier', array_map('strval', array_keys($found)))->pluck('identifier')->all();

        return array_diff_key($found, array_flip($known));
    }
}
