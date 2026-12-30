<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Vehicle extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id'];

    protected $hidden = ['photo'];

    protected $appends = ['photo_url'];

    /** The file name changes with every upload, so browsers can keep the picture. */
    public function getPhotoUrlAttribute(): ?string
    {
        return $this->photo ? "/api/vehicles/{$this->id}/photo?v=".substr(pathinfo($this->photo, PATHINFO_FILENAME), 0, 8) : null;
    }

    protected $casts = ['fuel_per_100km' => 'float'];

    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    public function device(): HasOne
    {
        return $this->hasOne(Device::class);
    }
}
