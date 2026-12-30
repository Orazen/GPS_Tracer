<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Shipment extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id', 'tracking_token'];

    protected $casts = [
        'pickup_lat' => 'float', 'pickup_lon' => 'float', 'dropoff_lat' => 'float', 'dropoff_lon' => 'float',
        'due_at' => 'datetime', 'started_at' => 'datetime', 'delivered_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::creating(fn (self $s) => $s->tracking_token = Str::random(32));
    }

    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }
}
