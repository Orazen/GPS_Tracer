<?php

namespace App\Console\Commands;

use App\Models\Company;
use App\Models\User;
use Illuminate\Console\Command;

class PlatformAdmin extends Command
{
    protected $signature = 'platform:admin';

    protected $description = 'Create the first platform admin from ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD, once';

    public function handle(): int
    {
        if (User::where('is_platform_admin', true)->exists()) {
            return self::SUCCESS;
        }
        [$email, $password] = [getenv('ADMIN_EMAIL'), getenv('ADMIN_PASSWORD')];
        if (! $email || ! $password) {
            $this->warn('ADMIN_EMAIL and ADMIN_PASSWORD are not set, so there is no admin yet.');

            return self::SUCCESS;
        }
        $user = new User(['name' => getenv('ADMIN_NAME') ?: 'Admin', 'email' => $email, 'password' => $password, 'role' => 'owner',
            'company_id' => Company::create(['name' => getenv('COMPANY_NAME') ?: 'My company', 'plan' => 'fleet', 'device_limit' => 100])->id]);
        $user->is_platform_admin = true;
        $user->save();
        $this->info('Platform admin created.');

        return self::SUCCESS;
    }
}
