<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Str;

class EngineConfigure extends Command
{
    protected $signature = 'engine:configure {--lan : Let trackers and phones on this network connect} {--output= : Where to write the config}';

    protected $description = 'Create secrets if missing and write the GPS engine config file';

    public function handle(): int
    {
        // On a server the secrets come from the environment. Locally they live in .env.
        $values = ['ENGINE_PASSWORD' => config('tracetruck.engine.password'), 'ENGINE_TOKEN' => config('tracetruck.engine.token'), 'ENGINE_HOOK_SECRET' => config('tracetruck.engine.hook_secret')];
        if (in_array(null, $values, true) || in_array('', $values, true)) {
            $env = base_path('.env');
            $text = file_get_contents($env);
            foreach ($values as $key => $value) {
                if (! $value) {
                    $values[$key] = Str::random(40);
                    $text = rtrim(preg_replace("/^{$key}=.*\n?/m", '', $text))."\n{$key}={$values[$key]}\n";
                }
            }
            file_put_contents($env, $text);
            chmod($env, 0600);
        }

        $port = parse_url(config('app.url'), PHP_URL_PORT) ?: 8000;
        $hook = config('tracetruck.engine.hook_url') ?: "http://127.0.0.1:{$port}/hooks/engine";
        $server = config('tracetruck.engine.db_url');
        $entries = ($server ? [
            'database.driver' => 'org.postgresql.Driver',
            'database.url' => $server,
            'database.user' => config('database.connections.pgsql.username'),
            'database.password' => config('database.connections.pgsql.password'),
        ] : [
            'database.driver' => 'org.h2.Driver',
            'database.url' => 'jdbc:h2:./data/database',
            'database.user' => 'sa',
            'database.password' => '',
            'web.address' => '127.0.0.1',
        ]) + [
            'web.port' => '8082',
            'web.serviceAccountToken' => $values['ENGINE_TOKEN'],
            'forward.type' => 'json',
            'forward.url' => $hook.'/positions',
            'forward.header' => 'X-Engine-Secret: '.$values['ENGINE_HOOK_SECRET'],
            'forward.retry.enable' => 'true',
            'event.forward.type' => 'json',
            'event.forward.url' => $hook.'/events',
            'event.forward.header' => 'X-Engine-Secret: '.$values['ENGINE_HOOK_SECRET'],
            'filter.enable' => 'true',
            'filter.invalid' => 'true',
            'filter.zero' => 'true',
            'filter.duplicate' => 'true',
            'filter.future' => '86400',
            // Up to 8 days the engine reads every position. Beyond that it uses a quicker method without top speed.
            'report.fastThreshold' => '691200',
            'event.overspeed.minimalDuration' => '20',
        ];
        if (! $server && ! $this->option('lan')) {
            // Every tracker port listens on this computer only until asked otherwise.
            foreach (array_keys(json_decode(file_get_contents(resource_path('data/protocols.json')), true)) as $protocol) {
                $entries[$protocol.'.address'] = '127.0.0.1';
            }
        }

        $xml = "<?xml version='1.0' encoding='UTF-8'?>\n<!DOCTYPE properties SYSTEM 'http://java.sun.com/dtd/properties.dtd'>\n<!-- Written by php artisan engine:configure. Holds secrets, do not commit. -->\n<properties>\n";
        foreach ($entries as $key => $value) {
            $xml .= "    <entry key='{$key}'>".htmlspecialchars($value, ENT_XML1 | ENT_QUOTES)."</entry>\n";
        }
        $path = $this->option('output') ?: base_path('../engine/traccar/conf/tracetruck.xml');
        file_put_contents($path, $xml."</properties>\n");
        chmod($path, 0600);
        $this->info('GPS engine configured'.($server ? '.' : ($this->option('lan') ? ' for this network.' : ' for this computer only.')));

        return self::SUCCESS;
    }
}
