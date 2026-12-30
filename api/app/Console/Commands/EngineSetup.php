<?php

namespace App\Console\Commands;

use App\Services\Engine;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;

class EngineSetup extends Command
{
    protected $signature = 'engine:setup {--wait=60 : Seconds to wait for the engine to start}';

    protected $description = 'Wait for the GPS engine and create the account this app uses';

    public function handle(Engine $engine): int
    {
        for ($i = 0; ! $engine->isUp(); $i++) {
            if ($i >= (int) $this->option('wait')) {
                $this->error('The GPS engine did not start. See engine/traccar/logs/tracker-server.log');

                return self::FAILURE;
            }
            sleep(1);
        }
        $url = config('tracetruck.engine.url').'/api';
        [$email, $password] = [config('tracetruck.engine.email'), config('tracetruck.engine.password')];
        if (Http::withBasicAuth($email, $password)->get($url.'/devices')->successful()) {
            $this->info('GPS engine is ready.');

            return self::SUCCESS;
        }
        $created = Http::withToken(config('tracetruck.engine.token'))->acceptJson()
            ->post($url.'/users', ['name' => 'App', 'email' => $email, 'password' => $password, 'administrator' => true]);
        if ($created->failed()) {
            $this->error('Could not create the engine account: '.$created->status().' '.mb_substr($created->body(), 0, 200));

            return self::FAILURE;
        }
        $this->info('GPS engine is ready.');

        return self::SUCCESS;
    }
}
