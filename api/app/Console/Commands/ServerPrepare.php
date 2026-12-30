<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use PDO;

/** First step on a server: this app and the GPS engine each get their own database beside whatever is already there. */
class ServerPrepare extends Command
{
    protected $signature = 'server:prepare {--engine-database= : Database for the GPS engine} {--through= : Existing database to connect through}';

    protected $description = 'Create missing PostgreSQL databases';

    public function handle(): int
    {
        $c = config('database.connections.pgsql');
        $pdo = null;
        for ($i = 0; ! $pdo; $i++) {
            try {
                $pdo = new PDO("pgsql:host={$c['host']};port={$c['port']};dbname=".($this->option('through') ?: 'postgres'), $c['username'], $c['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
            } catch (\PDOException $e) {
                if ($i >= 30) {
                    throw $e;
                }
                sleep(2);
            }
        }
        foreach (array_filter([$c['database'], $this->option('engine-database')]) as $name) {
            if (! preg_match('/^[a-z_]{3,40}$/', $name)) {
                $this->error('Unusual database name: '.$name);

                return self::FAILURE;
            }
            $has = $pdo->prepare('select 1 from pg_database where datname = ?');
            $has->execute([$name]);
            if (! $has->fetchColumn()) {
                $pdo->exec('create database '.$name);
                $this->info("Created database {$name}.");
            }
        }

        return self::SUCCESS;
    }
}
