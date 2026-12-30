<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Device extends Model
{
    use BelongsToCompany;

    public const OFFLINE_AFTER_MINUTES = 15;

    public const MOVING_KMH = 5;

    protected $guarded = ['id', 'company_id'];

    protected $casts = [
        'last_fix' => 'array',
        'last_seen_at' => 'datetime',
        'fixed_at' => 'datetime',
        'tested_at' => 'datetime',
        'is_simulated' => 'boolean',
        'sim_expires' => 'date:Y-m-d',
        'sim_cost' => 'float',
    ];

    protected $appends = ['status'];

    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    /** waiting (never heard), offline, moving, idle (engine on, not moving) or stopped. */
    public function getStatusAttribute(): string
    {
        if (! $this->last_seen_at) {
            return 'waiting';
        }
        if ($this->last_seen_at->lt(now()->subMinutes(self::OFFLINE_AFTER_MINUTES))) {
            return 'offline';
        }
        if (! $this->last_fix) {
            return 'waiting';
        }
        // An old speed says nothing about now. A tracker can keep in touch without a new position.
        if ($this->fixed_at?->lt(now()->subMinutes(self::OFFLINE_AFTER_MINUTES))) {
            return 'stopped';
        }
        if ($this->last_fix['speed'] >= self::MOVING_KMH) {
            return 'moving';
        }

        return ($this->last_fix['ignition'] ?? false) ? 'idle' : 'stopped';
    }
}
