<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Company extends Model
{
    protected $guarded = [];

    protected $casts = ['is_demo' => 'boolean', 'active' => 'boolean', 'alert_rules' => 'array', 'price_per_vehicle' => 'float', 'trial_ends' => 'date:Y-m-d'];

    public function devices(): HasMany
    {
        return $this->hasMany(Device::class)->withoutGlobalScope('company');
    }

    public function vehicles(): HasMany
    {
        return $this->hasMany(Vehicle::class)->withoutGlobalScope('company');
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }
}
