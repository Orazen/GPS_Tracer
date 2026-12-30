<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Driver extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id'];

    public const PICTURES = ['photo', 'licence_front', 'licence_back'];

    /** Left out of lists. Only the profile shows them, and opening it is logged. */
    public const PERSONAL = ['born_on', 'email', 'address', 'emergency_name', 'emergency_phone', 'licence_authority', 'licence_issued'];

    protected $hidden = [...self::PICTURES, ...self::PERSONAL];

    protected $appends = ['photo_url'];

    public function pictureUrl(string $kind): ?string
    {
        return $this->$kind ? "/api/drivers/{$this->id}/pictures/{$kind}?v=".substr(pathinfo($this->$kind, PATHINFO_FILENAME), 0, 8) : null;
    }

    public function getPhotoUrlAttribute(): ?string
    {
        return $this->pictureUrl('photo');
    }

    protected $casts = ['born_on' => 'date:Y-m-d', 'licence_issued' => 'date:Y-m-d', 'hired_on' => 'date:Y-m-d', 'licence_expires' => 'date:Y-m-d', 'privacy_notice_on' => 'date:Y-m-d', 'card_expires' => 'date:Y-m-d'];

    public function vehicles(): HasMany
    {
        return $this->hasMany(Vehicle::class);
    }
}
